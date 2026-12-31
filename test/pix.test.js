const test = require('node:test');
const assert = require('node:assert/strict');
const { ChannelType, Collection, MessageFlags, MessageFlagsBitField, PermissionsBitField } = require('discord.js');

// Não ler nem gravar a pasta data/ real, não conectar ao Discord nem ao Mercado Pago.
const dados = require('../modules/dados/armazenamento');
let banco = {};
dados.ler = nome => banco[nome];
dados.gravar = (nome, valor) => { banco[nome] = valor; };
dados.pagamentos = () => banco.pagamentos;
dados.salvarPagamentos = () => {};
dados.proximaEntrega = () => { banco.entregas.count += 1; return banco.entregas.count; };
const listaProdutos = [];
dados.produtos = () => listaProdutos;
const mp = require('../modules/servicos/mercadopago');
let statusMP = 'pending';
let falharMP = false;
mp.criarCobrancaPix = async () => {
  if (falharMP) throw new Error('recusado');
  return { payment_id: '555', pix_copia_cola: '000201pix', qr_code_b64: 'aGk=' };
};
mp.consultarPagamento = async () => statusMP;
mp.cancelarPagamentoMP = async () => { if (statusMP === 'pending') statusMP = 'cancelled'; };

const C = require('../shared/constants');
const { bot, definirBot } = require('../modules/nucleo/bot');
const { COMANDOS } = require('../modules/comandos');
const { rotearInteracao } = require('../modules/interacoes/rotas');
const { verificarPagamento, pagamentoAbertoDoCanal } = require('../modules/servicos/pagamentos');
const { criarTicket, usaIa, comprasRecentes, varrerTicketsInativos, encerrarTicket } = require('../modules/servicos/tickets');
const { validarLimites } = require('../modules/ui');
const { telaFechar } = require('../modules/telas/tickets');
const { promptSistema } = require('../modules/servicos/iaTickets');

const DONO = [...C.OWNER_IDS][0].toString();
const CLIENTE = '222222222222222222';
const pix = COMANDOS.find(c => c.data.name === 'pix');
const json = p => JSON.stringify(p.components.map(c => c.toJSON()));

function cenario(t) {
  for (const nivel of ['log', 'warn', 'error']) t.mock.method(console, nivel, () => {});
  banco = {
    pagamentos: {}, vendas: [],
    tickets: { contador: 0, abertos: { ticket1: { canalId: 'ticket1', numero: '0001', userId: CLIENTE, motivo: 'encomendas' } } },
  };
  statusMP = 'pending';
  falharMP = false;
  const c = { enviadas: [], edicoes: [], cargos: [], criados: [], apagado: false };
  const canal = {
    id: 'ticket1', parentId: '1588044260710551654',
    async send(p) { c.enviadas.push(p); return { id: 'm2' }; },
    async delete() { c.apagado = true; },
    messages: { fetch: async () => ({
      flags: new MessageFlagsBitField(MessageFlags.IsComponentsV2), edit: async p => { c.edicoes.push(p); },
    }) },
  };
  const guild = {
    id: 'g1',
    roles: { everyone: { id: 'g1' }, cache: new Collection([[C.CARGO_CLIENTE_ID, { id: C.CARGO_CLIENTE_ID, name: 'Cliente' }]]) },
    channels: { create: async o => { c.criados.push(o); return { ...canal, id: 'novo' }; } },
  };
  const membro = { id: CLIENTE, guild, roles: { cache: new Collection(), add: async cargo => { c.cargos.push(cargo.id); } } };
  guild.members = { cache: new Collection([[CLIENTE, membro]]) };
  const canais = new Map([
    ['ticket1', canal],
    ...C.MOTIVOS_TICKET.map(m => m.categoriaId).concat(C.CATEGORIA_TICKETS_ID).filter(Boolean)
      .map(id => [id, { id, type: ChannelType.GuildCategory }]),
  ]);
  definirBot({ user: { id: 'bot' }, channels: { cache: canais, fetch: async () => null }, guilds: { cache: new Map([['g1', guild]]) } });

  c.guild = guild;
  c.usar = async (opcoes, { userId = DONO, canalId = 'ticket1', parentId = canal.parentId } = {}) => {
    const r = { privadas: [], publica: null, apagada: false, adiada: null };
    const i = {
      user: { id: userId }, guildId: 'g1', channelId: canalId, channel: { parentId },
      appPermissions: new PermissionsBitField(PermissionsBitField.All), deferred: false,
      options: { getString: n => opcoes[n] ?? null, getUser: n => opcoes[n] ?? null, getInteger: n => opcoes[n] ?? null },
      async reply(p) { r.privadas.push(p); }, async followUp(p) { r.privadas.push(p); },
      async deferReply(o) { r.adiada = o; i.deferred = true; return { resource: { message: { id: 'm1' } } }; },
      async editReply(p) { r.publica = p; }, async deleteReply() { r.apagada = true; },
    };
    await pix.execute(i);
    return r;
  };
  c.clicar = async (customId, userId) => {
    const r = { avisos: [], tela: null };
    const i = {
      customId, user: { id: userId }, channelId: 'ticket1', channel: canal, deferred: false,
      isMessageComponent: () => true, isModalSubmit: () => false, isButton: () => true,
      isStringSelectMenu: () => false, isUserSelectMenu: () => false, isChannelSelectMenu: () => false, isMentionableSelectMenu: () => false,
      async deferUpdate() { i.deferred = true; }, async deferReply() { i.deferred = true; },
      async reply(p) { r.avisos.push(p); }, async followUp(p) { r.avisos.push(p); }, async editReply(p) { r.tela = p; },
    };
    await rotearInteracao(i);
    return r;
  };
  return c;
}

test('/pix publica QR Code e copia e cola, sem ephemeral, para quem abriu o ticket', async t => {
  const c = cenario(t);
  const r = await c.usar({ preco: '1.234,56', descricao: 'Sistema de combate' });
  assert.equal(r.adiada.flags, undefined);
  assert.equal(r.publica.flags & MessageFlags.Ephemeral, 0);
  assert.equal(r.publica.files.length, 1);
  assert.deepEqual(validarLimites(r.publica), []);
  for (const parte of ['000201pix', 'Sistema de combate', '1.234,56', CLIENTE, '60 min', 'cancelar_pix_555', 'attachment://qrcode.png']) {
    assert.ok(json(r.publica).includes(parte), parte);
  }
  const reg = banco.pagamentos['555'];
  assert.equal(reg.mensagemId, 'm1');
  assert.equal(reg.valorFinal, 1234.56);
  assert.equal(pagamentoAbertoDoCanal('ticket1'), undefined);
});

test('pagamento aprovado mostra o sucesso, registra a venda e mantém o canal', async t => {
  const c = cenario(t);
  await c.usar({ preco: '50', descricao: 'Sistema de combate' });
  statusMP = 'approved';
  assert.equal(await verificarPagamento('555'), 'pago');
  assert.equal(await verificarPagamento('555'), 'pago');
  assert.ok(json(c.edicoes[0]).includes('Pagamento identificado!'));
  assert.equal(c.enviadas.length, 1);
  assert.ok(json(c.enviadas[0]).includes('Pagamento confirmado!'));
  assert.deepEqual(c.enviadas[0].allowedMentions.users, [CLIENTE, DONO]);
  assert.equal(banco.vendas.length, 1);
  assert.equal(banco.vendas[0].valorFinal, 50);
  assert.deepEqual(c.cargos, [C.CARGO_CLIENTE_ID]);
  assert.equal(comprasRecentes(CLIENTE)[0].status, 'pago');
  assert.equal(c.apagado, false);
});

test('Pix expirado avisa na mensagem e nunca apaga o canal', async t => {
  const c = cenario(t);
  await c.usar({ preco: '50', descricao: 'X' });
  banco.pagamentos['555'].expiraEm = Date.now() - 1;
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(await verificarPagamento('555'), 'expirado');
  t.mock.timers.tick(60_000);
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.ok(json(c.edicoes[0]).includes('Pix expirado'));
  assert.equal(c.apagado, false);
});

test('cancelar: só cliente ou dono, sem fechar o canal, e não vale depois de pago', async t => {
  const c = cenario(t);
  await c.usar({ preco: '50', descricao: 'X' });
  await c.clicar('cancelar_pix_555', '333333333333333333');
  assert.equal(banco.pagamentos['555'].status, 'pendente');
  const r = await c.clicar('cancelar_pix_555', CLIENTE);
  assert.equal(banco.pagamentos['555'].status, 'cancelado');
  assert.ok(json(r.tela).includes('Cobrança cancelada'));
  assert.equal(c.apagado, false);

  await c.usar({ preco: '50', descricao: 'X' });
  statusMP = 'approved';
  await c.clicar('cancelar_pix_555', CLIENTE);
  assert.equal(banco.pagamentos['555'].status, 'pago');
});

test('/pix recusa valor inválido, falta de cliente, carrinho e quem não é dono; erro do MP vai em privado', async t => {
  const c = cenario(t);
  const recusados = [
    await c.usar({ preco: 'abc', descricao: 'X' }),
    await c.usar({ preco: '10', descricao: 'X' }, { canalId: 'outro' }),
    await c.usar({ preco: '10', descricao: 'X' }, { parentId: C.CATEGORIA_VENDAS_ID }),
    await c.usar({ preco: '10', descricao: 'X' }, { userId: CLIENTE }),
  ];
  for (const r of recusados) { assert.equal(r.privadas.length, 1); assert.equal(r.adiada, null); }
  falharMP = true;
  const r = await c.usar({ preco: '10', descricao: 'X' });
  assert.equal(r.apagada, true);
  assert.equal(r.privadas[0].flags, MessageFlags.Ephemeral);
  assert.deepEqual(banco.pagamentos, {});
});

test('ticket de encomenda abre na categoria própria, sem IA e marcando a equipe', async t => {
  const c = cenario(t);
  assert.equal(usaIa('encomendas'), false);
  await criarTicket(c.guild, { id: CLIENTE, username: 'cliente' }, 'encomendas');
  await criarTicket(c.guild, { id: CLIENTE, username: 'cliente' }, 'duvidas');
  assert.equal(c.criados[0].name, '🛠️・sistema-cliente');
  assert.equal(c.criados[1].name, '📩・suporte-0002');
  assert.deepEqual(validarLimites(c.enviadas[0]), []);
  assert.equal(c.criados[0].parent, '1588044260710551654');
  assert.equal(c.criados[1].parent, C.CATEGORIA_TICKETS_ID);
  assert.equal(banco.tickets.abertos.novo.motivo, 'duvidas');
  const tela = c.enviadas[0];
  assert.deepEqual(tela.allowedMentions.roles, C.CARGOS_STAFF_TICKET);
  assert.ok(json(tela).includes('Conte sobre o seu projeto'));
  assert.ok(!json(tela).includes('tk_equipe'));
});

test('ticket de encomenda nunca fecha por inatividade; os outros continuam fechando', async t => {
  const c = cenario(t);
  const velho = Date.now() - 100 * 3600_000;
  const { abertos } = banco.tickets;
  abertos.ticket1.abertoEm = velho;
  abertos.ticket2 = { canalId: 'ticket2', numero: '0002', userId: CLIENTE, motivo: 'outros', abertoEm: velho, avisoInatividade: null };
  const buscados = [];
  bot().channels.fetch = async id => { buscados.push(id); return null; };
  await varrerTicketsInativos();
  assert.deepEqual(buscados, ['ticket2']);
  assert.ok(abertos.ticket1);
  assert.equal(c.enviadas.length, 0);
});

test('IA lê os produtos do cadastro a cada resposta, com a descrição inteira', t => {
  cenario(t);
  const descricao = `${'a'.repeat(600)} FIM`;
  const produto = { id: 1, nome: 'Rádio', valor: 69.9, tipo: 'cargo', conteudo: '1', descricao, estoque: 2 };
  dados.produtos().push(produto);
  t.after(() => dados.produtos().pop());
  assert.match(promptSistema({ motivo: 'duvidas' }), /Rádio \| Preço: R\$ 69,90 \[2 em estoque\].* FIM/);
  produto.valor = 80;
  assert.match(promptSistema({ motivo: 'duvidas' }), /Preço: R\$ 80,00/);
});

test('encerrar encomenda: motivos próprios e anúncio público só quando vendida', async t => {
  const c = cenario(t);
  const daEncomenda = json(telaFechar({ motivo: 'encomendas' }));
  const dosOutros = json(telaFechar({ motivo: 'duvidas' }));
  assert.ok(daEncomenda.includes('Sistema vendido') && !daEncomenda.includes('Problema resolvido'));
  assert.ok(dosOutros.includes('Problema resolvido') && !dosOutros.includes('Sistema vendido'));

  t.mock.timers.enable({ apis: ['setTimeout'] });
  const publicos = [];
  const canais = bot().channels.cache;
  canais.set(C.LOG_ENTREGAS_ID, { send: async p => { publicos.push(p); } });
  bot().users = { fetch: async () => ({ id: CLIENTE, displayAvatarURL: () => 'https://x.y/a.png', send: async () => {} }) };
  banco.entregas = { count: 41 };
  banco.suporte = { fechados: [], ultimoRanking: 0 };
  const encerrar = async (motivo, descricoes) => {
    banco.tickets.abertos.ticket1 = { canalId: 'ticket1', numero: '0001', userId: CLIENTE, motivo: 'encomendas', abertoEm: Date.now() };
    for (const descricao of descricoes) {
      statusMP = 'pending';
      await c.usar({ preco: '50', descricao });
      statusMP = 'approved';
      await verificarPagamento('555');
    }
    await encerrarTicket(canais.get('ticket1'), DONO, motivo);
  };
  await encerrar('enc_desistiu', ['Sistema de combate']);
  assert.equal(publicos.length, 0);
  await encerrar('enc_vendido', ['Sistema de combate']);
  assert.equal(publicos.length, 1);
  assert.ok(json(publicos[0]).includes('**42**') && json(publicos[0]).includes('Sistema de combate'));
  await encerrar('enc_vendido', ['Entrada', 'Restante']);
  assert.ok(json(publicos[1]).includes('Sistema sob encomenda') && !json(publicos[1]).includes('Entrada'));
});
