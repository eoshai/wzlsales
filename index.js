// index.js
require('dotenv').config();
const { Client, GatewayIntentBits, Events, MessageFlags, Options } = require('discord.js');
const { registrar } = require('./modules/registrar');
const { resumo } = require('./modules/nucleo/memoria');

// Só o próprio bot fica guardado nos caches de membros e usuários (o cargo
// dele decide quais cargos consegue entregar). Os demais são buscados na hora
// em que precisam, o que também garante cargos sempre atualizados.
const soOBot = item => item.id === item.client.user?.id;

const client = new Client({
  // Botões, menus, formulários e comandos chegam sem intent nenhuma. As
  // mensagens só são recebidas para a IA do suporte responder nos tickets: o
  // handler descarta na hora o que não é de um ticket com a IA ativa, e nada
  // fica em cache (MessageManager: 0).
  intents: [
    GatewayIntentBits.Guilds,         // canais, cargos e emojis
    GatewayIntentBits.GuildMembers,   // mantém atualizados os cargos do próprio bot
    GatewayIntentBits.GuildMessages,  // mensagens nos canais (IA do suporte e honeypot)
    GatewayIntentBits.MessageContent, // o texto delas (privilegiada: já ligada no Developer Portal)
  ],
  // Economia de RAM: o bot não precisa lembrar de mensagens, membros, etc.
  // (MessageManager e ThreadManager valem também para DMs, threads e fóruns.)
  makeCache: Options.cacheWithLimits({
    MessageManager:             0,
    ThreadManager:              0,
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
    ApplicationCommandManager:  0,
    EntitlementManager:         0,
  }),
  // Rede de segurança: se algo entrar no cache mesmo assim, sai periodicamente.
  // (Canais de DM, que nenhum sweeper cobre, são limpos de hora em hora em modules/tarefas.js.)
  sweepers: {
    ...Options.DefaultSweeperSettings,
    messages: { interval: 600, lifetime: 300 },
    users:    { interval: 600, filter: () => u => u.id !== u.client.user?.id },
  },
});

const { commands, parar } = registrar(client);

client.once(Events.ClientReady, async () => {
  console.log(`Logado como ${client.user.tag}`);
  console.log(`[RAM] Ao ligar: ${resumo()}`);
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

// Desligamento limpo (a hospedagem manda SIGTERM ao reiniciar/parar). Os dados
// já estão no disco: cada gravação é síncrona e atômica.
let desligando = false;
for (const sinal of ['SIGTERM', 'SIGINT']) {
  process.on(sinal, async () => {
    if (desligando) return;
    desligando = true;
    console.log(`[Bot] ${sinal} recebido: desligando.`);
    parar();
    await client.destroy().catch(() => {});
    process.exit(0);
  });
}

client.login(process.env.DISCORD_TOKEN);
