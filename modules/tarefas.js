// modules/tarefas.js
// TAREFAS PERIÓDICAS: verificação de Pix, reembolsos, limpezas e monitor de RAM.
// Cada timer fica guardado para o desligamento limpo (pararTarefas).
const { bot } = require('./nucleo/bot');
const { logStaff } = require('./nucleo/logs');
const memoria = require('./nucleo/memoria');
const { verificarPendentes, limparPagamentosAntigos } = require('./servicos/pagamentos');
const { verificarReembolsosMP } = require('./servicos/reembolsos');
const { limparCuponsPessoais } = require('./servicos/cupons');
const { varrerCarrinhos } = require('./carrinho/inatividade');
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
}

function iniciarTarefas() {
  timers.push(
    setInterval(verificarPendentes, POLL_INTERVAL_SEG * 1000),
    setInterval(() => verificarReembolsosMP().catch(e => console.error('[Vendas/Reembolso]', e)), VERIFICAR_REEMBOLSOS_MIN * 60_000),
    setInterval(() => { try { tarefaDeHora(); } catch (e) { console.error('[Vendas/Limpeza]', e); } }, 3600_000),
    setInterval(() => varrerCarrinhos().catch(e => console.error('[Vendas/Inatividade]', e)), 60_000),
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
