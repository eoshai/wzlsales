// modules/interacoes/cadastroProduto.js
// Arquivo/cargo do /produto adicionar por formulário.
// Quando o admin não preenche `arquivo:` ou `cargo:`, o bot abre um formulário
// para enviar o arquivo ou escolher o cargo. Assim o bot não precisa ler as
// mensagens do servidor (intents GuildMessages e MessageContent desligadas).
const {
  ModalBuilder, LabelBuilder, FileUploadBuilder, RoleSelectMenuBuilder, TextDisplayBuilder,
} = require('discord.js');
const { ID } = require('../ids');
const { EFEMERO } = require('../ui');
const { gravar, produtos, buscarProduto } = require('../dados/armazenamento');
const { vincularArquivo } = require('../dados/arquivos');
const { ehDono, idNumerico, responder, buscarCargo } = require('../nucleo/discord');

const textoProdutoCriado = produto => `Produto **${produto.nome}** criado (ID: \`${produto.id}\`)!`;
const textoEditarDepois  = produto => `Use \`/produto editar id:${produto.id}\` para configurar depois. Até lá ele não aparece na loja.`;
const avisoCargoAcima    = '\n⚠️ Meu cargo está abaixo deste cargo: não vou conseguir entregá-lo até você subir meu cargo.';

function modalConteudoProduto(produto) {
  const anexo = produto.tipo === 'anexo';
  const campo = anexo
    ? new LabelBuilder().setLabel('Arquivo do produto')
      .setDescription('Enviado na DM de quem comprar.')
      .setFileUploadComponent(new FileUploadBuilder().setCustomId('arquivo').setMinValues(1).setMaxValues(1).setRequired(true))
    : new LabelBuilder().setLabel('Cargo do produto')
      .setDescription('Dado a quem comprar.')
      .setRoleSelectMenuComponent(new RoleSelectMenuBuilder().setCustomId('cargo').setMinValues(1).setMaxValues(1));
  return new ModalBuilder()
    .setCustomId(ID.MODAL_PRODUTO + produto.id)
    .setTitle(produto.nome.slice(0, 45))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `${textoProdutoCriado(produto)}\n-# Se fechar sem enviar: ${textoEditarDepois(produto)}`))
    .addLabelComponents(campo);
}

async function handleModalProduto(interaction) {
  if (!ehDono(interaction.user.id)) return responder(interaction, 'Apenas o dono pode usar este comando.');
  const produto = buscarProduto(idNumerico(interaction, ID.MODAL_PRODUTO));
  if (!produto) return responder(interaction, 'Produto não encontrado.');
  const criado = textoProdutoCriado(produto);

  if (produto.tipo === 'anexo') {
    const anexo = interaction.fields.getUploadedFiles('arquivo', true).first();
    await interaction.deferReply({ flags: EFEMERO });
    try {
      await vincularArquivo(produto, anexo.url, anexo.name);
      gravar('produtos', produtos());
      return interaction.editReply(`${criado}\nArquivo **${anexo.name}** salvo e vinculado.`);
    } catch (e) {
      console.error('[addproduto] Erro ao salvar arquivo:', e.message);
      return interaction.editReply(`Erro ao salvar o arquivo. ${textoEditarDepois(produto)}`);
    }
  }

  const escolhido = interaction.fields.getSelectedRoles('cargo', true).first();
  const cargo = await buscarCargo(interaction.guild, escolhido.id);
  if (!cargo) return responder(interaction, `Cargo não encontrado. ${textoEditarDepois(produto)}`);
  Object.assign(produto, { conteudo: cargo.id, pendente: false });
  gravar('produtos', produtos());
  await responder(interaction, `${criado}\nCargo **${cargo.name}** vinculado.${cargo.editable ? '' : avisoCargoAcima}`);
}

module.exports = { textoProdutoCriado, avisoCargoAcima, modalConteudoProduto, handleModalProduto };
