// modules/tarefas.js
// TAREFAS PERIÓDICAS: verificação de Pix, reembolsos, limpezas, monitor de RAM,
// inatividade dos tickets, ranking semanal da staff e fim das promoções.
// Cada timer fica guardado para o desligamento limpo (pararTarefas).
const { bot } = require('./nucleo/bot');
const { logStaff } = require('./nucleo/logs');
const memoria = require('./nucleo/memoria');
const { verificarPendentes, limparPagamentosAntigos } = require('./servicos/pagamentos');
const { verificarReembolsosMP } = require('./servicos/reembolsos');
const { limparCuponsPessoais } = require('./servicos/cupons');
const { varrerCarrinhos } = require('./carrinho/inatividade');
const { limparCooldowns } = require('./servicos/youtube');
const { varrerTicketsInativos } = require('./servicos/tickets');
const { verificarRankingSemanal } = require('./servicos/ranking');
const { encerrarPromocoesVencidas } = require('./servicos/promocoes');
const {
  Cores, POLL_INTERVAL_SEG, VERIFICAR_REEMBOLSOS_MIN, MONITOR_RAM_MIN, ALERTA_RAM_MB,
} = require('../shared/constants');

const timers = [];

/** Canais de DM ficam no cache para sempre (o discord.js não limpa): tira os de clientes. */
const limparCanaisDM = () => bot().channels.cache.sweep(c => c.isDMBased());

function tarefaDeHora() {
  limparCuponsPessoais();
  limparPagamentosAntigos();
  limparCanaisDM();
  limparCooldowns();
}

async function tarefaDe10Min() {
  try { encerrarPromocoesVencidas(); } catch (e) { console.error('[Vendas/Promoções]', e); }
  await varrerTicketsInativos().catch(e => console.error('[Tickets/Inatividade]', e));
  await verificarRankingSemanal().catch(e => console.error('[Tickets/Ranking]', e));
}

function iniciarTarefas() {
  tarefaDe10Min();
  timers.push(
    setInterval(verificarPendentes, POLL_INTERVAL_SEG * 1000),
    setInterval(() => verificarReembolsosMP().catch(e => console.error('[Vendas/Reembolso]', e)), VERIFICAR_REEMBOLSOS_MIN * 60_000),
    setInterval(() => { try { tarefaDeHora(); } catch (e) { console.error('[Vendas/Limpeza]', e); } }, 3600_000),
    setInterval(() => varrerCarrinhos().catch(e => console.error('[Vendas/Inatividade]', e)), 60_000),
    setInterval(tarefaDe10Min, 10 * 60_000),
    memoria.iniciarMonitor({
      intervaloMin: MONITOR_RAM_MIN,
      limiteMb:     ALERTA_RAM_MB,
      aoPassar:     m => logStaff(Cores.aviso, '🧠 Uso de memória alto', { RSS: `${m.rss} MB`, Heap: `${m.heapUsado}/${m.heapTotal} MB`, Externo: `${m.externo} MB` },
        'O bot está perto do teto de 100 MB da hospedagem.'),
    }),
  );
}

/** Para as tarefas periódicas (desligamento limpo). */
function pararTarefas() {
  while (timers.length) clearInterval(timers.pop());
}

module.exports = { iniciarTarefas, pararTarefas };
