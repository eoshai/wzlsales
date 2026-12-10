// modules/interacoes/compra.js
// FLUXO DE COMPRA: abrir o carrinho, escolher o produto, código de comissão e cupom.
const { ChannelType, OverwriteType } = require('discord.js');
const telas = require('../telas');
const TX = require('../../shared/textos');
const { EFEMERO } = require('../ui');
const { buscarProduto, proximoCarrinho } = require('../dados/armazenamento');
const { bot } = require('../nucleo/bot');
const { avisar, editarAviso, buscarCanal } = require('../nucleo/discord');
const { logStaff } = require('../nucleo/logs');
const { produtoDisponivel, estoqueLivre } = require('../servicos/estoque');
const { validarCupom } = require('../servicos/cupons');
const { validarCodigoComissao } = require('../servicos/comissoes');
const { impedimentoDeCompra } = require('../servicos/bloqueios');
const { estadoDe, novoEstado, telaMenuPara, telaProdutoPara } = require('../carrinho/estado');
const { iniciarAtividade } = require('../carrinho/inatividade');
const { Cores, CATEGORIA_VENDAS_ID } = require('../../shared/constants');

async function abrirCanalVenda(interaction) {
  await interaction.deferReply({ flags: EFEMERO });
  const { guild, member, user } = interaction;

  const impedimento = impedimentoDeCompra(user.id);
  if (impedimento) return editarAviso(interaction, impedimento);

  const categoria = await buscarCanal(CATEGORIA_VENDAS_ID);
  if (!categoria || categoria.type !== ChannelType.GuildCategory) {
    logStaff(Cores.erro, '🛑 Carrinho não abriu: categoria não encontrada',
      { Cliente: `<@${user.id}>` }, `Confira \`CATEGORIA_VENDAS_ID\` (${CATEGORIA_VENDAS_ID}) no constants.js.`);
    return editarAviso(interaction, TX.avisos.carrinhoIndisponivel);
  }

  const existente = categoria.children.cache.find(c => c.topic?.endsWith(`• ${user.id}`));
  if (existente) return editarAviso(interaction, TX.avisos.jaAberto(existente));

  const num   = String(proximoCarrinho()).padStart(3, '0');
  const canal = await guild.channels.create({
    name:   TX.carrinho.nomeCanal(user.username).slice(0, 100),
    type:   ChannelType.GuildText,
    parent: categoria.id,
    topic:  TX.carrinho.topico(user.username, user.id),
    permissionOverwrites: [
      // O tipo vai explícito: com o cache de membros enxuto, o discord.js não
      // consegue deduzir sozinho se o ID é de membro ou de cargo.
      { id: guild.roles.everyone.id, type: OverwriteType.Role, deny: ['ViewChannel'] },
      { id: user.id,       type: OverwriteType.Member, allow: ['ViewChannel', 'ReadMessageHistory'], deny: ['SendMessages'] },
      { id: bot().user.id, type: OverwriteType.Member, allow: ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'ManageChannels'] },
    ],
  });

  await canal.send(telaMenuPara(member, true));
  iniciarAtividade(canal.id);
  await interaction.editReply(telas.carrinhoCriado(canal));
  logStaff(Cores.padrao, '🛒 Carrinho aberto', { Cliente: `<@${user.id}>`, Carrinho: `${canal}`, Número: `#${num}` });
}

async function handleSelecionarProduto(interaction) {
  const produto = buscarProduto(parseInt(interaction.values[0].replace('produto_', ''), 10));
  if (!produto || !produtoDisponivel(produto)) return avisar(interaction, TX.avisos.produtoIndisponivel);
  if (estoqueLivre(produto) === 0) return avisar(interaction, TX.avisos.produtoEsgotado);

  const estado = novoEstado(interaction.channelId, { produtoId: produto.id });
  await interaction.update(telaProdutoPara(produto, estado, interaction.member));
}

async function handleModalCodigo(interaction) {
  const codigo  = interaction.fields.getTextInputValue('valor').toUpperCase().trim();
  const estado  = estadoDe(interaction.channelId);
  const produto = buscarProduto(estado.produtoId);
  if (!produto) return avisar(interaction, TX.avisos.produtoPerdido);

  const res = validarCodigoComissao(codigo);
  if (res.motivo) return avisar(interaction, res.motivo);
  if (res.staffId === interaction.user.id) return avisar(interaction, TX.avisos.codigoProprio);

  Object.assign(estado, { codigoComissao: codigo, staffId: res.staffId, descontoComissao: res.desconto });
  await interaction.update(telaProdutoPara(produto, estado, interaction.member, TX.comissao.aplicado(codigo, res.desconto)));
}

async function handleModalCupom(interaction) {
  const codigo  = interaction.fields.getTextInputValue('valor').toUpperCase().trim();
  const estado  = estadoDe(interaction.channelId);
  const produto = buscarProduto(estado.produtoId);
  if (!produto) return avisar(interaction, TX.avisos.produtoPerdido);

  const res = validarCupom(codigo, interaction.user.id, produto);
  if (res.motivo) return avisar(interaction, res.motivo);

  Object.assign(estado, { cupomCodigo: codigo, descontoCupom: res.desconto });
  await interaction.update(telaProdutoPara(produto, estado, interaction.member, TX.cupom.aplicado(codigo, res.desconto)));
}

module.exports = { abrirCanalVenda, handleSelecionarProduto, handleModalCodigo, handleModalCupom };
