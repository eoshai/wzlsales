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
  ESTOQUE_ALERTA,
  CUPOM_AVALIACAO_PERCENT,
  CUPOM_AVALIACAO_DIAS,
  VERIFICAR_REEMBOLSOS_MIN,
  BLOQUEAR_EM_CONTESTACAO,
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
  // Histórico permanente de vendas (relatórios e reembolsos). null = ainda não
  // existe: ao ligar, é criado a partir do pagamentos.json (ver importarVendas)
  vendas:     { arquivo: 'vendas.json',           padrao: null },
  bloqueados: { arquivo: 'bloqueados.json',       padrao: () => ({}) },
  loja:       { arquivo: 'loja.json',             padrao: () => ({ fechada: false }) },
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
/** Histórico de vendas. Na primeira vez, é criado a partir do pagamentos.json. */
function vendas() {
  if (ler('vendas') === null) importarVendas();
  return ler('vendas');
}
const salvarVendas = () => gravar('vendas', vendas());
const bloqueados = () => ler('bloqueados');
const loja       = () => ler('loja');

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

// ═══════════════════════════════════════════════════════════════════════════
// ESTOQUE
// Produto sem `estoque` (null) é ilimitado. Produto do tipo "chave" tem a
// lista `chaves`, e o estoque é o tamanho dela. O estoque só baixa na entrega
// (uma vez por pagamento: reg.estoqueBaixado). Até lá, Pix em aberto e
// entregas pendentes "reservam" uma unidade, para não vender a mesma duas vezes.
// ═══════════════════════════════════════════════════════════════════════════
const estoqueLimitado = p => p.tipo === 'chave' || (p.estoque !== null && p.estoque !== undefined);

const reservasDoProduto = produtoId => Object.values(pagamentos())
  .filter(r => r.produto.id === produtoId && STATUS_ABERTOS.has(r.status) && !r.estoqueBaixado)
  .length;

/** Unidades que ainda podem ser vendidas (Infinity = ilimitado). */
function estoqueLivre(p) {
  if (!estoqueLimitado(p)) return Infinity;
  const total = p.tipo === 'chave' ? (p.chaves?.length ?? 0) : p.estoque;
  return Math.max(0, total - reservasDoProduto(p.id));
}

/**
 * Tira uma unidade do estoque na entrega. Para chaves, guarda a chave no
 * pagamento (uma nova tentativa reaproveita a mesma). Retorna o motivo se
 * não houver estoque, ou null.
 */
function baixarEstoque(produto, reg) {
  if (reg.estoqueBaixado) return null;
  if (produto.tipo === 'chave') {
    const chave = produto.chaves?.shift();
    if (!chave) return 'O estoque deste produto acabou no momento da entrega. A equipe já foi avisada e vai resolver.';
    reg.chave = chave;
  } else if (estoqueLimitado(produto)) {
    // Pagamento já recebido: entrega mesmo que o estoque tenha zerado
    produto.estoque = Math.max(0, produto.estoque - 1);
  } else {
    reg.estoqueBaixado = true;
    return null;
  }
  // Primeiro o produto: se o bot cair entre as duas gravações, a chave some do
  // estoque (perde-se uma) em vez de ficar disponível para ser vendida de novo.
  gravar('produtos', produtos());
  reg.estoqueBaixado = true;
  salvarPagamentos();
  const venda = buscarVenda(reg.id);
  if (venda && reg.chave) { venda.chave = reg.chave; salvarVendas(); }
  avisarEstoque(produto);
  return null;
}

function avisarEstoque(produto) {
  const restam = estoqueLivre(produto);
  if (restam === 0) {
    logStaff(Cores.erro, '📦 Produto esgotado', { Produto: `${produto.nome} (ID ${produto.id})` },
      produto.tipo === 'chave' ? 'Adicione chaves com `/addchaves`.' : 'Reponha com `/estoque`.');
  } else if (restam <= ESTOQUE_ALERTA) {
    logStaff(Cores.aviso, '📦 Estoque baixo', { Produto: `${produto.nome} (ID ${produto.id})`, Restam: restam });
  }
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
/*
 * Cupom: { desconto, usados: [userId, ...], criadoEm,
 *          expiraEm?    (ms; null = não expira),
 *          limiteUsos?  (total de usos; null = sem limite),
 *          porPessoa?   (usos por cliente; padrão 1),
 *          valorMinimo? (R$; vale o maior entre este e VALOR_MINIMO_CUPOM),
 *          produtoId?   (só vale para este produto; null = todos),
 *          ativo?       (false = pausado),
 *          userId?      (cupom pessoal: só esta pessoa usa, ex.: presente da avaliação),
 *          origem?      (de onde veio, ex.: "avaliacao:123") }
 * Cupons antigos (só desconto e usados) continuam valendo como antes.
 */

/**
 * Usos "reservados": Pix em aberto com o cupom, ainda não contados em `usados`.
 * Entram no limite para dois clientes não pegarem a última vaga ao mesmo tempo.
 */
const reservasCupom = (codigo, filtro = () => true) => Object.values(pagamentos())
  .filter(r => r.cupomCodigo === codigo && filtro(r)
    && (r.status === 'pendente' || (r.status === 'aprovado' && !r.contabilizado)))
  .length;

function validarCupom(codigo, userId, produto) {
  const cupom = cupons()[codigo];
  if (!cupom) return { motivo: TX.avisos.cupomInvalido(codigo) };
  if (cupom.userId && cupom.userId !== String(userId)) return { motivo: TX.avisos.cupomDeOutro(codigo) };
  if (cupom.ativo === false) return { motivo: TX.avisos.cupomPausado(codigo) };
  if (cupom.expiraEm && Date.now() >= cupom.expiraEm) return { motivo: TX.avisos.cupomExpirado(codigo) };
  if (cupom.produtoId && cupom.produtoId !== produto.id) return { motivo: TX.avisos.cupomOutroProduto(codigo) };

  const uid       = String(userId);
  const porPessoa = cupom.porPessoa ?? 1;
  const meusUsos  = cupom.usados.filter(u => u === uid).length;
  if (meusUsos >= porPessoa) return { motivo: TX.avisos.cupomUsado(codigo, porPessoa) };
  if (meusUsos + reservasCupom(codigo, r => r.userId === uid) >= porPessoa) {
    return { motivo: TX.avisos.cupomReservado(codigo) };
  }
  if (cupom.limiteUsos && cupom.usados.length + reservasCupom(codigo) >= cupom.limiteUsos) {
    return { motivo: TX.avisos.cupomEsgotado(codigo) };
  }

  const minimo = Math.max(VALOR_MINIMO_CUPOM, cupom.valorMinimo ?? 0);
  if (produto.valor < minimo) return { motivo: TX.avisos.cupomMinimo(reais(minimo)) };
  return { desconto: cupom.desconto };
}

function registrarUsoCupom(codigo, userId) {
  const todos = cupons();
  const cupom = todos[codigo];
  if (!cupom) return; // cupom apagado depois da compra
  cupom.usados.push(String(userId));
  gravar('cupons', todos);
  if (cupom.limiteUsos && cupom.usados.length === cupom.limiteUsos) {
    logStaff(Cores.aviso, '🎟️ Cupom esgotado', { Cupom: codigo, Usos: `${cupom.usados.length}/${cupom.limiteUsos}` });
  }
}

// ─── Validade digitada pelo admin ──────────────────────────────────────────
const FUSO_BRASILIA_MS = 3 * 3600_000; // UTC-3, sem horário de verão
const dois = n => String(n).padStart(2, '0');

/**
 * Lê a validade de um cupom, no horário de Brasília:
 *   prazo: "7d", "12h", "30min"
 *   data:  "31/12", "31/12/2026", "31/12/2026 18:00" (sem hora, vale até 23:59)
 * Retorna o instante em ms, ou null se o texto não for válido.
 */
function lerValidade(texto) {
  const t = String(texto ?? '').trim().toLowerCase();

  const prazo = t.match(/^(\d+)\s*(d|dias?|h|horas?|m|min|minutos?)$/);
  if (prazo) {
    const n    = parseInt(prazo[1], 10);
    const mult = prazo[2].startsWith('d') ? 86_400_000 : prazo[2].startsWith('h') ? 3_600_000 : 60_000;
    return n > 0 ? Date.now() + n * mult : null;
  }

  const data = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?:\s+(\d{1,2})(?:[:h](\d{2}))?h?)?$/);
  if (!data) return null;
  const [, d, m, a, hh, mm] = data;
  const agoraBr = new Date(Date.now() - FUSO_BRASILIA_MS);
  const montar = ano => {
    const hora = hh === undefined ? '23:59:59' : `${dois(hh)}:${dois(mm ?? '00')}:00`;
    const ms   = Date.parse(`${ano}-${dois(m)}-${dois(d)}T${hora}-03:00`);
    if (Number.isNaN(ms)) return null;
    // Date.parse aceita 31/02 e joga para março: confere se o dia é o mesmo
    const br = new Date(ms - FUSO_BRASILIA_MS);
    return br.getUTCDate() === +d && br.getUTCMonth() + 1 === +m ? ms : null;
  };
  if (a) return montar(a.length === 2 ? 2000 + parseInt(a, 10) : parseInt(a, 10));
  // Sem ano: a próxima vez que essa data acontece
  const esteAno = montar(agoraBr.getUTCFullYear());
  return esteAno && esteAno <= Date.now() ? montar(agoraBr.getUTCFullYear() + 1) : esteAno;
}

/** Data no formato do Discord (cada um vê no próprio fuso), ex.: "31 de dezembro de 2026 23:59 (em 3 dias)". */
const quando = ms => `<t:${Math.floor(ms / 1000)}:f> (<t:${Math.floor(ms / 1000)}:R>)`;

/** Resumo de um cupom para /listarcupons e para as respostas dos comandos. */
function resumoCupom(cod, c) {
  const agora   = Date.now();
  const status  = c.ativo === false ? '⏸️'
    : c.expiraEm && agora >= c.expiraEm ? '⌛'
    : c.limiteUsos && c.usados.length >= c.limiteUsos ? '🚫'
    : '✅';
  const produto = c.produtoId && buscarProduto(c.produtoId);
  const partes  = [
    c.desconto >= 100 ? '100% (grátis)' : `${c.desconto}% off`,
    c.limiteUsos ? `${c.usados.length}/${c.limiteUsos} usos` : `${c.usados.length} uso(s)`,
    (c.porPessoa ?? 1) !== 1 && `${c.porPessoa}x por pessoa`,
    c.valorMinimo && `mín. ${reais(c.valorMinimo)}`,
    c.produtoId && `só ${produto ? produto.nome : `produto ${c.produtoId} (removido)`}`,
    c.userId && `só <@${c.userId}>`,
    c.expiraEm && (agora >= c.expiraEm ? `expirou <t:${Math.floor(c.expiraEm / 1000)}:R>` : `até ${quando(c.expiraEm)}`),
  ].filter(Boolean);
  return `${status} **${cod}** — ${partes.join(' | ')}`;
}

const VALIDADE_INVALIDA = 'Validade inválida. Use uma data como **31/12/2026** ou **31/12/2026 18:00** (horário de Brasília), ou um prazo como **7d**, **12h** ou **30min**.';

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

const telaMenuPara = (membro, marcar = false, pagina = 0) => telas.telaMenu(
  produtos().filter(produtoDisponivel).map(p => ({ ...comEmojiValido(p), esgotado: estoqueLivre(p) === 0 })),
  { id: membro.id, nome: membro.displayName ?? membro.user?.username, booster: membro.roles.cache.has(CARGO_DESCONTO_ID) },
  marcar,
  pagina,
);

const telaProdutoPara = (produto, estado, membro, aviso = null) =>
  telas.telaProduto({ ...produto, estoqueLivre: estoqueLivre(produto) },
    calcularPreco(produto, estado, membro), estado, imagemDoProduto(produto), aviso);

/** Loja fechada (/bloquearvendas) ou cliente bloqueado: o aviso a mostrar, ou null. */
function impedimentoDeCompra(userId) {
  if (bloqueados()[String(userId)]) return TX.avisos.bloqueado;
  const l = loja();
  if (l.fechada) return TX.avisos.lojaFechada(l.motivo);
  return null;
}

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

// ═══════════════════════════════════════════════════════════════════════════
// HISTÓRICO DE VENDAS (data/vendas.json)
// Uma entrada por pagamento aprovado, para sempre (o pagamentos.json apaga os
// registros com mais de 30 dias). Base do /relatorio e do /reembolsar.
// ═══════════════════════════════════════════════════════════════════════════
const buscarVenda = id => vendas().find(v => v.id === String(id));

/** Venda pelo ID do pagamento ou pelo número do pedido (o que o cliente vê no comprovante). */
function acharVenda(texto) {
  const t = String(texto ?? '').trim().replace(/^(n[º°o]?\.?\s*|#)/i, '');
  return buscarVenda(t) ?? vendas().find(v => v.numero !== null && String(v.numero) === t) ?? null;
}

const novaVenda = reg => ({
  id:             String(reg.id),
  numero:         reg.numeroEntrega ?? null,
  userId:         reg.userId,
  guildId:        reg.guildId,
  produtoId:      reg.produto.id,
  produtoNome:    reg.produto.nome,
  tipo:           reg.produto.tipo,
  valorOriginal:  reg.valorOriginal,
  valorFinal:     reg.valorFinal,
  gratis:         Boolean(reg.gratis),
  cupom:          reg.cupomCodigo ?? null,
  codigoComissao: reg.codigoComissao ?? null,
  staffId:        reg.staffId ?? null,
  chave:          reg.chave ?? null,
  data:           reg.aprovadoEm ?? reg.criadoEm,
});

function registrarVenda(reg) {
  if (buscarVenda(reg.id)) return;
  vendas().push(novaVenda(reg));
  salvarVendas();
}

/** Primeira vez: cria o vendas.json com o que ainda está no pagamentos.json (últimos 30 dias). */
function importarVendas() {
  if (ler('vendas') !== null) return;
  const lista = Object.values(pagamentos())
    .filter(r => r.contabilizado)
    .sort((a, b) => a.criadoEm - b.criadoEm)
    .map(novaVenda);
  gravar('vendas', lista);
  console.log(`[Vendas/Histórico] vendas.json criado com ${lista.length} venda(s) do pagamentos.json.`);
}

/** Pagamento aprovado: registra venda, cupom e comissão (uma única vez) e entrega. */
async function processarAprovado(reg) {
  reg.status = 'aprovado';
  reg.aprovadoEm ??= Date.now();
  salvarPagamentos();
  await editarMensagemPagamento(reg, 'identificado');

  if (!reg.contabilizado) {
    logStaff(Cores.sucesso, reg.gratis ? '🎁 Resgate grátis (cupom 100%)' : '✅ Pagamento aprovado', camposPagamento(reg));
    registrarVenda(reg);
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
    if (!reg.numeroEntrega) {
      reg.numeroEntrega = proximaEntrega();
      salvarPagamentos();
      const venda = buscarVenda(reg.id);
      if (venda) { venda.numero = reg.numeroEntrega; salvarVendas(); }
    }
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

  if (produto.tipo === 'cargo') {
    const cargo = await buscarCargo(guild, produto.conteudo);
    if (!cargo) return 'O cargo deste produto não existe mais.';
    try { await membro.roles.add(cargo); }
    catch (e) { return `Não consegui dar o cargo **${cargo.name}** (${e.message}).`; }
    // Guardado na venda: num reembolso, é este cargo que sai (mesmo que o produto mude)
    const venda = buscarVenda(reg.id);
    if (venda && !venda.cargoId) { venda.cargoId = cargo.id; salvarVendas(); }
    baixarEstoque(produto, reg);
    reg.entregueEm ??= Date.now();
    // o cargo já foi entregue; a DM é só o comprovante
    await usuario.send(telas.comprovante(reg, produto, { cargo: cargo.name, cargoCliente: ganhouCliente })).catch(() => {});
    return null;
  }

  if (produto.tipo === 'chave') {
    const semEstoque = baixarEstoque(produto, reg);
    if (semEstoque) return semEstoque;
    reg.entregueEm ??= Date.now();
    try {
      await usuario.send(telas.comprovante(reg, produto, { chave: reg.chave, cargoCliente: ganhouCliente }));
    } catch (e) {
      if (e.code === 50007) {
        return 'Não consegui te mandar mensagem privada. Ative **Mensagens diretas** nas configurações de privacidade do servidor e clique em **Tentar novamente**.';
      }
      return `Erro ao enviar a chave por DM (${e.message}).`;
    }
    return null;
  }

  let anexo;
  try { anexo = await montarAttachment(produto); }
  catch (e) { return `Erro ao carregar o arquivo do produto (${e.message}).`; }
  if (!anexo) return 'O arquivo deste produto não foi encontrado no servidor.';

  reg.entregueEm ??= Date.now();
  try {
    await usuario.send(telas.comprovante(reg, produto, { anexo, cargoCliente: ganhouCliente }));
  } catch (e) {
    if (e.code === 50007) {
      return 'Não consegui te mandar mensagem privada. Ative **Mensagens diretas** nas configurações de privacidade do servidor e clique em **Tentar novamente**.';
    }
    return `Erro ao enviar o arquivo por DM (${e.message}).`;
  }
  baixarEstoque(produto, reg);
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
  const presente   = novo ? cupomDeAgradecimento(interaction.user.id, numero) : null;
  await interaction.update(novo ? telas.avaliacaoEnviada(estrelas, comentario, presente) : telas.avaliacaoEnviadaClassica());
  await postarAvaliacao(guildId, interaction.user, produto, estrelas, comentario, numero);
}

/**
 * Cupom pessoal de agradecimento pela avaliação: um por venda, de uso único,
 * válido por CUPOM_AVALIACAO_DIAS. Vale qualquer nota (não é "pagar por
 * 5 estrelas"). Retorna { codigo, pct, dias } ou null.
 */
function cupomDeAgradecimento(userId, numero) {
  if (!CUPOM_AVALIACAO_PERCENT || !numero) return null;
  const venda = vendas().find(v => String(v.numero) === String(numero) && v.userId === String(userId));
  if (!venda) return null;
  const todos = cupons();
  if (venda.cupomAvaliacao) {
    // Já ganhou (ex.: clique duplo): mostra o mesmo cupom
    const c = todos[venda.cupomAvaliacao];
    return c ? { codigo: venda.cupomAvaliacao, pct: c.desconto, dias: CUPOM_AVALIACAO_DIAS } : null;
  }

  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem 0/O e 1/I, que confundem
  let codigo;
  do {
    codigo = 'VALEU-' + Array.from({ length: 5 }, () => letras[Math.floor(Math.random() * letras.length)]).join('');
  } while (todos[codigo]);

  todos[codigo] = {
    desconto: CUPOM_AVALIACAO_PERCENT, usados: [], criadoEm: Date.now(), ativo: true,
    expiraEm: Date.now() + CUPOM_AVALIACAO_DIAS * 86_400_000,
    limiteUsos: 1, porPessoa: 1, valorMinimo: null, produtoId: null,
    userId: String(userId), origem: `avaliacao:${numero}`,
  };
  gravar('cupons', todos);
  venda.cupomAvaliacao = codigo;
  salvarVendas();
  logStaff(Cores.padrao, '🎟️ Cupom de agradecimento criado', {
    Cliente: `<@${userId}>`, Cupom: codigo, Desconto: `${CUPOM_AVALIACAO_PERCENT}%`, Venda: `nº ${numero}`,
  });
  return { codigo, pct: CUPOM_AVALIACAO_PERCENT, dias: CUPOM_AVALIACAO_DIAS };
}

/** Apaga cupons pessoais já usados ou vencidos há mais de 1 dia (não poluem o /listarcupons). */
function limparCuponsPessoais() {
  const todos  = cupons();
  const limite = Date.now() - 86_400_000;
  let apagou = false;
  for (const [cod, c] of Object.entries(todos)) {
    if (!c.userId) continue;
    const usado   = c.limiteUsos && c.usados.length >= c.limiteUsos;
    const vencido = c.expiraEm && c.expiraEm < limite;
    if (usado || vencido) { delete todos[cod]; apagou = true; }
  }
  if (apagou) gravar('cupons', todos);
}

// ═══════════════════════════════════════════════════════════════════════════
// FLUXO DE COMPRA
// ═══════════════════════════════════════════════════════════════════════════
async function abrirCanalVenda(interaction) {
  await interaction.deferReply({ flags: EFEMERO });
  const { guild, member, user } = interaction;

  const impedimento = impedimentoDeCompra(user.id);
  if (impedimento) return editarAviso(interaction, impedimento);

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
  if (estoqueLivre(produto) === 0) return avisar(interaction, TX.avisos.produtoEsgotado);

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

  const res = validarCupom(codigo, interaction.user.id, produto);
  if (res.motivo) return avisar(interaction, res.motivo);

  Object.assign(estado, { cupomCodigo: codigo, descontoCupom: res.desconto });
  await interaction.update(telaProdutoPara(produto, estado, interaction.member, TX.cupom.aplicado(codigo, res.desconto)));
}

async function handlePagar(interaction, produtoId) {
  const produto = produtoDoPasso(interaction, produtoId);
  if (!produto) return avisar(interaction, TX.avisos.produtoPerdido);
  if (pagamentoAbertoDoCanal(interaction.channelId)) return avisar(interaction, TX.avisos.pixEmAndamento);
  const impedimento = impedimentoDeCompra(interaction.user.id);
  if (impedimento) return avisar(interaction, impedimento);
  if (estoqueLivre(produto) === 0) return avisar(interaction, TX.avisos.produtoEsgotado);

  const motivo = await motivoNaoEntregavel(produto, interaction.guild);
  if (motivo) {
    // O cliente não vê o motivo técnico; a staff vê no log
    logStaff(Cores.aviso, '⚠️ Venda bloqueada: produto não pode ser entregue',
      { Cliente: `<@${interaction.user.id}>`, Produto: `${produto.nome} (ID ${produto.id})`, Motivo: motivo });
    return avisar(interaction, TX.avisos.produtoIndisponivel);
  }

  const estado = estadoDe(interaction.channelId);
  if (estado.cupomCodigo) {
    const cupom = validarCupom(estado.cupomCodigo, interaction.user.id, produto);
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
// BLOQUEIO DE CLIENTES (data/bloqueados.json)
// ═══════════════════════════════════════════════════════════════════════════
function bloquearUsuario(userId, motivo, porId) {
  const todos = bloqueados();
  todos[String(userId)] = { motivo: motivo || null, por: porId ? String(porId) : null, em: Date.now() };
  gravar('bloqueados', todos);
}

// ═══════════════════════════════════════════════════════════════════════════
// REEMBOLSOS
// Dois caminhos levam a aplicarReembolso():
//   • /reembolsar: devolve o dinheiro pelo Mercado Pago e aplica na hora;
//   • verificarReembolsosMP(): a cada VERIFICAR_REEMBOLSOS_MIN, procura no
//     Mercado Pago pagamentos reembolsados (pelo painel do MP), contestados
//     pelo banco do cliente (chargeback) ou em disputa.
// Aplicar = marcar a venda, estornar a comissão, devolver o uso do cupom,
// tirar o cargo vendido e avisar o cliente e a staff. Arquivos e chaves já
// enviados não têm como voltar.
// ═══════════════════════════════════════════════════════════════════════════
const ORIGEM_REEMBOLSO = {
  comando:      'Reembolso pelo /reembolsar',
  mercadopago:  'Reembolso feito no Mercado Pago',
  contestacao:  'Contestação (chargeback) pelo banco do cliente',
};

const reembolsarMP = id => mpRequest('POST', `/v1/payments/${id}/refunds`, {});

/**
 * Aplica um reembolso já feito no Mercado Pago. Idempotente: uma venda só é
 * reembolsada uma vez. Retorna um resumo do que foi feito, ou null se já estava.
 */
function aplicarReembolso(venda, { origem, motivo = null, porId = null, removerCargo = true }) {
  return comTrava(`reembolso:${venda.id}`, async () => {
    if (venda.reembolso) return null;
    venda.reembolso = { em: Date.now(), origem, motivo, por: porId };
    salvarVendas();

    // Entrega pendente (falhou): para de oferecer "Tentar novamente"
    const reg = pagamentos()[venda.id];
    if (reg && reg.status !== 'entregue') { reg.status = 'reembolsado'; salvarPagamentos(); }

    // Comissão: estornada. Se já tinha sido paga, é descontada no próximo /pagarcomissao.
    const lista = comissoes();
    const comissao = lista.find(c => c.pagamento === venda.id && !c.estornada) ?? null;
    if (comissao) { comissao.estornada = Date.now(); gravar('comissoes', lista); }

    // Cupom: o cliente pode usá-lo de novo
    const cupom = venda.cupom && cupons()[venda.cupom];
    const idx   = cupom ? cupom.usados.indexOf(venda.userId) : -1;
    if (idx >= 0) { cupom.usados.splice(idx, 1); gravar('cupons', cupons()); }

    // Cargo vendido: sai da conta do cliente
    let cargoRemovido = null;
    if (removerCargo && venda.tipo === 'cargo') {
      const guild  = bot.guilds.cache.get(venda.guildId);
      const cargo  = guild && await buscarCargo(guild, venda.cargoId ?? buscarProduto(venda.produtoId)?.conteudo);
      const membro = cargo && await buscarMembro(guild, venda.userId);
      if (membro?.roles.cache.has(cargo.id)) {
        cargoRemovido = await membro.roles.remove(cargo).then(() => cargo.name, () => `falhou (${cargo.name})`);
      }
    }

    let bloqueado = false;
    if (origem === 'contestacao' && BLOQUEAR_EM_CONTESTACAO && !bloqueados()[venda.userId]) {
      bloquearUsuario(venda.userId, `Contestação do pagamento ${venda.id}`, null);
      bloqueado = true;
    }

    // Numa contestação quem devolveu foi o banco: o cliente já sabe.
    let avisado = false;
    if (origem !== 'contestacao') {
      const usuario = await bot.users.fetch(venda.userId).catch(() => null);
      avisado = Boolean(await usuario?.send(telas.dmReembolso(venda, motivo)).catch(() => null));
    }

    const notas = [
      comissao?.paga && `⚠️ A comissão de ${reais(comissao.valor)} de <@${comissao.staffId}> já tinha sido paga: ela será descontada no próximo \`/pagarcomissao\`.`,
      ['anexo', 'chave'].includes(venda.tipo) && 'O arquivo/chave já enviado não tem como ser retirado.',
      bloqueado && '🚫 Cliente bloqueado na loja (desbloqueie com `/desbloquear`).',
    ].filter(Boolean).join('\n');
    logStaff(origem === 'contestacao' ? Cores.erro : Cores.aviso, `↩️ ${ORIGEM_REEMBOLSO[origem] ?? 'Reembolso'}`, {
      Cliente:   `<@${venda.userId}>`,
      Produto:   venda.produtoNome,
      Valor:     reais(venda.valorFinal),
      Pedido:    venda.numero && `nº ${venda.numero}`,
      Pagamento: `\`${venda.id}\``,
      Motivo:    motivo,
      Por:       porId && `<@${porId}>`,
      Comissão:  comissao && `${reais(comissao.valor)} estornada`,
      'Cargo removido': cargoRemovido,
      'Cliente avisado': origem !== 'contestacao' ? (avisado ? 'Sim, por DM' : 'Não (DM fechada)') : null,
    }, notas || null);

    return { comissao, cargoRemovido, bloqueado, avisado };
  });
}

/** Procura no Mercado Pago reembolsos e contestações feitos fora do bot. */
let verificandoReembolsos = false;
async function verificarReembolsosMP() {
  if (!MP_TOKEN || verificandoReembolsos) return;
  verificandoReembolsos = true;
  try {
    for (const status of ['refunded', 'charged_back', 'in_mediation']) {
      let res;
      try {
        res = await mpRequest('GET', '/v1/payments/search?sort=date_last_updated&criteria=desc' +
          `&range=date_last_updated&begin_date=NOW-7DAYS&end_date=NOW&status=${status}&limit=100`);
      } catch (e) {
        console.error(`[Vendas/Reembolso] Erro ao consultar "${status}":`, e.response?.data?.message ?? e.message);
        continue;
      }
      for (const pagamento of res.results ?? []) {
        const venda = buscarVenda(pagamento.id);
        if (!venda || venda.reembolso) continue;
        if (status === 'in_mediation') {
          if (venda.disputa) continue;
          venda.disputa = Date.now();
          salvarVendas();
          logStaff(Cores.erro, '⚖️ Cliente abriu uma disputa no Mercado Pago', {
            Cliente: `<@${venda.userId}>`, Produto: venda.produtoNome, Valor: reais(venda.valorFinal),
            Pedido: venda.numero && `nº ${venda.numero}`, Pagamento: `\`${venda.id}\``,
          }, 'Responda a disputa no painel do Mercado Pago. Se o cliente ganhar, o bot aplica o reembolso sozinho.');
          continue;
        }
        await aplicarReembolso(venda, { origem: status === 'charged_back' ? 'contestacao' : 'mercadopago' });
      }
    }
  } finally {
    verificandoReembolsos = false;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// RELATÓRIO
// ═══════════════════════════════════════════════════════════════════════════
const PERIODOS = {
  hoje:       'Hoje',
  ontem:      'Ontem',
  '7d':       'Últimos 7 dias',
  '30d':      'Últimos 30 dias',
  mes:        'Este mês',
  mespassado: 'Mês passado',
  ano:        'Este ano',
  tudo:       'Desde o início',
};

/** [início, fim) do período em ms, contando os dias no horário de Brasília. */
function intervaloDoPeriodo(chave) {
  const agora = Date.now();
  const br    = new Date(agora - FUSO_BRASILIA_MS);
  const [a, m, d] = [br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate()];
  const dia = (ano, mes, diaDoMes) => Date.UTC(ano, mes, diaDoMes) + FUSO_BRASILIA_MS; // 00:00 em Brasília
  switch (chave) {
    case 'hoje':       return [dia(a, m, d), agora + 1];
    case 'ontem':      return [dia(a, m, d - 1), dia(a, m, d)];
    case '7d':         return [agora - 7 * 86_400_000, agora + 1];
    case '30d':        return [agora - 30 * 86_400_000, agora + 1];
    case 'mes':        return [dia(a, m, 1), agora + 1];
    case 'mespassado': return [dia(a, m - 1, 1), dia(a, m, 1)];
    case 'ano':        return [dia(a, 0, 1), agora + 1];
    default:           return [0, agora + 1];
  }
}

function embedRelatorio(chave) {
  const [inicio, fim] = intervaloDoPeriodo(chave);
  const lista   = vendas().filter(v => v.data >= inicio && v.data < fim);
  const pagas   = lista.filter(v => !v.gratis);
  const reemb   = pagas.filter(v => v.reembolso);
  const soma    = (l, f) => l.reduce((acc, v) => acc + f(v), 0);
  const bruto   = soma(pagas, v => v.valorFinal);
  const devolvido = soma(reemb, v => v.valorFinal);
  const comissoesPeriodo = comissoes().filter(c => c.data >= inicio && c.data < fim && !c.estornada);

  const porProduto = new Map();
  for (const v of pagas.filter(x => !x.reembolso)) {
    const p = porProduto.get(v.produtoNome) ?? { qtd: 0, valor: 0 };
    p.qtd += 1; p.valor += v.valorFinal;
    porProduto.set(v.produtoNome, p);
  }
  const topProdutos = [...porProduto.entries()].sort((x, y) => y[1].valor - x[1].valor).slice(0, 5)
    .map(([nome, p], i) => `**${i + 1}.** ${nome}: ${p.qtd} venda(s), ${reais(p.valor)}`);

  const porCupom = new Map();
  for (const v of lista.filter(x => x.cupom)) porCupom.set(v.cupom, (porCupom.get(v.cupom) ?? 0) + 1);
  const topCupons = [...porCupom.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5)
    .map(([cod, n]) => `**${cod}**: ${n} uso(s)`);

  const primeira = vendas()[0]?.data;
  const descricao = [
    chave === 'tudo' ? null : `<t:${Math.floor(inicio / 1000)}:f> até <t:${Math.floor(Math.min(fim, Date.now()) / 1000)}:f>`,
    primeira ? `-# Histórico registrado desde <t:${Math.floor(primeira / 1000)}:d>.` : '-# Nenhuma venda registrada ainda.',
  ].filter(Boolean).join('\n');

  const e = embed(Cores.padrao, `📊 Relatório: ${PERIODOS[chave]}`, descricao).addFields(
    { name: 'Faturamento', value: reais(bruto), inline: true },
    { name: 'Reembolsos', value: `${reemb.length} (${reais(devolvido)})`, inline: true },
    { name: 'Líquido', value: `**${reais(bruto - devolvido)}**`, inline: true },
    { name: 'Vendas pagas', value: String(pagas.length), inline: true },
    { name: 'Ticket médio', value: pagas.length ? reais(bruto / pagas.length) : '—', inline: true },
    { name: 'Resgates grátis', value: String(lista.length - pagas.length), inline: true },
    { name: 'Descontos dados', value: reais(soma(lista, v => v.valorOriginal - v.valorFinal)), inline: true },
    { name: 'Clientes', value: String(new Set(lista.map(v => v.userId)).size), inline: true },
    { name: 'Comissões geradas', value: reais(soma(comissoesPeriodo, c => c.valor)), inline: true },
  );
  if (topProdutos.length) e.addFields({ name: 'Produtos mais vendidos', value: topProdutos.join('\n') });
  if (topCupons.length)   e.addFields({ name: 'Cupons mais usados', value: topCupons.join('\n') });
  return e.setFooter({ text: 'Valores pagos pelos clientes, sem as taxas do Mercado Pago.' });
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
  [i => i.isButton() && i.customId.startsWith(ID.PAGINA_MENU),   soCarrinhoNovo(i =>
    i.update(telaMenuPara(i.member, false, parseInt(i.customId.slice(ID.PAGINA_MENU.length), 10) || 0)))],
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

/*
 * Comissão: { staffId, valor, produto, comprador, pagamento, data,
 *             paga?, pagaEm?     (marcada pelo /pagarcomissao),
 *             estornada?         (venda reembolsada),
 *             descontada? }      (estornada depois de paga: já abatida num /pagarcomissao)
 */
const somaValores = lista => lista.reduce((acc, c) => acc + c.valor, 0);

/** O que falta pagar a um staff: comissões em aberto menos as estornadas depois de pagas. */
function saldoComissoes(lista) {
  const aReceber   = lista.filter(c => !c.paga && !c.estornada);
  const aDescontar = lista.filter(c => c.paga && c.estornada && !c.descontada);
  return { aReceber, aDescontar, saldo: somaValores(aReceber) - somaValores(aDescontar) };
}

function embedComissoes(titulo, lista, mostrarComprador) {
  const { aDescontar, saldo } = saldoComissoes(lista);
  const pagas  = lista.filter(c => c.paga);
  const linhas = lista.slice(-10).reverse().map(c => {
    const icone = c.estornada ? '↩️' : c.paga ? '✅' : '⏳';
    const data  = new Date(c.data).toLocaleDateString('pt-BR');
    return `${icone} **${reais(c.valor)}** — ${c.produto}${mostrarComprador ? ` | Comprador: <@${c.comprador}>` : ''} | ${data}`;
  });
  const e = embed(Cores.sucesso, titulo, linhas.join('\n')).addFields(
    { name: 'A receber', value: `**${reais(saldo)}**`, inline: true },
    { name: 'Já pago', value: reais(somaValores(pagas)), inline: true },
  );
  if (aDescontar.length) {
    e.addFields({ name: 'Estornos a descontar', value: `${reais(somaValores(aDescontar))} (vendas reembolsadas depois do pagamento)`, inline: false });
  }
  return e.setFooter({ text: 'Últimas 10 comissões • ⏳ a receber  ✅ paga  ↩️ estornada (venda reembolsada)' });
}

const VALOR_INVALIDO = 'Valor inválido. Use o formato **49,99** (ou 49.99).';

/**
 * Lê as regras opcionais de /cupom e /editarcupom. Só entra em `mudancas` o
 * que foi preenchido. Na edição, "-" e 0 tiram a regra.
 */
function lerRegrasCupom(interaction, { edicao = false } = {}) {
  const op = interaction.options;
  const mudancas = {};

  const validade = op.getString('validade')?.trim();
  if (validade && edicao && validade === '-') mudancas.expiraEm = null;
  else if (validade) {
    const ms = lerValidade(validade);
    if (!ms) return { erro: VALIDADE_INVALIDA };
    if (ms <= Date.now()) return { erro: 'Essa validade já passou. Escolha uma data no futuro.' };
    mudancas.expiraEm = ms;
  }

  const usos = op.getInteger('usos');
  if (usos !== null) mudancas.limiteUsos = usos || null;

  const porPessoa = op.getInteger('por_pessoa');
  if (porPessoa !== null) mudancas.porPessoa = porPessoa;

  const minimo = op.getString('valor_minimo')?.trim();
  if (minimo && edicao && minimo === '-') mudancas.valorMinimo = null;
  else if (minimo) {
    const valor = lerReais(minimo);
    if (!valor) return { erro: VALOR_INVALIDO };
    mudancas.valorMinimo = valor;
  }

  const produtoId = op.getInteger('produto');
  if (produtoId) {
    if (!buscarProduto(produtoId)) return { erro: `Produto \`${produtoId}\` não encontrado. Veja os IDs em \`/listarprodutos\`.` };
    mudancas.produtoId = produtoId;
  } else if (produtoId === 0) mudancas.produtoId = null;

  return { mudancas };
}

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
      .addChoices({ name: 'Arquivo (anexo)', value: 'anexo' }, { name: 'Cargo', value: 'cargo' }, { name: 'Chave / licença', value: 'chave' }))
    .addAttachmentOption(o => o.setName('arquivo').setDescription('Arquivo do produto (tipo Arquivo)'))
    .addRoleOption(o => o.setName('cargo').setDescription('Cargo entregue (tipo Cargo)'))
    .addStringOption(o => o.setName('emoji').setDescription('Emoji do produto'))
    .addStringOption(o => o.setName('descricao').setDescription('Descrição curta, mostrada na tela do produto').setMaxLength(MAX_DESCRICAO))
    .addAttachmentOption(o => o.setName('imagem').setDescription('Imagem do produto (PNG/JPG), mostrada ao lado do nome'))
    .addIntegerOption(o => o.setName('estoque').setDescription('Unidades à venda (vazio = ilimitado; chaves usam /addchaves)').setMinValue(0)),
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
      estoque: tipo === 'chave' ? null : interaction.options.getInteger('estoque'),
    };
    if (tipo === 'chave') Object.assign(produto, { conteudo: 'chaves', pendente: false, chaves: [] });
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

    if (tipo === 'chave') {
      return responder(interaction, `${criado}\nAgora adicione as chaves com \`/addchaves id:${produto.id}\`. ` +
        'Cada venda entrega uma chave diferente na DM; sem chaves, o produto aparece como esgotado.');
    }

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
    if (produto.tipo === 'chave' && (arquivo || cargo || conteudo)) {
      return responder(interaction, 'Este produto é do tipo **Chave**: gerencie as chaves com `/addchaves`, `/removerchaves` e `/estoque`.');
    }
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
        : p.tipo === 'anexo' && resolverArquivoLocal(p.conteudo) ? ' 💾'
        : p.conteudo?.startsWith('http') ? ' 🔗' : '';
      const livre   = estoqueLivre(p);
      const estoque = !Number.isFinite(livre) ? '' : livre === 0 ? ' | 📦 **esgotado**' : ` | 📦 ${livre}`;
      return `**[${p.id}]** ${emoji}${p.nome} — ${reais(p.valor)} | ${tipoLabel(p.tipo)}${estoque}${status}`;
    });
    await interaction.reply({
      embeds: [embed(Cores.aviso, 'Produtos cadastrados', linhas.join('\n').slice(0, 4096))
        .setFooter({ text: '💾 arquivo local  🔗 URL (legado)  📦 estoque livre  ⚠️ sem arquivo/cargo, fora da loja' })],
      flags: EFEMERO,
    });
  }),

  comando(new SlashCommandBuilder()
    .setName('cupom')
    .setDescription('Cria um cupom de desconto (Admin)')
    .addStringOption(o => o.setName('codigo').setDescription('Código do cupom (ex: PROMO10)').setRequired(true).setMaxLength(20))
    .addIntegerOption(o => o.setName('desconto').setDescription('Desconto em % (100 = produto grátis)').setRequired(true).setMinValue(1).setMaxValue(100))
    .addStringOption(o => o.setName('validade').setDescription('Até quando vale: 31/12/2026, 31/12/2026 18:00, 7d, 12h ou 30min').setMaxLength(30))
    .addIntegerOption(o => o.setName('usos').setDescription('Limite total de usos (vazio = sem limite)').setMinValue(1))
    .addIntegerOption(o => o.setName('por_pessoa').setDescription('Quantas vezes cada cliente pode usar (padrão 1)').setMinValue(1).setMaxValue(1000))
    .addStringOption(o => o.setName('valor_minimo').setDescription('Valor mínimo do produto em R$ (ex.: 20,00)').setMaxLength(20))
    .addIntegerOption(o => o.setName('produto').setDescription('ID do único produto em que o cupom vale (vazio = todos)').setMinValue(1)),
  async interaction => {
    const cod   = interaction.options.getString('codigo').toUpperCase().trim();
    const todos = cupons();
    if (todos[cod]) return responder(interaction, `O cupom **${cod}** já existe. Use \`/editarcupom\` para mudá-lo.`);

    const regras = lerRegrasCupom(interaction);
    if (regras.erro) return responder(interaction, regras.erro);
    todos[cod] = {
      desconto: interaction.options.getInteger('desconto'),
      usados: [], criadoEm: Date.now(), ativo: true,
      expiraEm: null, limiteUsos: null, porPessoa: 1, valorMinimo: null, produtoId: null,
      ...regras.mudancas,
    };
    gravar('cupons', todos);
    const resumo = resumoCupom(cod, todos[cod]);
    logAdmin(interaction, 'Cupom criado', { Cupom: resumo });
    await responder(interaction, `Cupom criado!\n${resumo}`);
  }),

  comando(new SlashCommandBuilder()
    .setName('editarcupom')
    .setDescription('Edita as regras de um cupom (Admin)')
    .addStringOption(o => o.setName('codigo').setDescription('Código do cupom').setRequired(true))
    .addIntegerOption(o => o.setName('desconto').setDescription('Novo desconto em %').setMinValue(1).setMaxValue(100))
    .addStringOption(o => o.setName('validade').setDescription('31/12/2026, 31/12/2026 18:00, 7d, 12h, 30min ("-" = não expira)').setMaxLength(30))
    .addIntegerOption(o => o.setName('usos').setDescription('Limite total de usos (0 = sem limite)').setMinValue(0))
    .addIntegerOption(o => o.setName('por_pessoa').setDescription('Quantas vezes cada cliente pode usar').setMinValue(1).setMaxValue(1000))
    .addStringOption(o => o.setName('valor_minimo').setDescription('Valor mínimo do produto em R$ ("-" = sem mínimo)').setMaxLength(20))
    .addIntegerOption(o => o.setName('produto').setDescription('ID do único produto em que vale (0 = todos)').setMinValue(0))
    .addBooleanOption(o => o.setName('ativo').setDescription('False pausa o cupom; true reativa')),
  async interaction => {
    const cod   = interaction.options.getString('codigo').toUpperCase().trim();
    const todos = cupons();
    const cupom = todos[cod];
    if (!cupom) return responder(interaction, `Cupom **${cod}** não encontrado.`);

    const regras = lerRegrasCupom(interaction, { edicao: true });
    if (regras.erro) return responder(interaction, regras.erro);
    const desconto = interaction.options.getInteger('desconto');
    const ativo    = interaction.options.getBoolean('ativo');
    if (desconto !== null) regras.mudancas.desconto = desconto;
    if (ativo !== null)    regras.mudancas.ativo = ativo;
    if (!Object.keys(regras.mudancas).length) return responder(interaction, 'Nada para mudar: preencha pelo menos uma opção.');

    Object.assign(cupom, regras.mudancas);
    gravar('cupons', todos);
    const resumo = resumoCupom(cod, cupom);
    logAdmin(interaction, 'Cupom editado', { Cupom: resumo, Mudou: Object.keys(regras.mudancas).join(', ') });
    await responder(interaction, `Cupom atualizado!\n${resumo}`);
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
    .setDescription('Lista todos os cupons (Admin)'),
  async interaction => {
    const todos    = Object.entries(cupons());
    const lista    = todos.filter(([, c]) => !c.userId);
    const pessoais = todos.length - lista.length;
    if (!lista.length && !pessoais) return responder(interaction, 'Nenhum cupom cadastrado.');
    const linhas = lista.map(([cod, c]) => resumoCupom(cod, c));
    if (pessoais) linhas.push(`-# + ${pessoais} cupom(ns) pessoal(is) de agradecimento por avaliação.`);
    // Uma descrição de embed aceita até 4096 caracteres
    let texto = '';
    for (const [i, l] of linhas.entries()) {
      if (texto.length + l.length > 3900) { texto += `\n… e mais ${linhas.length - i} cupom(ns).`; break; }
      texto += (texto ? '\n' : '') + l;
    }
    await interaction.reply({
      embeds: [embed(Cores.sucesso, 'Cupons', texto)
        .setFooter({ text: '✅ ativo  ⏸️ pausado  ⌛ expirado  🚫 esgotado' })],
      flags: EFEMERO,
    });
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
    if (produto.tipo !== 'anexo')    return responder(interaction, `O produto **${produto.nome}** não é um arquivo.${produto.tipo === 'chave' ? ' Para chaves, veja `/estoque`.' : ''}`);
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

  // ─── Estoque e chaves ────────────────────────────────────────────────────
  comando(new SlashCommandBuilder()
    .setName('estoque')
    .setDescription('Mostra ou muda o estoque de um produto (Admin)')
    .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
    .addIntegerOption(o => o.setName('quantidade').setDescription('Novo estoque (não vale para chaves: use /addchaves)').setMinValue(0))
    .addBooleanOption(o => o.setName('ilimitado').setDescription('True tira o limite de estoque')),
  async interaction => {
    const produto    = buscarProduto(interaction.options.getInteger('id'));
    const quantidade = interaction.options.getInteger('quantidade');
    const ilimitado  = interaction.options.getBoolean('ilimitado');
    if (!produto) return responder(interaction, 'Produto não encontrado.');

    if (quantidade === null && !ilimitado) {
      const reservas = reservasDoProduto(produto.id);
      const extra    = reservas && estoqueLimitado(produto) ? ` (${reservas} reservada(s) em Pix abertos ou entregas pendentes)` : '';
      if (produto.tipo !== 'chave') {
        return responder(interaction, `**${produto.nome}**: estoque ${estoqueLimitado(produto) ? `**${produto.estoque}**${extra}` : '**ilimitado**'}.`);
      }
      const chaves = produto.chaves ?? [];
      return interaction.reply({
        content: `**${produto.nome}**: **${chaves.length}** chave(s) em estoque${extra}.` + (chaves.length ? ' A lista está no arquivo abaixo.' : ''),
        files: chaves.length ? [new AttachmentBuilder(Buffer.from(chaves.join('\n'), 'utf8'), { name: `chaves_produto_${produto.id}.txt` })] : [],
        flags: EFEMERO,
      });
    }

    if (produto.tipo === 'chave') return responder(interaction, 'O estoque de um produto de chaves é a quantidade de chaves: use `/addchaves` e `/removerchaves`.');
    const antes = estoqueLimitado(produto) ? produto.estoque : 'ilimitado';
    produto.estoque = ilimitado ? null : quantidade;
    gravar('produtos', produtos());
    const depois = estoqueLimitado(produto) ? produto.estoque : 'ilimitado';
    logAdmin(interaction, 'Estoque alterado', { Produto: `${produto.nome} (ID ${produto.id})`, Estoque: `${antes} → ${depois}` });
    await responder(interaction, `Estoque de **${produto.nome}**: ${antes} → **${depois}**.`);
  }),

  comando(new SlashCommandBuilder()
    .setName('addchaves')
    .setDescription('Adiciona chaves/licenças a um produto do tipo Chave (Admin)')
    .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
    .addStringOption(o => o.setName('chaves').setDescription('Chaves separadas por vírgula ou ponto e vírgula'))
    .addAttachmentOption(o => o.setName('arquivo').setDescription('Arquivo .txt com uma chave por linha')),
  async interaction => {
    const produto = buscarProduto(interaction.options.getInteger('id'));
    const texto   = interaction.options.getString('chaves');
    const arquivo = interaction.options.getAttachment('arquivo');
    if (!produto) return responder(interaction, 'Produto não encontrado.');
    if (produto.tipo !== 'chave') return responder(interaction, `O produto **${produto.nome}** não é do tipo Chave.`);
    if (!texto && !arquivo) return responder(interaction, 'Informe as chaves na opção **chaves** ou anexe um **arquivo** .txt.');
    if (arquivo && arquivo.size > 1_000_000) return responder(interaction, 'O arquivo passa de 1 MB.');
    await interaction.deferReply({ flags: EFEMERO });

    let bruto = texto ?? '';
    if (arquivo) {
      try {
        const res = await axios.get(arquivo.url, { responseType: 'text', timeout: 30_000 });
        bruto += '\n' + String(res.data);
      } catch (e) { return interaction.editReply(`Não consegui ler o arquivo: ${e.message}`); }
    }
    const lidas = bruto.split(/[\r\n,;]+/).map(c => c.trim()).filter(Boolean);
    // Ignora repetidas: já em estoque, já vendidas ou duplicadas na própria lista
    const usadas = new Set([...(produto.chaves ?? []), ...vendas().map(v => v.chave).filter(Boolean)]);
    const novas  = [];
    for (const c of lidas) if (!usadas.has(c)) { usadas.add(c); novas.push(c); }
    if (!novas.length) return interaction.editReply(`Nenhuma chave nova: ${lidas.length ? 'todas já estavam em estoque ou foram vendidas' : 'não encontrei chaves no texto'}.`);

    produto.chaves = [...(produto.chaves ?? []), ...novas];
    gravar('produtos', produtos());
    logAdmin(interaction, 'Chaves adicionadas', { Produto: `${produto.nome} (ID ${produto.id})`, Adicionadas: novas.length, Estoque: produto.chaves.length });
    const ignoradas = lidas.length - novas.length;
    await interaction.editReply(`**${novas.length}** chave(s) adicionada(s) a **${produto.nome}**. Estoque: **${produto.chaves.length}**.` +
      (ignoradas ? `\n${ignoradas} repetida(s) ignorada(s).` : ''));
  }),

  comando(new SlashCommandBuilder()
    .setName('removerchaves')
    .setDescription('Remove chaves do estoque de um produto (Admin)')
    .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
    .addStringOption(o => o.setName('chave').setDescription('Chave a remover'))
    .addBooleanOption(o => o.setName('todas').setDescription('True remove todas as chaves do estoque')),
  async interaction => {
    const produto = buscarProduto(interaction.options.getInteger('id'));
    const chave   = interaction.options.getString('chave')?.trim();
    const todas   = interaction.options.getBoolean('todas');
    if (!produto) return responder(interaction, 'Produto não encontrado.');
    if (produto.tipo !== 'chave') return responder(interaction, `O produto **${produto.nome}** não é do tipo Chave.`);
    const lista = produto.chaves ?? [];

    let removidas;
    if (todas) {
      removidas = lista.length;
      produto.chaves = [];
    } else if (chave) {
      const idx = lista.indexOf(chave);
      if (idx === -1) return responder(interaction, 'Essa chave não está no estoque.');
      lista.splice(idx, 1);
      removidas = 1;
    } else {
      return responder(interaction, 'Informe a **chave** a remover ou use **todas:True**.');
    }
    gravar('produtos', produtos());
    logAdmin(interaction, 'Chaves removidas', { Produto: `${produto.nome} (ID ${produto.id})`, Removidas: removidas, Estoque: produto.chaves.length });
    await responder(interaction, `**${removidas}** chave(s) removida(s). Estoque de **${produto.nome}**: **${produto.chaves.length}**.`);
  }),

  // ─── Relatório e comissões ───────────────────────────────────────────────
  comando(new SlashCommandBuilder()
    .setName('relatorio')
    .setDescription('Relatório de vendas e faturamento (Admin)')
    .addStringOption(o => o.setName('periodo').setDescription('Período (padrão: este mês)')
      .addChoices(...Object.entries(PERIODOS).map(([value, name]) => ({ name, value })))),
  async interaction => {
    const periodo = interaction.options.getString('periodo') ?? 'mes';
    await interaction.reply({ embeds: [embedRelatorio(periodo)], flags: EFEMERO });
  }),

  comando(new SlashCommandBuilder()
    .setName('pagarcomissao')
    .setDescription('Marca como pagas as comissões de um membro da staff (Admin)')
    .addUserOption(o => o.setName('staff').setDescription('Membro da staff').setRequired(true))
    .addStringOption(o => o.setName('observacao').setDescription('Ex.: "Pix enviado em 10/12"').setMaxLength(200)),
  async interaction => {
    const staff = interaction.options.getUser('staff');
    const obs   = interaction.options.getString('observacao');
    const lista = comissoes();
    const { aReceber, aDescontar, saldo } = saldoComissoes(lista.filter(c => c.staffId === staff.id));
    if (!aReceber.length && !aDescontar.length) return responder(interaction, `<@${staff.id}> não tem comissões a receber.`);
    if (saldo < 0) {
      return responder(interaction, `Os estornos de <@${staff.id}> (${reais(somaValores(aDescontar))}) são maiores que as comissões a receber ` +
        `(${reais(somaValores(aReceber))}). Nada foi marcado: o desconto fica para quando houver comissões suficientes.`);
    }

    const agora = Date.now();
    for (const c of aReceber)   Object.assign(c, { paga: true, pagaEm: agora });
    for (const c of aDescontar) c.descontada = agora;
    gravar('comissoes', lista);

    const conta = aDescontar.length
      ? `${reais(somaValores(aReceber))} em comissões − ${reais(somaValores(aDescontar))} de estornos = **${reais(saldo)}**`
      : `**${reais(saldo)}** (${aReceber.length} comissão(ões))`;
    logAdmin(interaction, 'Comissões pagas', { Staff: `<@${staff.id}>`, Valor: conta, Observação: obs });
    staff.send(`💰 Suas comissões foram pagas: ${conta}.${obs ? `\nObservação: ${obs}` : ''}`).catch(() => {});
    await responder(interaction, `Comissões de <@${staff.id}> marcadas como pagas: ${conta}.\nPague esse valor por fora (o bot só registra).`);
  }),

  // ─── Reembolso ───────────────────────────────────────────────────────────
  comando(new SlashCommandBuilder()
    .setName('reembolsar')
    .setDescription('Devolve o dinheiro de uma venda pelo Mercado Pago (Admin)')
    .addStringOption(o => o.setName('venda').setDescription('Nº do pedido ou ID do pagamento (estão no comprovante e no log)').setRequired(true))
    .addStringOption(o => o.setName('motivo').setDescription('Aparece para o cliente na DM').setMaxLength(300))
    .addBooleanOption(o => o.setName('remover_cargo').setDescription('Produto de cargo: tirar o cargo do cliente (padrão: sim)')),
  async interaction => {
    const venda = acharVenda(interaction.options.getString('venda'));
    const motivo = interaction.options.getString('motivo');
    if (!venda) return responder(interaction, 'Venda não encontrada. Use o nº do pedido ou o ID do pagamento (vendas anteriores a esta atualização só aparecem se forem dos últimos 30 dias).');
    if (venda.reembolso) return responder(interaction, `Essa venda já foi reembolsada <t:${Math.floor(venda.reembolso.em / 1000)}:R>.`);
    if (venda.gratis) return responder(interaction, 'Essa venda foi um resgate grátis: não há valor para devolver.');
    await interaction.deferReply({ flags: EFEMERO });

    try {
      await reembolsarMP(venda.id);
    } catch (e) {
      const detalhe = e.response?.data?.message ?? e.message;
      logStaff(Cores.erro, '🛑 Reembolso recusado pelo Mercado Pago', { Pagamento: `\`${venda.id}\``, Erro: detalhe, Por: `<@${interaction.user.id}>` });
      return interaction.editReply(`O Mercado Pago recusou o reembolso: \`${detalhe}\`\nMotivos comuns: saldo insuficiente na conta, pagamento com mais de 180 dias ou já reembolsado no painel.`);
    }

    const r = await aplicarReembolso(venda, {
      origem: 'comando', motivo, porId: interaction.user.id,
      removerCargo: interaction.options.getBoolean('remover_cargo') ?? true,
    });
    if (!r) return interaction.editReply('Reembolso feito no Mercado Pago (a verificação automática já tinha registrado).');
    const linhas = [
      `↩️ **${reais(venda.valorFinal)}** devolvido a <@${venda.userId}> (${venda.produtoNome}).`,
      r.comissao && `Comissão de ${reais(r.comissao.valor)} estornada${r.comissao.paga ? ' (já paga: será descontada no próximo /pagarcomissao)' : ''}.`,
      r.cargoRemovido && `Cargo removido: ${r.cargoRemovido}.`,
      r.avisado ? 'Cliente avisado por DM.' : 'Não consegui avisar o cliente por DM.',
    ].filter(Boolean);
    await interaction.editReply(linhas.join('\n'));
  }),

  // ─── Bloqueio de clientes ────────────────────────────────────────────────
  comando(new SlashCommandBuilder()
    .setName('bloquear')
    .setDescription('Impede alguém de comprar na loja (Admin)')
    .addUserOption(o => o.setName('usuario').setDescription('Quem bloquear').setRequired(true))
    .addStringOption(o => o.setName('motivo').setDescription('Só a staff vê').setMaxLength(200)),
  async interaction => {
    const usuario = interaction.options.getUser('usuario');
    const motivo  = interaction.options.getString('motivo');
    if (bloqueados()[usuario.id]) return responder(interaction, `<@${usuario.id}> já está bloqueado.`);
    bloquearUsuario(usuario.id, motivo, interaction.user.id);
    logAdmin(interaction, 'Cliente bloqueado', { Cliente: `<@${usuario.id}>`, Motivo: motivo });
    await responder(interaction, `🚫 <@${usuario.id}> não pode mais comprar na loja.`);
  }),

  comando(new SlashCommandBuilder()
    .setName('desbloquear')
    .setDescription('Libera alguém bloqueado a comprar de novo (Admin)')
    .addUserOption(o => o.setName('usuario').setDescription('Quem desbloquear').setRequired(true)),
  async interaction => {
    const usuario = interaction.options.getUser('usuario');
    const todos   = bloqueados();
    if (!todos[usuario.id]) return responder(interaction, `<@${usuario.id}> não está bloqueado.`);
    delete todos[usuario.id];
    gravar('bloqueados', todos);
    logAdmin(interaction, 'Cliente desbloqueado', { Cliente: `<@${usuario.id}>` });
    await responder(interaction, `✅ <@${usuario.id}> pode comprar de novo.`);
  }),

  comando(new SlashCommandBuilder()
    .setName('bloqueados')
    .setDescription('Lista quem está bloqueado na loja (Admin)'),
  async interaction => {
    const lista = Object.entries(bloqueados());
    if (!lista.length) return responder(interaction, 'Ninguém está bloqueado.');
    const linhas = lista.map(([id, b]) =>
      `<@${id}> — <t:${Math.floor(b.em / 1000)}:d>${b.por ? ` por <@${b.por}>` : ' (automático)'}${b.motivo ? ` | ${b.motivo}` : ''}`);
    await interaction.reply({ embeds: [embed(Cores.erro, 'Clientes bloqueados', linhas.join('\n').slice(0, 4096))], flags: EFEMERO });
  }),

  // ─── Abrir e fechar a loja ───────────────────────────────────────────────
  comando(new SlashCommandBuilder()
    .setName('bloquearvendas')
    .setDescription('Paralisa as vendas até o /abrirvendas (Admin)')
    .addStringOption(o => o.setName('motivo').setDescription('Aparece para os clientes (ex.: "Manutenção")').setMaxLength(200)),
  async interaction => {
    const motivo = interaction.options.getString('motivo');
    const l = loja();
    const jaFechada = l.fechada;
    Object.assign(l, { fechada: true, motivo: motivo ?? null, por: interaction.user.id, em: Date.now() });
    gravar('loja', l);
    logAdmin(interaction, jaFechada ? 'Motivo do fechamento alterado' : '🔒 Vendas paralisadas', { Motivo: motivo });
    await responder(interaction, `🔒 Vendas paralisadas${motivo ? ` (motivo: ${motivo})` : ''}.\n` +
      'Ninguém abre carrinho nem gera Pix novo. Pix que já foram gerados continuam valendo e são entregues normalmente. Use `/abrirvendas` para reabrir.');
  }),

  comando(new SlashCommandBuilder()
    .setName('abrirvendas')
    .setDescription('Reabre as vendas depois do /bloquearvendas (Admin)'),
  async interaction => {
    const l = loja();
    if (!l.fechada) return responder(interaction, 'As vendas já estão abertas.');
    const desde = l.em;
    gravar('loja', { fechada: false });
    logAdmin(interaction, '🔓 Vendas reabertas', { 'Fechada desde': desde && `<t:${Math.floor(desde / 1000)}:f>` });
    await responder(interaction, '🔓 Vendas reabertas!');
  }),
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
    try { importarVendas(); }
    catch (e) { console.error('[Vendas/Histórico] Erro ao criar vendas.json:', e); }
    try { await retomarPagamentos(); }
    catch (e) { console.error('[Vendas/Pix] Erro ao retomar pagamentos:', e); }
    limparCuponsPessoais();
    setInterval(verificarPendentes, POLL_INTERVAL_SEG * 1000);
    setInterval(() => verificarReembolsosMP().catch(e => console.error('[Vendas/Reembolso]', e)), VERIFICAR_REEMBOLSOS_MIN * 60_000);
    setInterval(limparCuponsPessoais, 3600_000);
    setInterval(() => varrerCarrinhos().catch(e => console.error('[Vendas/Inatividade]', e)), 60_000);
  });

  return { commands: COMANDOS };
}

module.exports = { registrar };
