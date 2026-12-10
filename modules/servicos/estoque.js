// modules/servicos/estoque.js
// Disponibilidade e ESTOQUE dos produtos.
// Produto sem `estoque` (null) é ilimitado. Produto do tipo "chave" tem a
// lista `chaves`, e o estoque é o tamanho dela. O estoque só baixa na entrega
// (uma vez por pagamento: reg.estoqueBaixado). Até lá, Pix em aberto e
// entregas pendentes "reservam" uma unidade, para não vender a mesma duas vezes.
const { gravar, produtos, pagamentos, salvarPagamentos, STATUS_ABERTOS } = require('../dados/armazenamento');
const { buscarVenda, salvarVendas } = require('../dados/historico');
const { resolverArquivoLocal } = require('../dados/arquivos');
const { buscarCargo } = require('../nucleo/discord');
const { logStaff } = require('../nucleo/logs');
const { Cores, ESTOQUE_ALERTA } = require('../../shared/constants');

/** Produto pode aparecer na loja: tem arquivo/cargo configurado. */
function produtoDisponivel(p) {
  if (p.pendente || !p.conteudo) return false;
  if (p.tipo === 'anexo') return Boolean(resolverArquivoLocal(p.conteudo) || p.conteudo.startsWith('http'));
  return true;
}

const estoqueLimitado = p => p.tipo === 'chave' || (p.estoque !== null && p.estoque !== undefined);

const reservasDoProduto = produtoId => Object.values(pagamentos())
  .filter(r => r.produto.id === produtoId && STATUS_ABERTOS.has(r.status) && !r.estoqueBaixado)
  .length;

/** Unidades que ainda podem ser vendidas (Infinity = ilimitado). */
function estoqueLivre(p) {
  if (!estoqueLimitado(p)) return Infinity;
  const total = p.tipo === 'chave' ? (p.chaves?.length ?? 0) : p.estoque;
  return Math.max(0, total - reservasDoProduto(p.id));
}

/**
 * Tira uma unidade do estoque na entrega. Para chaves, guarda a chave no
 * pagamento (uma nova tentativa reaproveita a mesma). Retorna o motivo se
 * não houver estoque, ou null.
 */
function baixarEstoque(produto, reg) {
  if (reg.estoqueBaixado) return null;
  if (produto.tipo === 'chave') {
    const chave = produto.chaves?.shift();
    if (!chave) return 'O estoque deste produto acabou no momento da entrega. A equipe já foi avisada e vai resolver.';
    reg.chave = chave;
  } else if (estoqueLimitado(produto)) {
    // Pagamento já recebido: entrega mesmo que o estoque tenha zerado
    produto.estoque = Math.max(0, produto.estoque - 1);
  } else {
    reg.estoqueBaixado = true;
    return null;
  }
  // Primeiro o produto: se o bot cair entre as duas gravações, a chave some do
  // estoque (perde-se uma) em vez de ficar disponível para ser vendida de novo.
  gravar('produtos', produtos());
  reg.estoqueBaixado = true;
  salvarPagamentos();
  const venda = buscarVenda(reg.id);
  if (venda && reg.chave) { venda.chave = reg.chave; salvarVendas(); }
  avisarEstoque(produto);
  return null;
}

function avisarEstoque(produto) {
  const restam = estoqueLivre(produto);
  if (restam === 0) {
    logStaff(Cores.erro, '📦 Produto esgotado', { Produto: `${produto.nome} (ID ${produto.id})` },
      produto.tipo === 'chave' ? 'Adicione chaves com `/chaves adicionar`.' : 'Reponha com `/estoque definir`.');
  } else if (restam <= ESTOQUE_ALERTA) {
    logStaff(Cores.aviso, '📦 Estoque baixo', { Produto: `${produto.nome} (ID ${produto.id})`, Restam: restam });
  }
}

/** Confere, antes de cobrar, se o produto consegue ser entregue. Retorna o motivo se não. */
async function motivoNaoEntregavel(produto, guild) {
  if (!produtoDisponivel(produto)) return 'Este produto está indisponível no momento.';
  if (produto.tipo === 'cargo') {
    const cargo = await buscarCargo(guild, produto.conteudo);
    if (!cargo)          return 'O cargo deste produto não existe mais. Contate um administrador.';
    if (!cargo.editable) return 'Não tenho permissão para entregar o cargo deste produto. Contate um administrador.';
  }
  return null;
}

module.exports = {
  produtoDisponivel, estoqueLimitado, reservasDoProduto, estoqueLivre, baixarEstoque, motivoNaoEntregavel,
};
