const test = require('node:test');
const assert = require('node:assert/strict');
const { Client, MessageFlags, Options, Partials } = require('discord.js');
const { HONEYPOT_CANAL_ID, OWNER_IDS } = require('../shared/constants');
const { ID } = require('../modules/ids');
const { validarLimites } = require('../modules/ui');

// Não ler ou sobrescrever configurações reais ao testar o painel.
const dados = require('../modules/dados/armazenamento');
const banco = {};
dados.ler = nome => banco[nome] ?? {};
dados.gravar = (nome, valor) => { banco[nome] = structuredClone(valor); };

const { aoMensagem, detectarDominio, configuracao, salvar } = require('../modules/servicos/antilink');
const { painelAntilink } = require('../modules/telas/antilink');
const { rotearInteracao } = require('../modules/interacoes/rotas');
const { COMANDOS } = require('../modules/comandos');
const comando = COMANDOS.find(c => c.data.name === 'antilink');
const dono = String([...OWNER_IDS][0]);
const autor = '444444444444444444';
const canal = '222222222222222222';

function servidor(id) {
  const logs = [];
  const channels = {
    cache: new Map([[canal, {}]]),
    async fetch(destino) {
      return { send: payload => logs.push({ destino, payload }) };
    },
  };
  return { id, channels, logs };
}

function clique(guild, customId, values, userId = dono) {
  const menu = customId === ID.ANTILINK_CANAIS;
  return {
    guild, user: { id: userId }, customId, values,
    isMessageComponent: () => true, isButton: () => !menu, isChannelSelectMenu: () => menu,
    isStringSelectMenu: () => false, isModalSubmit: () => false, isUserSelectMenu: () => false,
    reply(payload) { this.resposta = payload; },
    update(payload) { this.painel = payload; },
  };
}

test('detecta links, convites e Markdown, sem bloquear e-mails, valores e versões', () => {
  for (const [texto, dominio] of [
    ['<HTTPS://EXEMPLO.COM/loja>', 'exemplo.com'],
    ['[clique](https://example.org/?senha=abc)', 'example.org'],
    ['discord.g\u200bg/convite', 'discord.gg'],
    ['Veja www.exemplo.com.br!', 'www.exemplo.com.br'],
    ['exemplo.com.br/loja', 'exemplo.com.br'],
    ['http://127.0.0.1:8080/', '127.0.0.1'],
    ['Contato nome@exemplo.com.br • R$ 10,00 • v1.2.3 • foto.png', null],
  ]) assert.equal(detectarDominio(texto), dominio);
});

test('comando e componentes são exclusivos do dono, com painel privado V2', async () => {
  const guild = servidor('1');
  const negado = clique(guild, ID.ANTILINK_ATIVAR, undefined, autor);
  await comando.execute(negado);
  assert.match(negado.resposta.content, /dono/);
  await rotearInteracao(negado);
  assert.equal(configuracao(guild.id).ativo, false);
  assert.equal(guild.logs.length, 0);
  const abrir = clique(guild);
  await comando.execute(abrir);
  assert.equal(abrir.resposta.flags, MessageFlags.Ephemeral | MessageFlags.IsComponentsV2);
  assert.deepEqual(validarLimites(abrir.resposta), []);
  const canais = Array.from({ length: 25 }, (_, i) => String(BigInt(canal) + BigInt(i)));
  assert.deepEqual(validarLimites(painelAntilink({ ativo: true, canais })), []);
});

test('seletor, ativação, limpeza e desativação preservam a configuração por servidor', async () => {
  const guild = servidor('2');
  const selecao = clique(guild, ID.ANTILINK_CANAIS, [canal]);
  await rotearInteracao(selecao);
  assert.match(JSON.stringify(selecao.painel), /default_values/);
  await rotearInteracao(clique(guild, ID.ANTILINK_ATIVAR));
  assert.deepEqual(configuracao(guild.id), { ativo: true, canais: [canal] });
  assert.deepEqual(configuracao('3'), { ativo: false, canais: [] });
  await rotearInteracao(clique(guild, ID.ANTILINK_CANAIS, [HONEYPOT_CANAL_ID]));
  assert.deepEqual(configuracao(guild.id).canais, [canal]);
  await rotearInteracao(clique(guild, ID.ANTILINK_LIMPAR));
  assert.deepEqual(configuracao(guild.id), { ativo: true, canais: [] });
  await rotearInteracao(clique(guild, ID.ANTILINK_DESATIVAR));
  assert.equal(configuracao(guild.id).ativo, false);
  assert.equal(guild.logs.length, 4);
  for (const { destino, payload } of guild.logs) {
    assert.equal(destino, '1463653406127423509');
    assert.deepEqual(validarLimites(payload), []);
  }
});

test('ignora DMs, bots, webhooks, sistema, canal-isca, canais liberados e seus tópicos', async () => {
  const guild = servidor('4');
  const base = { guild, author: { id: autor }, content: 'discord.gg/abc', delete: () => assert.fail() };
  assert.equal(await aoMensagem(base), false);
  salvar(guild.id, { ativo: true, canais: [canal] });
  for (const extra of [
    { guild: null }, { author: { bot: true } }, { webhookId: '1' }, { system: true },
    { channelId: HONEYPOT_CANAL_ID }, { channelId: canal }, { content: 'sem links' },
    { channel: { isThread: () => true, parentId: canal } },
  ]) assert.equal(await aoMensagem({ ...base, ...extra }), false);
  assert.equal(guild.logs.length, 0);
});

test('apaga um envio uma vez e registra apenas o domínio, sem menções', async () => {
  const guild = servidor('5');
  salvar(guild.id, { ativo: true, canais: [] });
  let apagadas = 0;
  const mensagem = {
    guild, author: { id: autor }, id: '123', channelId: canal,
    content: 'https://example.org/segredo @everyone discord.gg/convite',
    async delete() { apagadas++; },
  };
  assert.equal(await aoMensagem(mensagem), true);
  assert.equal(apagadas, 1);
  const [{ payload, destino }] = guild.logs;
  assert.equal(destino, '1463653406127423509');
  assert.equal(payload.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(payload.allowedMentions.parse, []);
  assert.match(JSON.stringify(payload), /example\.org/);
  assert.doesNotMatch(JSON.stringify(payload), /segredo|everyone|convite/);
  mensagem.delete = async () => { throw { code: 50013 }; };
  await aoMensagem(mensagem);
  assert.match(JSON.stringify(guild.logs[1].payload), /Gerenciar mensagens/);
  mensagem.delete = async () => { throw { code: 10008 }; };
  await aoMensagem(mensagem);
  assert.equal(guild.logs.length, 2);
});

test('discord.js entrega a edição mesmo sem cache de mensagens', async t => {
  const client = new Client({
    intents: [], partials: [Partials.Message], makeCache: Options.cacheWithLimits({ MessageManager: 0 }),
  });
  t.after(() => client.destroy());
  const guild = client.guilds._add({
    id: '111111111111111111', name: 'Teste', channels: [{ id: canal, type: 0, name: 'teste' }],
  });
  salvar(guild.id, { ativo: true, canais: [] });
  const { updated } = client.actions.MessageUpdate.handle({
    id: '333333333333333333', guild_id: guild.id, channel_id: canal, type: 0,
    content: 'discord.gg/abc', edited_timestamp: '2026-08-12T03:44:23.000Z',
    author: { id: autor, username: 'Teste', discriminator: '0' },
  });
  assert.equal(updated.channel.messages.cache.size, 0);
  let apagada = false, log;
  updated.delete = async () => { apagada = true; };
  guild.channels.fetch = async () => ({ send: payload => { log = payload; } });
  await aoMensagem(updated);
  assert.equal(apagada, true);
  assert.match(JSON.stringify(log), /Edição/);
});
