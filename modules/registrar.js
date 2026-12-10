// modules/registrar.js
// Liga o módulo de vendas ao cliente do Discord: eventos, retomada ao ligar e
// tarefas periódicas. Devolve os comandos de barra para o index.js registrar.
//
// Mapa dos módulos:
//   nucleo/     cliente, HTTP, logs, tempo, fila e monitor de RAM
//   dados/      JSONs (armazenamento e histórico) e arquivos dos produtos
//   servicos/   regras: estoque, cupons, comissões, Mercado Pago, pagamentos,
//               entrega, reembolsos, relatório, emojis, bloqueios
//   carrinho/   estado de cada carrinho e fechamento por inatividade
//   interacoes/ botões, menus e formulários (rotas.js distribui)
//   comandos/   comandos de barra
//   telas/      tudo o que o cliente vê
const { Events } = require('discord.js');
const { definirBot } = require('./nucleo/bot');
const { importarVendas } = require('./dados/historico');
const { MP_TOKEN } = require('./servicos/mercadopago');
const { retomarPagamentos } = require('./servicos/pagamentos');
const { limparCuponsPessoais } = require('./servicos/cupons');
const { conferirEmojis } = require('./servicos/emojis');
const { esquecerEstado } = require('./carrinho/estado');
const { esquecerAtividade } = require('./carrinho/inatividade');
const { rotearInteracao } = require('./interacoes/rotas');
const { COMANDOS } = require('./comandos');
const { iniciarTarefas, pararTarefas } = require('./tarefas');

function registrar(client) {
  definirBot(client);
  if (!MP_TOKEN) console.warn('[Vendas] MP_TOKEN não definido no .env: o Pix não vai funcionar.');

  client.on(Events.InteractionCreate, rotearInteracao);
  client.on(Events.ChannelDelete, canal => { esquecerEstado(canal.id); esquecerAtividade(canal.id); });

  client.once(Events.ClientReady, async () => {
    try { await conferirEmojis(client); }
    catch (e) { console.error('[Vendas/Emojis] Erro ao conferir emojis:', e.message); }
    try { importarVendas(); }
    catch (e) { console.error('[Vendas/Histórico] Erro ao criar vendas.json:', e); }
    try { await retomarPagamentos(); }
    catch (e) { console.error('[Vendas/Pix] Erro ao retomar pagamentos:', e); }
    limparCuponsPessoais();
    iniciarTarefas();
  });

  return { commands: COMANDOS, parar: pararTarefas };
}

module.exports = { registrar };
