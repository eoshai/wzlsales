// modules/comandos/comissoes.js
// /codigo criar | deletar | listar, /comissao ver | pagar e /minhascomissoes
// (/minhascomissoes fica separado: é para qualquer membro, e a permissão vale
// para o comando inteiro, não para cada subcomando)
const { SlashCommandBuilder } = require('discord.js');
const { EFEMERO, reais, embed } = require('../ui');
const { gravar, codigos, comissoes } = require('../dados/armazenamento');
const { responder } = require('../nucleo/discord');
const { logAdmin } = require('../nucleo/logs');
const { somaValores, saldoComissoes, embedComissoes } = require('../servicos/comissoes');
const { comando, subcomando, grupo } = require('./base');
const { Cores, DESCONTO_CODIGO_COMISSAO } = require('../../shared/constants');

const criarCodigo = subcomando(s => s
  .setName('criar')
  .setDescription('Cria um código de comissão para um membro da staff')
  .addStringOption(o => o.setName('codigo').setDescription('Código único (ex: STAFF-NOME)').setRequired(true).setMaxLength(30))
  .addUserOption(o => o.setName('staff').setDescription('Membro da staff que receberá a comissão').setRequired(true))
  .addIntegerOption(o => o.setName('desconto').setDescription(`Desconto para o comprador em % (padrão ${DESCONTO_CODIGO_COMISSAO})`).setMinValue(0).setMaxValue(50)),
async interaction => {
  const cod      = interaction.options.getString('codigo').toUpperCase().trim();
  const staff    = interaction.options.getUser('staff');
  const desconto = interaction.options.getInteger('desconto') ?? DESCONTO_CODIGO_COMISSAO;
  const todos    = codigos();
  if (todos[cod]) return responder(interaction, `O código **${cod}** já existe.`);
  todos[cod] = { staffId: staff.id, desconto, criadoEm: Date.now() };
  gravar('codigos', todos);
  logAdmin(interaction, 'Código de comissão criado', { Código: cod, Staff: `<@${staff.id}>`, Desconto: `${desconto}%` });
  await responder(interaction, `Código **${cod}** criado para <@${staff.id}>!\nDá **${desconto}% de desconto** ao comprador e gera comissão para o staff.`);
});

const deletarCodigo = subcomando(s => s
  .setName('deletar')
  .setDescription('Remove um código de comissão')
  .addStringOption(o => o.setName('codigo').setDescription('Código a remover').setRequired(true)),
async interaction => {
  const cod   = interaction.options.getString('codigo').toUpperCase().trim();
  const todos = codigos();
  if (!todos[cod]) return responder(interaction, `Código **${cod}** não encontrado.`);
  const removido = todos[cod];
  delete todos[cod];
  gravar('codigos', todos);
  logAdmin(interaction, 'Código de comissão removido', { Código: cod, Staff: `<@${removido.staffId}>` });
  await responder(interaction, `Código **${cod}** removido.`);
});

const listarCodigos = subcomando(s => s
  .setName('listar')
  .setDescription('Lista todos os códigos de comissão ativos'),
async interaction => {
  const lista = Object.entries(codigos());
  if (!lista.length) return responder(interaction, 'Nenhum código cadastrado.');
  const linhas = lista.map(([cod, c]) => `**${cod}** — <@${c.staffId}> | ${c.desconto ?? DESCONTO_CODIGO_COMISSAO}% off`);
  await interaction.reply({ embeds: [embed(Cores.padrao, 'Códigos de comissão ativos', linhas.join('\n'))], flags: EFEMERO });
});

const verComissoes = subcomando(s => s
  .setName('ver')
  .setDescription('Ver comissões de um membro da staff')
  .addUserOption(o => o.setName('staff').setDescription('Membro da staff').setRequired(true)),
async interaction => {
  const staff = interaction.options.getUser('staff');
  const lista = comissoes().filter(c => c.staffId === staff.id);
  if (!lista.length) return responder(interaction, `Nenhuma comissão registrada para <@${staff.id}>.`);
  await interaction.reply({ embeds: [embedComissoes(`Comissões de ${staff.username}`, lista, true)], flags: EFEMERO });
});

const minhascomissoes = comando(new SlashCommandBuilder()
  .setName('minhascomissoes')
  .setDescription('Ver suas comissões acumuladas'),
async interaction => {
  const lista = comissoes().filter(c => c.staffId === interaction.user.id);
  if (!lista.length) return responder(interaction, 'Você ainda não possui comissões registradas.');
  await interaction.reply({ embeds: [embedComissoes('Suas comissões', lista, false)], flags: EFEMERO });
}, { dono: false });

const pagarComissoes = subcomando(s => s
  .setName('pagar')
  .setDescription('Marca como pagas as comissões de um membro da staff')
  .addUserOption(o => o.setName('staff').setDescription('Membro da staff').setRequired(true))
  .addStringOption(o => o.setName('observacao').setDescription('Ex.: "Pix enviado em 10/12"').setMaxLength(200)),
async interaction => {
  const staff = interaction.options.getUser('staff');
  const obs   = interaction.options.getString('observacao');
  const lista = comissoes();
  const { aReceber, aDescontar, saldo } = saldoComissoes(lista.filter(c => c.staffId === staff.id));
  if (!aReceber.length && !aDescontar.length) return responder(interaction, `<@${staff.id}> não tem comissões a receber.`);
  if (saldo < 0) {
    return responder(interaction, `Os estornos de <@${staff.id}> (${reais(somaValores(aDescontar))}) são maiores que as comissões a receber ` +
      `(${reais(somaValores(aReceber))}). Nada foi marcado: o desconto fica para quando houver comissões suficientes.`);
  }

  const agora = Date.now();
  for (const c of aReceber)   Object.assign(c, { paga: true, pagaEm: agora });
  for (const c of aDescontar) c.descontada = agora;
  gravar('comissoes', lista);

  const conta = aDescontar.length
    ? `${reais(somaValores(aReceber))} em comissões − ${reais(somaValores(aDescontar))} de estornos = **${reais(saldo)}**`
    : `**${reais(saldo)}** (${aReceber.length} comissão(ões))`;
  logAdmin(interaction, 'Comissões pagas', { Staff: `<@${staff.id}>`, Valor: conta, Observação: obs });
  staff.send(`💰 Suas comissões foram pagas: ${conta}.${obs ? `\nObservação: ${obs}` : ''}`).catch(() => {});
  await responder(interaction, `Comissões de <@${staff.id}> marcadas como pagas: ${conta}.\nPague esse valor por fora (o bot só registra).`);
});

const codigo   = grupo('codigo', 'Gerencia os códigos de comissão da staff (Admin)', [criarCodigo, deletarCodigo, listarCodigos]);
const comissao = grupo('comissao', 'Comissões da staff (Admin)', [verComissoes, pagarComissoes]);

module.exports = { codigo, comissao, minhascomissoes };
