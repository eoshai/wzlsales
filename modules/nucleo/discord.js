// modules/nucleo/discord.js
// Atalhos para o Discord: respostas às interações e buscas que não lançam erro.
const telas = require('../telas');
const { EFEMERO } = require('../ui');
const { OWNER_IDS } = require('../../shared/constants');
const { bot } = require('./bot');
const { esperar } = require('./tempo');

const ehDono = userId => OWNER_IDS.has(BigInt(userId));

/** Número no fim do customId (ex.: "pagar_pix_7" → 7), ou null. */
const idNumerico = (interaction, prefixo) => parseInt(interaction.customId.slice(prefixo.length), 10) || null;

/** Aviso privado ao cliente (cartão), seja a primeira resposta da interação ou não. */
function avisar(interaction, def) {
  const tela = telas.aviso(def);
  return interaction.replied || interaction.deferred ? interaction.followUp(tela) : interaction.reply(tela);
}

/** Edita uma resposta privada já adiada (deferReply) com um aviso. */
const editarAviso = (interaction, def) => interaction.editReply(telas.aviso(def, { edicao: true }));

/** Responde em privado com texto simples (comandos de admin e "Copiar código"). */
function responder(interaction, content) {
  const payload = { content, flags: EFEMERO };
  return interaction.replied || interaction.deferred
    ? interaction.followUp(payload)
    : interaction.reply(payload);
}

async function buscarCanal(id) {
  if (!id) return null;
  return bot().channels.cache.get(id) ?? bot().channels.fetch(id).catch(() => null);
}

async function buscarCargo(guild, id) {
  if (!id) return null;
  return guild.roles.cache.get(String(id)) ?? guild.roles.fetch(String(id)).catch(() => null);
}

async function buscarMembro(guild, id) {
  return guild.members.cache.get(String(id)) ?? guild.members.fetch(String(id)).catch(() => null);
}

async function apagarCanalDepois(canalId, segundos) {
  await esperar(segundos);
  const canal = await buscarCanal(canalId);
  await canal?.delete().catch(() => {});
}

module.exports = {
  ehDono, idNumerico, avisar, editarAviso, responder,
  buscarCanal, buscarCargo, buscarMembro, apagarCanalDepois,
};
