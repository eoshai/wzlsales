// modules/telas/youtube.js
// Telas da verificação de inscrito: painel, formulário e resultado.
const {
  MessageFlags, ModalBuilder, LabelBuilder, FileUploadBuilder, TextDisplayBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const { EMOJIS, ICONE, MARCA } = require('../../shared/theme');
const TX = require('../../shared/textos');
const { CANAL_YOUTUBE, TAMANHO_MAX_PRINT_MB } = require('../../shared/constants');
const { ID } = require('../ids');
const { botao, linha, botaoLink, cartao, mensagemV2, ButtonStyle } = require('../ui');

const Y = TX.youtube;
const PRIVADO = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;

const bloco = (titulo, linhas, pequeno = false) =>
  `**${titulo}**\n${linhas.map(l => `> ${pequeno ? '-# ' : ''}${l}`).join('\n')}`;

function telaPainelYoutube() {
  return mensagemV2(cartao({
    cor:       null,
    titulo:    `${EMOJIS.youtube} ${Y.painelTitulo}`,
    subtitulo: Y.painelSubtitulo(CANAL_YOUTUBE.nome),
    blocos: [
      null,
      bloco(Y.comoFuncionaTitulo, Y.comoFunciona(CANAL_YOUTUBE.nome, CANAL_YOUTUBE.url).map((p, i) => `**${i + 1}.** ${p}`)),
      null,
      bloco(Y.dicasTitulo, Y.dicas(TAMANHO_MAX_PRINT_MB), true),
    ],
    botoes: [linha(
      botao(ID.YT_VERIFICAR, Y.botaoVerificar, ButtonStyle.Primary).setEmoji(EMOJIS.checkmark),
      botaoLink(CANAL_YOUTUBE.url, Y.botaoCanal, EMOJIS.youtube),
    )],
    rodape: Y.rodape,
  }));
}

const modalVerificacao = () => new ModalBuilder()
  .setCustomId(ID.YT_MODAL)
  .setTitle(Y.modalTitulo)
  .addTextDisplayComponents(new TextDisplayBuilder().setContent(Y.modalTexto(CANAL_YOUTUBE.nome)))
  .addLabelComponents(new LabelBuilder()
    .setLabel(Y.modalCampo)
    .setDescription(Y.modalDescricao(TAMANHO_MAX_PRINT_MB))
    .setFileUploadComponent(new FileUploadBuilder().setCustomId('print').setMinValues(1).setMaxValues(1).setRequired(true)));

/** Primeira resposta (privada) enquanto a IA analisa. */
const ytAnalisando = () => mensagemV2(cartao({
  cor: null, titulo: `⏳ ${Y.analisandoTitulo}`, subtitulo: Y.analisando,
}), { flags: PRIVADO });

// As duas abaixo editam a resposta "Analisando..." (já é privada).
const ytAprovado = cargoId => mensagemV2(cartao({
  cor: null, titulo: `${EMOJIS.checkmark} ${Y.aprovadoTitulo}`, blocos: [Y.aprovado(cargoId)], rodape: Y.rodape,
}));

const ytRecusado = (motivo, segundos) => mensagemV2(cartao({
  cor: null, titulo: `${ICONE.erro} ${Y.recusadoTitulo}`, blocos: [Y.recusado(motivo)], rodape: Y.tenteDeNovo(segundos),
}));

/** Zona cinza: o print foi para a equipe (edita a resposta "Analisando..."). */
const ytEmRevisao = () => mensagemV2(cartao({
  cor: null, titulo: `🔎 ${Y.emRevisaoTitulo}`, blocos: [Y.emRevisaoTexto], rodape: Y.rodape,
}));

// ─── Revisão manual (chat da staff e DM de quem enviou) ────────────────────
const idRevisao = (acao, userId) => `${ID.YT_REVISAO}${acao}_${userId}`;

const botoesRevisao = userId => linha(
  botao(idRevisao('a', userId), Y.botaoAprovar, ButtonStyle.Success).setEmoji(EMOJIS.checkmark),
  botao(idRevisao('r', userId), Y.botaoRecusar, ButtonStyle.Danger).setEmoji(ICONE.erro),
);

const modalRecusaRevisao = userId => new ModalBuilder()
  .setCustomId(idRevisao('m', userId))
  .setTitle(Y.recusaModalTitulo)
  .addComponents(linha(new TextInputBuilder()
    .setCustomId('motivo')
    .setLabel(Y.recusaModalCampo)
    .setPlaceholder(Y.recusaModalExemplo)
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(300)
    .setRequired(false)));

const dmRevisaoAprovada = cargo => mensagemV2(cartao({
  titulo: `${EMOJIS.checkmark} ${Y.aprovadoTitulo}`, blocos: [Y.dmRevisaoAprovada(cargo)], rodape: MARCA.nome,
}));

const dmRevisaoRecusada = motivo => mensagemV2(cartao({
  titulo: `${ICONE.erro} ${Y.recusadoTitulo}`, blocos: [Y.dmRevisaoRecusada(motivo)], rodape: MARCA.nome,
}));

module.exports = {
  telaPainelYoutube, modalVerificacao, ytAnalisando, ytAprovado, ytRecusado, ytEmRevisao,
  botoesRevisao, modalRecusaRevisao, dmRevisaoAprovada, dmRevisaoRecusada,
};
