// modules/servicos/pagamentos.js
// PAGAMENTOS
// Cada Pix fica salvo em data/pagamentos.json, então um reinício do bot não
// perde vendas: a verificação continua e entregas já feitas não se repetem.
//
// status: pendente → aprovado → entregue | falhou
//         pendente → recusado | expirado | cancelado
// Cobrança do /pix (reg.avulso): pendente → aprovado → pago. Não tem entrega e
// o canal nunca é apagado.
const telas = require('../telas');
const { ehV2 } = require('../ui');
const { pagamentos, salvarPagamentos, STATUS_ABERTOS } = require('../dados/armazenamento');
const { registrarVenda } = require('../dados/historico');
const { bot } = require('../nucleo/bot');
const { buscarCanal, apagarCanalDepois } = require('../nucleo/discord');
const { logStaff, camposPagamento } = require('../nucleo/logs');
const { comTrava } = require('./travas');
const { consultarPagamento, cancelarPagamentoMP } = require('./mercadopago');
const { registrarUsoCupom } = require('./cupons');
const { registrarComissao } = require('./comissoes');
const { tentarEntrega, concluirAvulso } = require('./entrega');
const { Cores, TEMPO_FECHAR_CANAL_FALHA_SEG, LEMBRETE_PIX_MIN } = require('../../shared/constants');

const pagamentoAbertoDoCanal = canalId =>
  Object.values(pagamentos()).find(r => r.canalId === canalId && !r.avulso && STATUS_ABERTOS.has(r.status));

/** Troca a tela do carrinho por um estado (ver telas.ESTADOS), no formato da mensagem. */
async function editarMensagemPagamento(reg, nomeEstado, ...args) {
  const canal = await buscarCanal(reg.canalId);
  const msg   = await canal?.messages.fetch(reg.mensagemId).catch(() => null);
  if (!msg) return;
  if (reg.avulso) nomeEstado += 'Avulso';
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
  if (!reg.avulso) apagarCanalDepois(reg.canalId, TEMPO_FECHAR_CANAL_FALHA_SEG);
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
    const guild = bot().guilds.cache.get(reg.guildId);
    if (reg.staffId && guild && reg.valorFinal > 0) {
      await registrarComissao(guild, reg).catch(e => console.error('[Vendas/Comissão] Erro:', e.message));
    }
    reg.contabilizado = true;
    salvarPagamentos();
  }

  await (reg.avulso ? concluirAvulso(reg) : tentarEntrega(reg));
}

/**
 * Cancela um Pix pendente no Mercado Pago. Retorna 'cancelado', 'aprovado' (foi
 * pago antes), outro status se já não estava pendente, ou null se está em uso.
 */
function cancelarPendente(reg) {
  return comTrava(reg.id, async () => {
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
}

/**
 * Pix perto de expirar: avisa o cliente no carrinho, com menção (uma vez só).
 * O aviso some junto com o canal quando a compra termina.
 */
async function lembrarPix(reg) {
  const falta = reg.expiraEm - Date.now();
  if (!LEMBRETE_PIX_MIN || reg.lembrado || falta <= 0 || falta > LEMBRETE_PIX_MIN * 60_000) return;
  reg.lembrado = true;
  salvarPagamentos();
  const canal = await buscarCanal(reg.canalId);
  await canal?.send(telas.lembretePix(reg)).catch(() => {});
}

/** Verifica todos os Pix pendentes. Roda a cada POLL_INTERVAL_SEG. */
let verificandoTodos = false;
async function verificarPendentes() {
  if (verificandoTodos) return;
  verificandoTodos = true;
  try {
    const pendentes = Object.values(pagamentos()).filter(r => r.status === 'pendente' && !r.gratis);
    for (const reg of pendentes) {
      await verificarPagamento(reg.id);
      if (reg.status === 'pendente') await lembrarPix(reg);
    }
  } catch (e) {
    console.error('[Vendas/Pix] Erro na verificação:', e.message);
  } finally {
    verificandoTodos = false;
  }
}

/**
 * Apaga do pagamentos.json os registros encerrados com mais de 30 dias (a
 * venda continua no vendas.json). Roda ao ligar e a cada hora.
 */
function limparPagamentosAntigos() {
  const todos  = pagamentos();
  const limite = Date.now() - 30 * 24 * 3600_000;
  let apagou = false;
  for (const [id, reg] of Object.entries(todos)) {
    if (!STATUS_ABERTOS.has(reg.status) && reg.criadoEm < limite) { delete todos[id]; apagou = true; }
  }
  if (apagou) salvarPagamentos();
}

/** Ao ligar: limpa registros antigos e retoma entregas interrompidas. */
async function retomarPagamentos() {
  limparPagamentosAntigos();
  const todos = pagamentos();

  for (const reg of Object.values(todos)) {
    if (reg.status === 'aprovado') await processarAprovado(reg);
  }
  const pendentes = Object.values(todos).filter(r => r.status === 'pendente').length;
  if (pendentes) console.log(`[Vendas/Pix] Retomando ${pendentes} Pix pendente(s).`);
}

module.exports = {
  pagamentoAbertoDoCanal, verificarPagamento, processarAprovado, cancelarPendente, verificarPendentes,
  limparPagamentosAntigos, retomarPagamentos,
};
