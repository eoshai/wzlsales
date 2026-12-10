// modules/comandos/estoque.js
// /estoque ver | definir e /chaves adicionar | remover
const { AttachmentBuilder } = require('discord.js');
const http = require('../nucleo/http');
const { EFEMERO } = require('../ui');
const { gravar, produtos, buscarProduto } = require('../dados/armazenamento');
const { vendas } = require('../dados/historico');
const { responder } = require('../nucleo/discord');
const { logAdmin } = require('../nucleo/logs');
const { estoqueLimitado, reservasDoProduto } = require('../servicos/estoque');
const { subcomando, grupo } = require('./base');

const ver = subcomando(s => s
  .setName('ver')
  .setDescription('Mostra o estoque de um produto (para chaves, manda a lista em .txt)')
  .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true)),
async interaction => {
  const produto = buscarProduto(interaction.options.getInteger('id'));
  if (!produto) return responder(interaction, 'Produto não encontrado.');

  const reservas = reservasDoProduto(produto.id);
  const extra    = reservas && estoqueLimitado(produto) ? ` (${reservas} reservada(s) em Pix abertos ou entregas pendentes)` : '';
  if (produto.tipo !== 'chave') {
    return responder(interaction, `**${produto.nome}**: estoque ${estoqueLimitado(produto) ? `**${produto.estoque}**${extra}` : '**ilimitado**'}.`);
  }
  const chaves = produto.chaves ?? [];
  return interaction.reply({
    content: `**${produto.nome}**: **${chaves.length}** chave(s) em estoque${extra}.` + (chaves.length ? ' A lista está no arquivo abaixo.' : ''),
    files: chaves.length ? [new AttachmentBuilder(Buffer.from(chaves.join('\n'), 'utf8'), { name: `chaves_produto_${produto.id}.txt` })] : [],
    flags: EFEMERO,
  });
});

const definir = subcomando(s => s
  .setName('definir')
  .setDescription('Muda o estoque de um produto ou deixa ilimitado')
  .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
  .addIntegerOption(o => o.setName('quantidade').setDescription('Novo estoque (não vale para chaves: use /chaves adicionar)').setMinValue(0))
  .addBooleanOption(o => o.setName('ilimitado').setDescription('True tira o limite de estoque')),
async interaction => {
  const produto    = buscarProduto(interaction.options.getInteger('id'));
  const quantidade = interaction.options.getInteger('quantidade');
  const ilimitado  = interaction.options.getBoolean('ilimitado');
  if (!produto) return responder(interaction, 'Produto não encontrado.');
  if (quantidade === null && !ilimitado) return responder(interaction, 'Informe a **quantidade** ou use **ilimitado:True**. Para só ver o estoque, use `/estoque ver`.');

  if (produto.tipo === 'chave') return responder(interaction, 'O estoque de um produto de chaves é a quantidade de chaves: use `/chaves adicionar` e `/chaves remover`.');
  const antes = estoqueLimitado(produto) ? produto.estoque : 'ilimitado';
  produto.estoque = ilimitado ? null : quantidade;
  gravar('produtos', produtos());
  const depois = estoqueLimitado(produto) ? produto.estoque : 'ilimitado';
  logAdmin(interaction, 'Estoque alterado', { Produto: `${produto.nome} (ID ${produto.id})`, Estoque: `${antes} → ${depois}` });
  await responder(interaction, `Estoque de **${produto.nome}**: ${antes} → **${depois}**.`);
});

const adicionarChaves = subcomando(s => s
  .setName('adicionar')
  .setDescription('Adiciona chaves/licenças a um produto do tipo Chave')
  .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
  .addStringOption(o => o.setName('chaves').setDescription('Chaves separadas por vírgula ou ponto e vírgula'))
  .addAttachmentOption(o => o.setName('arquivo').setDescription('Arquivo .txt com uma chave por linha')),
async interaction => {
  const produto = buscarProduto(interaction.options.getInteger('id'));
  const texto   = interaction.options.getString('chaves');
  const arquivo = interaction.options.getAttachment('arquivo');
  if (!produto) return responder(interaction, 'Produto não encontrado.');
  if (produto.tipo !== 'chave') return responder(interaction, `O produto **${produto.nome}** não é do tipo Chave.`);
  if (!texto && !arquivo) return responder(interaction, 'Informe as chaves na opção **chaves** ou anexe um **arquivo** .txt.');
  if (arquivo && arquivo.size > 1_000_000) return responder(interaction, 'O arquivo passa de 1 MB.');
  await interaction.deferReply({ flags: EFEMERO });

  let bruto = texto ?? '';
  if (arquivo) {
    try {
      bruto += '\n' + await http.baixarTexto(arquivo.url);
    } catch (e) { return interaction.editReply(`Não consegui ler o arquivo: ${e.message}`); }
  }
  const lidas = bruto.split(/[\r\n,;]+/).map(c => c.trim()).filter(Boolean);
  // Ignora repetidas: já em estoque, já vendidas ou duplicadas na própria lista
  const usadas = new Set([...(produto.chaves ?? []), ...vendas().map(v => v.chave).filter(Boolean)]);
  const novas  = [];
  for (const c of lidas) if (!usadas.has(c)) { usadas.add(c); novas.push(c); }
  if (!novas.length) return interaction.editReply(`Nenhuma chave nova: ${lidas.length ? 'todas já estavam em estoque ou foram vendidas' : 'não encontrei chaves no texto'}.`);

  produto.chaves = [...(produto.chaves ?? []), ...novas];
  gravar('produtos', produtos());
  logAdmin(interaction, 'Chaves adicionadas', { Produto: `${produto.nome} (ID ${produto.id})`, Adicionadas: novas.length, Estoque: produto.chaves.length });
  const ignoradas = lidas.length - novas.length;
  await interaction.editReply(`**${novas.length}** chave(s) adicionada(s) a **${produto.nome}**. Estoque: **${produto.chaves.length}**.` +
    (ignoradas ? `\n${ignoradas} repetida(s) ignorada(s).` : ''));
});

const removerChaves = subcomando(s => s
  .setName('remover')
  .setDescription('Remove chaves do estoque de um produto')
  .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
  .addStringOption(o => o.setName('chave').setDescription('Chave a remover'))
  .addBooleanOption(o => o.setName('todas').setDescription('True remove todas as chaves do estoque')),
async interaction => {
  const produto = buscarProduto(interaction.options.getInteger('id'));
  const chave   = interaction.options.getString('chave')?.trim();
  const todas   = interaction.options.getBoolean('todas');
  if (!produto) return responder(interaction, 'Produto não encontrado.');
  if (produto.tipo !== 'chave') return responder(interaction, `O produto **${produto.nome}** não é do tipo Chave.`);
  const lista = produto.chaves ?? [];

  let removidas;
  if (todas) {
    removidas = lista.length;
    produto.chaves = [];
  } else if (chave) {
    const idx = lista.indexOf(chave);
    if (idx === -1) return responder(interaction, 'Essa chave não está no estoque.');
    lista.splice(idx, 1);
    removidas = 1;
  } else {
    return responder(interaction, 'Informe a **chave** a remover ou use **todas:True**.');
  }
  gravar('produtos', produtos());
  logAdmin(interaction, 'Chaves removidas', { Produto: `${produto.nome} (ID ${produto.id})`, Removidas: removidas, Estoque: produto.chaves.length });
  await responder(interaction, `**${removidas}** chave(s) removida(s). Estoque de **${produto.nome}**: **${produto.chaves.length}**.`);
});

const estoque = grupo('estoque', 'Estoque dos produtos (Admin)', [ver, definir]);
const chaves  = grupo('chaves', 'Chaves/licenças dos produtos do tipo Chave (Admin)', [adicionarChaves, removerChaves]);

module.exports = { estoque, chaves };
