// modules/servicos/transcript.js
// TRANSCRIPT de um ticket: uma página HTML com a cara do Discord (tema escuro,
// avatares, mensagens agrupadas, markdown, menções, emojis, cartões e embeds).
// Sem biblioteca: o HTML é montado como texto, só na hora de fechar.
//
// As mensagens são buscadas de 100 em 100 (o bot não recebe as mensagens do
// servidor em tempo real) e não entram no cache. Cada lote vira HTML na hora,
// e o resultado vira um anexo que é descartado depois do envio.
// Obs.: para o texto das mensagens vir preenchido, a intent "Message Content"
// precisa estar LIGADA no Developer Portal (no código ela continua desligada).
const { AttachmentBuilder } = require('discord.js');
const { bot } = require('../nucleo/bot');
const { MARCA } = require('../../shared/theme');
const { LIMITE_TRANSCRIPT, MOTIVOS_TICKET, MOTIVOS_FECHAMENTO } = require('../../shared/constants');

const FUSO = 'America/Sao_Paulo';
const AGRUPAR_MS = 7 * 60_000; // mensagens seguidas do mesmo autor nesse intervalo ficam juntas
const AVATAR_PADRAO = 'https://cdn.discordapp.com/embed/avatars/0.png';

const escapar = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cor = n => (Number.isInteger(n) && n > 0 ? `#${n.toString(16).padStart(6, '0')}` : null);
const nomeMotivo = (lista, id) => lista.find(m => m.id === id)?.nome ?? id ?? '—';

// ─── Datas ─────────────────────────────────────────────────────────────────
const fmt = (ms, opcoes) => new Date(ms).toLocaleString('pt-BR', { timeZone: FUSO, ...opcoes });
const dataHora = ms => fmt(ms, { dateStyle: 'short', timeStyle: 'short' });
const hora     = ms => fmt(ms, { hour: '2-digit', minute: '2-digit' });
const diaLongo = ms => fmt(ms, { day: 'numeric', month: 'long', year: 'numeric' });
const chaveDia = ms => fmt(ms, { dateStyle: 'short' });

/** "há 5 minutos" / "em 2 dias", contado a partir de agora (hora do transcript). */
function relativo(ms) {
  const dif = ms - Date.now();
  const abs = Math.abs(dif) / 1000;
  const [n, unidade] = abs < 60 ? [abs, 'second'] : abs < 3600 ? [abs / 60, 'minute'] : abs < 86400 ? [abs / 3600, 'hour']
    : abs < 2592000 ? [abs / 86400, 'day'] : abs < 31536000 ? [abs / 2592000, 'month'] : [abs / 31536000, 'year'];
  return new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' }).format(Math.sign(dif) * Math.round(n), unidade);
}

/** <t:123:X> do Discord como texto legível. */
function carimbo(seg, estilo = 'f') {
  const ms = Number(seg) * 1000;
  const texto = {
    t: () => hora(ms),
    T: () => fmt(ms, { timeStyle: 'medium' }),
    d: () => chaveDia(ms),
    D: () => diaLongo(ms),
    F: () => fmt(ms, { dateStyle: 'full', timeStyle: 'short' }),
    R: () => relativo(ms),
  }[estilo]?.() ?? fmt(ms, { dateStyle: 'long', timeStyle: 'short' });
  return `<span class="ts" title="${escapar(dataHora(ms))}">${escapar(texto)}</span>`;
}

const duracao = ms => {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h ${min % 60} min` : `${Math.floor(h / 24)} d ${h % 24} h`;
};

// ─── Markdown do Discord → HTML ────────────────────────────────────────────
/**
 * Converte o markdown do Discord para HTML seguro: tudo é escapado antes, e
 * só as marcações conhecidas viram tags. `ctx.nomes` traduz as menções.
 */
function markdown(texto, ctx) {
  if (!texto) return '';
  const guardados = [];
  const guardar = html => `\u0000${guardados.push(html) - 1}\u0000`;

  let t = String(texto)
    // blocos de código ```lang\n...```
    .replace(/```(?:[\w+-]*\n)?([\s\S]*?)```/g, (_, c) => guardar(`<pre><code>${escapar(c.replace(/\n$/, ''))}</code></pre>`))
    // código em linha
    .replace(/`([^`\n]+)`/g, (_, c) => guardar(`<code>${escapar(c)}</code>`));

  t = escapar(t);

  // Itens do Discord: menções, canais, cargos, emojis e datas
  t = t
    .replace(/&lt;a?:(\w+):(\d+)&gt;/g, (_, nome, id) => guardar(
      `<img class="emoji" src="https://cdn.discordapp.com/emojis/${id}.webp?size=44" alt=":${nome}:" title=":${nome}:">`))
    .replace(/&lt;@!?(\d+)&gt;/g, (_, id) => guardar(`<span class="mention">@${escapar(ctx.nomes.get(id) ?? 'usuário')}</span>`))
    .replace(/&lt;@&amp;(\d+)&gt;/g, (_, id) => {
      const r = ctx.cargos.get(id);
      const c = cor(r?.color);
      return guardar(`<span class="mention"${c ? ` style="color:${c};background:${c}22"` : ''}>@${escapar(r?.name ?? 'cargo')}</span>`);
    })
    .replace(/&lt;#(\d+)&gt;/g, (_, id) => guardar(`<span class="mention">#${escapar(ctx.canais.get(id) ?? 'canal')}</span>`))
    .replace(/&lt;t:(-?\d+)(?::([tTdDfFR]))?&gt;/g, (_, s, e) => guardar(carimbo(s, e)))
    .replace(/@(everyone|here)\b/g, (_, q) => guardar(`<span class="mention">@${q}</span>`));

  // Links com texto [texto](url) e links soltos
  t = t
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, txt, url) => guardar(`<a href="${url}" target="_blank" rel="noopener">${txt}</a>`))
    .replace(/(^|[\s(])(https?:\/\/[^\s<]+)/g, (_, antes, url) => `${antes}${guardar(`<a href="${url}" target="_blank" rel="noopener">${url}</a>`)}`);

  // Estilos de texto
  t = t
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<u>$1</u>')
    .replace(/(^|[^\w*])\*(?!\s)(.+?)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_(?!\s)(.+?)_(?!\w)/g, '$1<em>$2</em>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/\|\|(.+?)\|\|/g, '<span class="spoiler">$1</span>');

  // Linhas: títulos, texto pequeno, citações e listas
  const linhas = t.split('\n').map(l => {
    let m;
    if ((m = l.match(/^(#{1,3}) (.+)/)))       return `<div class="h${m[1].length}">${m[2]}</div>`;
    if ((m = l.match(/^-# (.+)/)))             return `<div class="sub">${m[1]}</div>`;
    if ((m = l.match(/^&gt; ?(.*)/)))          return `<div class="quote">${m[1] || '&nbsp;'}</div>`;
    if ((m = l.match(/^(\s*)[-*] (.+)/)))      return `<div class="li" style="margin-left:${8 + m[1].length * 8}px">${m[2]}</div>`;
    if ((m = l.match(/^(\s*)(\d+)\. (.+)/)))   return `<div class="li num" data-n="${m[2]}." style="margin-left:${8 + m[1].length * 8}px">${m[3]}</div>`;
    return `<div>${l || '&nbsp;'}</div>`;
  });
  return linhas.join('').replace(/\u0000(\d+)\u0000/g, (_, i) => guardados[i]);
}

// ─── Componentes V2, embeds e anexos ───────────────────────────────────────
const ehImagem = (nome, tipo) => /^image\//.test(tipo ?? '') || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(nome ?? '');

function componente(c, ctx) {
  const j = typeof c?.toJSON === 'function' ? c.toJSON() : c;
  if (!j) return '';
  switch (j.type) {
    case 17: { // Container (cartão)
      const c2 = cor(j.accent_color);
      return `<div class="card"${c2 ? ` style="border-left-color:${c2}"` : ''}>${(j.components ?? []).map(x => componente(x, ctx)).join('')}</div>`;
    }
    case 10: return `<div class="td">${markdown(j.content, ctx)}</div>`; // TextDisplay
    case 9: { // Section: textos + miniatura ou botão
      const lado = j.accessory?.type === 11
        ? `<img class="thumb" src="${escapar(j.accessory.media?.url)}" alt="">`
        : componente(j.accessory, ctx);
      return `<div class="section"><div class="grow">${(j.components ?? []).map(x => componente(x, ctx)).join('')}</div>${lado}</div>`;
    }
    case 14: return j.divider === false ? '<div class="gap"></div>' : '<hr>'; // Separator
    case 12: return `<div class="gallery">${(j.items ?? []).map(i => `<a href="${escapar(i.media?.url)}" target="_blank"><img src="${escapar(i.media?.url)}" alt=""></a>`).join('')}</div>`;
    case 13: return `<div class="file">📎 ${escapar(j.file?.url?.split('/').pop()?.split('?')[0] ?? 'arquivo')}</div>`;
    case 1:  return `<div class="row">${(j.components ?? []).map(x => componente(x, ctx)).join('')}</div>`; // ActionRow
    case 2: { // Botão
      const estilos = { 1: 'primary', 2: 'secondary', 3: 'success', 4: 'danger', 5: 'link' };
      const emoji = j.emoji ? (j.emoji.id
        ? `<img class="emoji" src="https://cdn.discordapp.com/emojis/${j.emoji.id}.webp?size=44" alt="">`
        : escapar(j.emoji.name)) : '';
      return `<span class="btn ${estilos[j.style] ?? 'secondary'}${j.disabled ? ' off' : ''}">${emoji}${j.label ? ` ${escapar(j.label)}` : ''}</span>`;
    }
    case 3: case 5: case 6: case 7: case 8: // Menus
      return `<span class="select">${escapar(j.placeholder ?? 'Selecione...')} ▾</span>`;
    default: return '';
  }
}

function embedHtml(e, ctx) {
  const d = e.data ?? e;
  const partes = [];
  if (d.author?.name) partes.push(`<div class="e-author">${d.author.icon_url ? `<img src="${escapar(d.author.icon_url)}" alt="">` : ''}${escapar(d.author.name)}</div>`);
  if (d.title) partes.push(`<div class="e-title">${d.url ? `<a href="${escapar(d.url)}">${markdown(d.title, ctx)}</a>` : markdown(d.title, ctx)}</div>`);
  if (d.description) partes.push(`<div class="e-desc">${markdown(d.description, ctx)}</div>`);
  if (d.fields?.length) {
    partes.push(`<div class="e-fields">${d.fields.map(f =>
      `<div class="e-field${f.inline ? ' inline' : ''}"><div class="e-fname">${markdown(f.name, ctx)}</div><div>${markdown(f.value, ctx)}</div></div>`).join('')}</div>`);
  }
  if (d.image?.url) partes.push(`<img class="e-image" src="${escapar(d.image.url)}" alt="">`);
  const rodape = [d.footer?.text && escapar(d.footer.text), d.timestamp && escapar(dataHora(Date.parse(d.timestamp)))].filter(Boolean).join(' • ');
  if (rodape) partes.push(`<div class="e-footer">${rodape}</div>`);
  const thumb = d.thumbnail?.url ? `<img class="thumb" src="${escapar(d.thumbnail.url)}" alt="">` : '';
  const c = cor(d.color);
  return `<div class="card embed"${c ? ` style="border-left-color:${c}"` : ''}><div class="section"><div class="grow">${partes.join('')}</div>${thumb}</div></div>`;
}

function anexosHtml(anexos) {
  return anexos.map(a => (ehImagem(a.name, a.contentType)
    ? `<a href="${escapar(a.url)}" target="_blank"><img class="att-img" src="${escapar(a.url)}" alt="${escapar(a.name)}"></a>`
    : `<a class="file" href="${escapar(a.url)}" target="_blank">📎 ${escapar(a.name)}${a.size ? ` <span class="muted">(${Math.max(1, Math.round(a.size / 1024))} KB)</span>` : ''}</a>`)).join('');
}

// ─── Mensagens ─────────────────────────────────────────────────────────────
function autorDe(m) {
  const a = m.author ?? {};
  return {
    id:     a.id ?? a.username ?? '?',
    nome:   a.globalName ?? a.username ?? 'desconhecido',
    avatar: typeof a.displayAvatarURL === 'function' ? a.displayAvatarURL({ extension: 'png', size: 64 }) : AVATAR_PADRAO,
    bot:    Boolean(a.bot),
  };
}

/** HTML do corpo de uma mensagem (texto, cartões, embeds, anexos). */
function corpoHtml(m, ctx) {
  const partes = [];
  if (m.content) partes.push(`<div class="text">${markdown(m.content, ctx)}</div>`);
  for (const c of m.components ?? []) partes.push(componente(c, ctx));
  for (const e of m.embeds ?? []) partes.push(embedHtml(e, ctx));
  const anexos = [...(m.attachments?.values?.() ?? [])];
  if (anexos.length) partes.push(`<div class="atts">${anexosHtml(anexos)}</div>`);
  if (m.editedTimestamp) partes.push('<span class="muted small">(editada)</span>');
  return partes.join('') || '<div class="muted small">(mensagem sem texto)</div>';
}

/** Guarda nomes de quem foi mencionado (vêm junto com cada mensagem). */
function registrarNomes(m, ctx) {
  const a = m.author;
  if (a?.id) ctx.nomes.set(a.id, a.globalName ?? a.username);
  for (const u of m.mentions?.users?.values?.() ?? []) ctx.nomes.set(u.id, u.globalName ?? u.username);
}

/** Busca as mensagens (da mais antiga para a mais nova), até o limite. */
async function buscarMensagens(canal) {
  const lotes = [];
  let antes, total = 0;
  while (total < LIMITE_TRANSCRIPT) {
    const lote = await canal.messages.fetch({ limit: 100, before: antes, cache: false });
    lotes.push([...lote.values()]);
    total += lote.size;
    if (lote.size < 100) break;
    antes = lote.lastKey();
  }
  return lotes.flat().reverse();
}

function montarMensagens(mensagens, ctx) {
  const html = [];
  let anterior = null, diaAnterior = null;
  for (const m of mensagens) {
    const autor = autorDe(m);
    const dia = chaveDia(m.createdTimestamp);
    if (dia !== diaAnterior) {
      html.push(`<div class="day"><span>${escapar(diaLongo(m.createdTimestamp))}</span></div>`);
      diaAnterior = dia;
      anterior = null;
    }
    const junta = anterior && anterior.autor === autor.id && m.createdTimestamp - anterior.quando < AGRUPAR_MS;
    if (!ctx.participantes.has(autor.id)) ctx.participantes.set(autor.id, { ...autor, mensagens: 0 });
    ctx.participantes.get(autor.id).mensagens += 1;

    html.push(junta
      ? `<div class="msg cont"><span class="time-side">${hora(m.createdTimestamp)}</span><div class="body">${corpoHtml(m, ctx)}</div></div>`
      : `<div class="msg"><img class="avatar" src="${escapar(autor.avatar)}" alt="" onerror="this.src='${AVATAR_PADRAO}'">` +
        `<div class="body"><div class="head"><span class="name">${escapar(autor.nome)}</span>${autor.bot ? '<span class="tag">APP</span>' : ''}` +
        `<span class="time">${escapar(dataHora(m.createdTimestamp))}</span></div>${corpoHtml(m, ctx)}</div></div>`);
    anterior = { autor: autor.id, quando: m.createdTimestamp };
  }
  return html.join('\n');
}

// ─── Página ────────────────────────────────────────────────────────────────
const CSS = `*{box-sizing:border-box}body{background:#313338;color:#dbdee1;font:16px/1.375 "gg sans","Noto Sans",system-ui,-apple-system,"Segoe UI",sans-serif;margin:0}
a{color:#00a8fc;text-decoration:none}a:hover{text-decoration:underline}
.top{background:#2b2d31;border-bottom:1px solid #1f2023;padding:24px 32px}
.brand{color:#949ba4;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase}
.top h1{font-size:24px;color:#f2f3f5;margin:4px 0 16px}
.info{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px}
.info div{background:#1e1f22;border-radius:8px;padding:10px 12px}.info b{display:block;color:#949ba4;font-size:11px;text-transform:uppercase;letter-spacing:.03em;margin-bottom:2px}
.people{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.person{display:flex;align-items:center;gap:6px;background:#1e1f22;border-radius:20px;padding:3px 10px 3px 3px;font-size:14px}
.person img{width:22px;height:22px;border-radius:50%}
.chat{padding:8px 0 32px}
.day{display:flex;align-items:center;margin:20px 16px 8px;color:#949ba4;font-size:12px;font-weight:600}.day:before,.day:after{content:"";flex:1;border-top:1px solid #3f4147}.day span{padding:0 8px}
.msg{display:flex;gap:16px;padding:2px 48px 2px 16px;margin-top:16px;position:relative}.msg:hover{background:#2e3035}
.msg.cont{margin-top:0}.avatar{width:40px;height:40px;border-radius:50%;flex:none;margin-top:2px}
.time-side{width:40px;flex:none;text-align:right;color:transparent;font-size:11px;padding-top:4px}.msg.cont:hover .time-side{color:#949ba4}
.body{min-width:0;flex:1}.head{display:flex;align-items:center;gap:6px}.name{color:#f2f3f5;font-weight:500}
.tag{background:#5865f2;color:#fff;font-size:10px;font-weight:600;border-radius:3px;padding:1px 4px}.time{color:#949ba4;font-size:12px;margin-left:2px}
.text div,.td div{min-height:1.375em;word-wrap:break-word}
.h1{font-size:24px;font-weight:700;color:#f2f3f5;margin:8px 0 4px}.h2{font-size:20px;font-weight:700;color:#f2f3f5;margin:8px 0 4px}.h3{font-size:16px;font-weight:700;color:#f2f3f5;margin:8px 0 2px}
.sub{font-size:13px;color:#949ba4}.quote{border-left:4px solid #4e5058;padding-left:12px}
.li{position:relative;padding-left:16px}.li:before{content:"•";position:absolute;left:2px}.li.num:before{content:attr(data-n);left:-4px}
code{background:#2b2d31;border-radius:4px;padding:1px 4px;font:14px Consolas,monospace}pre{background:#2b2d31;border:1px solid #1e1f22;border-radius:6px;padding:8px;white-space:pre-wrap;margin:6px 0}pre code{background:none;padding:0}
.mention{background:#5865f24d;color:#c9cdfb;border-radius:3px;padding:0 2px;font-weight:500}.ts{background:#ffffff0f;border-radius:3px;padding:0 2px}
.spoiler{background:#1e1f22;color:transparent;border-radius:3px}.spoiler:hover{color:inherit}
.emoji{width:1.375em;height:1.375em;vertical-align:-.3em;object-fit:contain}.h1 .emoji,.h2 .emoji{width:1.2em;height:1.2em}
.card{background:#2b2d31;border:1px solid #232428;border-left:4px solid #3f4147;border-radius:8px;padding:12px 16px;margin:4px 0;max-width:640px}
.card hr{border:0;border-top:1px solid #3f4147;margin:10px 0}.gap{height:8px}
.section{display:flex;gap:16px;align-items:flex-start}.grow{flex:1;min-width:0}.thumb{width:80px;height:80px;border-radius:8px;object-fit:cover;flex:none}
.gallery img{max-width:100%;border-radius:6px;margin:4px 0}.row{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.btn{display:inline-flex;align-items:center;gap:4px;border-radius:8px;padding:4px 14px;font-size:14px;font-weight:500;color:#fff;background:#4e5058}
.btn.primary{background:#5865f2}.btn.success{background:#248046}.btn.danger{background:#da373c}.btn.link{background:#4e5058}.btn.off{opacity:.5}.btn .emoji{width:18px;height:18px;vertical-align:middle}
.select{display:inline-block;background:#1e1f22;border:1px solid #1e1f22;border-radius:8px;padding:8px 12px;color:#949ba4;font-size:14px;min-width:280px}
.embed .e-author{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;margin-bottom:4px}.e-author img{width:24px;height:24px;border-radius:50%}
.e-title{font-weight:600;color:#f2f3f5;margin-bottom:4px}.e-desc{font-size:14px}.e-fields{display:flex;flex-wrap:wrap;gap:8px 16px;margin-top:8px;font-size:14px}
.e-field{flex:1 1 100%}.e-field.inline{flex:1 1 150px}.e-fname{font-weight:600;color:#f2f3f5;margin-bottom:2px}
.e-image{max-width:100%;border-radius:4px;margin-top:12px}.e-footer{color:#949ba4;font-size:12px;margin-top:8px}
.atts{display:flex;flex-direction:column;gap:6px;margin-top:4px}.att-img{max-width:400px;max-height:300px;border-radius:8px}
.file{display:inline-block;background:#2b2d31;border:1px solid #232428;border-radius:8px;padding:10px 14px;max-width:420px}
.muted{color:#949ba4}.small{font-size:12px}
.end{text-align:center;color:#949ba4;font-size:13px;padding:16px;border-top:1px solid #3f4147;margin:0 16px}`;

function montarPagina(ticket, info, corpo, ctx, total) {
  const nome = id => (id ? escapar(ctx.nomes.get(id) ?? id) : '—');
  const fechadoEm = Date.now();
  const campos = [
    ['Membro', nome(ticket.userId)],
    ['Categoria', escapar(nomeMotivo(MOTIVOS_TICKET, ticket.motivo))],
    ['Atendente', ticket.staffId ? nome(ticket.staffId) : ticket.robo ? 'Suporte automatizado' : 'Ninguém assumiu'],
    ['Aberto em', escapar(dataHora(ticket.abertoEm))],
    ['Encerrado em', escapar(dataHora(fechadoEm))],
    ['Duração', escapar(duracao(fechadoEm - ticket.abertoEm))],
    ['Encerrado por', nome(info.porId)],
    ['Motivo', escapar(nomeMotivo(MOTIVOS_FECHAMENTO, info.motivo))],
    ['Mensagens', String(total)],
  ];
  const pessoas = [...ctx.participantes.values()].map(p =>
    `<span class="person"><img src="${escapar(p.avatar)}" alt="">${escapar(p.nome)} <span class="muted">· ${p.mensagens}</span></span>`).join('');

  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Atendimento #${escapar(ticket.numero)} · ${escapar(MARCA.nome)}</title><style>${CSS}</style></head><body>
<div class="top"><div class="brand">${escapar(MARCA.nome)} · Transcript do suporte</div><h1>Atendimento #${escapar(ticket.numero)}</h1>
<div class="info">${campos.map(([k, v]) => `<div><b>${k}</b>${v}</div>`).join('')}</div>
${pessoas ? `<div class="people">${pessoas}</div>` : ''}</div>
<div class="chat">${corpo}</div>
<div class="end">Fim do atendimento · gerado em ${escapar(dataHora(fechadoEm))}${total >= LIMITE_TRANSCRIPT ? ` · só as últimas ${LIMITE_TRANSCRIPT} mensagens` : ''}</div>
</body></html>`;
}

/**
 * { arquivo, total }: o transcript pronto para anexar.
 * @param {object} info { porId, motivo } quem encerrou e o motivo do encerramento
 */
async function gerarTranscript(canal, ticket, info = {}) {
  const mensagens = await buscarMensagens(canal);
  const guild = canal.guild;
  const ctx = {
    nomes: new Map(),
    cargos: guild?.roles?.cache ?? new Map(),
    canais: new Map([...(bot()?.channels?.cache?.values?.() ?? [])].filter(c => c.name).map(c => [c.id, c.name])),
    participantes: new Map(),
  };
  for (const m of mensagens) registrarNomes(m, ctx);
  // Quem não falou nem foi mencionado (ex.: quem encerrou): busca o nome
  for (const id of [ticket.userId, ticket.staffId, info.porId]) {
    if (!id || ctx.nomes.has(id)) continue;
    const u = await bot()?.users?.fetch(id).catch(() => null);
    if (u) ctx.nomes.set(id, u.globalName ?? u.username);
  }

  const corpo = montarMensagens(mensagens, ctx);
  const html = montarPagina(ticket, info, corpo, ctx, mensagens.length);
  return {
    arquivo: new AttachmentBuilder(Buffer.from(html, 'utf8'), { name: `ticket-${ticket.numero}.html` }),
    total:   mensagens.length,
  };
}

module.exports = { gerarTranscript, markdown };
