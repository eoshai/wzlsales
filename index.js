// index.js
require('dotenv').config();
const { Client, GatewayIntentBits, Partials, Events, MessageFlags } = require('discord.js');
const { registrar } = require('./modules/vendas');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.DirectMessages, // comentário da avaliação chega por DM
  ],
  partials: [Partials.Channel], // necessário para receber mensagens em DM
});

const { commands } = registrar(client);

client.once(Events.ClientReady, async () => {
  console.log(`Logado como ${client.user.tag}`);
  try {
    await client.application.commands.set(commands.map(c => c.data.toJSON()));
    console.log('Comandos registrados com sucesso!');
  } catch (e) { console.error('Erro ao registrar comandos:', e); }
});

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand()) return;
  const cmd = commands.find(c => c.data.name === interaction.commandName);
  if (!cmd) return;
  try {
    await cmd.execute(interaction);
  } catch (e) {
    console.error(`Erro no comando /${interaction.commandName}:`, e);
    const payload = { content: 'Ocorreu um erro ao executar o comando.', flags: MessageFlags.Ephemeral };
    const enviar  = interaction.replied || interaction.deferred ? interaction.followUp(payload) : interaction.reply(payload);
    await enviar.catch(() => {});
  }
});

client.on(Events.Error, e => console.error('Erro no cliente do Discord:', e));

// Um erro esquecido em algum lugar não derruba o bot inteiro.
process.on('unhandledRejection', e => console.error('Promise rejeitada sem tratamento:', e));

client.login(process.env.DISCORD_TOKEN);
