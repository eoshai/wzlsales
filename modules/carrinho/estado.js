// modules/carrinho/estado.js
// ESTADO DO CARRINHO (em memória, por canal) e PREÇO.
// Ligação entre a lógica e as telas (telas não calculam preço nem leem produtos).
const telas = require('../telas');
const { produtos, buscarProduto } = require('../dados/armazenamento');
const { imagemDoProduto } = require('../dados/arquivos');
const { produtoDisponivel, estoqueLivre } = require('../servicos/estoque');
const { emojiAcessivel } = require('../servicos/emojis');
const { promocaoAtiva, precoBase } = require('../servicos/promocoes');
const { mediaDoProduto } = require('../dados/avaliacoes');
const {
  CARGO_DESCONTO_ID, CARGO_DESCONTO_PERCENT, DESCONTO_MAXIMO_PERCENT, MINIMO_AVALIACOES_MEDIA,
} = require('../../shared/constants');

/** channelId -> { produtoId, codigoComissao, staffId, descontoComissao, cupomCodigo, descontoCupom } */
const estadoCanal = new Map();

const estadoDe = canalId => {
  if (!estadoCanal.has(canalId)) estadoCanal.set(canalId, {});
  return estadoCanal.get(canalId);
};

/** Começa um estado novo para o canal (produto escolhido no menu). */
const novoEstado = (canalId, estado) => { estadoCanal.set(canalId, estado); return estado; };

/** Canal apagado: esquece o estado. */
const esquecerEstado = canalId => estadoCanal.delete(canalId);

/** Produto do passo atual: do estado do canal ou, após um reinício, do ID no botão. */
function produtoDoPasso(interaction, idNoBotao) {
  const estado = estadoDe(interaction.channelId);
  if (idNoBotao) estado.produtoId = idNoBotao;
  return buscarProduto(estado.produtoId);
}

/**
 * Soma os descontos (Booster + código de comissão + cupom), limitados a
 * DESCONTO_MAXIMO_PERCENT, sobre o preço de vitrine (o promocional, se houver).
 * Só um cupom de 100% deixa o produto grátis.
 */
function calcularPreco(produto, estado, membro) {
  const partes = [];
  if (membro?.roles.cache.has(CARGO_DESCONTO_ID)) partes.push({ nome: 'Booster', pct: CARGO_DESCONTO_PERCENT });
  if (estado.descontoComissao) partes.push({ nome: `Código ${estado.codigoComissao}`, pct: estado.descontoComissao });
  if (estado.descontoCupom)    partes.push({ nome: `Cupom ${estado.cupomCodigo}`,     pct: estado.descontoCupom });

  const gratis = estado.descontoCupom >= 100;
  const total  = gratis ? 100 : Math.min(partes.reduce((s, p) => s + p.pct, 0), DESCONTO_MAXIMO_PERCENT);
  const base   = precoBase(produto);
  const valorFinal = gratis ? 0 : Math.max(0.01, Math.round(base * (100 - total)) / 100);
  return { partes, total, base, valorFinal, gratis, promo: promocaoAtiva(produto) };
}

/** Emoji de produto que o bot não alcança derrubaria o menu: nesse caso, vai sem emoji. */
const comEmojiValido = p =>
  (p.emoji_id && !emojiAcessivel(p.emoji_id) ? { ...p, emoji_id: null, emoji_raw: null } : p);

/** O que as telas mostram além do produto: preço de vitrine, promoção e nota média. */
function vitrine(p) {
  const nota = mediaDoProduto(p.id);
  return { precoAtual: precoBase(p), promo: promocaoAtiva(p), avaliacao: nota?.total >= MINIMO_AVALIACOES_MEDIA ? nota : null };
}

const telaMenuPara = (membro, marcar = false, pagina = 0) => telas.telaMenu(
  produtos().filter(produtoDisponivel).map(p => ({ ...comEmojiValido(p), ...vitrine(p), esgotado: estoqueLivre(p) === 0 })),
  { id: membro.id, nome: membro.displayName ?? membro.user?.username, booster: membro.roles.cache.has(CARGO_DESCONTO_ID) },
  marcar,
  pagina,
);

const telaProdutoPara = (produto, estado, membro, aviso = null) =>
  telas.telaProduto({ ...produto, ...vitrine(produto), estoqueLivre: estoqueLivre(produto) },
    calcularPreco(produto, estado, membro), estado, imagemDoProduto(produto), aviso);

module.exports = {
  estadoDe, novoEstado, esquecerEstado, produtoDoPasso, calcularPreco, telaMenuPara, telaProdutoPara,
};
