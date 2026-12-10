// modules/comandos/base.js
// Peças comuns aos comandos de barra.
const { SlashCommandBuilder, PermissionFlagsBits, InteractionContextType } = require('discord.js');
const { ehDono, responder } = require('../nucleo/discord');

/** Monta um comando só para servidores. Com dono: true, exige estar em OWNER_IDS. */
function comando(builder, execute, { dono = true } = {}) {
  builder.setContexts(InteractionContextType.Guild);
  if (dono) builder.setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
  return {
    data: builder,
    execute(interaction) {
      if (dono && !ehDono(interaction.user.id)) return responder(interaction, 'Apenas o dono pode usar este comando.');
      return execute(interaction);
    },
  };
}

/**
 * Um subcomando: `montar` recebe o SlashCommandSubcommandBuilder (nome,
 * descrição e opções) e `execute` roda quando ele é usado.
 */
const subcomando = (montar, execute) => ({ montar, execute });

/**
 * Comando com subcomandos (ex.: /produto adicionar). A permissão vale para o
 * comando inteiro: todos os subcomandos têm o mesmo `dono`.
 */
function grupo(nome, descricao, subcomandos, opcoes) {
  const builder = new SlashCommandBuilder().setName(nome).setDescription(descricao);
  const porNome = new Map();
  for (const { montar, execute } of subcomandos) {
    builder.addSubcommand(s => { montar(s); porNome.set(s.name, execute); return s; });
  }
  return comando(builder, interaction => porNome.get(interaction.options.getSubcommand())(interaction), opcoes);
}

const VALOR_INVALIDO = 'Valor inválido. Use o formato **49,99** (ou 49.99).';

module.exports = { comando, subcomando, grupo, VALOR_INVALIDO };
