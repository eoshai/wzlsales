// modules/telas/anoNovo.js
// Mensagem de ano novo (envio único agendado em servicos/anoNovo.js).
const TX = require('../../shared/textos').anoNovo;
const { ANO_NOVO_SUGESTOES_ID } = require('../../shared/constants');
const { cartao, mensagemV2, texto, linha, botaoLink, linkCanal } = require('../ui');

/**
 * @param {string}  guildId
 * @param {object}  [o]
 * @param {boolean} [o.mencionar] põe o @everyone no fim e libera a menção (só no envio oficial)
 */
function telaAnoNovo(guildId, { mencionar = false } = {}) {
  const cartaoAnoNovo = cartao({
    cor: null, // sem faixa colorida
    blocos: [
      TX.abertura,
      null,
      TX.corpo,
      linha(botaoLink(linkCanal(guildId, ANO_NOVO_SUGESTOES_ID), TX.botao, '💡')),
      null,
    ],
    rodape: TX.rodape,
  });
  return mencionar
    ? mensagemV2([cartaoAnoNovo, texto('||@everyone||')], { allowedMentions: { parse: ['everyone'] } })
    : mensagemV2(cartaoAnoNovo);
}

module.exports = { telaAnoNovo };
