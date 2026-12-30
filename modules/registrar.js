// modules/registrar.js
// Liga o módulo de vendas ao cliente do Discord: eventos, retomada ao ligar e
// tarefas periódicas. Devolve os comandos de barra para o index.js registrar.
//
// Mapa dos módulos:
//   nucleo/     cliente, HTTP, logs, tempo, fila e monitor de RAM
//   dados/      JSONs (armazenamento e histórico) e arquivos dos produtos
//   servicos/   regras: estoque, cupons, comissões, Mercado Pago, pagamentos,
//               entrega, reembolsos, relatório, emojis, bloqueios, tickets,
//               transcript, Groq, IA do suporte, YouTube, honeypot, anti-links
//               e mensagem de ano novo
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
const { reconciliarTickets, aoApagarCanal } = require('./servicos/tickets');
const { aoMensagem: aoMensagemTicket, cancelarEspera } = require('./servicos/iaTickets');
const { aoMensagem: aoMensagemHoneypot, conferirHoneypot } = require('./servicos/honeypot');
const { aoMensagem: aoMensagemAntilink } = require('./servicos/antilink');
const { iniciarAnoNovo, pararAnoNovo } = require('./servicos/anoNovo');
const { groqDisponivel } = require('./servicos/groq');
const { CARGO_INSCRITO_ID } = require('../shared/constants');
const { esquecerEstado } = require('./carrinho/estado');
const { esquecerAtividade } = require('./carrinho/inatividade');
const { rotearInteracao } = require('./interacoes/rotas');
const { COMANDOS } = require('./comandos');
const { iniciarTarefas, pararTarefas } = require('./tarefas');

function registrar(client) {
  definirBot(client);
  if (!MP_TOKEN) console.warn('[Vendas] MP_TOKEN não definido no .env: o Pix não vai funcionar.');
  if (!groqDisponivel()) console.warn('[YouTube] GROQ_API_KEY não definida no .env: a verificação de inscrito fica desligada.');

  client.on(Events.InteractionCreate, rotearInteracao);
  client.on(Events.MessageCreate, async message => {
    if (!await aoMensagemAntilink(message)) aoMensagemTicket(message);
  });
  client.on(Events.MessageUpdate, (_, message) => {
    if (message.editedTimestamp) return aoMensagemAntilink(message);
  });
  client.on(Events.MessageCreate, aoMensagemHoneypot); // canal-isca: bane contas hackeadas
  client.on(Events.ChannelDelete, canal => {
    esquecerEstado(canal.id); esquecerAtividade(canal.id); cancelarEspera(canal.id); aoApagarCanal(canal);
  });

  client.once(Events.ClientReady, async () => {
    try { await conferirEmojis(client); }
    catch (e) { console.error('[Vendas/Emojis] Erro ao conferir emojis:', e.message); }
    try { importarVendas(); }
    catch (e) { console.error('[Vendas/Histórico] Erro ao criar vendas.json:', e); }
    try { await retomarPagamentos(); }
    catch (e) { console.error('[Vendas/Pix] Erro ao retomar pagamentos:', e); }
    limparCuponsPessoais();
    try { reconciliarTickets(); }
    catch (e) { console.error('[Tickets] Erro ao conferir tickets abertos:', e); }
    conferirCargoInscrito(client);
    conferirHoneypot(client).catch(e => console.error('[Honeypot] Erro ao conferir o canal:', e.message));
    iniciarTarefas();
  });

  client.once(Events.ClientReady, () => {
    iniciarAnoNovo().catch(e => console.error('[AnoNovo] Erro ao agendar:', e));
  });

  return { commands: COMANDOS, parar: () => { pararTarefas(); pararAnoNovo(); } };
}

/** Avisa no console se o bot não consegue entregar o cargo de inscrito. */
function conferirCargoInscrito(client) {
  const cargo = client.guilds.cache.map(g => g.roles.cache.get(CARGO_INSCRITO_ID)).find(Boolean);
  if (!cargo) console.warn(`[YouTube] Cargo de inscrito ${CARGO_INSCRITO_ID} não encontrado nos servidores do bot.`);
  else if (!cargo.editable) console.warn(`[YouTube] O cargo "${cargo.name}" está acima do cargo do bot: suba o cargo do bot para entregá-lo.`);
}

module.exports = { registrar };
