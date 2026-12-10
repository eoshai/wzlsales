// modules/servicos/relatorio.js
// RELATÓRIO de vendas (/vendas relatorio).
const { reais, embed } = require('../ui');
const { comissoes } = require('../dados/armazenamento');
const { vendas } = require('../dados/historico');
const { FUSO_BRASILIA_MS } = require('../nucleo/tempo');
const { Cores } = require('../../shared/constants');

const PERIODOS = {
  hoje:       'Hoje',
  ontem:      'Ontem',
  '7d':       'Últimos 7 dias',
  '30d':      'Últimos 30 dias',
  mes:        'Este mês',
  mespassado: 'Mês passado',
  ano:        'Este ano',
  tudo:       'Desde o início',
};

/** [início, fim) do período em ms, contando os dias no horário de Brasília. */
function intervaloDoPeriodo(chave) {
  const agora = Date.now();
  const br    = new Date(agora - FUSO_BRASILIA_MS);
  const [a, m, d] = [br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate()];
  const dia = (ano, mes, diaDoMes) => Date.UTC(ano, mes, diaDoMes) + FUSO_BRASILIA_MS; // 00:00 em Brasília
  switch (chave) {
    case 'hoje':       return [dia(a, m, d), agora + 1];
    case 'ontem':      return [dia(a, m, d - 1), dia(a, m, d)];
    case '7d':         return [agora - 7 * 86_400_000, agora + 1];
    case '30d':        return [agora - 30 * 86_400_000, agora + 1];
    case 'mes':        return [dia(a, m, 1), agora + 1];
    case 'mespassado': return [dia(a, m - 1, 1), dia(a, m, 1)];
    case 'ano':        return [dia(a, 0, 1), agora + 1];
    default:           return [0, agora + 1];
  }
}

function embedRelatorio(chave) {
  const [inicio, fim] = intervaloDoPeriodo(chave);
  const lista   = vendas().filter(v => v.data >= inicio && v.data < fim);
  const pagas   = lista.filter(v => !v.gratis);
  const reemb   = pagas.filter(v => v.reembolso);
  const soma    = (l, f) => l.reduce((acc, v) => acc + f(v), 0);
  const bruto   = soma(pagas, v => v.valorFinal);
  const devolvido = soma(reemb, v => v.valorFinal);
  const comissoesPeriodo = comissoes().filter(c => c.data >= inicio && c.data < fim && !c.estornada);

  const porProduto = new Map();
  for (const v of pagas.filter(x => !x.reembolso)) {
    const p = porProduto.get(v.produtoNome) ?? { qtd: 0, valor: 0 };
    p.qtd += 1; p.valor += v.valorFinal;
    porProduto.set(v.produtoNome, p);
  }
  const topProdutos = [...porProduto.entries()].sort((x, y) => y[1].valor - x[1].valor).slice(0, 5)
    .map(([nome, p], i) => `**${i + 1}.** ${nome}: ${p.qtd} venda(s), ${reais(p.valor)}`);

  const porCupom = new Map();
  for (const v of lista.filter(x => x.cupom)) porCupom.set(v.cupom, (porCupom.get(v.cupom) ?? 0) + 1);
  const topCupons = [...porCupom.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5)
    .map(([cod, n]) => `**${cod}**: ${n} uso(s)`);

  const primeira = vendas()[0]?.data;
  const descricao = [
    chave === 'tudo' ? null : `<t:${Math.floor(inicio / 1000)}:f> até <t:${Math.floor(Math.min(fim, Date.now()) / 1000)}:f>`,
    primeira ? `-# Histórico registrado desde <t:${Math.floor(primeira / 1000)}:d>.` : '-# Nenhuma venda registrada ainda.',
  ].filter(Boolean).join('\n');

  const e = embed(Cores.padrao, `📊 Relatório: ${PERIODOS[chave]}`, descricao).addFields(
    { name: 'Faturamento', value: reais(bruto), inline: true },
    { name: 'Reembolsos', value: `${reemb.length} (${reais(devolvido)})`, inline: true },
    { name: 'Líquido', value: `**${reais(bruto - devolvido)}**`, inline: true },
    { name: 'Vendas pagas', value: String(pagas.length), inline: true },
    { name: 'Ticket médio', value: pagas.length ? reais(bruto / pagas.length) : '—', inline: true },
    { name: 'Resgates grátis', value: String(lista.length - pagas.length), inline: true },
    { name: 'Descontos dados', value: reais(soma(lista, v => v.valorOriginal - v.valorFinal)), inline: true },
    { name: 'Clientes', value: String(new Set(lista.map(v => v.userId)).size), inline: true },
    { name: 'Comissões geradas', value: reais(soma(comissoesPeriodo, c => c.valor)), inline: true },
  );
  if (topProdutos.length) e.addFields({ name: 'Produtos mais vendidos', value: topProdutos.join('\n') });
  if (topCupons.length)   e.addFields({ name: 'Cupons mais usados', value: topCupons.join('\n') });
  return e.setFooter({ text: 'Valores pagos pelos clientes, sem as taxas do Mercado Pago.' });
}

module.exports = { PERIODOS, embedRelatorio };
