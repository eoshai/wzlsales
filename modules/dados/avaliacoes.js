// modules/dados/avaliacoes.js
// NOTAS DAS COMPRAS (data/avaliacoes.json)
// { [chave da venda]: { p: produtoId, n: nota, u: userId, em } }
// Uma nota por venda: avaliar de novo a mesma venda troca a nota, não soma.
// A média de cada produto fica calculada em memória e é refeita a cada nota.
const { ler, gravar } = require('./armazenamento');

let medias = null; // produtoId → { soma, total }

function calcularMedias() {
  medias = new Map();
  for (const a of Object.values(ler('avaliacoes'))) {
    const m = medias.get(a.p) ?? { soma: 0, total: 0 };
    m.soma += a.n; m.total += 1;
    medias.set(a.p, m);
  }
}

/**
 * Guarda a nota de uma compra. `numero` é o nº da venda; avaliações antigas,
 * sem número, usam o usuário + produto como chave.
 */
function registrarNota(produtoId, userId, nota, numero) {
  if (!Number.isInteger(produtoId) || !(nota >= 1 && nota <= 5)) return;
  const todas = ler('avaliacoes');
  todas[numero ? `v${numero}` : `u${userId}_${produtoId}`] = { p: produtoId, n: nota, u: String(userId), em: Date.now() };
  gravar('avaliacoes', todas);
  calcularMedias();
}

/** { media, total } do produto, ou null se ainda não tem nota. */
function mediaDoProduto(produtoId) {
  if (!medias) calcularMedias();
  const m = medias.get(produtoId);
  return m ? { media: m.soma / m.total, total: m.total } : null;
}

module.exports = { registrarNota, mediaDoProduto };
