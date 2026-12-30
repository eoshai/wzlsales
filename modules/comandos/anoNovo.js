// modules/comandos/anoNovo.js
// /previaanonovo: mostra a mensagem de ano novo no canal de testes.
const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { responder, buscarCanal } = require('../nucleo/discord');
const { telaAnoNovo } = require('../telas/anoNovo');
const { EFEMERO } = require('../ui');
const { comando } = require('./base');
const { ANO_NOVO_CANAL_ID, ANO_NOVO_TESTES_ID } = require('../../shared/constants');

const previaanonovo = comando(new SlashCommandBuilder()
  .setName('previaanonovo')
  .setDescription('Envia a prévia da mensagem de ano novo no canal de testes (dono do servidor)')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
async interaction => {
  if (interaction.user.id !== interaction.guild.ownerId) return responder(interaction, 'Apenas o dono do servidor pode usar este comando.');
  await interaction.deferReply({ flags: EFEMERO });
  const [oficial, testes] = await Promise.all([buscarCanal(ANO_NOVO_CANAL_ID), buscarCanal(ANO_NOVO_TESTES_ID)]);
  if (!oficial) return responder(interaction, `O bot não consegue ver o canal oficial (\`${ANO_NOVO_CANAL_ID}\`).`);
  if (!testes) return responder(interaction, `O bot não consegue ver o canal de testes (\`${ANO_NOVO_TESTES_ID}\`).`);
  if (oficial.guildId !== interaction.guildId || testes.guildId !== interaction.guildId) {
    return responder(interaction, 'Use este comando no servidor do canal oficial.');
  }
  try {
    const previa = await testes.send(telaAnoNovo(oficial.guildId));
    await responder(interaction, `Prévia enviada, sem o @everyone: ${previa.url}`);
  } catch (e) {
    console.error('[AnoNovo] Erro ao enviar a prévia:', e);
    await responder(interaction, `Não consegui enviar a prévia em ${testes}: ${e.message}`);
  }
}, { dono: false }); // a checagem é a de dono do servidor, não a de OWNER_IDS

module.exports = { previaanonovo };
