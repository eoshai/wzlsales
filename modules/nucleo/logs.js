// modules/nucleo/logs.js
// Logs da staff: vendas (LOG_VENDAS_ID), tickets e verificações do YouTube.
const { reais, embed } = require('../ui');
const { Cores, LOG_VENDAS_ID } = require('../../shared/constants');
const { buscarCanal } = require('./discord');

/**
 * Registra um evento num canal de log. Nunca lança erro: se o canal não
 * existir, só avisa no console. Campos com valor vazio são ignorados.
 * `files` vão anexados; `imagem` (ex.: attachment://print.png) aparece no embed.
 */
async function logEm(canalId, cor, titulo, campos = {}, descricao = null, { files = [], imagem = null } = {}) {
  try {
    const canal = await buscarCanal(canalId);
    if (!canal) return console.warn(`[Log] Canal ${canalId} não encontrado. Evento: ${titulo}`);
    const tela = embed(cor, titulo, descricao).setTimestamp();
    const lista = Object.entries(campos).filter(([, v]) => v !== null && v !== undefined && v !== '');
    if (lista.length) tela.addFields(lista.map(([name, value]) => ({ name, value: String(value).slice(0, 1024), inline: true })));
    if (imagem) tela.setImage(imagem);
    await canal.send({ embeds: [tela], files, allowedMentions: { parse: [] } });
  } catch (e) {
    console.error(`[Log] Erro ao registrar "${titulo}":`, e.message);
  }
}

/** Log PRIVADO das vendas. */
const logStaff = (cor, titulo, campos, descricao) => logEm(LOG_VENDAS_ID, cor, titulo, campos, descricao);

/** Log de uma ação de admin/staff, com quem fez. */
const logAdmin = (interaction, titulo, campos = {}) =>
  logStaff(Cores.padrao, `🛠️ ${titulo}`, { ...campos, Por: `<@${interaction.user.id}>` });

/** Campos comuns de um pagamento, para o log da staff. */
function camposPagamento(reg) {
  return {
    Cliente:   `<@${reg.userId}>`,
    Produto:   reg.produto.nome,
    Valor:     reg.gratis ? `Grátis (de ${reais(reg.valorOriginal)})`
             : reg.valorFinal < reg.valorOriginal ? `${reais(reg.valorFinal)} (de ${reais(reg.valorOriginal)}, ` +
               `${Math.round((1 - reg.valorFinal / reg.valorOriginal) * 100)}% off${reg.promocao ? ', com promoção' : ''})`
             : reais(reg.valorFinal),
    Cupom:     reg.cupomCodigo,
    'Código de comissão': reg.codigoComissao && `${reg.codigoComissao} (<@${reg.staffId}>)`,
    [reg.avulso ? 'Canal' : 'Carrinho']: `<#${reg.canalId}>`,
    'Gerado por': reg.geradoPor && `<@${reg.geradoPor}>`,
    Pagamento: `\`${reg.id}\``,
  };
}

module.exports = { logEm, logStaff, logAdmin, camposPagamento };
