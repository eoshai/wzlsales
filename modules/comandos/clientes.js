// modules/comandos/clientes.js
// /cliente bloquear | desbloquear | bloqueados
const { EFEMERO, embed } = require('../ui');
const { gravar, bloqueados } = require('../dados/armazenamento');
const { responder } = require('../nucleo/discord');
const { logAdmin } = require('../nucleo/logs');
const { bloquearUsuario } = require('../servicos/bloqueios');
const { subcomando, grupo } = require('./base');
const { Cores } = require('../../shared/constants');

const bloquear = subcomando(s => s
  .setName('bloquear')
  .setDescription('Impede alguém de comprar na loja')
  .addUserOption(o => o.setName('usuario').setDescription('Quem bloquear').setRequired(true))
  .addStringOption(o => o.setName('motivo').setDescription('Só a staff vê').setMaxLength(200)),
async interaction => {
  const usuario = interaction.options.getUser('usuario');
  const motivo  = interaction.options.getString('motivo');
  if (bloqueados()[usuario.id]) return responder(interaction, `<@${usuario.id}> já está bloqueado.`);
  bloquearUsuario(usuario.id, motivo, interaction.user.id);
  logAdmin(interaction, 'Cliente bloqueado', { Cliente: `<@${usuario.id}>`, Motivo: motivo });
  await responder(interaction, `🚫 <@${usuario.id}> não pode mais comprar na loja.`);
});

const desbloquear = subcomando(s => s
  .setName('desbloquear')
  .setDescription('Libera alguém bloqueado a comprar de novo')
  .addUserOption(o => o.setName('usuario').setDescription('Quem desbloquear').setRequired(true)),
async interaction => {
  const usuario = interaction.options.getUser('usuario');
  const todos   = bloqueados();
  if (!todos[usuario.id]) return responder(interaction, `<@${usuario.id}> não está bloqueado.`);
  delete todos[usuario.id];
  gravar('bloqueados', todos);
  logAdmin(interaction, 'Cliente desbloqueado', { Cliente: `<@${usuario.id}>` });
  await responder(interaction, `✅ <@${usuario.id}> pode comprar de novo.`);
});

const listar = subcomando(s => s
  .setName('bloqueados')
  .setDescription('Lista quem está bloqueado na loja'),
async interaction => {
  const lista = Object.entries(bloqueados());
  if (!lista.length) return responder(interaction, 'Ninguém está bloqueado.');
  const linhas = lista.map(([id, b]) =>
    `<@${id}> — <t:${Math.floor(b.em / 1000)}:d>${b.por ? ` por <@${b.por}>` : ' (automático)'}${b.motivo ? ` | ${b.motivo}` : ''}`);
  await interaction.reply({ embeds: [embed(Cores.erro, 'Clientes bloqueados', linhas.join('\n').slice(0, 4096))], flags: EFEMERO });
});

const cliente = grupo('cliente', 'Bloqueio de clientes na loja (Admin)', [bloquear, desbloquear, listar]);

module.exports = { cliente };
