// modules/telas/tickets.js
// Telas do suporte: painel, cartão do atendimento, gerenciar, encerrar,
// avaliação na DM e post no canal de avaliações.
// Os emojis são lidos na hora (podem ter sido trocados pela reserva ao ligar).
const {
  MessageFlags, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, UserSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const { EMOJIS, MARCA } = require('../../shared/theme');
const TX = require('../../shared/textos');
const { MOTIVOS_TICKET, MOTIVOS_FECHAMENTO } = require('../../shared/constants');
const { ID } = require('../ids');
const { reais, botao, linha, botaoLink, linkCanal, texto, cartao, mensagemV2, ButtonStyle } = require('../ui');

const T = TX.tickets;
const PRIVADO = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;

const nomeMotivo = (lista, id) => lista.find(m => m.id === id)?.nome ?? id;

const menuOpcoes = (customId, placeholder, lista) => new StringSelectMenuBuilder()
  .setCustomId(customId)
  .setPlaceholder(placeholder)
  .addOptions(lista.map(m => {
    const o = new StringSelectMenuOptionBuilder().setLabel(m.nome).setValue(m.id);
    if (m.descricao) o.setDescription(m.descricao.slice(0, 100));
    if (m.emoji)     o.setEmoji(m.emoji);
    return o;
  }));

// ─── Painel ────────────────────────────────────────────────────────────────
// Sem barra de cor; categorias em lista (o emoji de cada uma fica só no menu).
function telaPainelTickets() {
  const categorias = MOTIVOS_TICKET.map(m => `- **${m.nome}** — ${m.descricao}`).join('\n');
  return mensagemV2(cartao({
    cor:    null,
    titulo: `${EMOJIS.ticket} ${T.painelTitulo}`,
    intro:  T.painelSubtitulo,
    blocos: [null, `### ${T.categoriasTitulo}\n${categorias}`, `-# ${T.painelNota}`],
    botoes: [linha(menuOpcoes(ID.TICKET_ABRIR, T.placeholder, MOTIVOS_TICKET))],
    rodape: T.rodape,
  }));
}

/** Motivos de encerramento do ticket: os da categoria dele, se ela tiver, ou os gerais. */
function motivosDeFechar(categoria) {
  const visiveis = MOTIVOS_FECHAMENTO.filter(m => !m.oculto);
  const proprios = visiveis.filter(m => m.categoria === categoria);
  return proprios.length ? proprios : visiveis.filter(m => !m.categoria);
}

/** Resposta privada a quem abriu: link para o canal. */
const ticketCriado = (guildId, canalId) => mensagemV2(cartao({
  cor:    null,
  blocos: [`${EMOJIS.checkmark} ${T.criado(`<#${canalId}>`)}`],
  botoes: [linha(botaoLink(linkCanal(guildId, canalId), T.botaoIr, EMOJIS.ticket))],
}), { flags: PRIVADO });

// ─── Dentro do atendimento ─────────────────────────────────────────────────
/** Últimas compras do membro (tickets de "Problema com compra"). */
function blocoCompras(compras) {
  if (!compras.length) return `🧾 **${T.comprasTitulo}**\n-# ${T.semCompras}`;
  const linhas = compras.map(c => [
    c.numero ? `nº ${c.numero}` : T.compraSemNumero,
    `**${c.produto}**`,
    c.valor ? reais(c.valor) : T.compraGratis,
    `<t:${Math.floor(c.data / 1000)}:d>`,
    T.statusCompra[c.status] ?? c.status,
  ].join(' · '));
  return `🧾 **${T.comprasTitulo}**\n${linhas.map(l => `- ${l}`).join('\n')}\n-# ${T.comprasNota}`;
}

// Boas-vindas e os dados num bloco só; botões Atender / Gerenciar / Encerrar
// (e "Falar com a equipe" enquanto a IA estiver respondendo).
// t.triagem: o ticket abriu com a IA (fixo); t.ia: a IA ainda está respondendo.
function cartaoTicket(t) {
  const motivo = MOTIVOS_TICKET.find(m => m.id === t.motivo);
  const segundos = Math.floor(t.abertoEm / 1000);
  const dados = [
    `📂 **${T.categoria}:** ${motivo ? `${motivo.emoji ?? ''} ${motivo.nome}`.trim() : t.motivo}`,
    `👤 **${T.atendente}:** ${t.staffId ? `<@${t.staffId}>` : T.aguardando}`,
    t.triagem && `🔎 **${T.triagem}:** ${t.ia ? T.triagemIa : T.triagemEquipe}`,
    `🕒 **${T.abertoEm}:** <t:${segundos}:R> · <t:${segundos}:f>`,
  ].filter(Boolean).join('\n');
  const proprio = T.cartaoPorMotivo[t.motivo];
  const blocos = [...(proprio ? [null, ...proprio.blocos] : []), null, dados];
  if (t.compras) blocos.push(null, blocoCompras(t.compras));
  return cartao({
    cor:    null,
    titulo: `${EMOJIS.ticket} ${(proprio?.titulo ?? T.titulo)(t.numero)}`,
    intro:  t.triagem ? T.boasVindasIa(t.userId) : (proprio?.intro ?? T.boasVindas)(t.userId),
    blocos,
    botoes: [linha(
      botao(ID.TICKET_ASSUMIR, t.staffId ? T.botaoAssumido : T.botaoAssumir, ButtonStyle.Primary)
        .setEmoji(EMOJIS.atender).setDisabled(Boolean(t.staffId)),
      botao(ID.TICKET_CONFIG, T.botaoConfig, ButtonStyle.Secondary).setEmoji(EMOJIS.config),
      botao(ID.TICKET_FECHAR, T.botaoFechar, ButtonStyle.Danger).setEmoji(EMOJIS.cadeado),
      ...(t.ia ? [botao(ID.TICKET_EQUIPE, T.botaoEquipe, ButtonStyle.Secondary).setEmoji(EMOJIS.atender)] : []),
    )],
    rodape: T.rodape,
  });
}

/**
 * Mensagem fixa do atendimento: menções (para notificar) + cartão. Com a IA
 * na triagem, a staff não é marcada na abertura (só quando a IA chamar).
 */
function telaTicket(t, cargosStaff) {
  const cargos = t.triagem ? [] : cargosStaff;
  return mensagemV2(
    [texto([`<@${t.userId}>`, ...cargos.map(id => `<@&${id}>`)].join(' ')), cartaoTicket(t)],
    { allowedMentions: { users: [t.userId], roles: cargos } },
  );
}

/** Chamada da staff no meio do atendimento (marca os cargos). */
const chamadaEquipe = (conteudo, cargosStaff) =>
  mensagemV2(texto(conteudo), { allowedMentions: { roles: cargosStaff } });

/** Resposta da IA: texto simples (é assim que ela se reconhece no histórico). */
const respostaIa = conteudo => ({ content: conteudo, allowedMentions: { parse: [] } });

/** Aviso curto no canal do ticket (com quem deve ser notificado). */
const avisoNoTicket = (conteudo, notificar = []) =>
  mensagemV2(texto(conteudo), { allowedMentions: { users: notificar } });

const telaConfig = () => mensagemV2(cartao({
  cor:    null,
  titulo: `${EMOJIS.config} ${T.configTitulo}`,
  intro:  T.configSubtitulo,
  botoes: [
    linha(new UserSelectMenuBuilder().setCustomId(ID.TICKET_ADICIONAR).setPlaceholder(T.placeholderAdicionar)),
    linha(new UserSelectMenuBuilder().setCustomId(ID.TICKET_REMOVER).setPlaceholder(T.placeholderRemover)),
  ],
}), { flags: PRIVADO });

const telaFechar = t => mensagemV2(cartao({
  cor:    null,
  titulo: `${EMOJIS.cadeado} ${T.fecharTitulo}`,
  intro:  T.fecharSubtitulo,
  botoes:    [linha(menuOpcoes(ID.TICKET_MOTIVO, T.placeholderFechar, motivosDeFechar(t.motivo)))],
}), { flags: PRIVADO });

const telaFechando = () => mensagemV2(cartao({ cor: null, blocos: [`${EMOJIS.cadeado} **${T.fechando}**`] }));

// ─── Avaliação (DM de quem abriu) ──────────────────────────────────────────
// Mesmo fluxo da avaliação de compra, numa mensagem só que muda a cada clique:
//   nota (1 a 5) → Comentar (formulário) | Enviar sem comentário → enviada
// customId: tkav_<acao>_<nota>_<número>_<staffId|r|0>_<motivo do ticket>
//   r = atendido pelo robô; 0 = ninguém assumiu
//   acao: e = nota escolhida, sim = abrir formulário, nao = sem comentário, m = formulário enviado
const A = TX.avaliacao;
const idAvaliacao = (acao, nota, t) => `${ID.TICKET_AVALIAR}${acao}_${nota}_${t.numero}_${t.staffId ?? (t.robo ? 'r' : 0)}_${t.motivo}`;
const estrelasTexto = n => EMOJIS.star.repeat(n);

/** DM ao fechar: motivo do encerramento e as notas. */
function dmEncerrado(t, motivoFechamento) {
  const notas = [1, 2, 3, 4, 5].map(n => botao(idAvaliacao('e', n, t), String(n)).setEmoji(EMOJIS.star));
  return mensagemV2(cartao({
    titulo: T.avTitulo,
    intro:  T.avPedido(t.numero),
    blocos: [`-# ${T.avEncerramento(nomeMotivo(MOTIVOS_FECHAMENTO, motivoFechamento))}`],
    botoes: [linha(...notas)],
    rodape: T.avRodape,
  }));
}

/** Depois da nota: Comentar ou Enviar sem comentário. */
const avaliacaoEscolha = (t, nota) => mensagemV2(cartao({
  titulo: T.avTitulo,
  intro:  T.avPedido(t.numero).split('\n')[0],
  blocos: [`**${A.suaNota(estrelasTexto(nota), nota)}**`, `-# ${A.perguntaComentario}`],
  botoes: [linha(
    botao(idAvaliacao('sim', nota, t), A.botaoComentar, ButtonStyle.Primary).setEmoji(EMOJIS.fala),
    botao(idAvaliacao('nao', nota, t), A.botaoSemComentario),
  )],
  rodape: T.avRodape,
}));

const modalAvaliacaoTicket = (t, nota) => new ModalBuilder()
  .setCustomId(idAvaliacao('m', nota, t))
  .setTitle(A.modalTitulo)
  .addComponents(linha(new TextInputBuilder()
    .setCustomId('valor')
    .setLabel(A.modalLabel)
    .setPlaceholder(T.avModalExemplo)
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(300)
    .setRequired(true)));

const avaliacaoEnviada = (nota, comentario) => mensagemV2(cartao({
  titulo: A.enviadaTitulo,
  intro:  A.enviada,
  blocos: [`**${A.suaNota(estrelasTexto(nota), nota)}**`, comentario && `-# “${limparComentario(comentario)}”`].filter(Boolean),
  rodape: MARCA.nome,
}));

// Crases quebrariam a formatação `...` das observações
const limparComentario = c => c.replace(/`/g, "'").trim().slice(0, 300);

/** Post no canal público de avaliações dos tickets (no estilo do de compra). */
function avaliacaoPostTicket(usuario, t, nota, comentario) {
  const obs = (comentario && limparComentario(comentario)) || A.semObservacoes;
  const atendente = t.staffId ? `<@${t.staffId}>` : t.robo ? T.atendenteRobo : T.semAtendente;
  return mensagemV2(cartao({
    titulo: T.postTitulo(t.numero),
    intro:  `**${A.postUsuario}:** <@${usuario.id}>\n**${EMOJIS.ticket} ${T.postAtendente}:** ${atendente}\n` +
            `**${T.postMotivo}:** ${nomeMotivo(MOTIVOS_TICKET, t.motivo)}`,
    thumb:  usuario.displayAvatarURL(),
    blocos: [
      `**${A.postNota}**\n${estrelasTexto(nota)} (${nota}/5)`,
      `**${A.postObservacoes}**\n\`${obs}\``,
    ],
    rodape: MARCA.nome,
  }));
}

// ─── Ranking semanal da staff ──────────────────────────────────────────────
const MEDALHAS = ['🥇', '🥈', '🥉'];
const nota1 = m => m.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const minutosTexto = ms => {
  const min = Math.max(1, Math.round(ms / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
};

/**
 * @param {object} r resultado de montarRanking(): { dias, inicio, total, semAtendente, notaGeral, staff: [...] }
 * @param {boolean} privado resposta só para quem usou o comando
 */
function telaRanking(r, privado = false) {
  const R = T.ranking;
  const linhas = r.staff.slice(0, 15).map((s, i) => {
    const partes = [`**${s.atendimentos}** ${R.atendimentos(s.atendimentos)}`];
    if (s.notas) partes.push(`${EMOJIS.star} ${nota1(s.media)} (${s.notas})`);
    if (s.resposta !== null) partes.push(`⏱️ ${minutosTexto(s.resposta)}`);
    return `${MEDALHAS[i] ?? `**${i + 1}.**`} <@${s.id}> — ${partes.join(' · ')}`;
  });
  const resumo = [
    `**${R.total}:** ${r.total}`,
    r.notaGeral && `**${R.notaGeral}:** ${EMOJIS.star} ${nota1(r.notaGeral.media)} (${r.notaGeral.notas})`,
    r.semAtendente && `**${R.semAtendente}:** ${r.semAtendente}`,
  ].filter(Boolean).join('\n');
  return mensagemV2(cartao({
    titulo:    `🏆 ${R.titulo}`,
    subtitulo: R.periodo(r.dias, Math.floor(r.inicio / 1000)),
    blocos:    [linhas.length ? linhas.join('\n') : R.vazio, null, resumo, `-# ${R.legenda}`],
    rodape:    T.rodape,
  }), privado ? { flags: PRIVADO } : {});
}

module.exports = {
  telaRanking,
  nomeMotivo, telaPainelTickets, ticketCriado, telaTicket, avisoNoTicket, chamadaEquipe, respostaIa,
  telaConfig, telaFechar, telaFechando,
  dmEncerrado, avaliacaoEscolha, modalAvaliacaoTicket, avaliacaoEnviada, avaliacaoPostTicket,
};
