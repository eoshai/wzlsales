// modules/telas.js
// Tudo o que o cliente VÊ: cada função monta uma tela (payload de mensagem).
// Recebe dados prontos e não acessa arquivos de dados, pagamentos nem o Discord.
//
// Formato: tudo o que o cliente vê usa Components V2 (cartões); as respostas
// privadas curtas continuam em texto ou embed.
const path = require('path');
const {
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  AttachmentBuilder,
  MessageFlags,
} = require('discord.js');

const { Cores, EMOJIS, ICONE, MARCA } = require('../shared/theme');
const TX = require('../shared/textos');
const {
  CARGO_DESCONTO_PERCENT,
  CARGO_NOTIFICACAO_ID,
  CARGO_SUPORTE_ID,
  DESCONTO_CODIGO_COMISSAO,
  PIX_EXPIRACAO_SEG,
  POLL_INTERVAL_SEG,
  TEMPO_FECHAR_CANAL_SEG,
  TEMPO_FECHAR_CANAL_FALHA_SEG,
  TERMOS_CANAL_ID,
  SUPORTE_CANAL_ID,
} = require('../shared/constants');
const { ID } = require('./ids');
const {
  reais, tipoLabel, embed, botao, linha, botaoCancelar, botaoLink, linkCanal,
  midia, midiaMarca, texto, galeria, arquivoNoCartao, cartao, mensagemV2, ButtonStyle,
} = require('./ui');

const tituloProduto = p => `${p.emoji_raw ? `${p.emoji_raw}  ` : ''}${p.nome}`;

function textoValor(produto, preco) {
  if (preco.gratis) return `~~${reais(produto.valor)}~~ **${TX.produto.gratis}**`;
  if (preco.total)  return `~~${reais(produto.valor)}~~ **${reais(preco.valorFinal)}** (${preco.total}% off)`;
  return `**${reais(produto.valor)}**`;
}

// ═══════════════════════════════════════════════════════════════════════════
// PAINEL E ABERTURA DO CARRINHO
// ═══════════════════════════════════════════════════════════════════════════
function telaPainel(guildId) {
  const banner = midiaMarca('banner');
  const botoes = [botao(ID.ABRIR, TX.painel.botaoComprar, ButtonStyle.Primary).setEmoji(EMOJIS.upsell)];
  if (TERMOS_CANAL_ID)  botoes.push(botaoLink(linkCanal(guildId, TERMOS_CANAL_ID), TX.painel.botaoTermos, EMOJIS.termos));
  if (SUPORTE_CANAL_ID) botoes.push(botaoLink(linkCanal(guildId, SUPORTE_CANAL_ID), TX.painel.botaoSuporte, EMOJIS.suporte));

  return mensagemV2(cartao({
    banner: banner?.url,
    titulo: TX.painel.titulo,
    blocos: [TX.painel.descricao],
    botoes: [linha(...botoes)],
    rodape: MARCA.nome,
  }), { files: banner ? [banner.arquivo] : [] });
}

const carrinhoCriado   = canal => ({ embeds: [embed(Cores.sucesso, null, TX.carrinho.criado(canal))] });

/** Aviso no carrinho parado: menciona o cliente (a menção notifica). */
const avisoInatividade = (userId, minutos) => mensagemV2(cartao({
  cor:    Cores.loja,
  titulo: TX.carrinho.inatividadeTitulo,
  blocos: [TX.carrinho.inatividade(userId, minutos)],
}), { allowedMentions: { users: [userId] } });

// ═══════════════════════════════════════════════════════════════════════════
// CARRINHO (uma única mensagem, editada a cada passo)
// ═══════════════════════════════════════════════════════════════════════════
/** O menu de seleção do Discord aceita no máximo 25 opções: o resto vai para outras páginas. */
const POR_PAGINA = 25;

/**
 * Menu de produtos, em páginas de 25.
 * @param {object[]} disponiveis produtos já filtrados (com `esgotado` marcado)
 * @param {object}   cliente     { id, nome, booster }
 * @param {boolean}  marcar      põe a menção ao cliente no topo (só na 1ª mensagem)
 * @param {number}   pagina      página a mostrar, começando em 0
 */
function telaMenu(disponiveis, cliente, marcar = false, pagina = 0) {
  const paginas = Math.max(1, Math.ceil(disponiveis.length / POR_PAGINA));
  const atual   = Math.min(Math.max(0, pagina || 0), paginas - 1);
  const lista   = disponiveis.slice(atual * POR_PAGINA, (atual + 1) * POR_PAGINA);
  const logo    = midiaMarca('logo');
  const blocos  = [];
  if (cliente.booster) blocos.push(`**${TX.menu.boosterTitulo}**\n${TX.menu.booster(CARGO_DESCONTO_PERCENT)}`);

  const botoes = [];
  if (lista.length) {
    const opcoes = lista.map(p => {
      const opt = new StringSelectMenuOptionBuilder()
        .setLabel(p.nome.slice(0, 100))
        .setDescription(`${reais(p.valor)} • ${tipoLabel(p.tipo)}${p.esgotado ? ` • ${TX.menu.esgotado}` : ''}`)
        .setValue(`produto_${p.id}`);
      if (p.emoji_id) opt.setEmoji({ id: p.emoji_id, name: p.emoji_nome || 'e' });
      return opt;
    });
    botoes.push(linha(new StringSelectMenuBuilder()
      .setCustomId(ID.SELECIONAR)
      .setPlaceholder(TX.menu.placeholder)
      .addOptions(opcoes)));
  }
  const rodapeBotoes = [];
  if (paginas > 1) {
    rodapeBotoes.push(
      botao(ID.PAGINA_MENU + (atual - 1), TX.menu.botaoAnterior).setEmoji(EMOJIS.anterior).setDisabled(atual === 0),
      botao(ID.PAGINA_MENU + (atual + 1), TX.menu.botaoProxima).setEmoji(EMOJIS.proxima).setDisabled(atual === paginas - 1),
    );
  }
  rodapeBotoes.push(botaoCancelar());
  botoes.push(linha(...rodapeBotoes));

  const subtitulo = !lista.length ? TX.menu.semProdutos
    : paginas > 1 ? `${TX.menu.comProdutos} ${TX.menu.pagina(atual + 1, paginas)}.`
    : TX.menu.comProdutos;
  const card = cartao({
    titulo:    TX.menu.titulo(cliente.nome),
    subtitulo,
    thumb:     logo?.url,
    blocos,
    botoes,
    rodape:    MARCA.nome,
  });
  return mensagemV2(marcar ? [texto(`<@${cliente.id}>`), card] : [card], {
    files: logo ? [logo.arquivo] : [],
    allowedMentions: { users: marcar ? [cliente.id] : [] },
  });
}

/**
 * Tela do produto (passo único: código de staff e cupom são opcionais).
 * @param {object}      preco  resultado de calcularPreco()
 * @param {object}      estado estado do carrinho (cupom e código aplicados)
 * @param {string|null} imagem caminho local da imagem do produto (sem imagem, usa a logo)
 * @param {string|null} aviso  linha de destaque no topo (ex.: cupom aplicado)
 */
function telaProduto(produto, preco, estado, imagem = null, aviso = null) {
  const foto = (imagem && midia(imagem, `produto_${produto.id}${path.extname(imagem)}`)) || midiaMarca('logo');

  const detalhes = [
    `**${TX.produto.campoValor}:** ${textoValor(produto, preco)}`,
    `**${TX.produto.campoEntrega}:** ${TX.produto.entrega[produto.tipo] ?? tipoLabel(produto.tipo)}`,
  ];
  // Só produtos com estoque limitado mostram a quantidade
  if (Number.isFinite(produto.estoqueLivre)) {
    detalhes.push(`**${TX.produto.campoEstoque}:** ${TX.produto.estoque(produto.estoqueLivre)}`);
  }
  if (preco.partes.length) {
    detalhes.push(`**${TX.produto.campoDescontos}:**\n${preco.partes.map(p => `• ${p.nome}: **${p.pct}%**`).join('\n')}`);
  }

  const blocos = [];
  if (aviso) blocos.push(aviso, null);
  blocos.push(detalhes.join('\n'));
  const dicas = [preco.gratis ? TX.produto.instrucaoGratis : TX.produto.instrucaoPagar];
  if (!estado.codigoComissao && !preco.gratis) dicas.push(TX.produto.dicaCodigo(DESCONTO_CODIGO_COMISSAO));
  blocos.push(dicas.map(d => `-# ${d}`).join('\n'));

  const botoes = [preco.gratis
    ? botao(ID.PAGAR + produto.id, TX.produto.botaoResgatar, ButtonStyle.Primary).setEmoji(EMOJIS.presente)
    : botao(ID.PAGAR + produto.id, TX.produto.botaoPagar, ButtonStyle.Primary).setEmoji(EMOJIS.pix)];
  if (!estado.cupomCodigo)    botoes.push(botao(ID.CUPOM, TX.produto.botaoCupom).setEmoji(EMOJIS.cupom));
  // Grátis não gera comissão, então o código de staff não faz sentido
  if (!estado.codigoComissao && !preco.gratis) {
    botoes.push(botao(ID.INSERIR_CODIGO + produto.id, TX.produto.botaoCodigo).setEmoji(EMOJIS.staff));
  }
  botoes.push(botaoCancelar());

  return mensagemV2(cartao({
    titulo:    tituloProduto(produto),
    intro:     produto.descricao || null,
    thumb:     foto?.url,
    blocos,
    botoes:    [linha(...botoes)],
    rodape:    MARCA.nome,
  }), { files: foto ? [foto.arquivo] : [] });
}

/** Formulário de uma linha (código de comissão, cupom). O campo se chama "valor". */
function modalTexto(customId, titulo, label, placeholder, maxLength) {
  return new ModalBuilder().setCustomId(customId).setTitle(titulo).addComponents(
    linha(new TextInputBuilder()
      .setCustomId('valor')
      .setLabel(label)
      .setPlaceholder(placeholder)
      .setStyle(TextInputStyle.Short)
      .setMaxLength(maxLength)
      .setRequired(true)));
}

const modalCodigo = () => modalTexto(ID.MODAL_CODIGO, TX.comissao.modalTitulo, TX.comissao.modalLabel, TX.comissao.modalExemplo, 30);
const modalCupom  = () => modalTexto(ID.MODAL_CUPOM, TX.cupom.modalTitulo, TX.cupom.modalLabel, TX.cupom.modalExemplo, 20);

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
 */
function comprovante(reg, produto, { anexo = null, cargo = null, chave = null, cargoCliente = false } = {}) {
  const logo = midiaMarca('logo');
  const T = TX.entrega;
  const detalhes = [
    reg.numeroEntrega && `**${T.pedido}:** nº ${reg.numeroEntrega}`,
    `**${T.valorPago}:** ${reg.gratis ? T.gratis : reais(reg.valorFinal)}`,
    `**${T.data}:** <t:${Math.floor((reg.entregueEm ?? Date.now()) / 1000)}:f>`,
    `**${T.pagamento}:** \`${reg.id}\``,
  ].filter(Boolean).join('\n');

  const blocos = [detalhes];
  const extras = [cargo && T.cargoEntregue(cargo), cargoCliente && T.cargoCliente].filter(Boolean);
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
  dmReembolso,
  tituloProduto,
  textoValor,
  telaPainel,
  carrinhoCriado,
  avisoInatividade,
  telaMenu,
  telaProduto,
  modalCodigo,
  modalCupom,
  telaPix,
  estado,
  estadoClassico,
  aviso,
  avisoVerificar,
  falhaEntrega,
  comprovante,
  dmDarp,
  anuncioVenda,
  avaliacaoPedido,
  avaliacaoEscolha,
  avaliacaoBotoesEscolha,
  modalAvaliacao,
  avaliacaoEnviada,
  avaliacaoEnviadaClassica,
  avaliacaoPost,
};
