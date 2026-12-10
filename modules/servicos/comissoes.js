// modules/servicos/comissoes.js
// CÓDIGOS DE COMISSÃO e comissões da staff.
/*
 * Comissão: { staffId, valor, produto, comprador, pagamento, data,
 *             paga?, pagaEm?     (marcada pelo /comissao pagar),
 *             estornada?         (venda reembolsada),
 *             descontada? }      (estornada depois de paga: já abatida num /comissao pagar)
 */
const TX = require('../../shared/textos');
const { reais, embed } = require('../ui');
const { gravar, codigos, comissoes } = require('../dados/armazenamento');
const { buscarMembro } = require('../nucleo/discord');
const { logStaff } = require('../nucleo/logs');
const { Cores, CARGOS_COMISSAO, DESCONTO_CODIGO_COMISSAO } = require('../../shared/constants');

function validarCodigoComissao(codigo) {
  const cod = codigos()[codigo];
  if (!cod) return { motivo: TX.avisos.codigoInvalido(codigo) };
  return { staffId: cod.staffId, desconto: cod.desconto ?? DESCONTO_CODIGO_COMISSAO };
}

async function registrarComissao(guild, reg) {
  const membro = await buscarMembro(guild, reg.staffId);
  if (!membro) return;

  const percentual = Object.entries(CARGOS_COMISSAO)
    .filter(([cargoId]) => membro.roles.cache.has(cargoId))
    .reduce((max, [, pct]) => Math.max(max, pct), 0);
  if (!percentual) return;

  const valor = Math.round(reg.valorFinal * percentual) / 100;
  const lista = comissoes();
  lista.push({
    staffId:   String(reg.staffId),
    valor,
    produto:   reg.produto.nome,
    comprador: reg.userId,
    pagamento: reg.id,
    data:      Date.now(),
  });
  gravar('comissoes', lista);
  console.log(`[Vendas/Comissão] Staff ${reg.staffId} ganhou ${reais(valor)} (${percentual}%) na venda de "${reg.produto.nome}"`);
  logStaff(Cores.sucesso, '💰 Comissão registrada', {
    Staff:     `<@${reg.staffId}>`,
    Comissão:  `${reais(valor)} (${percentual}%)`,
    Produto:   reg.produto.nome,
    Venda:     reais(reg.valorFinal),
    Pagamento: `\`${reg.id}\``,
  });
}

const somaValores = lista => lista.reduce((acc, c) => acc + c.valor, 0);

/** O que falta pagar a um staff: comissões em aberto menos as estornadas depois de pagas. */
function saldoComissoes(lista) {
  const aReceber   = lista.filter(c => !c.paga && !c.estornada);
  const aDescontar = lista.filter(c => c.paga && c.estornada && !c.descontada);
  return { aReceber, aDescontar, saldo: somaValores(aReceber) - somaValores(aDescontar) };
}

function embedComissoes(titulo, lista, mostrarComprador) {
  const { aDescontar, saldo } = saldoComissoes(lista);
  const pagas  = lista.filter(c => c.paga);
  const linhas = lista.slice(-10).reverse().map(c => {
    const icone = c.estornada ? '↩️' : c.paga ? '✅' : '⏳';
    const data  = new Date(c.data).toLocaleDateString('pt-BR');
    return `${icone} **${reais(c.valor)}** — ${c.produto}${mostrarComprador ? ` | Comprador: <@${c.comprador}>` : ''} | ${data}`;
  });
  const e = embed(Cores.sucesso, titulo, linhas.join('\n')).addFields(
    { name: 'A receber', value: `**${reais(saldo)}**`, inline: true },
    { name: 'Já pago', value: reais(somaValores(pagas)), inline: true },
  );
  if (aDescontar.length) {
    e.addFields({ name: 'Estornos a descontar', value: `${reais(somaValores(aDescontar))} (vendas reembolsadas depois do pagamento)`, inline: false });
  }
  return e.setFooter({ text: 'Últimas 10 comissões • ⏳ a receber  ✅ paga  ↩️ estornada (venda reembolsada)' });
}

module.exports = { validarCodigoComissao, registrarComissao, somaValores, saldoComissoes, embedComissoes };
