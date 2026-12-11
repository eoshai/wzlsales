// modules/telas/pagamento.js
// Telas do pagamento: Pix, estados da compra, avisos privados e falha na entrega.
const { AttachmentBuilder, MessageFlags } = require('discord.js');

const { Cores, EMOJIS, ICONE } = require('../../shared/theme');
const TX = require('../../shared/textos');
const {
  CARGO_SUPORTE_ID,
  PIX_EXPIRACAO_SEG,
  POLL_INTERVAL_SEG,
  TEMPO_FECHAR_CANAL_SEG,
  TEMPO_FECHAR_CANAL_FALHA_SEG,
  SUPORTE_CANAL_ID,
} = require('../../shared/constants');
const { ID } = require('../ids');
const {
  reais, embed, botao, linha, botaoCancelar, texto, galeria, cartao, mensagemV2, ButtonStyle,
} = require('../ui');

// ═══════════════════════════════════════════════════════════════════════════
// PIX
// ═══════════════════════════════════════════════════════════════════════════
function telaPix(reg, cobranca) {
  const minutos = Math.round(PIX_EXPIRACAO_SEG / 60);
  const files   = [];
  const blocos  = [];
  if (cobranca.qr_code_b64) {
    files.push(new AttachmentBuilder(Buffer.from(cobranca.qr_code_b64, 'base64'), { name: 'qrcode.png' }));
    blocos.push(galeria('attachment://qrcode.png'));
  }
  blocos.push(
    `**${TX.pix.campoCodigo}**\n\`\`\`${cobranca.pix_copia_cola}\`\`\``,
    `**${TX.pix.campoProduto}:** ${reg.produto.nome}\n` +
    `**${TX.pix.campoValor}:** ${reais(reg.valorFinal)}\n` +
    `**${TX.pix.campoExpira}:** <t:${Math.floor(reg.expiraEm / 1000)}:R> (${minutos} min)`,
  );

  return mensagemV2(cartao({
    titulo:    TX.pix.titulo,
    subtitulo: TX.pix.instrucao,
    blocos,
    botoes: [linha(
      botao(ID.COPIAR + reg.id, TX.pix.botaoCopiar).setEmoji(EMOJIS.copiar),
      botao(ID.VERIFICAR + reg.id, TX.pix.botaoVerificar, ButtonStyle.Primary).setEmoji(EMOJIS.atualizar),
      botaoCancelar(),
    )],
    rodape: TX.pix.rodape(reg.id, POLL_INTERVAL_SEG),
  }), { files });
}

/** Lembrete no carrinho: o Pix está perto de expirar (menciona o cliente). */
const lembretePix = reg => mensagemV2(cartao({
  titulo: TX.pix.lembreteTitulo,
  blocos: [TX.pix.lembrete(reg.userId, Math.floor(reg.expiraEm / 1000))],
}), { allowedMentions: { users: [reg.userId] } });

// ═══════════════════════════════════════════════════════════════════════════
// ESTADOS DA COMPRA
// Substituem a tela do carrinho. Todos cinza, exceto o cancelamento (vermelho).
// ═══════════════════════════════════════════════════════════════════════════
const ESTADOS = {
  gerandoPix:   () => ({ titulo: TX.status.gerandoTitulo,      texto: TX.status.gerando }),
  resgatando:   () => ({ titulo: TX.status.resgatandoTitulo,   texto: TX.status.entregando }),
  identificado: () => ({ titulo: TX.status.identificadoTitulo, texto: TX.status.entregando }),
  expirado:     () => ({ titulo: TX.status.expiradoTitulo,     texto: TX.status.expirado(TEMPO_FECHAR_CANAL_FALHA_SEG) }),
  recusado:     () => ({ titulo: TX.status.recusadoTitulo,     texto: TX.status.recusado(TEMPO_FECHAR_CANAL_FALHA_SEG) }),
  confirmado:   nomeProduto => ({ titulo: TX.status.confirmadoTitulo, texto: TX.status.confirmado(nomeProduto, TEMPO_FECHAR_CANAL_SEG) }),
  cancelado:    () => ({ titulo: null, texto: TX.status.cancelado, cor: Cores.erro }),
};

/** Estado no formato novo (cartão). */
function estado(nome, ...args) {
  const e = ESTADOS[nome](...args);
  return mensagemV2(cartao({ cor: e.cor ?? Cores.loja, titulo: e.titulo, blocos: [e.texto] }));
}

/** Estado no formato antigo, para carrinhos abertos antes da atualização. */
function estadoClassico(nome, ...args) {
  const e = ESTADOS[nome](...args);
  return { embeds: [embed(e.cor ?? Cores.loja, e.titulo, e.texto)], components: [], attachments: [] };
}

// ═══════════════════════════════════════════════════════════════════════════
// AVISOS PRIVADOS (respostas só para quem clicou)
// Cartão cinza: ícone do estado + texto, e embaixo o próximo passo.
// ═══════════════════════════════════════════════════════════════════════════
const iconeAviso = tipo => ({
  sucesso: ICONE.sucesso, erro: ICONE.erro, alerta: ICONE.alerta, carrinho: ICONE.carrinho,
  info: EMOJIS.fala, // lido na hora: pode ter sido trocado pela reserva
}[tipo] ?? '');

/**
 * @param {Array}   def     [tipo, texto, próximo passo, mostrar ticket?] (ver TX.avisos)
 * @param {boolean} edicao  true ao editar uma resposta já adiada (deferReply):
 *                          a edição não pode mudar a flag de privado
 */
function aviso([tipo, texto, dica, ticket], { edicao = false } = {}) {
  const linhas = [`${iconeAviso(tipo)} ${texto}`.trim()];
  const passos = [dica, ticket && TX.avisos.ticket(SUPORTE_CANAL_ID)].filter(Boolean);
  if (passos.length) linhas.push(`-# ${passos.join(' ')}`);
  return mensagemV2(cartao({ blocos: [linhas.join('\n')] }), {
    flags: edicao ? MessageFlags.IsComponentsV2 : MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
  });
}

/** Aviso do botão "Verificar agora" para cada status do pagamento. */
function avisoVerificar(statusPagamento, opcoes) {
  const A = TX.avisos;
  if (statusPagamento === null) return aviso(A.verificando, opcoes);
  if (statusPagamento === 'pendente') return aviso(A.pendente(POLL_INTERVAL_SEG), opcoes);
  return aviso(A[statusPagamento] ?? A.statusDesconhecido(statusPagamento), opcoes);
}

/**
 * Aviso no carrinho quando o pagamento entrou mas a entrega falhou.
 * Com `comBotao: false` é a mesma tela sem o "Tentar novamente" (depois do clique).
 */
function falhaEntrega(reg, motivo, comBotao = true) {
  const marcacao = CARGO_SUPORTE_ID ? ` <@&${CARGO_SUPORTE_ID}>` : '';
  const card = cartao({
    titulo: TX.entrega.falhaTitulo,
    blocos: [TX.entrega.falha(motivo)],
    botoes: comBotao ? [linha(botao(ID.REENTREGAR + reg.id, TX.entrega.botaoTentarNovamente, ButtonStyle.Primary))] : [],
    rodape: TX.entrega.falhaRodape(reg.id),
  });
  return mensagemV2([texto(`<@${reg.userId}>${marcacao}`), card], {
    allowedMentions: { users: [reg.userId], roles: CARGO_SUPORTE_ID ? [CARGO_SUPORTE_ID] : [] },
  });
}

module.exports = {
  telaPix,
  lembretePix,
  estado,
  estadoClassico,
  aviso,
  avisoVerificar,
  falhaEntrega,
};
