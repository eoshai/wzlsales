// modules/servicos/bloqueios.js
// Clientes bloqueados (data/bloqueados.json) e loja fechada (data/loja.json).
const TX = require('../../shared/textos');
const { gravar, bloqueados, loja } = require('../dados/armazenamento');

function bloquearUsuario(userId, motivo, porId) {
  const todos = bloqueados();
  todos[String(userId)] = { motivo: motivo || null, por: porId ? String(porId) : null, em: Date.now() };
  gravar('bloqueados', todos);
}

/** Loja fechada (/vendas bloquear) ou cliente bloqueado: o aviso a mostrar, ou null. */
function impedimentoDeCompra(userId) {
  if (bloqueados()[String(userId)]) return TX.avisos.bloqueado;
  const l = loja();
  if (l.fechada) return TX.avisos.lojaFechada(l.motivo);
  return null;
}

module.exports = { bloquearUsuario, impedimentoDeCompra };
