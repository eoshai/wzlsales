// modules/nucleo/logs.js
// Log PRIVADO da staff (LOG_VENDAS_ID).
const { reais, embed } = require('../ui');
const { Cores, LOG_VENDAS_ID } = require('../../shared/constants');
const { buscarCanal } = require('./discord');

/**
 * Registra um evento de venda no canal da staff. Nunca lança erro: se o canal
 * não existir, só avisa no console. Campos com valor vazio são ignorados.
 */
async function logStaff(cor, titulo, campos = {}, descricao = null) {
  try {
    const canal = await buscarCanal(LOG_VENDAS_ID);
    if (!canal) return console.warn(`[Vendas/LogStaff] Canal ${LOG_VENDAS_ID} não encontrado. Evento: ${titulo}`);
    const tela = embed(cor, titulo, descricao).setTimestamp();
    const lista = Object.entries(campos).filter(([, v]) => v !== null && v !== undefined && v !== '');
    if (lista.length) tela.addFields(lista.map(([name, value]) => ({ name, value: String(value).slice(0, 1024), inline: true })));
    await canal.send({ embeds: [tela], allowedMentions: { parse: [] } });
  } catch (e) {
    console.error('[Vendas/LogStaff] Erro:', e.message);
  }
}

/** Log de uma ação de admin/staff, com quem fez. */
const logAdmin = (interaction, titulo, campos = {}) =>
  logStaff(Cores.padrao, `🛠️ ${titulo}`, { ...campos, Por: `<@${interaction.user.id}>` });

/** Campos comuns de um pagamento, para o log da staff. */
function camposPagamento(reg) {
  return {
    Cliente:   `<@${reg.userId}>`,
    Produto:   reg.produto.nome,
    Valor:     reg.gratis ? `Grátis (de ${reais(reg.valorOriginal)})`
             : reg.descontoTotal ? `${reais(reg.valorFinal)} (de ${reais(reg.valorOriginal)}, ${reg.descontoTotal}% off)`
             : reais(reg.valorFinal),
    Cupom:     reg.cupomCodigo,
    'Código de comissão': reg.codigoComissao && `${reg.codigoComissao} (<@${reg.staffId}>)`,
    Carrinho:  `<#${reg.canalId}>`,
    Pagamento: `\`${reg.id}\``,
  };
}

module.exports = { logStaff, logAdmin, camposPagamento };
