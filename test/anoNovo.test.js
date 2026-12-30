const test = require('node:test');
const assert = require('node:assert/strict');
const { Collection, MessageFlags, PermissionsBitField } = require('discord.js');

// Não ler nem gravar a pasta data/ real, e não conectar ao Discord.
const dados = require('../modules/dados/armazenamento');
let registro = null;
dados.ler = () => registro;
dados.gravar = (nome, valor) => { assert.equal(nome, 'anoNovo'); registro = valor; };

const { definirBot } = require('../modules/nucleo/bot');
const { iniciarAnoNovo, pararAnoNovo } = require('../modules/servicos/anoNovo');
const { telaAnoNovo } = require('../modules/telas/anoNovo');
const { COMANDOS } = require('../modules/comandos');
const { validarLimites } = require('../modules/ui');
const C = require('../shared/constants');

const ENVIO = Date.parse('2027-01-01T03:00:00Z');
const HORA = 3600_000;
const comando = COMANDOS.find(c => c.data.name === 'previaanonovo');

/** Bot falso, com o relógio parado em `agora`. */
function cenario(t, agora, { historico = [], permissoes = PermissionsBitField.All } = {}) {
  registro = null;
  const c = { oficial: [], testes: [], logs: [], falhar: false, historico };
  for (const nivel of ['log', 'warn', 'error']) t.mock.method(console, nivel, (...a) => c.logs.push(a.join(' ')));
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: agora });
  t.after(pararAnoNovo);
  const canal = (id, enviadas) => ({
    id, guildId: '999', guild: { members: { me: {} } },
    permissionsFor: () => new PermissionsBitField(permissoes),
    messages: { fetch: async ({ after }) => {
      if (c.falharHistorico) throw new Error('sem histórico');
      const pagina = c.historico.filter(m => BigInt(m.id) > BigInt(after)).slice(0, 100);
      return new Collection(pagina.map(m => [m.id, m]));
    } },
    async send(payload) {
      if (c.falhar) throw new Error('fora do ar');
      enviadas.push(payload);
      return { id: '1', url: 'link', createdTimestamp: Date.now() };
    },
  });
  const canais = new Map([
    [C.ANO_NOVO_CANAL_ID, canal(C.ANO_NOVO_CANAL_ID, c.oficial)],
    [C.ANO_NOVO_TESTES_ID, canal(C.ANO_NOVO_TESTES_ID, c.testes)],
  ]);
  definirBot({ user: { id: 'bot' }, channels: { cache: canais, fetch: async id => canais.get(id) } });
  c.avancar = async ms => {
    t.mock.timers.tick(ms);
    for (let i = 0; i < 30; i++) await Promise.resolve();
  };
  return c;
}

const postada = (id, autor = 'bot') => ({
  id: String(id), author: { id: autor }, createdTimestamp: ENVIO, components: telaAnoNovo('999').components,
});
const idEm = ms => (BigInt(ms) - 1420070400000n) << 22n;

test('mensagem tem a estrutura pedida e só o envio oficial menciona everyone', () => {
  const p = telaAnoNovo('999', { mencionar: true });
  assert.equal(p.flags, MessageFlags.IsComponentsV2);
  assert.ok(!('content' in p) && !('embeds' in p));
  assert.deepEqual(validarLimites(p), []);
  assert.deepEqual(p.allowedMentions, { parse: ['everyone'] });
  const [cartao, mencao] = p.components.map(c => c.toJSON());
  assert.equal(cartao.accent_color, 0xFFD700);
  assert.deepEqual(cartao.components.map(c => c.type), [10, 14, 10, 1, 14, 10]);
  assert.ok(cartao.components.filter(c => c.type === 14).every(c => c.divider));
  assert.equal(cartao.components[0].content,
    '# O próximo projeto do canal pode ser ideia sua 👀\nMas antes: **feliz ano novo, pessoal!** 🎆');
  assert.equal(cartao.components[2].content, `Obrigado a todo mundo que assistiu, comentou e participou do servidor em 2026. Fazer vídeo e sistema pra Roblox dá trabalho, e ver vocês acompanhando faz valer a pena.

Em 2027 tem mais vídeo e mais projeto de Roblox chegando. ***Clica no botão e manda o que você quer ver no canal!***

Bom ano pra todos e suas famílias.`);
  const [botao] = cartao.components[3].components;
  assert.equal(botao.url, 'https://discord.com/channels/999/1582453791066816652');
  assert.equal(botao.label, 'Enviar minha sugestão');
  assert.equal(botao.emoji.name, '💡');
  assert.equal(cartao.components[5].content, '-# Mensagem de Shai WZL, enviada pelo bot');
  assert.equal(mencao.content, '||@everyone||');

  const previa = telaAnoNovo('999');
  assert.deepEqual(previa.allowedMentions, { parse: [] });
  assert.doesNotMatch(JSON.stringify(previa), /everyone/);
});

test('ligado antes: envia uma vez, só na hora, e um reinício não repete', async t => {
  const c = cenario(t, ENVIO - 40 * 24 * HORA);
  await iniciarAnoNovo();
  assert.match(c.logs.join('\n'), /2027-01-01T03:00:00\.000Z \(UTC\) = 01\/01\/2027, 00:00:00 \(Fortaleza\)/);
  for (let i = 0; i < 40 * 24 - 1; i++) await c.avancar(HORA);
  await c.avancar(HORA - 1);
  assert.equal(c.oficial.length, 0);
  await c.avancar(1);
  assert.equal(c.oficial.length, 1);
  assert.equal(registro.mensagemId, '1');
  await c.avancar(HORA);
  await iniciarAnoNovo();
  assert.equal(c.oficial.length, 1);
});

test('ligado atrasado: envia até as 12:00 de Fortaleza e depois só registra no log', async t => {
  const c = cenario(t, ENVIO + 12 * HORA);
  await iniciarAnoNovo();
  assert.equal(c.oficial.length, 1);
  registro = null;
  await c.avancar(1);
  await iniciarAnoNovo();
  assert.equal(c.oficial.length, 1);
  assert.equal(registro, null);
  assert.match(c.logs.at(-1), /prazo/);
});

test('sem o registro, acha a mensagem no histórico (mesmo na segunda página) e não repete', async t => {
  const outras = Array.from({ length: 100 }, (_, i) => ({ ...postada(idEm(ENVIO) + BigInt(i), 'outro') }));
  const c = cenario(t, ENVIO + HORA, { historico: [...outras, postada(idEm(ENVIO) + 500n)] });
  await iniciarAnoNovo();
  assert.equal(c.oficial.length, 0);
  assert.equal(registro.mensagemId, String(idEm(ENVIO) + 500n));
});

test('falha não marca como enviada, tenta de novo e para no prazo', async t => {
  const c = cenario(t, ENVIO);
  c.falhar = true;
  await iniciarAnoNovo();
  assert.equal(registro, null);
  assert.match(c.logs.join('\n'), /Falha no envio/);
  c.falhar = false;
  c.falharHistorico = true; // sem conferir o histórico, não envia
  await c.avancar(5 * 60_000);
  assert.equal(c.oficial.length, 0);
  c.falharHistorico = false;
  await c.avancar(5 * 60_000);
  assert.equal(c.oficial.length, 1);
  assert.ok(registro);
});

test('avisa ao ligar quais permissões faltam no canal oficial', async t => {
  const c = cenario(t, ENVIO - HORA, { permissoes: ['ViewChannel', 'SendMessages'] });
  await iniciarAnoNovo();
  assert.match(c.logs.join('\n'), /Faltam permissões.*Ver histórico de mensagens, Mencionar @everyone/);
});

test('prévia: só o dono do servidor, só no canal de testes, sem marcar como enviada', async t => {
  const c = cenario(t, ENVIO - HORA);
  const interacao = userId => ({
    user: { id: userId }, guildId: '999', guild: { ownerId: 'dono' }, respostas: [],
    async deferReply() { this.deferred = true; },
    async reply(p) { this.respostas.push(p); },
    async followUp(p) { this.respostas.push(p); },
  });
  const outro = interacao('outro');
  await comando.execute(outro);
  assert.match(outro.respostas[0].content, /dono do servidor/);
  assert.equal(c.testes.length, 0);
  await comando.execute(interacao('dono'));
  assert.equal(c.testes.length, 1);
  assert.doesNotMatch(JSON.stringify(c.testes), /everyone/);
  assert.equal(c.oficial.length, 0);
  assert.equal(registro, null);
});
