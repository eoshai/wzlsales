// modules/comandos/cupons.js
// /cupom criar | editar | deletar | listar
const { EFEMERO, lerReais, embed } = require('../ui');
const { gravar, cupons, buscarProduto } = require('../dados/armazenamento');
const { responder } = require('../nucleo/discord');
const { logAdmin } = require('../nucleo/logs');
const { lerValidade } = require('../nucleo/tempo');
const { resumoCupom } = require('../servicos/cupons');
const { subcomando, grupo, VALOR_INVALIDO } = require('./base');
const { Cores } = require('../../shared/constants');

const VALIDADE_INVALIDA = 'Validade inválida. Use uma data como **31/12/2026** ou **31/12/2026 18:00** (horário de Brasília), ou um prazo como **7d**, **12h** ou **30min**.';

/**
 * Lê as regras opcionais de /cupom criar e /cupom editar. Só entra em `mudancas` o
 * que foi preenchido. Na edição, "-" e 0 tiram a regra.
 */
function lerRegrasCupom(interaction, { edicao = false } = {}) {
  const op = interaction.options;
  const mudancas = {};

  const validade = op.getString('validade')?.trim();
  if (validade && edicao && validade === '-') mudancas.expiraEm = null;
  else if (validade) {
    const ms = lerValidade(validade);
    if (!ms) return { erro: VALIDADE_INVALIDA };
    if (ms <= Date.now()) return { erro: 'Essa validade já passou. Escolha uma data no futuro.' };
    mudancas.expiraEm = ms;
  }

  const usos = op.getInteger('usos');
  if (usos !== null) mudancas.limiteUsos = usos || null;

  const porPessoa = op.getInteger('por_pessoa');
  if (porPessoa !== null) mudancas.porPessoa = porPessoa;

  const minimo = op.getString('valor_minimo')?.trim();
  if (minimo && edicao && minimo === '-') mudancas.valorMinimo = null;
  else if (minimo) {
    const valor = lerReais(minimo);
    if (!valor) return { erro: VALOR_INVALIDO };
    mudancas.valorMinimo = valor;
  }

  const produtoId = op.getInteger('produto');
  if (produtoId) {
    if (!buscarProduto(produtoId)) return { erro: `Produto \`${produtoId}\` não encontrado. Veja os IDs em \`/produto listar\`.` };
    mudancas.produtoId = produtoId;
  } else if (produtoId === 0) mudancas.produtoId = null;

  return { mudancas };
}

const criar = subcomando(s => s
  .setName('criar')
  .setDescription('Cria um cupom de desconto')
  .addStringOption(o => o.setName('codigo').setDescription('Código do cupom (ex: PROMO10)').setRequired(true).setMaxLength(20))
  .addIntegerOption(o => o.setName('desconto').setDescription('Desconto em % (100 = produto grátis)').setRequired(true).setMinValue(1).setMaxValue(100))
  .addStringOption(o => o.setName('validade').setDescription('Até quando vale: 31/12/2026, 31/12/2026 18:00, 7d, 12h ou 30min').setMaxLength(30))
  .addIntegerOption(o => o.setName('usos').setDescription('Limite total de usos (vazio = sem limite)').setMinValue(1))
  .addIntegerOption(o => o.setName('por_pessoa').setDescription('Quantas vezes cada cliente pode usar (padrão 1)').setMinValue(1).setMaxValue(1000))
  .addStringOption(o => o.setName('valor_minimo').setDescription('Valor mínimo do produto em R$ (ex.: 20,00)').setMaxLength(20))
  .addIntegerOption(o => o.setName('produto').setDescription('ID do único produto em que o cupom vale (vazio = todos)').setMinValue(1)),
async interaction => {
  const cod   = interaction.options.getString('codigo').toUpperCase().trim();
  const todos = cupons();
  if (todos[cod]) return responder(interaction, `O cupom **${cod}** já existe. Use \`/cupom editar\` para mudá-lo.`);

  const regras = lerRegrasCupom(interaction);
  if (regras.erro) return responder(interaction, regras.erro);
  todos[cod] = {
    desconto: interaction.options.getInteger('desconto'),
    usados: [], criadoEm: Date.now(), ativo: true,
    expiraEm: null, limiteUsos: null, porPessoa: 1, valorMinimo: null, produtoId: null,
    ...regras.mudancas,
  };
  gravar('cupons', todos);
  const resumo = resumoCupom(cod, todos[cod]);
  logAdmin(interaction, 'Cupom criado', { Cupom: resumo });
  await responder(interaction, `Cupom criado!\n${resumo}`);
});

const editar = subcomando(s => s
  .setName('editar')
  .setDescription('Edita as regras de um cupom')
  .addStringOption(o => o.setName('codigo').setDescription('Código do cupom').setRequired(true))
  .addIntegerOption(o => o.setName('desconto').setDescription('Novo desconto em %').setMinValue(1).setMaxValue(100))
  .addStringOption(o => o.setName('validade').setDescription('31/12/2026, 31/12/2026 18:00, 7d, 12h, 30min ("-" = não expira)').setMaxLength(30))
  .addIntegerOption(o => o.setName('usos').setDescription('Limite total de usos (0 = sem limite)').setMinValue(0))
  .addIntegerOption(o => o.setName('por_pessoa').setDescription('Quantas vezes cada cliente pode usar').setMinValue(1).setMaxValue(1000))
  .addStringOption(o => o.setName('valor_minimo').setDescription('Valor mínimo do produto em R$ ("-" = sem mínimo)').setMaxLength(20))
  .addIntegerOption(o => o.setName('produto').setDescription('ID do único produto em que vale (0 = todos)').setMinValue(0))
  .addBooleanOption(o => o.setName('ativo').setDescription('False pausa o cupom; true reativa')),
async interaction => {
  const cod   = interaction.options.getString('codigo').toUpperCase().trim();
  const todos = cupons();
  const atual = todos[cod];
  if (!atual) return responder(interaction, `Cupom **${cod}** não encontrado.`);

  const regras = lerRegrasCupom(interaction, { edicao: true });
  if (regras.erro) return responder(interaction, regras.erro);
  const desconto = interaction.options.getInteger('desconto');
  const ativo    = interaction.options.getBoolean('ativo');
  if (desconto !== null) regras.mudancas.desconto = desconto;
  if (ativo !== null)    regras.mudancas.ativo = ativo;
  if (!Object.keys(regras.mudancas).length) return responder(interaction, 'Nada para mudar: preencha pelo menos uma opção.');

  Object.assign(atual, regras.mudancas);
  gravar('cupons', todos);
  const resumo = resumoCupom(cod, atual);
  logAdmin(interaction, 'Cupom editado', { Cupom: resumo, Mudou: Object.keys(regras.mudancas).join(', ') });
  await responder(interaction, `Cupom atualizado!\n${resumo}`);
});

const deletar = subcomando(s => s
  .setName('deletar')
  .setDescription('Remove um cupom existente')
  .addStringOption(o => o.setName('codigo').setDescription('Código do cupom').setRequired(true)),
async interaction => {
  const cod   = interaction.options.getString('codigo').toUpperCase().trim();
  const todos = cupons();
  if (!todos[cod]) return responder(interaction, `Cupom **${cod}** não encontrado.`);
  const removido = todos[cod];
  delete todos[cod];
  gravar('cupons', todos);
  logAdmin(interaction, 'Cupom removido', { Cupom: cod, Desconto: `${removido.desconto}%`, Usos: removido.usados.length });
  await responder(interaction, `Cupom **${cod}** removido.`);
});

const listar = subcomando(s => s
  .setName('listar')
  .setDescription('Lista todos os cupons'),
async interaction => {
  const todos    = Object.entries(cupons());
  const lista    = todos.filter(([, c]) => !c.userId);
  const pessoais = todos.length - lista.length;
  if (!lista.length && !pessoais) return responder(interaction, 'Nenhum cupom cadastrado.');
  const linhas = lista.map(([cod, c]) => resumoCupom(cod, c));
  if (pessoais) linhas.push(`-# + ${pessoais} cupom(ns) pessoal(is) de agradecimento por avaliação.`);
  // Uma descrição de embed aceita até 4096 caracteres
  let texto = '';
  for (const [i, l] of linhas.entries()) {
    if (texto.length + l.length > 3900) { texto += `\n… e mais ${linhas.length - i} cupom(ns).`; break; }
    texto += (texto ? '\n' : '') + l;
  }
  await interaction.reply({
    embeds: [embed(Cores.sucesso, 'Cupons', texto)
      .setFooter({ text: '✅ ativo  ⏸️ pausado  ⌛ expirado  🚫 esgotado' })],
    flags: EFEMERO,
  });
});

const cupom = grupo('cupom', 'Gerencia os cupons de desconto (Admin)', [criar, editar, deletar, listar]);

module.exports = { cupom };
