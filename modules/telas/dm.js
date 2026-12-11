// modules/telas/dm.js
// Mensagens fora do carrinho: comprovante e /darp na DM, anúncio público,
// avaliação (DM e post) e aviso de reembolso.
const { ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');

const { Cores, EMOJIS, MARCA } = require('../../shared/theme');
const TX = require('../../shared/textos');
const { CARGO_NOTIFICACAO_ID, SUPORTE_CANAL_ID } = require('../../shared/constants');
const { ID } = require('../ids');
const {
  reais, embed, botao, linha, botaoLink, linkCanal,
  midiaMarca, texto, arquivoNoCartao, cartao, mensagemV2, ButtonStyle,
} = require('../ui');

// ═══════════════════════════════════════════════════════════════════════════
// ENTREGA
// ═══════════════════════════════════════════════════════════════════════════
/**
 * Comprovante na DM do cliente.
 * @param {object} reg     registro do pagamento (número, valor, data, id)
 * @param {object} produto produto entregue
 * @param {object} o
 * @param {AttachmentBuilder|null} o.anexo        arquivo do produto (tipo anexo)
 * @param {string|null}            o.cargo        nome do cargo entregue (tipo cargo)
 * @param {string|null}            o.chave        chave entregue (tipo chave)
 * @param {boolean}                o.cargoCliente o cargo de Cliente foi dado de verdade
 * @param {string|null}            o.nivel        nome do cargo de nível que a compra liberou
 */
function comprovante(reg, produto, { anexo = null, cargo = null, chave = null, cargoCliente = false, nivel = null } = {}) {
  const logo = midiaMarca('logo');
  const T = TX.entrega;
  const detalhes = [
    reg.numeroEntrega && `**${T.pedido}:** nº ${reg.numeroEntrega}`,
    `**${T.valorPago}:** ${reg.gratis ? T.gratis : reais(reg.valorFinal)}`,
    `**${T.data}:** <t:${Math.floor((reg.entregueEm ?? Date.now()) / 1000)}:f>`,
    `**${T.pagamento}:** \`${reg.id}\``,
  ].filter(Boolean).join('\n');

  const blocos = [detalhes];
  const extras = [cargo && T.cargoEntregue(cargo), cargoCliente && T.cargoCliente, nivel && T.subiuNivel(nivel)].filter(Boolean);
  if (extras.length) blocos.push(extras.join('\n'));
  if (chave) blocos.push(null, `**${T.chaveEntregue}**\n\`\`\`${chave.replace(/`/g, "'")}\`\`\``);
  if (anexo) blocos.push(null, T.arquivoAbaixo, arquivoNoCartao(anexo));
  blocos.push(`-# ${T.guarde}`);

  const botoes = SUPORTE_CANAL_ID
    ? [linha(botaoLink(linkCanal(reg.guildId, SUPORTE_CANAL_ID), T.botaoSuporte, EMOJIS.suporte))]
    : [];

  return mensagemV2(cartao({
    titulo: T.dmTitulo,
    intro:  T.dm(produto.nome),
    thumb:  logo?.url,
    blocos,
    botoes,
    rodape: MARCA.nome,
  }), { files: [logo?.arquivo, anexo].filter(Boolean) });
}

/** DM do /darp: produto enviado pela equipe. */
function dmDarp(produto, anexo) {
  const logo = midiaMarca('logo');
  return mensagemV2(cartao({
    titulo: TX.darp.dmTitulo(produto.nome),
    intro:  TX.darp.dm(produto.nome),
    thumb:  logo?.url,
    blocos: [arquivoNoCartao(anexo)],
    rodape: MARCA.nome,
  }), { files: [logo?.arquivo, anexo].filter(Boolean) });
}

/** DM com a nova versão de um produto já comprado (/produto atualizar). */
function dmAtualizacao(produto, anexo, novidades = null) {
  const logo = midiaMarca('logo');
  const U = TX.atualizacao;
  const blocos = [];
  if (novidades) blocos.push(`**${U.novidades}**\n${novidades}`);
  blocos.push(null, U.arquivoAbaixo, arquivoNoCartao(anexo));
  return mensagemV2(cartao({
    titulo: U.titulo(produto.nome),
    intro:  U.intro(produto.nome),
    thumb:  logo?.url,
    blocos,
    rodape: MARCA.nome,
  }), { files: [logo?.arquivo, anexo].filter(Boolean) });
}

/** Anúncio público de venda. Marca só o cargo de notificação, nunca o cliente. */
function anuncioVenda(numero, produto, usuario) {
  const card = cartao({
    intro:  TX.anuncio.titulo,
    thumb:  usuario.displayAvatarURL(),
    blocos: [TX.anuncio.informacoes(numero, produto.nome, usuario.id), TX.anuncio.status],
    rodape: MARCA.nome,
  });
  return mensagemV2([card, texto(`<@&${CARGO_NOTIFICACAO_ID}>`)], {
    allowedMentions: { roles: [CARGO_NOTIFICACAO_ID] },
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// AVALIAÇÃO (DM): uma mensagem só, que muda a cada clique
//   nota (1 a 5) → Comentar (formulário) | Enviar sem comentário → enviada
// customId: dmav_<acao>_<estrelas>_<produtoId>_<guildId>_<numeroDaVenda>
//   acao: e = nota escolhida, sim = abrir formulário, nao = sem comentário, m = formulário enviado
// ═══════════════════════════════════════════════════════════════════════════
const idAvaliacao = (acao, estrelas, prodId, guildId, numero) =>
  `${ID.AVALIACAO}${acao}_${estrelas}_${prodId}_${guildId ?? ''}_${numero ?? ''}`;

const estrelasTexto = n => EMOJIS.star.repeat(n);

function avaliacaoPedido(produto, guildId, numero) {
  const botoes = [1, 2, 3, 4, 5].map(n =>
    botao(idAvaliacao('e', n, produto.id, guildId, numero), String(n)).setEmoji(EMOJIS.star));
  return mensagemV2(cartao({
    titulo: TX.avaliacao.pedidoTitulo,
    intro:  TX.avaliacao.pedido(produto.nome),
    botoes: [linha(...botoes)],
    rodape: TX.avaliacao.pedidoRodape,
  }));
}

/** Botões depois da nota: Comentar ou Enviar sem comentário. */
const avaliacaoBotoesEscolha = (estrelas, prodId, guildId, numero) => linha(
  botao(idAvaliacao('sim', estrelas, prodId, guildId, numero), TX.avaliacao.botaoComentar, ButtonStyle.Primary).setEmoji(EMOJIS.fala),
  botao(idAvaliacao('nao', estrelas, prodId, guildId, numero), TX.avaliacao.botaoSemComentario),
);

function avaliacaoEscolha(produto, estrelas, prodId, guildId, numero) {
  return mensagemV2(cartao({
    titulo: TX.avaliacao.pedidoTitulo,
    intro:  TX.avaliacao.pedido(produto?.nome ?? '?').split('\n')[0],
    blocos: [`**${TX.avaliacao.suaNota(estrelasTexto(estrelas), estrelas)}**`, `-# ${TX.avaliacao.perguntaComentario}`],
    botoes: [avaliacaoBotoesEscolha(estrelas, prodId, guildId, numero)],
    rodape: TX.avaliacao.pedidoRodape,
  }));
}

const modalAvaliacao = (estrelas, prodId, guildId, numero) =>
  new ModalBuilder()
    .setCustomId(idAvaliacao('m', estrelas, prodId, guildId, numero))
    .setTitle(TX.avaliacao.modalTitulo)
    .addComponents(linha(new TextInputBuilder()
      .setCustomId('valor')
      .setLabel(TX.avaliacao.modalLabel)
      .setPlaceholder(TX.avaliacao.modalExemplo)
      .setStyle(TextInputStyle.Paragraph)
      .setMaxLength(300)
      .setRequired(true)));

/**
 * Avaliação enviada. `presente` ({ codigo, pct, dias }) é o cupom de
 * agradecimento, se houver.
 */
function avaliacaoEnviada(estrelas, comentario, presente = null) {
  const blocos = [`**${TX.avaliacao.suaNota(estrelasTexto(estrelas), estrelas)}**`];
  if (comentario) blocos.push(`> ${limparComentario(comentario).replace(/\n/g, '\n> ')}`);
  if (presente) {
    blocos.push(null,
      `${TX.avaliacao.presente(presente.pct, presente.dias)}\n### \`${presente.codigo}\`\n` +
      `-# ${TX.avaliacao.presenteRodape(presente.dias)}`);
  }
  return mensagemV2(cartao({ titulo: TX.avaliacao.enviadaTitulo, intro: TX.avaliacao.enviada, blocos, rodape: MARCA.nome }));
}

/** Avaliações antigas (embed): só troca os botões / o texto, sem virar cartão. */
const avaliacaoEnviadaClassica = () =>
  ({ embeds: [embed(Cores.loja, TX.avaliacao.enviadaTitulo, TX.avaliacao.enviada)], components: [] });

// Crases quebrariam a formatação `...` das observações
const limparComentario = c => c.replace(/`/g, "'").trim().slice(0, 300);

/** Post no canal de avaliações. */
function avaliacaoPost(usuario, produto, estrelas, comentario, numero) {
  const obs = (comentario && limparComentario(comentario)) || TX.avaliacao.semObservacoes;
  const A = TX.avaliacao;
  return mensagemV2(cartao({
    titulo: A.postTitulo(numero),
    intro:  `**${A.postUsuario}:** <@${usuario.id}>\n**${A.postProduto}:** ${produto?.nome ?? '?'}`,
    thumb:  usuario.displayAvatarURL(),
    blocos: [
      `**${A.postNota}**\n${estrelasTexto(estrelas)} (${estrelas}/5)`,
      `**${A.postObservacoes}**\n\`${obs}\``,
    ],
    rodape: MARCA.nome,
  }));
}

// ═══════════════════════════════════════════════════════════════════════════
// REEMBOLSO (DM do cliente)
// ═══════════════════════════════════════════════════════════════════════════
function dmReembolso(venda, motivo = null) {
  const R = TX.reembolso;
  const blocos = [motivo && R.motivo(motivo), `-# ${R.prazo}`].filter(Boolean);
  return mensagemV2(cartao({
    titulo: R.dmTitulo,
    intro:  R.dm(venda.produtoNome, reais(venda.valorFinal)),
    blocos,
    rodape: `${MARCA.nome} • Pagamento ${venda.id}`,
  }));
}

module.exports = {
  comprovante,
  dmDarp,
  dmAtualizacao,
  anuncioVenda,
  avaliacaoPedido,
  avaliacaoEscolha,
  avaliacaoBotoesEscolha,
  modalAvaliacao,
  avaliacaoEnviada,
  avaliacaoEnviadaClassica,
  avaliacaoPost,
  dmReembolso,
};
