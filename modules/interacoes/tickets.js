// modules/interacoes/tickets.js
// Botões e menus dos tickets. O ticket é achado pelo canal da interação
// (data/tickets.json), então tudo continua funcionando depois de reiniciar.
const TX = require('../../shared/textos');
const telas = require('../telas/tickets');
const { bot } = require('../nucleo/bot');
const { ID } = require('../ids');
const { avisar, buscarCanal } = require('../nucleo/discord');
const { ticketDoCanal, ticketDoUsuario, atualizarTicket, removerTicket } = require('../dados/tickets');
const { registrarNotaTicket } = require('../dados/suporte');
const {
  logTicket, ehStaff, criarTicket, adicionarMembro, removerMembro, encerrarTicket,
} = require('../servicos/tickets');
const { comTrava } = require('../servicos/travas');
const { passarParaEquipe, pedirEquipe } = require('../servicos/iaTickets');
const {
  Cores, CARGOS_STAFF_TICKET, MOTIVOS_FECHAMENTO, TEMPO_FECHAR_TICKET_SEG, AVALIACOES_TICKET_ID,
} = require('../../shared/constants');

const T = TX.tickets;
const abrindo = new Set(); // evita dois tickets no clique duplo

/** Menu do painel: abre o ticket com o motivo escolhido. */
async function handleAbrirTicket(interaction) {
  const { user, guild } = interaction;
  // Redesenha o painel: o menu volta para "Selecione o motivo..." para quem clicou
  await interaction.update(telas.telaPainelTickets());

  const existente = ticketDoUsuario(user.id);
  if (existente) {
    if (bot().channels.cache.has(existente.canalId)) return avisar(interaction, T.jaAberto(`<#${existente.canalId}>`));
    removerTicket(existente.canalId); // canal sumiu: o registro estava sobrando
  }
  if (abrindo.has(user.id)) return;
  abrindo.add(user.id);
  try {
    const canal = await criarTicket(guild, user, interaction.values[0]);
    await interaction.followUp(telas.ticketCriado(guild.id, canal.id));
  } catch (e) {
    console.error('[Tickets] Não consegui abrir o ticket:', e);
    logTicket(Cores.erro, '🛑 Ticket não abriu', { Membro: `<@${user.id}>` }, `\`\`\`${String(e?.message ?? e).slice(0, 900)}\`\`\``);
    await avisar(interaction, T.indisponivel);
  } finally {
    abrindo.delete(user.id);
  }
}

/** Ticket do canal da interação, ou avisa e retorna null. */
function ticketOuAviso(interaction) {
  const t = ticketDoCanal(interaction.channelId);
  if (!t) avisar(interaction, T.naoEncontrado).catch(() => {});
  return t;
}

async function handleAssumir(interaction) {
  const t = ticketOuAviso(interaction);
  if (!t) return;
  if (!ehStaff(interaction)) return avisar(interaction, T.soStaff);
  if (t.staffId) return avisar(interaction, T.jaAssumido(t.staffId));

  // A IA sai da conversa (sem marcar ninguém: quem assumiu já está aqui)
  atualizarTicket(t.canalId, { staffId: interaction.user.id, assumidoEm: Date.now(), ia: false });
  await interaction.update(telas.telaTicket(t, CARGOS_STAFF_TICKET));
  await interaction.channel.send(telas.avisoNoTicket(T.assumiu(interaction.user.id, t.userId), [t.userId]));
  logTicket(Cores.padrao, '🙋 Ticket assumido', { Número: `#${t.numero}`, Membro: `<@${t.userId}>`, Responsável: `<@${interaction.user.id}>` });
}

/**
 * "Falar com a equipe": para quem abriu, a IA avalia e só chama a staff se não
 * conseguir resolver. Clicado pela staff, ela é marcada na hora.
 */
async function handleEquipe(interaction) {
  const t = ticketOuAviso(interaction);
  if (!t) return;
  const autor = interaction.user.id === t.userId;
  if (!autor && !ehStaff(interaction)) return avisar(interaction, T.iaSoAutor);
  if (!t.ia) return avisar(interaction, T.iaJaComEquipe);
  // Se o Discord demorar e a interação vencer, o pedido segue mesmo assim (só sem o aviso privado)
  const respondida = await interaction.deferUpdate().then(() => true, e => {
    console.warn(`[Tickets] Clique em "Falar com a equipe" no #${t.numero} sem confirmação (${Date.now() - interaction.createdTimestamp} ms):`, e.message);
    return false;
  });
  if (!autor) return void await passarParaEquipe(interaction.channel, t);
  const avaliando = await pedirEquipe(interaction.channel, t);
  if (respondida) await avisar(interaction, avaliando ? T.iaAvaliando : T.iaConteAntes);
}

async function handleConfig(interaction) {
  if (!ticketOuAviso(interaction)) return;
  if (!ehStaff(interaction)) return avisar(interaction, T.soStaff);
  await interaction.reply(telas.telaConfig());
}

/** Menus de usuário das Configurações: adicionar ou remover alguém do canal. */
async function handleMembro(interaction, adicionar) {
  const t = ticketOuAviso(interaction);
  if (!t) return;
  if (!ehStaff(interaction)) return avisar(interaction, T.soStaff);
  const alvoId = interaction.values[0];
  const alvo   = interaction.users.get(alvoId);

  if (adicionar && alvo?.bot)              return avisar(interaction, T.naoAdicionarBot);
  if (!adicionar && alvoId === t.userId)   return avisar(interaction, T.naoRemoverAutor);

  if (adicionar) await adicionarMembro(interaction.channel, alvoId);
  else           await removerMembro(interaction.channel, alvoId);

  await interaction.update(telas.telaConfig()); // limpa a escolha do menu
  const msg = adicionar ? T.adicionado(interaction.user.id, alvoId) : T.removido(interaction.user.id, alvoId);
  await interaction.channel.send(telas.avisoNoTicket(msg, adicionar ? [alvoId] : []));
  logTicket(Cores.padrao, adicionar ? '➕ Membro adicionado ao ticket' : '➖ Membro removido do ticket',
    { Número: `#${t.numero}`, Membro: `<@${alvoId}>`, Por: `<@${interaction.user.id}>` });
}

async function handleFechar(interaction) {
  const t = ticketOuAviso(interaction);
  if (!t) return;
  if (!ehStaff(interaction)) return avisar(interaction, T.semPermissao);
  await interaction.reply(telas.telaFechar(t));
}

/** Motivo escolhido: encerra de vez. */
async function handleMotivoFechar(interaction) {
  const t = ticketOuAviso(interaction);
  if (!t) return;
  if (!ehStaff(interaction)) return avisar(interaction, T.semPermissao);
  const motivo = interaction.values[0];

  const feito = await comTrava(`ticket:${t.canalId}`, async () => {
    await interaction.update(telas.telaFechando());
    const nome = telas.nomeMotivo(MOTIVOS_FECHAMENTO, motivo);
    await interaction.channel.send(telas.avisoNoTicket(T.fechadoPor(interaction.user.id, nome, TEMPO_FECHAR_TICKET_SEG)));
    await encerrarTicket(interaction.channel, interaction.user.id, motivo);
    return true;
  });
  if (!feito) await avisar(interaction, T.jaFechando);
}

/**
 * Avaliação na DM: `tkav_<acao>_<nota>_<número>_<staffId|r|0>_<motivo>`.
 *   e (nota) → mostra Comentar / Enviar sem comentário
 *   sim → abre o formulário; nao e m (formulário enviado) → posta no canal público
 */
async function handleAvaliarTicket(interaction) {
  const [acao, n, numero, staffId, motivo] = interaction.customId.slice(ID.TICKET_AVALIAR.length).split('_');
  const nota = Math.min(5, Math.max(1, parseInt(n, 10) || 1));
  const t = { numero, staffId: /^\d{2,}$/.test(staffId) ? staffId : null, robo: staffId === 'r', motivo };

  if (acao === 'e')   return interaction.update(telas.avaliacaoEscolha(t, nota));
  if (acao === 'sim') return interaction.showModal(telas.modalAvaliacaoTicket(t, nota));
  if (acao !== 'nao' && acao !== 'm') return; // botão de formato desconhecido

  const comentario = acao === 'm' ? interaction.fields.getTextInputValue('valor') : null;
  registrarNotaTicket(numero, nota); // entra no ranking da staff
  await interaction.update(telas.avaliacaoEnviada(nota, comentario));

  const canal = await buscarCanal(AVALIACOES_TICKET_ID);
  if (canal) await canal.send(telas.avaliacaoPostTicket(interaction.user, t, nota, comentario)).catch(e => console.error('[Tickets] Avaliação não postada:', e.message));
  else console.warn(`[Tickets] Canal de avaliações ${AVALIACOES_TICKET_ID} não encontrado.`);
  logTicket(Cores.sucesso, '⭐ Atendimento avaliado', {
    Número:      `#${numero}`,
    Membro:      `<@${interaction.user.id}>`,
    Responsável: t.staffId ? `<@${t.staffId}>` : t.robo ? T.atendenteRobo : T.semAtendente,
    Nota:        `${'⭐'.repeat(nota)} (${nota}/5)`,
  }, comentario ? `**Comentário:** ${comentario.slice(0, 500)}` : null);
}

module.exports = {
  handleAbrirTicket, handleAssumir, handleEquipe, handleConfig, handleMembro,
  handleFechar, handleMotivoFechar, handleAvaliarTicket,
};
