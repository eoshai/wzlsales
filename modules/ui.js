// modules/ui.js
// Peças reutilizáveis de interface. Nada aqui conhece regras de venda.
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ThumbnailBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  FileBuilder,
  AttachmentBuilder,
} = require('discord.js');
const fs   = require('fs');
const path = require('path');

const { Cores, EMOJIS, MARCA } = require('../shared/theme');
const { ID } = require('./ids');

const RAIZ = path.join(__dirname, '..');

const EFEMERO = MessageFlags.Ephemeral;

// ─── Formatação ────────────────────────────────────────────────────────────
const reais     = v => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Lê um valor em reais digitado pelo admin: "49,99", "49.99", "R$ 1.234,56", "1,234.56", "50".
 * Retorna o número (ex.: 49.99) ou null se o texto não for um valor válido.
 */
function lerReais(texto) {
  let t = String(texto ?? '').replace(/r\$|\s/gi, '');
  if (!/^\d[\d.,]*$/.test(t)) return null;
  const ultimo = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
  const decimais = ultimo >= 0 ? t.length - ultimo - 1 : 0;
  // Um único separador seguido de exatamente 3 dígitos é de milhar ("1.500" = 1500)
  const umSeparador = (t.match(/[.,]/g) || []).length === 1;
  if (ultimo >= 0 && !(umSeparador && decimais === 3) && decimais <= 2) {
    t = t.slice(0, ultimo).replace(/[.,]/g, '') + '.' + t.slice(ultimo + 1);
  } else {
    t = t.replace(/[.,]/g, '');
  }
  const v = Number(t);
  return Number.isFinite(v) && v >= 0.01 ? Math.round(v * 100) / 100 : null;
}
const tipoLabel = t => ({ anexo: 'Arquivo', cargo: 'Cargo', chave: 'Chave' }[t] || t);

// ─── Embeds clássicos (staff, comandos de admin e telas ainda não migradas) ─
function embed(cor, titulo, descricao) {
  const e = new EmbedBuilder().setColor(cor);
  if (titulo)    e.setTitle(titulo);
  if (descricao) e.setDescription(descricao);
  return e;
}

// ─── Botões ────────────────────────────────────────────────────────────────
const botao = (id, label, estilo = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(estilo);

const linha = (...componentes) => new ActionRowBuilder().addComponents(...componentes);

const botaoCancelar = (id = ID.CANCELAR) => botao(id, 'Cancelar', ButtonStyle.Danger).setEmoji(EMOJIS.cancelar);

/** Botão que abre um link (cinza, com seta). */
function botaoLink(url, label, emoji) {
  const b = new ButtonBuilder().setURL(url).setLabel(label).setStyle(ButtonStyle.Link);
  if (emoji) b.setEmoji(emoji);
  return b;
}

const linkCanal = (guildId, canalId) => `https://discord.com/channels/${guildId}/${canalId}`;

// ─── Imagens locais anexadas à mensagem ────────────────────────────────────
/** { arquivo, url } de uma imagem no disco, ou null se ela não existe. */
function midia(caminho, nome = path.basename(caminho ?? '')) {
  if (!caminho || !fs.existsSync(caminho)) return null;
  return { arquivo: new AttachmentBuilder(caminho, { name: nome }), url: `attachment://${nome}` };
}

/** Banner ou logo da loja (theme.js → MARCA). */
const midiaMarca = chave => (MARCA[chave] ? midia(path.join(RAIZ, MARCA[chave])) : null);

/** A mensagem usa o formato novo (Components V2)? */
const ehV2 = mensagem => Boolean(mensagem?.flags?.has(MessageFlags.IsComponentsV2));

// ═══════════════════════════════════════════════════════════════════════════
// COMPONENTS V2
// Uma mensagem V2 não pode ter `content` nem `embeds`: todo o texto vai em
// TextDisplay. Use mensagemV2() para montar o payload com a flag certa.
// ═══════════════════════════════════════════════════════════════════════════
const texto = conteudo => new TextDisplayBuilder().setContent(conteudo);

const divisoria = (grande = false) => new SeparatorBuilder()
  .setDivider(true)
  .setSpacing(grande ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);

const espaco = () => new SeparatorBuilder().setDivider(false).setSpacing(SeparatorSpacingSize.Small);

/** Seção: texto à esquerda + miniatura ou botão à direita. */
function secao(conteudo, { thumb = null, botao: acessorio = null } = {}) {
  const s = new SectionBuilder().addTextDisplayComponents(texto(conteudo));
  if (thumb)          s.setThumbnailAccessory(new ThumbnailBuilder().setURL(thumb));
  else if (acessorio) s.setButtonAccessory(acessorio);
  return s;
}

/** Galeria com uma ou mais imagens (banner, QR Code...). */
const galeria = (...urls) => new MediaGalleryBuilder()
  .addItems(...urls.map(url => new MediaGalleryItemBuilder().setURL(url)));

/**
 * Arquivo anexado mostrado dentro do cartão (ex.: o produto na DM).
 * Ajusta o nome do anexo para um nome seguro, exigido pelo attachment://.
 */
function arquivoNoCartao(anexo) {
  const nome = (anexo.name ?? 'arquivo').replace(/[^\w.\-]+/g, '_');
  anexo.setName(nome);
  return new FileBuilder().setURL(`attachment://${nome}`);
}

/**
 * Cartão padrão da loja.
 * @param {object} o
 * @param {number}   [o.cor]        cor da barra lateral (padrão: cinza da loja; null = sem barra)
 * @param {string}   [o.banner]     URL de imagem larga no topo
 * @param {string}   [o.titulo]     vira "## titulo"
 * @param {string}   [o.subtitulo]  vira "-# subtitulo" (texto pequeno)
 * @param {string}   [o.intro]      texto normal logo abaixo do título
 * @param {string}   [o.thumb]      URL de miniatura ao lado do título
 * @param {Array}    [o.blocos]     strings (viram texto) ou componentes V2 prontos; null = divisória
 * @param {string}   [o.rodape]     texto pequeno no fim
 * @param {Array}    [o.botoes]     ActionRows de botões/menus no fim do cartão
 */
function cartao({ cor = Cores.loja, banner, titulo, subtitulo, intro, thumb, blocos = [], rodape, botoes = [] } = {}) {
  const c = new ContainerBuilder();
  if (cor !== null) c.setAccentColor(cor);
  if (banner) c.addMediaGalleryComponents(galeria(banner));

  // intro: texto normal logo abaixo do título (fica ao lado da miniatura)
  const cabecalho = [titulo && `## ${titulo}`, subtitulo && `-# ${subtitulo}`, intro].filter(Boolean).join('\n');
  if (cabecalho) {
    if (thumb) c.addSectionComponents(secao(cabecalho, { thumb }));
    else       c.addTextDisplayComponents(texto(cabecalho));
  }

  for (const b of blocos) {
    if (b === null)                    c.addSeparatorComponents(divisoria());
    else if (typeof b === 'string')    c.addTextDisplayComponents(texto(b));
    else if (b instanceof SectionBuilder)      c.addSectionComponents(b);
    else if (b instanceof SeparatorBuilder)    c.addSeparatorComponents(b);
    else if (b instanceof MediaGalleryBuilder) c.addMediaGalleryComponents(b);
    else if (b instanceof TextDisplayBuilder)  c.addTextDisplayComponents(b);
    else if (b instanceof ActionRowBuilder)    c.addActionRowComponents(b);
    else if (b instanceof FileBuilder)         c.addFileComponents(b);
  }

  if (botoes.length) {
    if (blocos.length || cabecalho) c.addSeparatorComponents(divisoria());
    c.addActionRowComponents(...botoes);
  }
  if (rodape) c.addTextDisplayComponents(texto(`-# ${rodape}`));
  return c;
}

/**
 * Payload de mensagem V2. `files` são os anexos usados por attachment://;
 * `attachments: []` faz uma edição trocar os anexos antigos pelos novos.
 * `extras` aceita allowedMentions, etc.
 */
function mensagemV2(componentes, { files = [], ...extras } = {}) {
  const lista = Array.isArray(componentes) ? componentes : [componentes];
  return {
    components: lista,
    flags: MessageFlags.IsComponentsV2,
    files,
    attachments: [],
    allowedMentions: { parse: [] },
    ...extras,
  };
}

/**
 * Confere os limites do Discord para mensagens V2: no máximo 40 componentes
 * (contando os aninhados) e 4000 caracteres de texto. Retorna a lista de problemas.
 */
function validarLimites(payload) {
  let componentes = 0, caracteres = 0;
  const visitar = c => {
    const j = typeof c?.toJSON === 'function' ? c.toJSON() : c;
    if (!j || typeof j !== 'object') return;
    componentes += 1;
    if (j.type === 10) caracteres += (j.content ?? '').length; // TextDisplay
    for (const filho of j.components ?? []) visitar(filho);
    if (j.accessory) visitar(j.accessory);
  };
  for (const c of payload.components ?? []) visitar(c);
  const problemas = [];
  if (componentes > 40)  problemas.push(`${componentes} componentes (máx. 40)`);
  if (caracteres > 4000) problemas.push(`${caracteres} caracteres (máx. 4000)`);
  return problemas;
}

module.exports = {
  lerReais,
  EFEMERO,
  reais,
  tipoLabel,
  embed,
  botao,
  linha,
  botaoCancelar,
  botaoLink,
  linkCanal,
  midia,
  midiaMarca,
  ehV2,
  ButtonStyle,
  // V2
  texto,
  divisoria,
  espaco,
  secao,
  galeria,
  arquivoNoCartao,
  cartao,
  mensagemV2,
  validarLimites,
};
