// modules/servicos/promocoes.js
// PROMOÇÕES COM PRAZO (/produto promocao)
// O produto ganha `promo: { valor, ate, por }`. Até a data, o preço da loja é
// o promocional (os descontos de Booster, código e cupom incidem sobre ele);
// depois, volta sozinho ao preço normal. Pix já gerado mantém o valor.
const { gravar, produtos } = require('../dados/armazenamento');
const { logStaff } = require('../nucleo/logs');
const { reais } = require('../ui');
const { Cores } = require('../../shared/constants');

/** A promoção do produto, se estiver valendo agora. */
const promocaoAtiva = p => (p?.promo && p.promo.ate > Date.now() && p.promo.valor < p.valor ? p.promo : null);

/** Preço de vitrine: o promocional, se houver, ou o normal. */
const precoBase = p => promocaoAtiva(p)?.valor ?? p.valor;

/** Tira do produtos.json as promoções vencidas e avisa a staff. Roda a cada 10 min. */
function encerrarPromocoesVencidas() {
  const vencidas = produtos().filter(p => p.promo && !promocaoAtiva(p));
  if (!vencidas.length) return;
  for (const p of vencidas) {
    logStaff(Cores.padrao, '🔥 Promoção encerrada', { Produto: `${p.nome} (ID ${p.id})`, 'Preço de volta': reais(p.valor) });
    delete p.promo;
  }
  gravar('produtos', produtos());
}

module.exports = { promocaoAtiva, precoBase, encerrarPromocoesVencidas };
