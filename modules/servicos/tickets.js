// modules/servicos/tickets.js
// REGRAS DOS TICKETS: quem é staff, criar o canal, encerrar (transcript, log,
// DM e apagar o canal) e manter o tickets.json igual aos canais que existem.
const { ChannelType, OverwriteType, SnowflakeUtil } = require('discord.js');
const TX = require('../../shared/textos');
const telas = require('../telas/tickets');
const { bot } = require('../nucleo/bot');
const { ehDono, buscarCanal, apagarCanalDepois } = require('../nucleo/discord');
const { logEm } = require('../nucleo/logs');
const {
  ticketDoCanal, ticketsAbertos, proximoNumeroTicket, registrarTicket, atualizarTicket, removerTicket,
} = require('../dados/tickets');
const { pagamentos, proximaEntrega } = require('../dados/armazenamento');
const { vendas, buscarVenda } = require('../dados/historico');
const { registrarFechado } = require('../dados/suporte');
const { gerarTranscript } = require('./transcript');
const { enviarLogEntrega } = require('./entrega');
const { comTrava } = require('./travas');
const { groqDisponivel } = require('./groq');
const {
  Cores, CATEGORIA_TICKETS_ID, LOG_TICKETS_ID, CARGOS_STAFF_TICKET,
  MOTIVOS_TICKET, MOTIVOS_FECHAMENTO, TEMPO_FECHAR_TICKET_SEG,
  MOTIVO_TICKET_COMPRAS, COMPRAS_NO_TICKET, INATIVIDADE_TICKET_H, AVISO_INATIVIDADE_TICKET_H,
  MOTIVOS_SEM_IA,
} = require('../../shared/constants');

/** Permissões de quem participa do ticket (autor e membros adicionados). */
const PERMISSOES_MEMBRO = ['ViewChannel', 'SendMessages', 'AttachFiles', 'EmbedLinks', 'ReadMessageHistory'];
const permissoesComoObjeto = Object.fromEntries(PERMISSOES_MEMBRO.map(p => [p, true]));

const logTicket = (cor, titulo, campos, descricao, extras) => logEm(LOG_TICKETS_ID, cor, titulo, campos, descricao, extras);

/** IDs dos cargos de quem interagiu (GuildMember ou o membro "cru" da API). */
function cargosDe(member) {
  const r = member?.roles;
  if (!r) return [];
  return r.cache ? [...r.cache.keys()] : r;
}

/** A pessoa da interação é da equipe (cargo de staff ou dono)? */
const ehStaff = interaction =>
  ehDono(interaction.user.id) || cargosDe(interaction.member).some(id => CARGOS_STAFF_TICKET.includes(id));

const duracao = ms => {
  const min = Math.round(ms / 60_000);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
};

/**
 * Últimas compras do membro, para o cartão de um ticket de "Problema com
 * compra": Pix aguardando pagamento e vendas aprovadas, das mais novas para
 * as mais antigas. Fica salvo no ticket (é uma foto do momento da abertura).
 * status: pix | pago | entregando | falhou | entregue | reembolsada
 */
function comprasRecentes(userId) {
  const uid = String(userId);
  const regs = pagamentos();
  const lista = vendas().filter(v => v.userId === uid).map(v => ({
    numero: v.numero, produto: v.produtoNome, valor: v.gratis ? 0 : v.valorFinal, data: v.data,
    status: v.reembolso ? 'reembolsada'
      : regs[v.id]?.status === 'falhou' ? 'falhou'
      : v.tipo === 'avulso' ? 'pago' // cobrança do /pix: não tem entrega automática
      : regs[v.id]?.status === 'aprovado' ? 'entregando'
      : 'entregue',
  }));
  for (const r of Object.values(regs)) {
    if (r.userId === uid && r.status === 'pendente') {
      lista.push({ numero: null, produto: r.produto.nome, valor: r.valorFinal, data: r.criadoEm, status: 'pix' });
    }
  }
  return lista.sort((a, b) => b.data - a.data).slice(0, COMPRAS_NO_TICKET);
}

/** O ticket desta categoria começa com a IA (ver servicos/iaTickets.js)? */
const usaIa = motivoId => groqDisponivel() && !MOTIVOS_SEM_IA.includes(motivoId);

/** Cria o canal, manda o cartão e registra. Lança erro se não conseguir. */
async function criarTicket(guild, user, motivoId) {
  const categoriaId = MOTIVOS_TICKET.find(m => m.id === motivoId)?.categoriaId ?? CATEGORIA_TICKETS_ID;
  const categoria = await buscarCanal(categoriaId);
  if (!categoria || categoria.type !== ChannelType.GuildCategory) {
    throw new Error(`Categoria de tickets não encontrada: confira o ID ${categoriaId} no constants.js (CATEGORIA_TICKETS_ID ou categoriaId em MOTIVOS_TICKET).`);
  }

  const numero = proximoNumeroTicket();
  const canal  = await guild.channels.create({
    name:   (TX.tickets.nomeCanalPorMotivo[motivoId] ?? TX.tickets.nomeCanal)(numero, user.username).slice(0, 100),
    type:   ChannelType.GuildText,
    parent: categoria.id,
    topic:  TX.tickets.topico(user.username, numero, user.id),
    permissionOverwrites: [
      // O tipo vai explícito: com o cache de membros enxuto, o discord.js não
      // consegue deduzir sozinho se o ID é de membro ou de cargo.
      { id: guild.roles.everyone.id, type: OverwriteType.Role,   deny:  ['ViewChannel'] },
      { id: user.id,                 type: OverwriteType.Member, allow: PERMISSOES_MEMBRO },
      ...CARGOS_STAFF_TICKET.map(id => ({ id, type: OverwriteType.Role, allow: [...PERMISSOES_MEMBRO, 'ManageMessages'] })),
      { id: bot().user.id,           type: OverwriteType.Member, allow: [...PERMISSOES_MEMBRO, 'ManageChannels'] },
    ],
  });

  const ticket = { canalId: canal.id, numero, userId: user.id, motivo: motivoId, staffId: null, abertoEm: Date.now(), mensagemId: null };
  if (motivoId === MOTIVO_TICKET_COMPRAS) ticket.compras = comprasRecentes(user.id);
  if (usaIa(motivoId)) Object.assign(ticket, { triagem: true, ia: true, iaRespostas: 0 });
  registrarTicket(ticket);
  try {
    const msg = await canal.send(telas.telaTicket(ticket, CARGOS_STAFF_TICKET));
    atualizarTicket(canal.id, { mensagemId: msg.id });
  } catch (e) {
    removerTicket(canal.id);
    await canal.delete().catch(() => {});
    throw e;
  }

  logTicket(Cores.padrao, '🎫 Ticket aberto', {
    Membro: `<@${user.id}>`, Ticket: `<#${canal.id}>`, Número: `#${numero}`, Motivo: telas.nomeMotivo(MOTIVOS_TICKET, motivoId),
    Triagem: ticket.triagem ? '🤖 Atendimento especializado por robô' : null,
  });
  return canal;
}

/** Libera ou tira um membro do canal do ticket. */
const adicionarMembro = (canal, userId) =>
  canal.permissionOverwrites.edit(userId, permissoesComoObjeto, { type: OverwriteType.Member });
const removerMembro = (canal, userId) => canal.permissionOverwrites.delete(userId);

/** Encomenda encerrada como vendida: anuncia no canal público, com o próximo número de venda. */
async function anunciarEncomenda(t, usuario) {
  const pagos = (t.pagos ?? []).filter(p => !buscarVenda(p.id)?.reembolso);
  const nomes = [...new Set(pagos.map(p => p.nome))];
  // Pagamento em partes ("Entrada", "Restante") não tem um nome só: vai o genérico
  await enviarLogEntrega(proximaEntrega(), { nome: nomes.length === 1 ? nomes[0] : TX.tickets.vendaSemNome }, usuario);
}

/**
 * Encerra: tira dos abertos (os botões param de funcionar na hora), manda o
 * transcript ao log, avisa quem abriu por DM e apaga o canal. `resumo`: o
 * caso em uma linha, quando quem fecha é a IA (vai para o log).
 */
async function encerrarTicket(canal, porId, motivoFechamento, resumo = null) {
  const t = removerTicket(canal.id);
  if (!t) return null;
  registrarFechado(t); // números para o ranking da staff (sem a conversa)

  let transcript = null;
  try { transcript = await gerarTranscript(canal, t, { porId, motivo: motivoFechamento }); }
  catch (e) { console.error(`[Tickets] Transcript do #${t.numero} falhou:`, e.message); }

  await logTicket(Cores.erro, '🔒 Ticket fechado', {
    Membro:          `<@${t.userId}>`,
    Número:          `#${t.numero}`,
    Motivo:          telas.nomeMotivo(MOTIVOS_TICKET, t.motivo),
    Responsável:     t.staffId ? `<@${t.staffId}>` : t.robo ? TX.tickets.atendenteRobo : TX.tickets.semAtendente,
    'Fechado por':   `<@${porId}>`,
    Encerramento:    telas.nomeMotivo(MOTIVOS_FECHAMENTO, motivoFechamento),
    'Resumo do robô': resumo,
    Duração:         duracao(Date.now() - t.abertoEm),
    Mensagens:       transcript ? transcript.total : 'Transcript indisponível',
  }, null, { files: transcript ? [transcript.arquivo] : [] });
  transcript = null; // o HTML pode sair da memória

  const autor = await bot().users.fetch(t.userId).catch(() => null);
  if (autor && MOTIVOS_FECHAMENTO.find(m => m.id === motivoFechamento)?.venda) await anunciarEncomenda(t, autor);
  await autor?.send(telas.dmEncerrado(t, motivoFechamento)).catch(() => {}); // DM fechada: segue sem avisar

  apagarCanalDepois(canal.id, TEMPO_FECHAR_TICKET_SEG);
  return t;
}

/**
 * INATIVIDADE: atendimento sem nenhuma mensagem por INATIVIDADE_TICKET_H é
 * encerrado; AVISO_INATIVIDADE_TICKET_H antes, o membro é avisado com menção.
 * O bot não lê o chat: a última mensagem vem do próprio canal (busca na API).
 * Categorias com `semInatividade` (MOTIVOS_TICKET) ficam de fora.
 * O aviso do bot não conta como conversa; qualquer mensagem depois dele, sim.
 */
let varrendoTickets = false;
async function varrerTicketsInativos() {
  if (!INATIVIDADE_TICKET_H || varrendoTickets) return;
  varrendoTickets = true;
  try {
    const limite = INATIVIDADE_TICKET_H * 3600_000;
    const avisoEm = (INATIVIDADE_TICKET_H - AVISO_INATIVIDADE_TICKET_H) * 3600_000;
    for (const t of ticketsAbertos()) {
      if (MOTIVOS_TICKET.find(m => m.id === t.motivo)?.semInatividade) continue;
      const canal = await bot().channels.fetch(t.canalId, { force: true, cache: false }).catch(() => null);
      if (!canal) continue;
      const ultima = canal.lastMessageId;
      const aviso  = t.avisoInatividade;
      let desde;
      if (aviso && ultima === aviso.id) {
        desde = aviso.desde; // só o aviso depois da última conversa
      } else {
        if (aviso) { // alguém falou depois do aviso: apaga o aviso e recomeça
          atualizarTicket(t.canalId, { avisoInatividade: null });
          canal.messages.delete(aviso.id).catch(() => {});
        }
        desde = ultima ? SnowflakeUtil.timestampFrom(ultima) : t.abertoEm;
      }
      const parado = Date.now() - desde;

      if (parado >= limite) {
        await comTrava(`ticket:${t.canalId}`, async () => {
          await canal.send(telas.avisoNoTicket(TX.tickets.fechadoInatividade(INATIVIDADE_TICKET_H, TEMPO_FECHAR_TICKET_SEG))).catch(() => {});
          await encerrarTicket(canal, bot().user.id, 'inatividade');
        });
      } else if (!t.avisoInatividade && parado >= avisoEm) {
        const fechaEm = Math.floor((desde + limite) / 1000);
        const msg = await canal.send(telas.avisoNoTicket(TX.tickets.avisoInatividade(t.userId, fechaEm), [t.userId])).catch(() => null);
        if (msg) atualizarTicket(t.canalId, { avisoInatividade: { id: msg.id, desde } });
      }
    }
  } finally {
    varrendoTickets = false;
  }
}

/** Ao ligar: tickets cujo canal sumiu com o bot desligado saem dos abertos. */
function reconciliarTickets() {
  let removidos = 0;
  for (const t of ticketsAbertos()) {
    if (bot().channels.cache.has(t.canalId)) continue;
    removerTicket(t.canalId);
    removidos += 1;
  }
  if (removidos) console.log(`[Tickets] ${removidos} ticket(s) com canal apagado saíram da lista de abertos.`);
}

/** Canal apagado na mão (sem o botão Fechar): tira dos abertos e registra. */
function aoApagarCanal(canal) {
  if (!ticketDoCanal(canal.id)) return;
  const t = removerTicket(canal.id);
  logTicket(Cores.aviso, '🗑️ Ticket apagado sem fechar', {
    Membro: `<@${t.userId}>`, Número: `#${t.numero}`, Responsável: t.staffId ? `<@${t.staffId}>` : null,
  }, 'O canal foi apagado diretamente, então não há transcript.');
}

module.exports = {
  logTicket, ehStaff, comprasRecentes, usaIa, criarTicket, adicionarMembro, removerMembro,
  encerrarTicket, varrerTicketsInativos, reconciliarTickets, aoApagarCanal,
};
