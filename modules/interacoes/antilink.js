const { HONEYPOT_CANAL_ID } = require('../../shared/constants');
const { ehDono, avisar } = require('../nucleo/discord');
const { EFEMERO } = require('../ui');
const { ID } = require('../ids');
const { configuracao, salvar, enviarLog } = require('../servicos/antilink');
const { painelAntilink, logConfiguracao } = require('../telas/antilink');

// Um canal excluído enquanto o bot estava offline não pode ser pré-selecionado.
function configAtual(guild) {
  const { ativo, canais } = configuracao(guild.id);
  return { ativo, canais: canais.filter(id => guild.channels.cache.has(id)) };
}

function abrirPainel(interaction) {
  const painel = painelAntilink(configAtual(interaction.guild));
  painel.flags |= EFEMERO;
  return interaction.reply(painel);
}

async function configurarAntilink(interaction) {
  const { guild, user, customId, values } = interaction;
  if (!guild || !ehDono(user.id)) return avisar(interaction, ['erro', 'Apenas o dono pode configurar o anti-links.']);

  const config = configAtual(guild);
  switch (customId) {
    case ID.ANTILINK_ATIVAR: config.ativo = true; break;
    case ID.ANTILINK_DESATIVAR: config.ativo = false; break;
    case ID.ANTILINK_LIMPAR: config.canais = []; break;
    case ID.ANTILINK_CANAIS:
      if (values.includes(HONEYPOT_CANAL_ID)) {
        return avisar(interaction, ['erro', 'O canal-isca bane quem enviar mensagens. Escolha outro canal.']);
      }
      if (values.length > 25 || values.some(id => !guild.channels.cache.has(id))) {
        return avisar(interaction, ['erro', 'Selecione até 25 canais deste servidor.']);
      }
      config.canais = [...new Set(values)];
      break;
    default: return;
  }
  salvar(guild.id, config);
  await Promise.all([
    interaction.update(painelAntilink(config)),
    enviarLog(guild, logConfiguracao(user.id, config)),
  ]);
}

module.exports = { abrirPainel, configurarAntilink };
