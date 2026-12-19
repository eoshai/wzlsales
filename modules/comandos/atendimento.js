// modules/comandos/atendimento.js
// /ticket painel | ranking, /youtube painel | resetar e /honeypot aviso
const TX = require('../../shared/textos');
const telasTickets = require('../telas/tickets');
const telasYt = require('../telas/youtube');
const { avisoHoneypot } = require('../telas/honeypot');
const { responder, buscarCanal } = require('../nucleo/discord');
const { logEm } = require('../nucleo/logs');
const { removerVerificado, removerCargo } = require('../servicos/youtube');
const { montarRanking } = require('../servicos/ranking');
const { subcomando, grupo } = require('./base');
const { Cores, LOG_YOUTUBE_ID, HONEYPOT_CANAL_ID } = require('../../shared/constants');

const painelTickets = subcomando(s => s
  .setName('painel')
  .setDescription('Envia o painel de abertura de tickets no canal atual'),
async interaction => {
  await interaction.channel.send(telasTickets.telaPainelTickets());
  await responder(interaction, TX.tickets.painelCriado);
});

const rankingTickets = subcomando(s => s
  .setName('ranking')
  .setDescription('Ranking da staff: atendimentos, nota média e tempo de resposta')
  .addIntegerOption(o => o.setName('dias').setDescription('Período em dias (padrão: 7)').setMinValue(1).setMaxValue(90)),
async interaction => {
  await interaction.reply(telasTickets.telaRanking(montarRanking(interaction.options.getInteger('dias') ?? 7), true));
});

const painelYoutube = subcomando(s => s
  .setName('painel')
  .setDescription('Envia o painel de verificação de inscrito no canal atual'),
async interaction => {
  await interaction.channel.send(telasYt.telaPainelYoutube());
  await responder(interaction, TX.youtube.painelCriado);
});

const resetarYoutube = subcomando(s => s
  .setName('resetar')
  .setDescription('Tira a verificação de alguém (para verificar de novo)')
  .addUserOption(o => o.setName('usuario').setDescription('Membro').setRequired(true))
  .addBooleanOption(o => o.setName('remover_cargo').setDescription('Também tirar o cargo de inscrito (padrão: não)')),
async interaction => {
  const usuario = interaction.options.getUser('usuario');
  const tirarCargo = interaction.options.getBoolean('remover_cargo') ?? false;
  const existia = removerVerificado(usuario.id);
  if (tirarCargo) await removerCargo(interaction.guild, usuario.id);
  logEm(LOG_YOUTUBE_ID, Cores.padrao, '🛠️ Verificação resetada',
    { Membro: `<@${usuario.id}>`, 'Cargo removido': tirarCargo ? 'Sim' : 'Não', Por: `<@${interaction.user.id}>` });
  await responder(interaction, existia
    ? `Verificação de ${usuario} removida${tirarCargo ? ' (e o cargo de inscrito também)' : ''}. Ele já pode verificar de novo.`
    : `${usuario} não estava verificado${tirarCargo ? '; o cargo de inscrito foi removido, se ele tinha' : ''}. O tempo de espera dele foi zerado.`);
});

const avisoHp = subcomando(s => s
  .setName('aviso')
  .setDescription('Publica o aviso "não envie mensagens aqui" no canal do honeypot')
  .addStringOption(o => o.setName('apagar_mensagem').setDescription('ID de uma mensagem antiga do canal para apagar (opcional)')),
async interaction => {
  const canal = await buscarCanal(HONEYPOT_CANAL_ID);
  if (!canal) return responder(interaction, `Canal do honeypot (\`${HONEYPOT_CANAL_ID}\`) não encontrado.`);
  const enviada = await canal.send(avisoHoneypot());
  let extra = '';
  const antiga = interaction.options.getString('apagar_mensagem')?.trim();
  if (antiga) {
    const ok = await canal.messages.delete(antiga).then(() => true).catch(() => false);
    extra = ok ? ' A mensagem antiga foi apagada.' : ' Não consegui apagar a mensagem antiga (ID errado ou sem a permissão "Gerenciar mensagens").';
  }
  await responder(interaction, `Aviso publicado em ${canal}: ${enviada.url}.${extra}`);
});

const ticket  = grupo('ticket', 'Sistema de tickets (Admin)', [painelTickets, rankingTickets]);
const youtube = grupo('youtube', 'Verificação de inscrito no YouTube (Admin)', [painelYoutube, resetarYoutube]);

const honeypot = grupo('honeypot', 'Canal-isca contra contas hackeadas (Admin)', [avisoHp]);

module.exports = { ticket, youtube, honeypot };
