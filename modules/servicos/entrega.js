// modules/servicos/entrega.js
// ENTREGA do produto depois do pagamento aprovado.
const { OverwriteType } = require('discord.js');
const telas = require('../telas');
const { salvarPagamentos, buscarProduto, proximaEntrega } = require('../dados/armazenamento');
const { ticketDoCanal, atualizarTicket } = require('../dados/tickets');
const { buscarVenda, salvarVendas } = require('../dados/historico');
const { montarAttachment } = require('../dados/arquivos');
const { bot } = require('../nucleo/bot');
const { buscarCanal, buscarCargo, buscarMembro, apagarCanalDepois } = require('../nucleo/discord');
const { logStaff, camposPagamento } = require('../nucleo/logs');
const { filaArquivos } = require('../nucleo/fila');
const { comTrava } = require('./travas');
const { baixarEstoque } = require('./estoque');
const { aplicarNiveis } = require('./niveis');
const {
  Cores, CARGO_CLIENTE_ID, LOG_ENTREGAS_ID, TEMPO_FECHAR_CANAL_SEG,
} = require('../../shared/constants');

function tentarEntrega(reg) {
  return comTrava(`entrega:${reg.id}`, async () => {
    if (reg.status === 'entregue') return;

    const guild   = bot().guilds.cache.get(reg.guildId);
    const usuario = await bot().users.fetch(reg.userId).catch(() => null);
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

const DM_FECHADA = 'Não consegui te mandar mensagem privada. Ative **Mensagens diretas** nas configurações de privacidade do servidor e clique em **Tentar novamente**.';

/** Cargo de Cliente (primeira compra) e níveis pelo total gasto. Vale para a loja e para o /pix. */
async function darCargosCliente(membro, reg) {
  // A DM só fala do cargo de Cliente se ele foi mesmo dado
  const cargoCliente = await buscarCargo(membro.guild, CARGO_CLIENTE_ID);
  let ganhouCliente = false;
  if (cargoCliente && !membro.roles.cache.has(cargoCliente.id)) {
    ganhouCliente = await membro.roles.add(cargoCliente).then(() => true)
      .catch(e => { console.error('[Vendas] Erro ao dar cargo de cliente:', e.message); return false; });
  }
  // Níveis 2 e 3 pelo total gasto (a venda já está no histórico). Só uma vez por pagamento.
  let nivel = null;
  if (!reg.niveisConferidos) {
    const { ganhos } = await aplicarNiveis(membro).catch(() => ({ ganhos: [] }));
    nivel = ganhos.at(-1)?.nome ?? null;
    reg.niveisConferidos = true;
  }
  return { ganhouCliente, nivel };
}

/** Entrega o produto. Retorna null se deu certo, ou o motivo da falha. */
async function entregarProduto(guild, usuario, reg) {
  const membro = await buscarMembro(guild, usuario.id);
  if (!membro) return 'O cliente não está mais no servidor.';

  const { ganhouCliente, nivel } = await darCargosCliente(membro, reg);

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
    await usuario.send(telas.comprovante(reg, produto, { cargo: cargo.name, cargoCliente: ganhouCliente, nivel })).catch(() => {});
    return null;
  }

  if (produto.tipo === 'chave') {
    const semEstoque = baixarEstoque(produto, reg);
    if (semEstoque) return semEstoque;
    reg.entregueEm ??= Date.now();
    try {
      await usuario.send(telas.comprovante(reg, produto, { chave: reg.chave, cargoCliente: ganhouCliente, nivel }));
    } catch (e) {
      if (e.code === 50007) return DM_FECHADA;
      return `Erro ao enviar a chave por DM (${e.message}).`;
    }
    return null;
  }

  // Uma entrega de arquivo por vez: o envio carrega o arquivo inteiro na RAM
  return filaArquivos(async () => {
    let anexo;
    try { anexo = await montarAttachment(produto); }
    catch (e) { return `Erro ao carregar o arquivo do produto (${e.message}).`; }
    if (!anexo) return 'O arquivo deste produto não foi encontrado no servidor.';

    reg.entregueEm ??= Date.now();
    try {
      await usuario.send(telas.comprovante(reg, produto, { anexo, cargoCliente: ganhouCliente, nivel }));
    } catch (e) {
      if (e.code === 50007) return DM_FECHADA;
      return `Erro ao enviar o arquivo por DM (${e.message}).`;
    }
    baixarEstoque(produto, reg);
    return null;
  });
}

/**
 * Cobrança do /pix paga: não há produto para entregar. Avisa no canal (que
 * continua aberto) e dá os cargos de cliente, como numa compra da loja.
 */
async function concluirAvulso(reg) {
  reg.status = 'pago';
  salvarPagamentos();
  // Guardado no ticket: o anúncio da venda sai quando ele é encerrado como vendido
  const ticket = ticketDoCanal(reg.canalId);
  if (ticket) atualizarTicket(reg.canalId, { pagos: [...(ticket.pagos ?? []), { id: reg.id, nome: reg.produto.nome }] });
  const canal = await buscarCanal(reg.canalId);
  await canal?.send(telas.avulsoConfirmado(reg))
    .catch(e => console.error(`[Vendas/Pix] Pagamento ${reg.id} aprovado, mas não consegui avisar no canal:`, e.message));

  const guild  = bot().guilds.cache.get(reg.guildId);
  const membro = guild && await buscarMembro(guild, reg.userId);
  if (membro) {
    await darCargosCliente(membro, reg);
    salvarPagamentos();
  }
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

/** Pede a avaliação na DM (ver interacoes/avaliacao.js). */
async function enviarAvaliacaoDM(usuario, produto, guildId, numero) {
  await usuario.send(telas.avaliacaoPedido(produto, guildId, numero));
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

module.exports = { tentarEntrega, concluirAvulso, enviarLogEntrega };
