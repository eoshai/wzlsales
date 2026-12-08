// modules/vendas.js
// Lógica de vendas: dados, pagamentos, entrega e comandos.
// O que o cliente vê fica em telas.js (telas) e shared/textos.js (frases).
const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  OverwriteType,
  AttachmentBuilder,
  InteractionContextType,
  Events,
} = require('discord.js');

const fs    = require('fs');
const path  = require('path');
const axios = require('axios');

const { ID } = require('./ids');
const { EFEMERO, reais, lerReais, tipoLabel, embed, ehV2 } = require('./ui');
const telas = require('./telas');
const TX = require('../shared/textos');
const { EMOJIS, RESERVA } = require('../shared/theme');

const {
  Cores,
  LOG_VENDAS_ID,
  LOG_ENTREGAS_ID,
  AVALIACOES_ID,
  CATEGORIA_VENDAS_ID,
  CARGO_CLIENTE_ID,
  CARGO_DARP_ID,
  CARGO_DESCONTO_ID,
  CARGO_DESCONTO_PERCENT,
  CARGOS_COMISSAO,
  PIX_EXPIRACAO_SEG,
  POLL_INTERVAL_SEG,
  VALOR_MINIMO_CUPOM,
  DESCONTO_CODIGO_COMISSAO,
  DESCONTO_MAXIMO_PERCENT,
  TEMPO_FECHAR_CANAL_SEG,
  TEMPO_FECHAR_CANAL_FALHA_SEG,
  TEMPO_INATIVIDADE_CARRINHO_MIN,
  AVISO_INATIVIDADE_MIN,
  TEMPO_RESPOSTA_SEG,
  OWNER_IDS,
} = require('../shared/constants');

const MP_TOKEN = process.env.MP_TOKEN || '';

/** Cliente do Discord, definido em registrar(). */
let bot = null;

// ═══════════════════════════════════════════════════════════════════════════
// ARMAZENAMENTO
// Os JSONs são lidos do disco uma vez e mantidos em memória; cada gravação
// atualiza a memória e escreve o arquivo de forma atômica (tmp + rename),
// então um desligamento no meio da escrita não corrompe os dados.
// Obs.: edições manuais nos JSONs com o bot ligado são ignoradas até reiniciar.
// ═══════════════════════════════════════════════════════════════════════════
const PASTA_DATA     = path.join(__dirname, '../data');
const PASTA_ARQUIVOS = path.join(PASTA_DATA, 'arquivos');

const ARQUIVOS = {
  produtos:   { arquivo: 'produtos.json',         padrao: () => [] },
  carrinhos:  { arquivo: 'venda_counter.json',    padrao: () => ({ count: 0 }) },
  entregas:   { arquivo: 'entregas_counter.json', padrao: null },
  cupons:     { arquivo: 'cupons.json',           padrao: () => ({}) },
  codigos:    { arquivo: 'codigos_comissao.json', padrao: () => ({}) },
  comissoes:  { arquivo: 'comissoes.json',        padrao: () => [] },
  pagamentos: { arquivo: 'pagamentos.json',       padrao: () => ({}) },
};

fs.mkdirSync(PASTA_ARQUIVOS, { recursive: true });

const cacheDados = new Map();

function ler(nome) {
  if (cacheDados.has(nome)) return cacheDados.get(nome);
  const { arquivo, padrao } = ARQUIVOS[nome];
  let dado = null;
  try { dado = JSON.parse(fs.readFileSync(path.join(PASTA_DATA, arquivo), 'utf8')); }
  catch (e) {
    if (e.code !== 'ENOENT') console.error(`[Vendas/Dados] ${arquivo} ilegível, usando padrão:`, e.message);
  }
  if (dado === null && padrao) dado = padrao();
  cacheDados.set(nome, dado);
  return dado;
}

function gravar(nome, dado) {
  cacheDados.set(nome, dado);
  const destino = path.join(PASTA_DATA, ARQUIVOS[nome].arquivo);
  const tmp     = `${destino}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(dado, null, 2), 'utf8');
  fs.renameSync(tmp, destino);
}

const produtos   = () => ler('produtos');
const cupons     = () => ler('cupons');
const codigos    = () => ler('codigos');
const comissoes  = () => ler('comissoes');
const pagamentos = () => ler('pagamentos');
const salvarPagamentos = () => gravar('pagamentos', pagamentos());

const buscarProduto = id => produtos().find(p => p.id === id);
const proximoIdProduto = () => produtos().reduce((max, p) => Math.max(max, p.id), 0) + 1;

/** Número do carrinho (usado no nome do canal). */
function proximoCarrinho() {
  const c = ler('carrinhos');
  c.count += 1;
  gravar('carrinhos', c);
  return c.count;
}

/** Número da entrega (usado no log). Na primeira vez continua a partir do contador de carrinhos. */
function proximaEntrega() {
  const e = ler('entregas') ?? { count: ler('carrinhos').count };
  e.count += 1;
  gravar('entregas', e);
  return e.count;
}

// ═══════════════════════════════════════════════════════════════════════════
// ARQUIVOS DOS PRODUTOS
// ═══════════════════════════════════════════════════════════════════════════
const nomeArquivoSeguro = nome => nome.replace(/[^\w.\-]+/g, '_').slice(0, 100);

/** Baixa o arquivo e salva em data/arquivos. Retorna só o nome do arquivo. */
async function baixarArquivo(url, nomeArquivo) {
  const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 60_000 });
  fs.writeFileSync(path.join(PASTA_ARQUIVOS, nomeArquivo), Buffer.from(res.data));
  return nomeArquivo;
}

/** Nome original do arquivo a partir da URL (mantém a extensão, ex.: .rbxm). */
function nomeDaUrl(url) {
  try { return decodeURIComponent(path.basename(new URL(url).pathname)) || 'arquivo'; }
  catch { return 'arquivo'; }
}

/**
 * Acha o arquivo local de um produto. Aceita só o nome do arquivo (formato
 * atual) ou um caminho absoluto antigo, ex.: /home/node/data/arquivos/...
 */
function resolverArquivoLocal(conteudo) {
  if (!conteudo || conteudo.startsWith('http')) return null;
  if (path.isAbsolute(conteudo) && fs.existsSync(conteudo)) return conteudo;
  const local = path.join(PASTA_ARQUIVOS, path.basename(conteudo));
  return fs.existsSync(local) ? local : null;
}

/** Apaga o arquivo local se nenhum outro produto usa ele. */
function removerArquivoSeOrfao(conteudo, ignorarId) {
  const local = resolverArquivoLocal(conteudo);
  if (!local) return;
  const nome  = path.basename(local);
  const usado = produtos().some(p => p.id !== ignorarId && p.conteudo && path.basename(p.conteudo) === nome);
  if (!usado) fs.rm(local, { force: true }, () => {});
}

async function montarAttachment(produto) {
  const local = resolverArquivoLocal(produto.conteudo);
  if (local) return new AttachmentBuilder(local, { name: path.basename(local) });

  if (produto.conteudo?.startsWith('http')) {
    const res = await axios.get(produto.conteudo, { responseType: 'arraybuffer', timeout: 60_000 });
    return new AttachmentBuilder(Buffer.from(res.data), { name: nomeDaUrl(produto.conteudo) });
  }
  return null;
}

/** Caminho local da imagem de vitrine do produto, ou null. */
const imagemDoProduto = produto => resolverArquivoLocal(produto.imagem);

/** Baixa a imagem de vitrine e vincula ao produto, apagando a anterior. */
async function vincularImagem(produto, url, nomeOriginal) {
  const antiga = produto.imagem;
  const ext    = path.extname(nomeOriginal).toLowerCase() || '.png';
  produto.imagem = await baixarArquivo(url, `imagem_produto_${produto.id}_${Date.now()}${ext}`);
  if (antiga) fs.rm(path.join(PASTA_ARQUIVOS, path.basename(antiga)), { force: true }, () => {});
}

function removerImagem(produto) {
  if (produto.imagem) fs.rm(path.join(PASTA_ARQUIVOS, path.basename(produto.imagem)), { force: true }, () => {});
  produto.imagem = null;
}

/** Produto pode aparecer na loja: tem arquivo/cargo configurado. */
function produtoDisponivel(p) {
  if (p.pendente || !p.conteudo) return false;
  if (p.tipo === 'anexo') return Boolean(resolverArquivoLocal(p.conteudo) || p.conteudo.startsWith('http'));
  return true;
}

/** Confere, antes de cobrar, se o produto consegue ser entregue. Retorna o motivo se não. */
async function motivoNaoEntregavel(produto, guild) {
  if (!produtoDisponivel(produto)) return 'Este produto está indisponível no momento.';
  if (produto.tipo === 'cargo') {
    const cargo = await buscarCargo(guild, produto.conteudo);
    if (!cargo)          return 'O cargo deste produto não existe mais. Contate um administrador.';
    if (!cargo.editable) return 'Não tenho permissão para entregar o cargo deste produto. Contate um administrador.';
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// HELPERS DO DISCORD
// ═══════════════════════════════════════════════════════════════════════════
const esperar = seg => new Promise(r => setTimeout(r, seg * 1000));
const ehDono  = userId => OWNER_IDS.has(BigInt(userId));

/** Aviso privado ao cliente (cartão), seja a primeira resposta da interação ou não. */
function avisar(interaction, def) {
  const tela = telas.aviso(def);
  return interaction.replied || interaction.deferred ? interaction.followUp(tela) : interaction.reply(tela);
}

/** Edita uma resposta privada já adiada (deferReply) com um aviso. */
const editarAviso = (interaction, def) => interaction.editReply(telas.aviso(def, { edicao: true }));

/** Responde em privado com texto simples (comandos de admin e "Copiar código"). */
function responder(interaction, content) {
  const payload = { content, flags: EFEMERO };
  return interaction.replied || interaction.deferred
    ? interaction.followUp(payload)
    : interaction.reply(payload);
}

async function buscarCanal(id) {
  if (!id) return null;
  return bot.channels.cache.get(id) ?? bot.channels.fetch(id).catch(() => null);
}

async function buscarCargo(guild, id) {
  if (!id) return null;
  return guild.roles.cache.get(String(id)) ?? guild.roles.fetch(String(id)).catch(() => null);
}

async function buscarMembro(guild, id) {
  return guild.members.cache.get(String(id)) ?? guild.members.fetch(String(id)).catch(() => null);
}

// ═══════════════════════════════════════════════════════════════════════════
// LOG PRIVADO DA STAFF (LOG_VENDAS_ID)
// ═══════════════════════════════════════════════════════════════════════════
/**
 * Registra um evento de venda no canal da staff. Nunca lança erro: se o canal
 * não existir, só avisa no console. Campos com valor vazio são ignorados.
 */
async function logStaff(cor, titulo, campos = {}, descricao = null) {
  try {
    const canal = await buscarCanal(LOG_VENDAS_ID);
    if (!canal) return console.warn(`[Vendas/LogStaff] Canal ${LOG_VENDAS_ID} não encontrado. Evento: ${titulo}`);
    const tela = embed(cor, titulo, descricao).setTimestamp();
    const lista = Object.entries(campos).filter(([, v]) => v !== null && v !== undefined && v !== '');
    if (lista.length) tela.addFields(lista.map(([name, value]) => ({ name, value: String(value).slice(0, 1024), inline: true })));
    await canal.send({ embeds: [tela], allowedMentions: { parse: [] } });
  } catch (e) {
    console.error('[Vendas/LogStaff] Erro:', e.message);
  }
}

/** Log de uma ação de admin/staff, com quem fez. */
const logAdmin = (interaction, titulo, campos = {}) =>
  logStaff(Cores.padrao, `🛠️ ${titulo}`, { ...campos, Por: `<@${interaction.user.id}>` });

/** Campos comuns de um pagamento, para o log da staff. */
function camposPagamento(reg) {
  return {
    Cliente:   `<@${reg.userId}>`,
    Produto:   reg.produto.nome,
    Valor:     reg.gratis ? `Grátis (de ${reais(reg.valorOriginal)})`
             : reg.descontoTotal ? `${reais(reg.valorFinal)} (de ${reais(reg.valorOriginal)}, ${reg.descontoTotal}% off)`
             : reais(reg.valorFinal),
    Cupom:     reg.cupomCodigo,
    'Código de comissão': reg.codigoComissao && `${reg.codigoComissao} (<@${reg.staffId}>)`,
    Carrinho:  `<#${reg.canalId}>`,
    Pagamento: `\`${reg.id}\``,
  };
}

async function apagarCanalDepois(canalId, segundos) {
  await esperar(segundos);
  const canal = await buscarCanal(canalId);
  await canal?.delete().catch(() => {});
}

// ═══════════════════════════════════════════════════════════════════════════
// CUPONS E CÓDIGOS DE COMISSÃO
// ═══════════════════════════════════════════════════════════════════════════
function validarCupom(codigo, userId, valor) {
  const cupom = cupons()[codigo];
  if (!cupom) return { motivo: TX.avisos.cupomInvalido(codigo) };
  if (cupom.usados.includes(String(userId))) return { motivo: TX.avisos.cupomUsado(codigo) };
  const reservado = Object.values(pagamentos())
    .some(r => r.userId === String(userId) && r.cupomCodigo === codigo && r.status === 'pendente');
  if (reservado) return { motivo: TX.avisos.cupomReservado(codigo) };
  if (valor < VALOR_MINIMO_CUPOM) return { motivo: TX.avisos.cupomMinimo(reais(VALOR_MINIMO_CUPOM)) };
  return { desconto: cupom.desconto };
}

function registrarUsoCupom(codigo, userId) {
  const todos = cupons();
  if (!todos[codigo]) return; // cupom apagado depois da compra
  todos[codigo].usados.push(String(userId));
  gravar('cupons', todos);
}

function validarCodigoComissao(codigo) {
  const cod = codigos()[codigo];
  if (!cod) return { motivo: TX.avisos.codigoInvalido(codigo) };
  return { staffId: cod.staffId, desconto: cod.desconto ?? DESCONTO_CODIGO_COMISSAO };
}

async function registrarComissao(guild, reg) {
  const membro = await buscarMembro(guild, reg.staffId);
  if (!membro) return;

  const percentual = Object.entries(CARGOS_COMISSAO)
    .filter(([cargoId]) => membro.roles.cache.has(cargoId))
    .reduce((max, [, pct]) => Math.max(max, pct), 0);
  if (!percentual) return;

  const valor = Math.round(reg.valorFinal * percentual) / 100;
  const lista = comissoes();
  lista.push({
    staffId:   String(reg.staffId),
    valor,
    produto:   reg.produto.nome,
    comprador: reg.userId,
    pagamento: reg.id,
    data:      Date.now(),
  });
  gravar('comissoes', lista);
  console.log(`[Vendas/Comissão] Staff ${reg.staffId} ganhou ${reais(valor)} (${percentual}%) na venda de "${reg.produto.nome}"`);
  logStaff(Cores.sucesso, '💰 Comissão registrada', {
    Staff:     `<@${reg.staffId}>`,
    Comissão:  `${reais(valor)} (${percentual}%)`,
    Produto:   reg.produto.nome,
    Venda:     reais(reg.valorFinal),
    Pagamento: `\`${reg.id}\``,
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// PREÇO
// ═══════════════════════════════════════════════════════════════════════════
/**
 * Soma os descontos (Booster + código de comissão + cupom), limitados a
 * DESCONTO_MAXIMO_PERCENT. Só um cupom de 100% deixa o produto grátis.
 */
function calcularPreco(produto, estado, membro) {
  const partes = [];
  if (membro?.roles.cache.has(CARGO_DESCONTO_ID)) partes.push({ nome: 'Booster', pct: CARGO_DESCONTO_PERCENT });
  if (estado.descontoComissao) partes.push({ nome: `Código ${estado.codigoComissao}`, pct: estado.descontoComissao });
  if (estado.descontoCupom)    partes.push({ nome: `Cupom ${estado.cupomCodigo}`,     pct: estado.descontoCupom });

  const gratis = estado.descontoCupom >= 100;
  const total  = gratis ? 100 : Math.min(partes.reduce((s, p) => s + p.pct, 0), DESCONTO_MAXIMO_PERCENT);
  const valorFinal = gratis ? 0 : Math.max(0.01, Math.round(produto.valor * (100 - total)) / 100);
  return { partes, total, valorFinal, gratis };
}

// ═══════════════════════════════════════════════════════════════════════════
// ESTADO DO CARRINHO (em memória, por canal)
// ═══════════════════════════════════════════════════════════════════════════
/** channelId -> { produtoId, codigoComissao, staffId, descontoComissao, cupomCodigo, descontoCupom } */
const estadoCanal = new Map();

const estadoDe = canalId => {
  if (!estadoCanal.has(canalId)) estadoCanal.set(canalId, {});
  return estadoCanal.get(canalId);
};

// Ligação entre a lógica e as telas (telas.js não calcula preço nem lê produtos)
/** Emoji de produto que o bot não alcança derrubaria o menu: nesse caso, vai sem emoji. */
const comEmojiValido = p =>
  (p.emoji_id && !emojiAcessivel(p.emoji_id) ? { ...p, emoji_id: null, emoji_raw: null } : p);

const telaMenuPara = (membro, marcar = false) => telas.telaMenu(
  produtos().filter(produtoDisponivel).map(comEmojiValido),
  { id: membro.id, nome: membro.displayName ?? membro.user?.username, booster: membro.roles.cache.has(CARGO_DESCONTO_ID) },
  marcar,
);

const telaProdutoPara = (produto, estado, membro, aviso = null) =>
  telas.telaProduto(produto, calcularPreco(produto, estado, membro), estado, imagemDoProduto(produto), aviso);

// ═══════════════════════════════════════════════════════════════════════════
// MERCADO PAGO
// ═══════════════════════════════════════════════════════════════════════════
const mp = axios.create({ baseURL: 'https://api.mercadopago.com', timeout: 15_000 });

async function mpRequest(method, url, data) {
  const res = await mp.request({
    method, url, data,
    headers: {
      Authorization:       `Bearer ${MP_TOKEN}`,
      'X-Idempotency-Key': `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    },
  });
  return res.data;
}

/** Data no horário de Brasília (-03:00), no formato que o Mercado Pago pede. */
const dataBrasilia = ms => new Date(ms - 3 * 3600_000).toISOString().replace('Z', '-03:00');

async function criarCobrancaPix(reg) {
  const res = await mpRequest('POST', '/v1/payments', {
    transaction_amount: reg.valorFinal,
    description:        reg.produto.nome,
    payment_method_id:  'pix',
    date_of_expiration: dataBrasilia(reg.expiraEm),
    external_reference: reg.canalId,
    payer:              { email: `${reg.userId}@discord.com` },
  });
  if (!res.id) throw new Error(JSON.stringify(res));
  const poi = res.point_of_interaction?.transaction_data || {};
  return { payment_id: String(res.id), pix_copia_cola: poi.qr_code, qr_code_b64: poi.qr_code_base64 };
}

const consultarPagamento = async id => (await mpRequest('GET', `/v1/payments/${id}`)).status || 'unknown';
const cancelarPagamentoMP = id => mpRequest('PUT', `/v1/payments/${id}`, { status: 'cancelled' });

// ═══════════════════════════════════════════════════════════════════════════
// PAGAMENTOS
// Cada Pix fica salvo em data/pagamentos.json, então um reinício do bot não
// perde vendas: a verificação continua e entregas já feitas não se repetem.
//
// status: pendente → aprovado → entregue | falhou
//         pendente → recusado | expirado | cancelado
// ═══════════════════════════════════════════════════════════════════════════
const STATUS_ABERTOS = new Set(['pendente', 'aprovado', 'falhou']);

/** Evita que o mesmo pagamento seja processado duas vezes ao mesmo tempo. */
const travas = new Set();
async function comTrava(chave, fn) {
  if (travas.has(chave)) return null;
  travas.add(chave);
  try { return await fn(); }
  finally { travas.delete(chave); }
}

const pagamentoAbertoDoCanal = canalId =>
  Object.values(pagamentos()).find(r => r.canalId === canalId && STATUS_ABERTOS.has(r.status));

/** Troca a tela do carrinho por um estado (ver telas.ESTADOS), no formato da mensagem. */
async function editarMensagemPagamento(reg, nomeEstado, ...args) {
  const canal = await buscarCanal(reg.canalId);
  const msg   = await canal?.messages.fetch(reg.mensagemId).catch(() => null);
  if (!msg) return;
  const tela = ehV2(msg) ? telas.estado(nomeEstado, ...args) : telas.estadoClassico(nomeEstado, ...args);
  await msg.edit(tela).catch(() => {});
}

/** Consulta o pagamento e age conforme o status. Retorna o status atual, ou null se já está sendo processado. */
function verificarPagamento(id) {
  return comTrava(id, async () => {
    const reg = pagamentos()[id];
    if (!reg) return null;
    if (reg.status !== 'pendente') return reg.status;

    let status;
    try { status = await consultarPagamento(id); }
    catch (e) { console.error(`[Vendas/Pix] Erro ao consultar ${id}:`, e.message); return 'pendente'; }

    if (status === 'approved') {
      await processarAprovado(reg);
    } else if (status === 'rejected' || status === 'cancelled') {
      await encerrarSemPagamento(reg, 'recusado');
    } else if (Date.now() >= reg.expiraEm) {
      // Cancela no Mercado Pago para o Pix não poder mais ser pago e confere
      // uma última vez, caso o pagamento tenha entrado no último segundo.
      await cancelarPagamentoMP(id).catch(() => {});
      const final = await consultarPagamento(id).catch(() => null);
      if (final === 'approved') await processarAprovado(reg);
      else await encerrarSemPagamento(reg, 'expirado');
    }
    return reg.status;
  });
}

async function encerrarSemPagamento(reg, status) {
  reg.status = status;
  salvarPagamentos();
  logStaff(status === 'expirado' ? Cores.aviso : Cores.erro,
    status === 'expirado' ? '⌛ Pix expirado sem pagamento' : '❌ Pagamento recusado', camposPagamento(reg));
  await editarMensagemPagamento(reg, status === 'expirado' ? 'expirado' : 'recusado');
  apagarCanalDepois(reg.canalId, TEMPO_FECHAR_CANAL_FALHA_SEG);
}

/** Pagamento aprovado: registra cupom e comissão (uma única vez) e entrega. */
async function processarAprovado(reg) {
  reg.status = 'aprovado';
  salvarPagamentos();
  await editarMensagemPagamento(reg, 'identificado');

  if (!reg.contabilizado) {
    logStaff(Cores.sucesso, reg.gratis ? '🎁 Resgate grátis (cupom 100%)' : '✅ Pagamento aprovado', camposPagamento(reg));
    if (reg.cupomCodigo) registrarUsoCupom(reg.cupomCodigo, reg.userId);
    const guild = bot.guilds.cache.get(reg.guildId);
    if (reg.staffId && guild && reg.valorFinal > 0) {
      await registrarComissao(guild, reg).catch(e => console.error('[Vendas/Comissão] Erro:', e.message));
    }
    reg.contabilizado = true;
    salvarPagamentos();
  }

  await tentarEntrega(reg);
}

/** Verifica todos os Pix pendentes. Roda a cada POLL_INTERVAL_SEG. */
let verificandoTodos = false;
async function verificarPendentes() {
  if (verificandoTodos) return;
  verificandoTodos = true;
  try {
    const pendentes = Object.values(pagamentos()).filter(r => r.status === 'pendente' && !r.gratis);
    for (const reg of pendentes) await verificarPagamento(reg.id);
  } catch (e) {
    console.error('[Vendas/Pix] Erro na verificação:', e.message);
  } finally {
    verificandoTodos = false;
  }
}

/** Ao ligar: limpa registros antigos e retoma entregas interrompidas. */
async function retomarPagamentos() {
  const todos  = pagamentos();
  const limite = Date.now() - 30 * 24 * 3600_000;
  for (const [id, reg] of Object.entries(todos)) {
    if (!STATUS_ABERTOS.has(reg.status) && reg.criadoEm < limite) delete todos[id];
  }
  salvarPagamentos();

  for (const reg of Object.values(todos)) {
    if (reg.status === 'aprovado') await processarAprovado(reg);
  }
  const pendentes = Object.values(todos).filter(r => r.status === 'pendente').length;
  if (pendentes) console.log(`[Vendas/Pix] Retomando ${pendentes} Pix pendente(s).`);
}

// ═══════════════════════════════════════════════════════════════════════════
// ENTREGA
// ═══════════════════════════════════════════════════════════════════════════
function tentarEntrega(reg) {
  return comTrava(`entrega:${reg.id}`, async () => {
    if (reg.status === 'entregue') return;

    const guild   = bot.guilds.cache.get(reg.guildId);
    const usuario = await bot.users.fetch(reg.userId).catch(() => null);
    // O número do pedido vai no comprovante, então é definido antes de entregar.
    // Numa nova tentativa ele é mantido (??=).
    reg.numeroEntrega ??= proximaEntrega();
    salvarPagamentos();
    const motivo  = guild && usuario
      ? await entregarProduto(guild, usuario, reg)
      : 'Servidor ou cliente não encontrado.';

    if (motivo) {
      reg.status = 'falhou';
      reg.motivoFalha = motivo;
      salvarPagamentos();
      console.warn(`[Vendas/Entrega] Falha no pagamento ${reg.id}: ${motivo}`);
      logStaff(Cores.erro, '⚠️ Entrega falhou (pagamento já recebido)', camposPagamento(reg),
        `**Motivo:** ${motivo}\nO cliente pode clicar em **Tentar novamente** no carrinho, ou use \`/darp\`.`);
      await avisarFalhaEntrega(reg, motivo);
      return;
    }

    reg.status = 'entregue';
    delete reg.motivoFalha;
    salvarPagamentos();
    logStaff(Cores.sucesso, `📦 Produto entregue (venda nº ${reg.numeroEntrega})`, camposPagamento(reg));
    await concluirEntrega(guild, usuario, reg);
  });
}

/** Entrega o produto. Retorna null se deu certo, ou o motivo da falha. */
async function entregarProduto(guild, usuario, reg) {
  const membro = await buscarMembro(guild, usuario.id);
  if (!membro) return 'O cliente não está mais no servidor.';

  // A DM só fala do cargo de Cliente se ele foi mesmo dado
  const cargoCliente = await buscarCargo(guild, CARGO_CLIENTE_ID);
  let ganhouCliente = false;
  if (cargoCliente && !membro.roles.cache.has(cargoCliente.id)) {
    ganhouCliente = await membro.roles.add(cargoCliente).then(() => true)
      .catch(e => { console.error('[Vendas] Erro ao dar cargo de cliente:', e.message); return false; });
  }

  const produto = buscarProduto(reg.produto.id);
  if (!produto) return 'O produto foi removido da loja depois da compra.';
  reg.entregueEm ??= Date.now();

  if (produto.tipo === 'cargo') {
    const cargo = await buscarCargo(guild, produto.conteudo);
    if (!cargo) return 'O cargo deste produto não existe mais.';
    try { await membro.roles.add(cargo); }
    catch (e) { return `Não consegui dar o cargo **${cargo.name}** (${e.message}).`; }
    // o cargo já foi entregue; a DM é só o comprovante
    await usuario.send(telas.comprovante(reg, produto, { cargo: cargo.name, cargoCliente: ganhouCliente })).catch(() => {});
    return null;
  }

  let anexo;
  try { anexo = await montarAttachment(produto); }
  catch (e) { return `Erro ao carregar o arquivo do produto (${e.message}).`; }
  if (!anexo) return 'O arquivo deste produto não foi encontrado no servidor.';

  try {
    await usuario.send(telas.comprovante(reg, produto, { anexo, cargoCliente: ganhouCliente }));
  } catch (e) {
    if (e.code === 50007) {
      return 'Não consegui te mandar mensagem privada. Ative **Mensagens diretas** nas configurações de privacidade do servidor e clique em **Tentar novamente**.';
    }
    return `Erro ao enviar o arquivo por DM (${e.message}).`;
  }
  return null;
}

async function concluirEntrega(guild, usuario, reg) {
  await enviarLogEntrega(reg.numeroEntrega, reg.produto, usuario);

  const canal = await buscarCanal(reg.canalId);
  if (canal) {
    await canal.send(telas.estado('confirmado', reg.produto.nome)).catch(() => {});
    apagarCanalDepois(reg.canalId, TEMPO_FECHAR_CANAL_SEG);
  }

  enviarAvaliacaoDM(usuario, reg.produto, guild.id, reg.numeroEntrega).catch(() => {});
}

/** Deixa o canal aberto, libera o cliente para escrever e chama o suporte. */
async function avisarFalhaEntrega(reg, motivo) {
  const canal = await buscarCanal(reg.canalId);
  if (!canal) return;
  await canal.permissionOverwrites.edit(reg.userId, { SendMessages: true }, { type: OverwriteType.Member }).catch(() => {});

  await canal.send(telas.falhaEntrega(reg, motivo)).catch(() => {});
}

/** Anúncio público da venda (LOG_ENTREGAS_ID). Marca só o cargo de notificação, nunca o cliente. */
async function enviarLogEntrega(numero, produto, usuario) {
  try {
    const canal = await buscarCanal(LOG_ENTREGAS_ID);
    await canal.send(telas.anuncioVenda(numero, produto, usuario));
  } catch (e) { console.error('[Vendas/Log] Erro ao enviar log:', e.message); }
}

// ═══════════════════════════════════════════════════════════════════════════
// AVALIAÇÃO
// ═══════════════════════════════════════════════════════════════════════════
async function enviarAvaliacaoDM(usuario, produto, guildId, numero) {
  await usuario.send(telas.avaliacaoPedido(produto, guildId, numero));
}

async function postarAvaliacao(guildId, usuario, produto, estrelas, comentario = null, numero = null) {
  try {
    const canal = await buscarCanal(AVALIACOES_ID);
    if (!canal || (guildId && canal.guildId !== guildId)) return;
    await canal.send(telas.avaliacaoPost(usuario, produto, estrelas, comentario, numero));
  } catch (e) { console.error('[Vendas/Avaliação] Erro:', e.message); }
}

/**
 * Avaliação na DM, numa mensagem só:
 *   e   (nota)               → mostra "Comentar" / "Enviar sem comentário"
 *   sim (Comentar)           → abre o formulário
 *   nao (sem comentário) e m (formulário enviado) → posta e mostra "Avaliação enviada"
 * DMs antigas (embed) seguem o mesmo caminho, trocando só os botões.
 */
async function handleAvaliacao(interaction) {
  const [, acao, est, prodId, guildId, numero] = interaction.customId.split('_');
  const estrelas = parseInt(est, 10);
  const produto  = buscarProduto(parseInt(prodId, 10));
  const novo     = ehV2(interaction.message);

  if (acao === 'e') {
    return interaction.update(novo
      ? telas.avaliacaoEscolha(produto, estrelas, prodId, guildId, numero)
      : { components: [telas.avaliacaoBotoesEscolha(estrelas, prodId, guildId, numero)] });
  }

  if (acao === 'sim') return interaction.showModal(telas.modalAvaliacao(estrelas, prodId, guildId, numero));

  // acao === 'nao' ou 'm'
  const comentario = acao === 'm' ? interaction.fields.getTextInputValue('valor') : null;
  await interaction.update(novo ? telas.avaliacaoEnviada(estrelas, comentario) : telas.avaliacaoEnviadaClassica());
  await postarAvaliacao(guildId, interaction.user, produto, estrelas, comentario, numero);
}

// ═══════════════════════════════════════════════════════════════════════════
// FLUXO DE COMPRA
// ═══════════════════════════════════════════════════════════════════════════
async function abrirCanalVenda(interaction) {
  await interaction.deferReply({ flags: EFEMERO });
  const { guild, member, user } = interaction;

  const categoria = await buscarCanal(CATEGORIA_VENDAS_ID);
  if (!categoria || categoria.type !== ChannelType.GuildCategory) {
    logStaff(Cores.erro, '🛑 Carrinho não abriu: categoria não encontrada',
      { Cliente: `<@${user.id}>` }, `Confira \`CATEGORIA_VENDAS_ID\` (${CATEGORIA_VENDAS_ID}) no constants.js.`);
    return editarAviso(interaction, TX.avisos.carrinhoIndisponivel);
  }

  const existente = categoria.children.cache.find(c => c.topic?.endsWith(`• ${user.id}`));
  if (existente) return editarAviso(interaction, TX.avisos.jaAberto(existente));

  const num   = String(proximoCarrinho()).padStart(3, '0');
  const canal = await guild.channels.create({
    name:   TX.carrinho.nomeCanal(user.username).slice(0, 100),
    type:   ChannelType.GuildText,
    parent: categoria.id,
    topic:  TX.carrinho.topico(user.username, user.id),
    permissionOverwrites: [
      // O tipo vai explícito: com o cache de membros enxuto, o discord.js não
      // consegue deduzir sozinho se o ID é de membro ou de cargo.
      { id: guild.roles.everyone.id, type: OverwriteType.Role, deny: ['ViewChannel'] },
      { id: user.id,     type: OverwriteType.Member, allow: ['ViewChannel', 'ReadMessageHistory'], deny: ['SendMessages'] },
      { id: bot.user.id, type: OverwriteType.Member, allow: ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'ManageChannels'] },
    ],
  });

  await canal.send(telaMenuPara(member, true));
  atividade.set(canal.id, { ultima: Date.now() });
  await interaction.editReply(telas.carrinhoCriado(canal));
  logStaff(Cores.padrao, '🛒 Carrinho aberto', { Cliente: `<@${user.id}>`, Carrinho: `${canal}`, Número: `#${num}` });
}

async function handleSelecionarProduto(interaction) {
  const produto = buscarProduto(parseInt(interaction.values[0].replace('produto_', ''), 10));
  if (!produto || !produtoDisponivel(produto)) return avisar(interaction, TX.avisos.produtoIndisponivel);

  const estado = { produtoId: produto.id };
  estadoCanal.set(interaction.channelId, estado);
  await interaction.update(telaProdutoPara(produto, estado, interaction.member));
}

/** Produto do passo atual: do estado do canal ou, após um reinício, do ID no botão. */
function produtoDoPasso(interaction, idNoBotao) {
  const estado = estadoDe(interaction.channelId);
  if (idNoBotao) estado.produtoId = idNoBotao;
  return buscarProduto(estado.produtoId);
}

async function handleModalCodigo(interaction) {
  const codigo  = interaction.fields.getTextInputValue('valor').toUpperCase().trim();
  const estado  = estadoDe(interaction.channelId);
  const produto = buscarProduto(estado.produtoId);
  if (!produto) return avisar(interaction, TX.avisos.produtoPerdido);

  const res = validarCodigoComissao(codigo);
  if (res.motivo) return avisar(interaction, res.motivo);
  if (res.staffId === interaction.user.id) return avisar(interaction, TX.avisos.codigoProprio);

  Object.assign(estado, { codigoComissao: codigo, staffId: res.staffId, descontoComissao: res.desconto });
  await interaction.update(telaProdutoPara(produto, estado, interaction.member, TX.comissao.aplicado(codigo, res.desconto)));
}

async function handleModalCupom(interaction) {
  const codigo  = interaction.fields.getTextInputValue('valor').toUpperCase().trim();
  const estado  = estadoDe(interaction.channelId);
  const produto = buscarProduto(estado.produtoId);
  if (!produto) return avisar(interaction, TX.avisos.produtoPerdido);

  const res = validarCupom(codigo, interaction.user.id, produto.valor);
  if (res.motivo) return avisar(interaction, res.motivo);

  Object.assign(estado, { cupomCodigo: codigo, descontoCupom: res.desconto });
  await interaction.update(telaProdutoPara(produto, estado, interaction.member, TX.cupom.aplicado(codigo, res.desconto)));
}

async function handlePagar(interaction, produtoId) {
  const produto = produtoDoPasso(interaction, produtoId);
  if (!produto) return avisar(interaction, TX.avisos.produtoPerdido);
  if (pagamentoAbertoDoCanal(interaction.channelId)) return avisar(interaction, TX.avisos.pixEmAndamento);

  const motivo = await motivoNaoEntregavel(produto, interaction.guild);
  if (motivo) {
    // O cliente não vê o motivo técnico; a staff vê no log
    logStaff(Cores.aviso, '⚠️ Venda bloqueada: produto não pode ser entregue',
      { Cliente: `<@${interaction.user.id}>`, Produto: `${produto.nome} (ID ${produto.id})`, Motivo: motivo });
    return avisar(interaction, TX.avisos.produtoIndisponivel);
  }

  const estado = estadoDe(interaction.channelId);
  if (estado.cupomCodigo) {
    const cupom = validarCupom(estado.cupomCodigo, interaction.user.id, produto.valor);
    if (cupom.motivo) {
      delete estado.cupomCodigo;
      delete estado.descontoCupom;
      return interaction.update(telaProdutoPara(produto, estado, interaction.member, TX.produto.cupomRemovido(cupom.motivo[1])));
    }
  }

  const preco = calcularPreco(produto, estado, interaction.member);
  const reg = {
    id:            null,
    userId:        interaction.user.id,
    guildId:       interaction.guildId,
    canalId:       interaction.channelId,
    mensagemId:    interaction.message.id,
    produto:       { id: produto.id, nome: produto.nome, tipo: produto.tipo },
    valorOriginal: produto.valor,
    valorFinal:    preco.valorFinal,
    descontoTotal: preco.total,
    cupomCodigo:   estado.cupomCodigo ?? null,
    staffId:       estado.staffId ?? null,
    codigoComissao: estado.codigoComissao ?? null,
    gratis:        preco.gratis,
    criadoEm:      Date.now(),
    expiraEm:      Date.now() + PIX_EXPIRACAO_SEG * 1000,
    status:        'pendente',
    contabilizado: false,
  };

  // Cupom de 100%: entrega direto, sem Pix.
  if (preco.gratis) {
    reg.id = `gratis_${reg.criadoEm}_${reg.userId}`;
    pagamentos()[reg.id] = reg;
    salvarPagamentos();
    await interaction.update(telas.estado('resgatando'));
    await processarAprovado(reg);
    return;
  }

  await interaction.update(telas.estado('gerandoPix'));

  let cobranca;
  try {
    cobranca = await criarCobrancaPix(reg);
  } catch (e) {
    const detalhe = e.response?.data ? JSON.stringify(e.response.data) : e.message;
    console.error('[Vendas/Pix] Erro ao criar cobrança:', detalhe);
    logStaff(Cores.erro, '🛑 Erro ao gerar Pix', { Cliente: `<@${reg.userId}>`, Produto: reg.produto.nome, Valor: reais(reg.valorFinal) },
      `O Mercado Pago recusou a cobrança. Confira o \`MP_TOKEN\` e a chave Pix da conta.\n\`\`\`${detalhe.slice(0, 900)}\`\`\``);
    return interaction.editReply(telaProdutoPara(produto, estado, interaction.member, TX.produto.erroPix));
  }

  reg.id = cobranca.payment_id;
  reg.pixCopiaCola = cobranca.pix_copia_cola; // para o botão "Copiar código"
  pagamentos()[reg.id] = reg;
  salvarPagamentos();
  await interaction.editReply(telas.telaPix(reg, cobranca));
  logStaff(Cores.padrao, '💠 Pix gerado', camposPagamento(reg));
}

async function handleVerificar(interaction) {
  const id = interaction.customId.slice(ID.VERIFICAR.length).split('_').pop();
  await interaction.deferReply({ flags: EFEMERO });

  const reg = pagamentos()[id];
  if (!reg) return editarAviso(interaction, TX.avisos.pagamentoNaoEncontrado);

  const status = await verificarPagamento(id);
  await interaction.editReply(telas.avisoVerificar(status, { edicao: true }));
}

/** Manda só o código Pix, em privado, para copiar fácil no celular. */
async function handleCopiar(interaction) {
  const reg = pagamentos()[interaction.customId.slice(ID.COPIAR.length)];
  if (!reg?.pixCopiaCola) return avisar(interaction, TX.avisos.semCodigoPix);
  await responder(interaction, reg.pixCopiaCola); // só o código, para copiar fácil
}

async function handleReentregar(interaction) {
  const reg = pagamentos()[interaction.customId.slice(ID.REENTREGAR.length)];
  if (!reg) return avisar(interaction, TX.avisos.pagamentoNaoEncontrado);
  if (interaction.user.id !== reg.userId && !ehDono(interaction.user.id)) {
    return avisar(interaction, TX.avisos.soComprador);
  }
  if (reg.status === 'entregue') return avisar(interaction, TX.avisos.jaEntregue);
  if (reg.status !== 'falhou')   return avisar(interaction, TX.avisos.naoAguardaEntrega);

  await interaction.deferUpdate();
  // Tira o botão. No formato novo, a tela inteira são componentes: redesenha sem o botão.
  const semBotao = ehV2(interaction.message) ? telas.falhaEntrega(reg, reg.motivoFalha, false) : { components: [] };
  await interaction.message.edit(semBotao).catch(() => {});
  await tentarEntrega(reg);
}

async function handleCancelar(interaction) {
  const reg = pagamentoAbertoDoCanal(interaction.channelId);

  if (reg && reg.status !== 'pendente') {
    return avisar(interaction, TX.avisos.naoCancelaAprovado);
  }

  // A própria mensagem do carrinho vira o aviso de cancelamento (sem botões)
  await interaction.deferUpdate();

  if (reg) {
    const resultado = await comTrava(reg.id, async () => {
      if (reg.status !== 'pendente') return reg.status;
      if (!reg.gratis) {
        await cancelarPagamentoMP(reg.id).catch(() => {});
        const status = await consultarPagamento(reg.id).catch(() => null);
        if (status === 'approved') { await processarAprovado(reg); return 'aprovado'; }
      }
      reg.status = 'cancelado';
      salvarPagamentos();
      return 'cancelado';
    });

    if (resultado === null) return avisar(interaction, TX.avisos.cancelarOcupado);
    if (resultado !== 'cancelado') return avisar(interaction, TX.avisos.pagoAntesDeCancelar);
    logStaff(Cores.aviso, '🚫 Compra cancelada pelo cliente (Pix cancelado)', camposPagamento(reg));
  } else {
    logStaff(Cores.aviso, '🚫 Carrinho cancelado', { Por: `<@${interaction.user.id}>`, Carrinho: `#${interaction.channel?.name ?? interaction.channelId}` });
  }

  await interaction.editReply(ehV2(interaction.message) ? telas.estado('cancelado') : telas.estadoClassico('cancelado'));
  apagarCanalDepois(interaction.channelId, TEMPO_FECHAR_CANAL_SEG);
}

// ═══════════════════════════════════════════════════════════════════════════
// INATIVIDADE DO CARRINHO
// Carrinho sem cliques por TEMPO_INATIVIDADE_CARRINHO_MIN é fechado; o cliente
// é avisado AVISO_INATIVIDADE_MIN antes. Carrinhos com Pix aguardando, pago ou
// com entrega que falhou nunca fecham por aqui (eles têm o próprio fluxo).
// A contagem fica na memória: após um reinício, recomeça do zero.
// ═══════════════════════════════════════════════════════════════════════════
const atividade = new Map(); // canalId → { ultima, avisoId }
const minutos   = ms => ms / 60_000;

function marcarAtividade(canal) {
  const anterior = atividade.get(canal.id);
  atividade.set(canal.id, { ultima: Date.now() });
  if (anterior?.avisoId) canal.messages.delete(anterior.avisoId).catch(() => {});
}

async function varrerCarrinhos() {
  const categoria = await buscarCanal(CATEGORIA_VENDAS_ID);
  if (!categoria || categoria.type !== ChannelType.GuildCategory) return;
  const agora = Date.now();

  for (const canal of categoria.children.cache.values()) {
    const userId = canal.topic?.match(/• (\d+)$/)?.[1];
    if (!userId || pagamentoAbertoDoCanal(canal.id)) continue;

    const a = atividade.get(canal.id);
    if (!a) { atividade.set(canal.id, { ultima: agora }); continue; }
    const parado = minutos(agora - a.ultima);

    if (parado >= TEMPO_INATIVIDADE_CARRINHO_MIN) {
      atividade.delete(canal.id);
      const apagou = await canal.delete('Carrinho inativo').then(() => true, () => false);
      if (apagou) logStaff(Cores.aviso, '⌛ Carrinho fechado por inatividade',
        { Cliente: `<@${userId}>`, Carrinho: `#${canal.name}`, Parado: `${TEMPO_INATIVIDADE_CARRINHO_MIN} min` });
    } else if (!a.avisoId && parado >= TEMPO_INATIVIDADE_CARRINHO_MIN - AVISO_INATIVIDADE_MIN) {
      const msg = await canal.send(telas.avisoInatividade(userId, AVISO_INATIVIDADE_MIN)).catch(() => null);
      a.avisoId = msg?.id ?? 'falhou'; // não tenta avisar de novo
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// ROTEAMENTO DAS INTERAÇÕES
// ═══════════════════════════════════════════════════════════════════════════
const idNumerico = (interaction, prefixo) => parseInt(interaction.customId.slice(prefixo.length), 10) || null;

/**
 * Passos do carrinho só funcionam em carrinhos no formato novo: uma mensagem
 * antiga (embed) não pode virar cartão. Carrinhos abertos antes da
 * atualização só conseguem cancelar (e os Pix já gerados seguem normais).
 */
const soCarrinhoNovo = handler => interaction =>
  ehV2(interaction.message) ? handler(interaction) : avisar(interaction, TX.avisos.versaoAntiga);

const ROTAS = [
  [i => i.isButton() && i.customId === ID.ABRIR,                 abrirCanalVenda],
  [i => i.isButton() && i.customId === ID.CANCELAR,              handleCancelar],
  [i => i.isStringSelectMenu() && i.customId === ID.SELECIONAR,  soCarrinhoNovo(handleSelecionarProduto)],
  [i => i.isButton() && i.customId.startsWith(ID.INSERIR_CODIGO), soCarrinhoNovo(i => {
    produtoDoPasso(i, idNumerico(i, ID.INSERIR_CODIGO));
    return i.showModal(telas.modalCodigo());
  })],
  [i => i.isButton() && i.customId.startsWith(ID.PULAR_CODIGO),  i => avisar(i, TX.avisos.versaoAntiga)], // só existe em carrinhos antigos
  [i => i.isModalSubmit() && i.customId === ID.MODAL_CODIGO,     soCarrinhoNovo(handleModalCodigo)],
  [i => i.isButton() && i.customId === ID.CUPOM,                 soCarrinhoNovo(i => i.showModal(telas.modalCupom()))],
  [i => i.isModalSubmit() && i.customId === ID.MODAL_CUPOM,      soCarrinhoNovo(handleModalCupom)],
  [i => i.isButton() && i.customId.startsWith(ID.PAGAR),         soCarrinhoNovo(i => handlePagar(i, idNumerico(i, ID.PAGAR)))],
  [i => i.isButton() && i.customId.startsWith(ID.VERIFICAR),     handleVerificar],
  [i => i.isButton() && i.customId.startsWith(ID.COPIAR),        handleCopiar],
  [i => i.isButton() && i.customId.startsWith(ID.REENTREGAR),    handleReentregar],
  [i => i.isButton() && i.customId.startsWith(ID.AVALIACAO),     handleAvaliacao],
  [i => i.isModalSubmit() && i.customId.startsWith(ID.AVALIACAO), handleAvaliacao],
];

async function rotearInteracao(interaction) {
  if (!interaction.isButton() && !interaction.isStringSelectMenu() && !interaction.isModalSubmit()) return;
  const rota = ROTAS.find(([combina]) => combina(interaction));
  if (!rota) return;
  if (interaction.channel?.parentId === CATEGORIA_VENDAS_ID) marcarAtividade(interaction.channel);
  try {
    await rota[1](interaction);
  } catch (e) {
    console.error(`[Vendas/Interação] Erro em "${interaction.customId}":`, e);
    logStaff(Cores.erro, '🛑 Erro inesperado numa interação',
      { Usuário: `<@${interaction.user?.id}>`, Botão: `${interaction.customId}`, Canal: interaction.channelId && `<#${interaction.channelId}>` },
      `\`\`\`${String(e?.message ?? e).slice(0, 900)}\`\`\``);
    await avisar(interaction, TX.avisos.erroInesperado).catch(() => {});
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// COMANDOS
// ═══════════════════════════════════════════════════════════════════════════
/** Monta um comando só para servidores. Com dono: true, exige estar em OWNER_IDS. */
function comando(builder, execute, { dono = true } = {}) {
  builder.setContexts(InteractionContextType.Guild);
  if (dono) builder.setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
  return {
    data: builder,
    execute(interaction) {
      if (dono && !ehDono(interaction.user.id)) return responder(interaction, 'Apenas o dono pode usar este comando.');
      return execute(interaction);
    },
  };
}

const MAX_DESCRICAO = 300;
const ehImagem = anexo => /^image\/(png|jpe?g|gif|webp)$/.test(anexo.contentType ?? '');

function parseEmoji(emoji) {
  const m = emoji?.match(/<a?:(\w+):(\d+)>/);
  return { emoji_raw: emoji || null, emoji_nome: m?.[1] ?? null, emoji_id: m?.[2] ?? null };
}

/** Baixa o arquivo, vincula ao produto e apaga o arquivo anterior se ficou sem uso. */
async function vincularArquivo(produto, url, nomeOriginal) {
  const antigo = produto.conteudo;
  produto.conteudo = await baixarArquivo(url, nomeArquivoSeguro(`produto_${produto.id}_${nomeOriginal}`));
  produto.pendente = false;
  if (antigo && path.basename(antigo) !== produto.conteudo) removerArquivoSeOrfao(antigo, produto.id);
}

/** Espera o admin mandar um anexo ou mencionar um cargo no canal. */
async function aguardarMensagem(interaction, filtro) {
  const col = await interaction.channel.awaitMessages({
    filter: m => m.author.id === interaction.user.id && filtro(m),
    max: 1, time: TEMPO_RESPOSTA_SEG * 1000,
  });
  return col.first() ?? null;
}

function embedComissoes(titulo, lista, mostrarComprador) {
  const total  = lista.reduce((acc, c) => acc + c.valor, 0);
  const linhas = lista.slice(-10).reverse().map(c => {
    const data = new Date(c.data).toLocaleDateString('pt-BR');
    return `**${reais(c.valor)}** — ${c.produto}${mostrarComprador ? ` | Comprador: <@${c.comprador}>` : ''} | ${data}`;
  });
  return embed(Cores.sucesso, titulo, linhas.join('\n'))
    .addFields({ name: 'Total acumulado', value: reais(total) })
    .setFooter({ text: 'Mostrando as últimas 10 comissões' });
}

const VALOR_INVALIDO = 'Valor inválido. Use o formato **49,99** (ou 49.99).';

const COMANDOS = [
  comando(new SlashCommandBuilder()
    .setName('setup_vendas')
    .setDescription('Cria o painel de vendas no canal atual (Admin)'),
  async interaction => {
    await interaction.channel.send(telas.telaPainel(interaction.guildId));
    await responder(interaction, TX.painel.criado);
  }),

  comando(new SlashCommandBuilder()
    .setName('addproduto')
    .setDescription('Adiciona um produto à loja (Admin)')
    .addStringOption(o => o.setName('nome').setDescription('Nome do produto').setRequired(true).setMaxLength(100))
    .addStringOption(o => o.setName('valor').setDescription('Valor em R$ (ex.: 49,99)').setRequired(true).setMaxLength(20))
    .addStringOption(o => o.setName('tipo').setDescription('Tipo de entrega').setRequired(true)
      .addChoices({ name: 'Arquivo (anexo)', value: 'anexo' }, { name: 'Cargo', value: 'cargo' }))
    .addAttachmentOption(o => o.setName('arquivo').setDescription('Arquivo do produto (tipo Arquivo)'))
    .addRoleOption(o => o.setName('cargo').setDescription('Cargo entregue (tipo Cargo)'))
    .addStringOption(o => o.setName('emoji').setDescription('Emoji do produto'))
    .addStringOption(o => o.setName('descricao').setDescription('Descrição curta, mostrada na tela do produto').setMaxLength(MAX_DESCRICAO))
    .addAttachmentOption(o => o.setName('imagem').setDescription('Imagem do produto (PNG/JPG), mostrada ao lado do nome')),
  async interaction => {
    const nome    = interaction.options.getString('nome');
    const tipo    = interaction.options.getString('tipo');
    const arquivo = interaction.options.getAttachment('arquivo');
    const cargo   = interaction.options.getRole('cargo');
    const imagem  = interaction.options.getAttachment('imagem');
    const valor   = lerReais(interaction.options.getString('valor'));
    if (!valor) return responder(interaction, VALOR_INVALIDO);
    if (imagem && !ehImagem(imagem)) return responder(interaction, 'A opção **imagem** precisa ser um PNG, JPG, GIF ou WEBP.');

    const produto = {
      id: proximoIdProduto(), nome, valor, tipo,
      conteudo: null, pendente: true, ...parseEmoji(interaction.options.getString('emoji')),
      descricao: interaction.options.getString('descricao') ?? null, imagem: null,
    };
    produtos().push(produto);
    gravar('produtos', produtos());
    if (imagem) {
      // Em paralelo: o Discord exige a primeira resposta em até 3 segundos
      vincularImagem(produto, imagem.url, imagem.name)
        .then(() => gravar('produtos', produtos()))
        .catch(e => console.error('[addproduto] Erro ao salvar imagem:', e.message));
    }
    logAdmin(interaction, 'Produto criado', { ID: produto.id, Nome: nome, Valor: reais(produto.valor), Tipo: tipoLabel(tipo) });

    const criado =`Produto **${nome}** criado (ID: \`${produto.id}\`)!`;
    const editar = `Use \`/editarproduto id:${produto.id}\` para configurar depois. Até lá ele não aparece na loja.`;

    if (tipo === 'anexo') {
      if (arquivo) {
        await interaction.deferReply({ flags: EFEMERO });
        await vincularArquivo(produto, arquivo.url, arquivo.name);
        gravar('produtos', produtos());
        return interaction.editReply(`${criado}\nArquivo **${arquivo.name}** salvo e vinculado.`);
      }
      await interaction.reply(`${criado}\nAgora **envie o arquivo** neste canal — você tem ${TEMPO_RESPOSTA_SEG} segundos.`);
      const msg = await aguardarMensagem(interaction, m => m.attachments.size > 0);
      if (!msg) return interaction.followUp(`Tempo esgotado. ${editar}`);
      const anexo = msg.attachments.first();
      try {
        await vincularArquivo(produto, anexo.url, anexo.name);
        gravar('produtos', produtos());
        await msg.reply(`Arquivo **${anexo.name}** salvo e vinculado ao produto **${nome}**!`);
      } catch (e) {
        console.error('[addproduto] Erro ao salvar arquivo:', e.message);
        await interaction.followUp(`Erro ao salvar o arquivo. ${editar}`);
      }
      return;
    }

    // tipo === 'cargo'
    if (cargo) {
      Object.assign(produto, { conteudo: cargo.id, pendente: false });
      gravar('produtos', produtos());
      const aviso = cargo.editable ? '' : '\n⚠️ Meu cargo está abaixo deste cargo: não vou conseguir entregá-lo até você subir meu cargo.';
      return responder(interaction, `${criado}\nCargo **${cargo.name}** vinculado.${aviso}`);
    }
    await interaction.reply(`${criado}\nAgora **mencione o cargo** neste canal — você tem ${TEMPO_RESPOSTA_SEG} segundos.\nExemplo: @Cliente`);
    const msg = await aguardarMensagem(interaction, m => m.mentions.roles.size > 0);
    if (!msg) return interaction.followUp(`Tempo esgotado. ${editar}`);
    const mencionado = msg.mentions.roles.first();
    Object.assign(produto, { conteudo: mencionado.id, pendente: false });
    gravar('produtos', produtos());
    await msg.reply(`Cargo **${mencionado.name}** vinculado ao produto **${nome}**!`);
  }),

  comando(new SlashCommandBuilder()
    .setName('editarproduto')
    .setDescription('Edita um produto existente (Admin)')
    .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
    .addStringOption(o => o.setName('nome').setDescription('Novo nome').setMaxLength(100))
    .addStringOption(o => o.setName('valor').setDescription('Novo valor em R$ (ex.: 49,99)').setMaxLength(20))
    .addAttachmentOption(o => o.setName('arquivo').setDescription('Novo arquivo (tipo Arquivo)'))
    .addRoleOption(o => o.setName('cargo').setDescription('Novo cargo (tipo Cargo)'))
    .addStringOption(o => o.setName('conteudo').setDescription('URL do arquivo ou ID do cargo'))
    .addStringOption(o => o.setName('emoji').setDescription('Novo emoji'))
    .addStringOption(o => o.setName('descricao').setDescription('Nova descrição curta ("-" para apagar)').setMaxLength(MAX_DESCRICAO))
    .addAttachmentOption(o => o.setName('imagem').setDescription('Nova imagem do produto (PNG/JPG)'))
    .addBooleanOption(o => o.setName('remover_imagem').setDescription('Remove a imagem do produto')),
  async interaction => {
    const id      = interaction.options.getInteger('id');
    const produto = buscarProduto(id);
    if (!produto) return responder(interaction, `ID \`${id}\` não encontrado.`);

    const nome      = interaction.options.getString('nome');
    const textoValor = interaction.options.getString('valor');
    const valor     = textoValor === null ? null : lerReais(textoValor);
    if (textoValor !== null && !valor) return responder(interaction, VALOR_INVALIDO);
    const arquivo   = interaction.options.getAttachment('arquivo');
    const cargo     = interaction.options.getRole('cargo');
    const conteudo  = interaction.options.getString('conteudo');
    const emoji     = interaction.options.getString('emoji');
    const descricao = interaction.options.getString('descricao');
    const imagem    = interaction.options.getAttachment('imagem');
    const semImagem = interaction.options.getBoolean('remover_imagem');
    if (imagem && !ehImagem(imagem)) return responder(interaction, 'A opção **imagem** precisa ser um PNG, JPG, GIF ou WEBP.');
    await interaction.deferReply({ flags: EFEMERO });

    if (nome)  produto.nome  = nome;
    if (valor) produto.valor = valor;
    if (emoji !== null) Object.assign(produto, parseEmoji(emoji));
    if (descricao !== null) produto.descricao = descricao.trim() === '-' ? null : descricao.trim();
    if (semImagem) removerImagem(produto);

    try {
      if (imagem) await vincularImagem(produto, imagem.url, imagem.name);
      if (arquivo) {
        await vincularArquivo(produto, arquivo.url, arquivo.name);
      } else if (cargo) {
        Object.assign(produto, { conteudo: cargo.id, pendente: false });
      } else if (conteudo?.startsWith('http')) {
        await vincularArquivo(produto, conteudo, nomeDaUrl(conteudo));
      } else if (conteudo) {
        Object.assign(produto, { conteudo, pendente: false });
      }
    } catch (e) {
      console.error('[editarproduto] Erro ao baixar arquivo:', e.message);
      gravar('produtos', produtos());
      return interaction.editReply(`Os outros campos foram salvos, mas houve erro ao baixar o arquivo: ${e.message}`);
    }

    gravar('produtos', produtos());
    const mudancas = [
      nome && `nome → ${nome}`,
      valor && `valor → ${reais(valor)}`,
      arquivo && `arquivo → ${arquivo.name}`,
      cargo && `cargo → ${cargo.name}`,
      conteudo && `conteúdo → ${conteudo.slice(0, 100)}`,
      emoji !== null && `emoji → ${emoji || '(nenhum)'}`,
      descricao !== null && `descrição → ${produto.descricao ? produto.descricao.slice(0, 100) : '(apagada)'}`,
      imagem && `imagem → ${imagem.name}`,
      semImagem && 'imagem removida',
    ].filter(Boolean);
    logAdmin(interaction, 'Produto editado', { Produto: `${produto.nome} (ID ${id})`, Mudanças: mudancas.join('\n') || '(nenhuma)' });
    const aviso = produtoDisponivel(produto) ? '' : '\n⚠️ Este produto continua sem arquivo/cargo válido e não aparece na loja.';
    await interaction.editReply(`Produto \`${id}\` atualizado!${aviso}`);
  }),

  comando(new SlashCommandBuilder()
    .setName('deletarproduto')
    .setDescription('Remove um produto da loja (Admin)')
    .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true)),
  async interaction => {
    const id    = interaction.options.getInteger('id');
    const lista = produtos();
    const idx   = lista.findIndex(p => p.id === id);
    if (idx === -1) return responder(interaction, `ID \`${id}\` não encontrado.`);
    const [removido] = lista.splice(idx, 1);
    gravar('produtos', lista);
    if (removido.tipo === 'anexo') removerArquivoSeOrfao(removido.conteudo, removido.id);
    removerImagem(removido);
    logAdmin(interaction, 'Produto removido', { Produto: `${removido.nome} (ID ${removido.id})`, Valor: reais(removido.valor) });
    await responder(interaction, `Produto **${removido.nome}** removido.`);
  }),

  comando(new SlashCommandBuilder()
    .setName('listarprodutos')
    .setDescription('Lista todos os produtos cadastrados (Admin)'),
  async interaction => {
    const lista = produtos();
    if (!lista.length) return responder(interaction, 'Nenhum produto cadastrado.');
    const linhas = lista.map(p => {
      const emoji  = p.emoji_raw ? `${p.emoji_raw} ` : '';
      const status = !produtoDisponivel(p) ? ' ⚠️ *indisponível*'
        : resolverArquivoLocal(p.conteudo) ? ' 💾'
        : p.conteudo?.startsWith('http') ? ' 🔗' : '';
      return `**[${p.id}]** ${emoji}${p.nome} — ${reais(p.valor)} | ${tipoLabel(p.tipo)}${status}`;
    });
    await interaction.reply({
      embeds: [embed(Cores.aviso, 'Produtos cadastrados', linhas.join('\n'))
        .setFooter({ text: '💾 arquivo local  🔗 URL (legado)  ⚠️ sem arquivo/cargo, fora da loja' })],
      flags: EFEMERO,
    });
  }),

  comando(new SlashCommandBuilder()
    .setName('cupom')
    .setDescription('Cria um cupom de desconto (Admin)')
    .addStringOption(o => o.setName('codigo').setDescription('Código do cupom (ex: PROMO10)').setRequired(true).setMaxLength(20))
    .addIntegerOption(o => o.setName('desconto').setDescription('Desconto em % (100 = produto grátis)').setRequired(true).setMinValue(1).setMaxValue(100)),
  async interaction => {
    const cod      = interaction.options.getString('codigo').toUpperCase().trim();
    const desconto = interaction.options.getInteger('desconto');
    const todos    = cupons();
    if (todos[cod]) return responder(interaction, `O cupom **${cod}** já existe.`);
    todos[cod] = { desconto, usados: [] };
    gravar('cupons', todos);
    logAdmin(interaction, 'Cupom criado', { Cupom: cod, Desconto: desconto >= 100 ? '100% (produto grátis)' : `${desconto}%` });
    await responder(interaction, `Cupom **${cod}** criado com **${desconto}% de desconto**!`);
  }),

  comando(new SlashCommandBuilder()
    .setName('deletarcupom')
    .setDescription('Remove um cupom existente (Admin)')
    .addStringOption(o => o.setName('codigo').setDescription('Código do cupom').setRequired(true)),
  async interaction => {
    const cod   = interaction.options.getString('codigo').toUpperCase().trim();
    const todos = cupons();
    if (!todos[cod]) return responder(interaction, `Cupom **${cod}** não encontrado.`);
    const removido = todos[cod];
    delete todos[cod];
    gravar('cupons', todos);
    logAdmin(interaction, 'Cupom removido', { Cupom: cod, Desconto: `${removido.desconto}%`, Usos: removido.usados.length });
    await responder(interaction, `Cupom **${cod}** removido.`);
  }),

  comando(new SlashCommandBuilder()
    .setName('listarcupons')
    .setDescription('Lista todos os cupons ativos (Admin)'),
  async interaction => {
    const lista = Object.entries(cupons());
    if (!lista.length) return responder(interaction, 'Nenhum cupom cadastrado.');
    const linhas = lista.map(([cod, c]) => `**${cod}** — ${c.desconto}% off | ${c.usados.length} uso(s)`);
    await interaction.reply({ embeds: [embed(Cores.sucesso, 'Cupons ativos', linhas.join('\n'))], flags: EFEMERO });
  }),

  comando(new SlashCommandBuilder()
    .setName('addcodigo')
    .setDescription('Cria um código de comissão para um membro da staff (Admin)')
    .addStringOption(o => o.setName('codigo').setDescription('Código único (ex: STAFF-NOME)').setRequired(true).setMaxLength(30))
    .addUserOption(o => o.setName('staff').setDescription('Membro da staff que receberá a comissão').setRequired(true))
    .addIntegerOption(o => o.setName('desconto').setDescription(`Desconto para o comprador em % (padrão ${DESCONTO_CODIGO_COMISSAO})`).setMinValue(0).setMaxValue(50)),
  async interaction => {
    const cod      = interaction.options.getString('codigo').toUpperCase().trim();
    const staff    = interaction.options.getUser('staff');
    const desconto = interaction.options.getInteger('desconto') ?? DESCONTO_CODIGO_COMISSAO;
    const todos    = codigos();
    if (todos[cod]) return responder(interaction, `O código **${cod}** já existe.`);
    todos[cod] = { staffId: staff.id, desconto, criadoEm: Date.now() };
    gravar('codigos', todos);
    logAdmin(interaction, 'Código de comissão criado', { Código: cod, Staff: `<@${staff.id}>`, Desconto: `${desconto}%` });
    await responder(interaction, `Código **${cod}** criado para <@${staff.id}>!\nDá **${desconto}% de desconto** ao comprador e gera comissão para o staff.`);
  }),

  comando(new SlashCommandBuilder()
    .setName('deletarcodigo')
    .setDescription('Remove um código de comissão (Admin)')
    .addStringOption(o => o.setName('codigo').setDescription('Código a remover').setRequired(true)),
  async interaction => {
    const cod   = interaction.options.getString('codigo').toUpperCase().trim();
    const todos = codigos();
    if (!todos[cod]) return responder(interaction, `Código **${cod}** não encontrado.`);
    const removido = todos[cod];
    delete todos[cod];
    gravar('codigos', todos);
    logAdmin(interaction, 'Código de comissão removido', { Código: cod, Staff: `<@${removido.staffId}>` });
    await responder(interaction, `Código **${cod}** removido.`);
  }),

  comando(new SlashCommandBuilder()
    .setName('listarcodigos')
    .setDescription('Lista todos os códigos de comissão ativos (Admin)'),
  async interaction => {
    const lista = Object.entries(codigos());
    if (!lista.length) return responder(interaction, 'Nenhum código cadastrado.');
    const linhas = lista.map(([cod, c]) => `**${cod}** — <@${c.staffId}> | ${c.desconto ?? DESCONTO_CODIGO_COMISSAO}% off`);
    await interaction.reply({ embeds: [embed(Cores.padrao, 'Códigos de comissão ativos', linhas.join('\n'))], flags: EFEMERO });
  }),

  comando(new SlashCommandBuilder()
    .setName('vercomissoes')
    .setDescription('Ver comissões de um membro da staff (Admin)')
    .addUserOption(o => o.setName('staff').setDescription('Membro da staff').setRequired(true)),
  async interaction => {
    const staff = interaction.options.getUser('staff');
    const lista = comissoes().filter(c => c.staffId === staff.id);
    if (!lista.length) return responder(interaction, `Nenhuma comissão registrada para <@${staff.id}>.`);
    await interaction.reply({ embeds: [embedComissoes(`Comissões de ${staff.username}`, lista, true)], flags: EFEMERO });
  }),

  comando(new SlashCommandBuilder()
    .setName('minhascomissoes')
    .setDescription('Ver suas comissões acumuladas'),
  async interaction => {
    const lista = comissoes().filter(c => c.staffId === interaction.user.id);
    if (!lista.length) return responder(interaction, 'Você ainda não possui comissões registradas.');
    await interaction.reply({ embeds: [embedComissoes('Suas comissões', lista, false)], flags: EFEMERO });
  }, { dono: false }),

  comando(new SlashCommandBuilder()
    .setName('darp')
    .setDescription('[STAFF] Envia o arquivo de um produto na DM de um usuário')
    .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
    .addUserOption(o => o.setName('usuario').setDescription('Quem vai receber o arquivo na DM').setRequired(true)),
  async interaction => {
    // Pode usar: quem tem o cargo do /darp ou os donos
    if (!interaction.member?.roles.cache.has(CARGO_DARP_ID) && !ehDono(interaction.user.id)) {
      return responder(interaction, 'Você não tem permissão para usar este comando.');
    }
    const destino = interaction.options.getUser('usuario');
    const produto = buscarProduto(interaction.options.getInteger('id'));
    if (destino.bot)                 return responder(interaction, 'Não dá para enviar produtos para um bot.');
    if (!produto)                    return responder(interaction, 'Produto não encontrado.');
    if (produto.tipo !== 'anexo')    return responder(interaction, `O produto **${produto.nome}** não é um arquivo.`);
    if (!produtoDisponivel(produto)) return responder(interaction, `O produto **${produto.nome}** não tem arquivo configurado.`);

    await interaction.deferReply({ flags: EFEMERO });

    let anexo;
    try { anexo = await montarAttachment(produto); }
    catch (e) { console.error('[darp] Erro ao carregar arquivo:', e.message); }
    if (!anexo) return interaction.editReply(`Erro: não consegui carregar o arquivo de **${produto.nome}**.`);

    try {
      await destino.send(telas.dmDarp(produto, anexo));
    } catch (e) {
      const motivo = e.code === 50007
        ? `<@${destino.id}> está com a DM fechada. Peça para ativar **Mensagens diretas** nas configurações de privacidade do servidor e tente de novo.`
        : `Erro ao enviar a DM: ${e.message}`;
      return interaction.editReply(motivo);
    }

    console.log(`[darp] ${interaction.user.username} (${interaction.user.id}) enviou "${produto.nome}" para ${destino.username} (${destino.id})`);
    logStaff(Cores.aviso, '📤 Produto enviado manualmente (/darp)', {
      'Enviado por':  `<@${interaction.user.id}>`,
      'Para':         `<@${destino.id}>`,
      Produto:        `${produto.nome} (ID ${produto.id})`,
      Canal:          `<#${interaction.channelId}>`,
    });
    await interaction.editReply(`✅ **${produto.nome}** enviado na DM de <@${destino.id}>.`);
  }, { dono: false }),
];

// ═══════════════════════════════════════════════════════════════════════════
// CONFERÊNCIA DOS EMOJIS
// O Discord recusa a mensagem inteira se um botão usar um emoji que o bot não
// alcança. Ao ligar, troca esses emojis pela reserva (theme.js) e avisa.
// ═══════════════════════════════════════════════════════════════════════════
/** IDs dos emojis que o bot alcança (null = ainda não conferido, aceita todos). */
let emojisDoBot = null;
const emojiAcessivel = id =>
  !emojisDoBot || emojisDoBot.has(String(id)) || Boolean(bot?.emojis?.cache?.has(String(id)));

async function conferirEmojis(client) {
  if (!client.emojis?.cache) return;
  const acessiveis = new Set(client.emojis.cache.keys()); // emojis dos servidores onde o bot está
  const doBot = await client.application?.emojis?.fetch().catch(() => null); // emojis enviados ao próprio bot
  doBot?.forEach(e => acessiveis.add(e.id));
  emojisDoBot = acessiveis;

  const semEmoji = produtos().filter(p => p.emoji_id && !acessiveis.has(p.emoji_id));
  if (semEmoji.length) {
    console.warn('[Vendas/Emojis] Produtos com emoji que o bot não alcança (aparecem sem emoji): ' +
      semEmoji.map(p => `${p.nome} (ID ${p.id})`).join(', '));
  }

  const trocados = [];
  for (const [chave, valor] of Object.entries(EMOJIS)) {
    const id = valor?.match(/:(\d+)>$/)?.[1];
    if (!id || acessiveis.has(id)) continue;
    EMOJIS[chave] = RESERVA[chave] ?? '▫️';
    trocados.push(`${chave} (${valor})`);
  }
  if (trocados.length) {
    console.warn(`[Vendas/Emojis] O bot não tem acesso a ${trocados.length} emoji(s); usando a reserva:\n  ` +
      trocados.join('\n  ') +
      '\n  Para corrigir: envie esses emojis a um servidor onde o bot está (ou ao bot no Developer Portal) e atualize os IDs em shared/theme.js.');
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// REGISTRO DO MÓDULO
// ═══════════════════════════════════════════════════════════════════════════
function registrar(client) {
  bot = client;
  if (!MP_TOKEN) console.warn('[Vendas] MP_TOKEN não definido no .env: o Pix não vai funcionar.');

  client.on(Events.InteractionCreate, rotearInteracao);
  client.on(Events.ChannelDelete, canal => { estadoCanal.delete(canal.id); atividade.delete(canal.id); });

  client.once(Events.ClientReady, async () => {
    try { await conferirEmojis(client); }
    catch (e) { console.error('[Vendas/Emojis] Erro ao conferir emojis:', e.message); }
    try { await retomarPagamentos(); }
    catch (e) { console.error('[Vendas/Pix] Erro ao retomar pagamentos:', e); }
    setInterval(verificarPendentes, POLL_INTERVAL_SEG * 1000);
    setInterval(() => varrerCarrinhos().catch(e => console.error('[Vendas/Inatividade]', e)), 60_000);
  });

  return { commands: COMANDOS };
}

module.exports = { registrar };
