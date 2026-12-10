// modules/servicos/travas.js
// Evita que o mesmo pagamento (ou entrega, ou reembolso) seja processado duas
// vezes ao mesmo tempo. ATENÇÃO: é a única instância de travas do bot; todo
// lugar que mexe num pagamento precisa usar esta mesma função.
const travas = new Set();

/** Roda fn só se `chave` não estiver em uso; senão retorna null na hora. */
async function comTrava(chave, fn) {
  if (travas.has(chave)) return null;
  travas.add(chave);
  try { return await fn(); }
  finally { travas.delete(chave); }
}

module.exports = { comTrava };
