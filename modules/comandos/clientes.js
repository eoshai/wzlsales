// modules/comandos/clientes.js
// /cliente bloquear | desbloquear | bloqueados | niveis | nivel
const { EFEMERO, embed, reais } = require('../ui');
const { gravar, bloqueados } = require('../dados/armazenamento');
const { responder, buscarMembro } = require('../nucleo/discord');
const { esperar } = require('../nucleo/tempo');
const { aplicarNiveis, compradores, totalGasto } = require('../servicos/niveis');
const { logAdmin } = require('../nucleo/logs');
const { bloquearUsuario } = require('../servicos/bloqueios');
const { subcomando, grupo } = require('./base');
const { Cores, NIVEIS_CLIENTE } = require('../../shared/constants');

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

const niveis = subcomando(s => s
  .setName('niveis')
  .setDescription('Dá os cargos de nível a quem já comprou (pelo total gasto)'),
async interaction => {
  await interaction.deferReply({ flags: EFEMERO });
  const lista = compradores();
  let subiram = 0, foraDoServidor = 0;
  for (const userId of lista) {
    const membro = await buscarMembro(interaction.guild, userId);
    if (!membro) { foraDoServidor += 1; continue; }
    const { ganhos } = await aplicarNiveis(membro);
    if (ganhos.length) subiram += 1;
    await esperar(0.3); // sem pressa: evita o limite de requisições do Discord
  }
  logAdmin(interaction, 'Níveis de cliente conferidos', { Compradores: lista.length, 'Ganharam cargo': subiram });
  await interaction.editReply(`Conferi ${lista.length} comprador(es): ${subiram} ganharam cargo de nível` +
    `${foraDoServidor ? ` e ${foraDoServidor} não estão mais no servidor` : ''}.`);
});

const nivel = subcomando(s => s
  .setName('nivel')
  .setDescription('Mostra quanto alguém já gastou e o nível de cliente')
  .addUserOption(o => o.setName('usuario').setDescription('Membro').setRequired(true)),
async interaction => {
  const usuario = interaction.options.getUser('usuario');
  const total   = totalGasto(usuario.id);
  const atingidos = NIVEIS_CLIENTE.filter(n => total >= n.minimo);
  const proximo   = NIVEIS_CLIENTE.find(n => total < n.minimo);
  const linhas = [
    `**Total gasto:** ${reais(total)}`,
    `**Nível:** ${atingidos.length ? atingidos.at(-1).nivel : total > 0 ? 1 : 'nenhuma compra paga'}`,
    proximo && `**Próximo:** nível ${proximo.nivel} (<@&${proximo.cargoId}>) faltando ${reais(proximo.minimo - total)}`,
  ].filter(Boolean);
  await interaction.reply({ embeds: [embed(Cores.padrao, `Cliente: ${usuario.username}`, linhas.join('\n'))], flags: EFEMERO });
});

const cliente = grupo('cliente', 'Bloqueio e níveis dos clientes (Admin)', [bloquear, desbloquear, listar, niveis, nivel]);

module.exports = { cliente };
