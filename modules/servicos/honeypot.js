// modules/servicos/honeypot.js
// Canal-isca para contas hackeadas: quem mandar mensagem no HONEYPOT_CANAL_ID
// é banido na hora, com as mensagens recentes apagadas no servidor todo, e o
// caso vai para o LOG_HONEYPOT_ID com um botão "Desbanir".
//
// Ficam de fora (a mensagem nem é apagada, para a staff poder deixar um aviso
// no canal): bots, webhooks, donos, staff e quem tem "Gerenciar mensagens".
const { PermissionFlagsBits, MessageFlags } = require('discord.js');
const { ehDono, buscarCanal, buscarMembro, avisar } = require('../nucleo/discord');
const { logHoneypot } = require('../telas/honeypot');
const { ehStaff } = require('./tickets');
const { ID } = require('../ids');
const { texto } = require('../ui');
const {
  CARGOS_STAFF_TICKET, HONEYPOT_CANAL_ID, LOG_HONEYPOT_ID, HONEYPOT_APAGAR_SEG,
} = require('../../shared/constants');

const APAGAR_SEG = Math.min(Math.max(HONEYPOT_APAGAR_SEG | 0, 0), 604800);
const periodo = s => (s >= 3600 ? `últimas ${Math.round(s / 3600)} h` : `últimos ${Math.round(s / 60)} min`);

// Conta hackeada costuma mandar várias mensagens seguidas: um ban/log por pessoa
const emAndamento = new Set();

function imune(member, userId) {
  if (ehDono(userId)) return true;
  if (!member) return false;
  if (member.guild.ownerId === userId) return true;
  if (member.roles.cache.some(r => CARGOS_STAFF_TICKET.includes(r.id))) return true;
  return member.permissions.has(PermissionFlagsBits.ManageMessages);
}

async function aoMensagem(message) {
  if (!HONEYPOT_CANAL_ID || message.channelId !== HONEYPOT_CANAL_ID) return;
  if (!message.guild || message.author.bot || message.webhookId || message.system) return;
  const userId = message.author.id;
  if (emAndamento.has(userId)) return void message.delete().catch(() => {});
  emAndamento.add(userId);
  setTimeout(() => emAndamento.delete(userId), 30_000).unref?.();

  try {
    const member = await buscarMembro(message.guild, userId);
    if (imune(member, userId)) return;

    let banido = false, erro = null;
    if (member && !member.bannable) {
      erro = 'O cargo da pessoa está acima do cargo do bot (ou o bot não tem a permissão "Banir membros").';
    } else {
      try {
        await message.guild.members.ban(userId, {
          deleteMessageSeconds: APAGAR_SEG,
          reason: 'Honeypot: mensagem no canal-isca (provável conta hackeada)',
        });
        banido = true;
      } catch (e) {
        erro = e.message;
      }
    }
    // O ban já apaga, mas sem ele a mensagem precisa sair do canal-isca
    if (!banido) await message.delete().catch(() => {});

    const canal = await buscarCanal(LOG_HONEYPOT_ID);
    if (!canal) return console.warn(`[Honeypot] Canal de log ${LOG_HONEYPOT_ID} não encontrado. ${message.author.tag} banido: ${banido}`);
    await canal.send(logHoneypot({ message, member, banido, erro, apagadas: periodo(APAGAR_SEG) }));
  } catch (e) {
    console.error('[Honeypot] Erro ao tratar mensagem:', e);
  }
}

/** Botão "Desbanir" do log: `hp_desbanir_<userId>` (só staff/dono). */
async function handleDesbanir(interaction) {
  if (!ehStaff(interaction)) return avisar(interaction, ['erro', 'Só a equipe pode desbanir.']);
  const userId = interaction.customId.slice(ID.HONEYPOT_DESBANIR.length);

  let resultado;
  try {
    await interaction.guild.bans.remove(userId, `Honeypot: desbanido por ${interaction.user.tag}`);
    resultado = `🔓 **Desbanido** por <@${interaction.user.id}> em <t:${Math.floor(Date.now() / 1000)}:f>`;
  } catch (e) {
    if (e?.code !== 10026) throw e; // 10026 = Unknown Ban
    resultado = `-# O ban já tinha sido removido (verificado por <@${interaction.user.id}>).`;
  }

  // Mantém o cartão, troca os botões pelo resultado
  const [container, ...resto] = interaction.message.components.map(c => c.toJSON());
  container.components = container.components.filter(c => c.type !== 1); // tira as ActionRows
  const rodape = container.components.findLastIndex(c => c.type === 10 && c.content.startsWith('-# Honeypot'));
  container.components.splice(rodape < 0 ? container.components.length : rodape, 0, texto(resultado).toJSON());
  await interaction.update({ components: [container, ...resto], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
}

/** Avisa no console se o honeypot não vai conseguir funcionar. */
async function conferirHoneypot(client) {
  if (!HONEYPOT_CANAL_ID) return;
  const canal = await client.channels.fetch(HONEYPOT_CANAL_ID).catch(() => null);
  if (!canal) return console.warn(`[Honeypot] Canal ${HONEYPOT_CANAL_ID} não encontrado: o honeypot fica desligado.`);
  const eu = canal.guild.members.me;
  if (!eu?.permissions.has(PermissionFlagsBits.BanMembers)) console.warn('[Honeypot] O bot não tem a permissão "Banir membros".');
  if (!canal.permissionsFor(eu)?.has(PermissionFlagsBits.ViewChannel)) console.warn(`[Honeypot] O bot não enxerga o canal #${canal.name}.`);
}

module.exports = { aoMensagem, handleDesbanir, conferirHoneypot };
