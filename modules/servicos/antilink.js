const linkify = require('linkifyjs');
const { HONEYPOT_CANAL_ID, LOG_ANTILINK_ID } = require('../../shared/constants');
const { buscarMembro } = require('../nucleo/discord');
const { ler, gravar } = require('../dados/armazenamento');
const { logBloqueio } = require('../telas/antilink');

function configuracao(guildId) {
  return { ativo: false, canais: [], cargos: [], pessoas: [], ...ler('antilink')[guildId] };
}

function salvar(guildId, config) {
  gravar('antilink', { ...ler('antilink'), [guildId]: config });
}

async function enviarLog(guild, payload) {
  try {
    const canal = await guild.channels.fetch(LOG_ANTILINK_ID);
    await canal.send(payload);
  } catch (e) {
    console.error(`[Anti-links] Falha no log ${LOG_ANTILINK_ID} do servidor ${guild.id}:`, e.message);
  }
}

// Registra só o domínio, sem o texto da conversa, códigos de convite ou tokens.
function detectarDominio(texto) {
  const limpo = texto.normalize('NFKC').replace(/[\u200B-\u200D\u2060\uFEFF]/gu, '');
  const [link] = linkify.find(limpo, 'url');
  if (!link) return null;
  try {
    return new URL(link.href).hostname.replace(/`/g, '').slice(0, 253) || 'Desconhecido';
  } catch {
    return 'Desconhecido';
  }
}

// Membros não ficam em cache: os cargos são buscados só quando há link e cargo liberado.
async function temCargoLiberado(message, cargos) {
  if (!cargos.length) return false;
  const membro = await buscarMembro(message.guild, message.author.id);
  return Boolean(membro && cargos.some(id => membro.roles.cache.has(id)));
}

/** Retorna true se a mensagem deve ficar fora do atendimento automático. */
async function aoMensagem(message) {
  if (!message.guild || !message.author || message.author.bot || message.webhookId || message.system) return false;
  if (!message.content || message.channelId === HONEYPOT_CANAL_ID) return false;
  const { ativo, canais, cargos, pessoas } = configuracao(message.guild.id);
  if (!ativo || canais.includes(message.channelId) || pessoas.includes(message.author.id)) return false;
  if (message.channel?.isThread() && canais.includes(message.channel.parentId)) return false;

  const dominio = detectarDominio(message.content);
  if (!dominio || await temCargoLiberado(message, cargos)) return false;

  let falha;
  try {
    await message.delete();
  } catch (e) {
    if (e.code === 10008) return true; // Já foi apagada.
    falha = e.code === 50013
      ? 'O bot precisa da permissão **Gerenciar mensagens**.'
      : `O Discord recusou a exclusão (código ${e.code ?? 'indisponível'}).`;
  }
  await enviarLog(message.guild, logBloqueio(message, dominio, falha));
  return true;
}

module.exports = { configuracao, salvar, enviarLog, detectarDominio, aoMensagem };
