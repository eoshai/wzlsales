// index.js
require('dotenv').config();
const { Client, GatewayIntentBits, Events, MessageFlags, Options } = require('discord.js');
const { registrar } = require('./modules/vendas');

// Só o próprio bot fica guardado nos caches de membros e usuários (o cargo
// dele decide quais cargos consegue entregar). Os demais são buscados na hora
// em que precisam, o que também garante cargos sempre atualizados.
const soOBot = item => item.id === item.client.user?.id;

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // anexo e menção de cargo no /addproduto
    GatewayIntentBits.GuildMembers,   // mantém atualizados os cargos do próprio bot
  ],
  // Economia de RAM: o bot não precisa lembrar de mensagens, membros, etc.
  makeCache: Options.cacheWithLimits({
    MessageManager:             10,
    GuildMemberManager:         { maxSize: 0, keepOverLimit: soOBot },
    UserManager:                { maxSize: 0, keepOverLimit: soOBot },
    PresenceManager:            0,
    ReactionManager:            0,
    ReactionUserManager:        0,
    VoiceStateManager:          0,
    StageInstanceManager:       0,
    GuildStickerManager:        0,
    GuildScheduledEventManager: 0,
    GuildInviteManager:         0,
    GuildBanManager:            0,
    ThreadMemberManager:        0,
    AutoModerationRuleManager:  0,
  }),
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
