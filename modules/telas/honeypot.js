// modules/telas/honeypot.js
// Cartões do log do honeypot (canal-isca para contas hackeadas).
const { ICONE } = require('../../shared/theme');
const { Cores } = require('../../shared/constants');
const { ID } = require('../ids');
const { botao, linha, cartao, mensagemV2, ButtonStyle } = require('../ui');

const quando = ms => (ms ? `<t:${Math.floor(ms / 1000)}:f> (<t:${Math.floor(ms / 1000)}:R>)` : 'Desconhecido');

/** Texto da mensagem num bloco de código, sem quebrar a formatação. */
function trecho(message) {
  const conteudo = (message.content || '').replace(/`/g, 'ˋ').slice(0, 900);
  const anexos = [...message.attachments.values()].map(a => a.name).slice(0, 5);
  const partes = [];
  partes.push(conteudo ? `\`\`\`\n${conteudo}${message.content.length > 900 ? '\n…' : ''}\n\`\`\`` : '-# (sem texto)');
  if (anexos.length) partes.push(`-# 📎 ${message.attachments.size} anexo(s): ${anexos.join(', ')}`);
  return partes.join('\n');
}

/**
 * Log de uma conta que caiu no honeypot.
 * @param {object} o
 * @param {import('discord.js').Message} o.message  a mensagem enviada no canal-isca
 * @param {import('discord.js').GuildMember|null} o.member
 * @param {boolean} o.banido     o ban deu certo?
 * @param {string}  [o.erro]     motivo da falha, quando não baniu
 * @param {string}  o.apagadas   período das mensagens apagadas (ex.: "últimas 24 h")
 */
function logHoneypot({ message, member, banido, erro, apagadas }) {
  const u = message.author;
  return mensagemV2(cartao({
    cor:       banido ? Cores.erro : Cores.aviso,
    thumb:     u.displayAvatarURL({ size: 128 }),
    titulo:    banido ? '🍯 Conta banida no honeypot' : `${ICONE.alerta} Honeypot: não foi possível banir`,
    subtitulo: 'Provável conta hackeada',
    intro:     `**Usuário:** <@${u.id}>\n**Tag:** \`${u.tag}\`\n**ID:** \`${u.id}\``,
    blocos: [
      null,
      `**Detalhes**\n` +
      `> **Canal:** <#${message.channelId}>\n` +
      `> **Conta criada:** ${quando(u.createdTimestamp)}\n` +
      `> **Entrou no servidor:** ${quando(member?.joinedTimestamp)}\n` +
      (banido ? `> **Mensagens apagadas:** ${apagadas}` : `> **Motivo:** ${erro ?? 'Desconhecido'}`),
      null,
      `**Mensagem enviada**\n${trecho(message)}`,
    ],
    botoes: banido
      ? [linha(botao(`${ID.HONEYPOT_DESBANIR}${u.id}`, 'Desbanir', ButtonStyle.Success).setEmoji('🔓'))]
      : [],
    rodape: `Honeypot • ${quando(message.createdTimestamp)}`,
  }));
}

/** Aviso fixo publicado no canal-isca (/honeypot aviso). */
function avisoHoneypot() {
  return mensagemV2(cartao({
    cor:       Cores.erro,
    titulo:    `${ICONE.alerta} Não envie mensagens neste canal`,
    subtitulo: 'Canal de proteção contra contas hackeadas',
    blocos: [
      null,
      '**Qualquer mensagem enviada aqui resulta em banimento automático**, e as mensagens recentes da conta ' +
      'são apagadas em todo o servidor.',
      'Este canal existe para pegar contas invadidas, que costumam mandar spam e golpes em todos os canais ' +
      'de uma vez. Membros de verdade não têm motivo para escrever aqui.',
      null,
      '**Sua conta foi banida por engano?**\n' +
      '> Recupere o acesso, troque a senha, ative a autenticação em dois fatores e fale com a equipe: ' +
      'o ban pode ser removido.',
    ],
    rodape: 'Proteção automática',
  }));
}

module.exports = { logHoneypot, avisoHoneypot };
