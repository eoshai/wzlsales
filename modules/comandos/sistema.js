// modules/comandos/sistema.js
// /ram: uso de memória do bot.
const { SlashCommandBuilder } = require('discord.js');
const { responder } = require('../nucleo/discord');
const memoria = require('../nucleo/memoria');
const { comando } = require('./base');
const { ALERTA_RAM_MB } = require('../../shared/constants');
const { abrirPainel } = require('../interacoes/antilink');

const antilink = comando(new SlashCommandBuilder()
  .setName('antilink')
  .setDescription('Configura o bloqueio de links e os canais liberados (Admin)'),
abrirPainel);

const ram = comando(new SlashCommandBuilder()
  .setName('ram')
  .setDescription('Mostra o uso de memória do bot (Admin)'),
async interaction => {
  const m = memoria.medir();
  const c = interaction.client;
  const membros = c.guilds.cache.reduce((n, g) => n + g.members.cache.size, 0);
  await responder(interaction, [
    `🧠 **RSS ${m.rss} MB** (teto da hospedagem: 100 MB, alerta em ${ALERTA_RAM_MB} MB)`,
    `Heap: ${m.heapUsado} MB usados de ${m.heapTotal} MB | Externo: ${m.externo} MB`,
    `Ligado desde <t:${Math.floor((c.readyTimestamp ?? Date.now()) / 1000)}:R>`,
    `-# Cache: ${c.channels.cache.size} canais, ${c.users.cache.size} usuários, ${membros} membros, ${c.emojis.cache.size} emojis`,
  ].join('\n'));
});

module.exports = { ram, antilink };
