const { ChannelSelectMenuBuilder, ChannelType } = require('discord.js');
const { Cores, LOG_ANTILINK_ID } = require('../../shared/constants');
const { ID } = require('../ids');
const { cartao, mensagemV2, botao, linha, ButtonStyle } = require('../ui');

const lista = canais => canais.map(id => `<#${id}>`).join(' ') || 'Nenhum canal liberado.';

function painelAntilink({ ativo, canais }) {
  const seletor = new ChannelSelectMenuBuilder()
    .setCustomId(ID.ANTILINK_CANAIS)
    .setPlaceholder('Escolha os canais onde links são permitidos')
    .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement,
      ChannelType.GuildForum, ChannelType.GuildMedia, ChannelType.GuildVoice, ChannelType.GuildStageVoice)
    .setMinValues(0)
    .setMaxValues(25);
  if (canais.length) seletor.setDefaultChannels(canais);

  return mensagemV2(cartao({
    titulo: '🛡️ Anti-links',
    cor: ativo ? Cores.sucesso : Cores.aviso,
    intro: ativo
      ? '**Ativo** • O bot apaga mensagens com links fora dos canais liberados.'
      : '**Desativado** • Você pode configurar as exceções antes de ativar.',
    blocos: [
      null,
      `**Canais liberados (${canais.length}/25)**\n${lista(canais)}`,
      '-# A seleção inclui os tópicos desses canais. As mudanças são salvas automaticamente.',
      linha(seletor),
      linha(
        ativo ? botao(ID.ANTILINK_DESATIVAR, 'Desativar', ButtonStyle.Danger)
              : botao(ID.ANTILINK_ATIVAR, 'Ativar', ButtonStyle.Success),
        botao(ID.ANTILINK_LIMPAR, 'Limpar exceções').setDisabled(!canais.length),
      ),
      null,
      `**Logs** · <#${LOG_ANTILINK_ID}>\nA regra vale para todos os membros, inclusive a equipe. O canal-isca mantém a própria regra.`,
    ],
    rodape: 'O bot precisa de Gerenciar mensagens nos canais protegidos.',
  }));
}

function logConfiguracao(userId, { ativo, canais }) {
  return mensagemV2(cartao({
    titulo: '🛡️ Anti-links atualizado',
    intro: `<@${userId}> salvou a configuração. Proteção **${ativo ? 'ativa' : 'desativada'}**.`,
    blocos: [`**Canais liberados**\n${lista(canais)}`],
  }));
}

function logBloqueio(message, dominio, falha) {
  return mensagemV2(cartao({
    titulo: falha ? '⚠️ Anti-links • Falha ao apagar' : '🛡️ Anti-links • Mensagem apagada',
    cor: falha ? Cores.aviso : Cores.erro,
    intro: `<@${message.author.id}> em <#${message.channelId}> • ${message.editedTimestamp ? 'Edição' : 'Envio'}`,
    blocos: [
      `**Domínio detectado** · \`${dominio}\``,
      ...(falha ? [`${falha} [Ver mensagem](${message.url})`] : []),
    ],
    rodape: `Autor ${message.author.id} • Mensagem ${message.id}`,
  }));
}

module.exports = { painelAntilink, logConfiguracao, logBloqueio };
