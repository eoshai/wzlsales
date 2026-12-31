// modules/dados/armazenamento.js
// Os JSONs são lidos do disco uma vez e mantidos em memória; cada gravação
// atualiza a memória e escreve o arquivo de forma atômica (tmp + rename),
// então um desligamento no meio da escrita não corrompe os dados.
// Obs.: edições manuais nos JSONs com o bot ligado são ignoradas até reiniciar.
const fs   = require('fs');
const path = require('path');

const PASTA_DATA     = path.join(__dirname, '../../data');
const PASTA_ARQUIVOS = path.join(PASTA_DATA, 'arquivos');

const ARQUIVOS = {
  produtos:   { arquivo: 'produtos.json',         padrao: () => [] },
  carrinhos:  { arquivo: 'venda_counter.json',    padrao: () => ({ count: 0 }) },
  entregas:   { arquivo: 'entregas_counter.json', padrao: null },
  cupons:     { arquivo: 'cupons.json',           padrao: () => ({}) },
  codigos:    { arquivo: 'codigos_comissao.json', padrao: () => ({}) },
  comissoes:  { arquivo: 'comissoes.json',        padrao: () => [] },
  pagamentos: { arquivo: 'pagamentos.json',       padrao: () => ({}) },
  // Histórico permanente de vendas (relatórios e reembolsos). null = ainda não
  // existe: ao ligar, é criado a partir do pagamentos.json (ver historico.js)
  vendas:     { arquivo: 'vendas.json',           padrao: null },
  bloqueados: { arquivo: 'bloqueados.json',       padrao: () => ({}) },
  antilink:   { arquivo: 'antilink.json',         padrao: () => ({}) },
  loja:       { arquivo: 'loja.json',             padrao: () => ({ fechada: false }) },
  // Tickets abertos (por canal) e o contador do número (#0077)
  tickets:    { arquivo: 'tickets.json',          padrao: () => ({ contador: 0, abertos: {} }) },
  // Quem já teve a inscrição no YouTube verificada e os prints em revisão da staff
  youtube:    { arquivo: 'youtube.json',          padrao: () => ({ verificados: {}, pendentes: {} }) },
  // Notas das compras (base da nota média de cada produto)
  avaliacoes: { arquivo: 'avaliacoes.json',       padrao: () => ({}) },
  // Atendimentos encerrados dos últimos 90 dias (ranking da staff)
  suporte:    { arquivo: 'suporte_historico.json', padrao: () => ({ fechados: [], ultimoRanking: 0 }) },
  // Registro do envio único da mensagem de ano novo. null = ainda não enviada
  anoNovo:    { arquivo: 'ano_novo.json',         padrao: null },
};

fs.mkdirSync(PASTA_ARQUIVOS, { recursive: true });

const cacheDados = new Map();

function ler(nome) {
  if (cacheDados.has(nome)) return cacheDados.get(nome);
  const { arquivo, padrao } = ARQUIVOS[nome];
  let dado = null;
  try { dado = JSON.parse(fs.readFileSync(path.join(PASTA_DATA, arquivo), 'utf8')); }
  catch (e) {
    if (e.code !== 'ENOENT') console.error(`[Vendas/Dados] ${arquivo} ilegível, usando padrão:`, e.message);
  }
  if (dado === null && padrao) dado = padrao();
  cacheDados.set(nome, dado);
  return dado;
}

function gravar(nome, dado) {
  const destino = path.join(PASTA_DATA, ARQUIVOS[nome].arquivo);
  const tmp     = `${destino}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(dado, null, 2), 'utf8');
  fs.renameSync(tmp, destino);
  cacheDados.set(nome, dado);
}

const produtos   = () => ler('produtos');
const cupons     = () => ler('cupons');
const codigos    = () => ler('codigos');
const comissoes  = () => ler('comissoes');
const pagamentos = () => ler('pagamentos');
const salvarPagamentos = () => gravar('pagamentos', pagamentos());
const bloqueados = () => ler('bloqueados');
const loja       = () => ler('loja');

const buscarProduto = id => produtos().find(p => p.id === id);
const proximoIdProduto = () => produtos().reduce((max, p) => Math.max(max, p.id), 0) + 1;

/*
 * Status de um pagamento (data/pagamentos.json):
 *   pendente → aprovado → entregue | falhou
 *   pendente → recusado | expirado | cancelado
 *   pendente → aprovado → pago (cobrança do /pix, sem entrega)
 * "Abertos" ainda podem virar entrega (e reservam estoque e cupom).
 */
const STATUS_ABERTOS = new Set(['pendente', 'aprovado', 'falhou']);

/** Número do carrinho (usado no nome do canal). */
function proximoCarrinho() {
  const c = ler('carrinhos');
  c.count += 1;
  gravar('carrinhos', c);
  return c.count;
}

/** Número da entrega (usado no log). Na primeira vez continua a partir do contador de carrinhos. */
function proximaEntrega() {
  const e = ler('entregas') ?? { count: ler('carrinhos').count };
  e.count += 1;
  gravar('entregas', e);
  return e.count;
}

module.exports = {
  PASTA_ARQUIVOS,
  ler, gravar,
  produtos, cupons, codigos, comissoes, pagamentos, salvarPagamentos, bloqueados, loja,
  buscarProduto, proximoIdProduto,
  STATUS_ABERTOS,
  proximoCarrinho, proximaEntrega,
};
