// modules/dados/historico.js
// HISTÓRICO DE VENDAS (data/vendas.json)
// Uma entrada por pagamento aprovado, para sempre (o pagamentos.json apaga os
// registros com mais de 30 dias). Base do /vendas relatorio e do /vendas reembolsar.
const { ler, gravar, pagamentos } = require('./armazenamento');

/** Histórico de vendas. Na primeira vez, é criado a partir do pagamentos.json. */
function vendas() {
  if (ler('vendas') === null) importarVendas();
  return ler('vendas');
}
const salvarVendas = () => gravar('vendas', vendas());

const buscarVenda = id => vendas().find(v => v.id === String(id));

/** Venda pelo ID do pagamento ou pelo número do pedido (o que o cliente vê no comprovante). */
function acharVenda(texto) {
  const t = String(texto ?? '').trim().replace(/^(n[º°o]?\.?\s*|#)/i, '');
  return buscarVenda(t) ?? vendas().find(v => v.numero !== null && String(v.numero) === t) ?? null;
}

const novaVenda = reg => ({
  id:             String(reg.id),
  numero:         reg.numeroEntrega ?? null,
  userId:         reg.userId,
  guildId:        reg.guildId,
  produtoId:      reg.produto.id,
  produtoNome:    reg.produto.nome,
  tipo:           reg.produto.tipo,
  valorOriginal:  reg.valorOriginal,
  valorFinal:     reg.valorFinal,
  gratis:         Boolean(reg.gratis),
  cupom:          reg.cupomCodigo ?? null,
  codigoComissao: reg.codigoComissao ?? null,
  staffId:        reg.staffId ?? null,
  chave:          reg.chave ?? null,
  data:           reg.aprovadoEm ?? reg.criadoEm,
});

function registrarVenda(reg) {
  if (buscarVenda(reg.id)) return;
  vendas().push(novaVenda(reg));
  salvarVendas();
}

/** Primeira vez: cria o vendas.json com o que ainda está no pagamentos.json (últimos 30 dias). */
function importarVendas() {
  if (ler('vendas') !== null) return;
  const lista = Object.values(pagamentos())
    .filter(r => r.contabilizado)
    .sort((a, b) => a.criadoEm - b.criadoEm)
    .map(novaVenda);
  gravar('vendas', lista);
  console.log(`[Vendas/Histórico] vendas.json criado com ${lista.length} venda(s) do pagamentos.json.`);
}

module.exports = { vendas, salvarVendas, buscarVenda, acharVenda, registrarVenda, importarVendas };
