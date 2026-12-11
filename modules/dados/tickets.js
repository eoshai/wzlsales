// modules/dados/tickets.js
// TICKETS ABERTOS (data/tickets.json)
// { contador, abertos: { [canalId]: { canalId, numero, userId, motivo, staffId, abertoEm, mensagemId } } }
// Só os abertos ficam aqui: o ticket fechado vai para o log (com o transcript)
// e sai do arquivo, então ele não cresce com o tempo.
const { ler, gravar } = require('./armazenamento');

const dados  = () => ler('tickets');
const salvar = () => gravar('tickets', dados());

const ticketDoCanal   = canalId => dados().abertos[canalId] ?? null;
const ticketDoUsuario = userId => Object.values(dados().abertos).find(t => t.userId === userId) ?? null;
const ticketsAbertos  = () => Object.values(dados().abertos);

/** Próximo número de ticket, com 4 dígitos (ex.: "0077"). */
function proximoNumeroTicket() {
  const d = dados();
  d.contador += 1;
  salvar();
  return String(d.contador).padStart(4, '0');
}

function registrarTicket(ticket) {
  dados().abertos[ticket.canalId] = ticket;
  salvar();
}

function atualizarTicket(canalId, mudancas) {
  const t = ticketDoCanal(canalId);
  if (!t) return null;
  Object.assign(t, mudancas);
  salvar();
  return t;
}

/** Tira o ticket dos abertos e devolve o registro (ou null se não existia). */
function removerTicket(canalId) {
  const t = ticketDoCanal(canalId);
  if (!t) return null;
  delete dados().abertos[canalId];
  salvar();
  return t;
}

module.exports = {
  ticketDoCanal, ticketDoUsuario, ticketsAbertos,
  proximoNumeroTicket, registrarTicket, atualizarTicket, removerTicket,
};
