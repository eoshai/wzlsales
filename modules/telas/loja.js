// modules/telas/loja.js
// Telas da loja: painel, carrinho (menu e produto) e formulários de código/cupom.
// Recebe dados prontos e não acessa arquivos de dados, pagamentos nem o Discord.
const path = require('path');
const {
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');

const { Cores, EMOJIS, MARCA } = require('../../shared/theme');
const TX = require('../../shared/textos');
const {
  CARGO_DESCONTO_PERCENT,
  DESCONTO_CODIGO_COMISSAO,
  TERMOS_CANAL_ID,
  SUPORTE_CANAL_ID,
} = require('../../shared/constants');
const { ID } = require('../ids');
const {
  reais, tipoLabel, embed, botao, linha, botaoCancelar, botaoLink, linkCanal,
  midia, midiaMarca, texto, cartao, mensagemV2, ButtonStyle,
} = require('../ui');

const tituloProduto = p => `${p.emoji_raw ? `${p.emoji_raw}  ` : ''}${p.nome}`;

/** Preço riscado + preço final. O % off é sobre o preço normal (já conta a promoção). */
function textoValor(produto, preco) {
  if (preco.gratis) return `~~${reais(produto.valor)}~~ **${TX.produto.gratis}**`;
  if (preco.valorFinal < produto.valor) {
    const pct = Math.round((1 - preco.valorFinal / produto.valor) * 100);
    return `~~${reais(produto.valor)}~~ **${reais(preco.valorFinal)}** (${pct}% off)`;
  }
  return `**${reais(produto.valor)}**`;
}

/** "4,8" */
const nota1 = m => m.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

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
        .setDescription([
          `${p.promo ? '🔥 ' : ''}${reais(p.precoAtual ?? p.valor)}`,
          tipoLabel(p.tipo),
          p.avaliacao && `⭐ ${nota1(p.avaliacao.media)}`,
          p.esgotado && TX.menu.esgotado,
        ].filter(Boolean).join(' • ').slice(0, 100))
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
    preco.promo && `**${TX.produto.campoPromocao}:** ${TX.produto.promocao(Math.floor(preco.promo.ate / 1000))}`,
    produto.avaliacao && `**${TX.produto.campoAvaliacoes}:** ${TX.produto.avaliacoes(EMOJIS.star, nota1(produto.avaliacao.media), produto.avaliacao.total)}`,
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
  blocos.push(detalhes.filter(Boolean).join('\n'));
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

module.exports = {
  tituloProduto,
  textoValor,
  telaPainel,
  carrinhoCriado,
  avisoInatividade,
  telaMenu,
  telaProduto,
  modalCodigo,
  modalCupom,
};
