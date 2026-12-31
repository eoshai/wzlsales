// modules/interacoes/rotas.js
// ROTEAMENTO das interações (botões, menus e formulários) para cada handler.
const TX = require('../../shared/textos');
const telas = require('../telas');
const { ID } = require('../ids');
const { ehV2 } = require('../ui');
const { avisar, idNumerico } = require('../nucleo/discord');
const { logStaff } = require('../nucleo/logs');
const { produtoDoPasso, telaMenuPara } = require('../carrinho/estado');
const { marcarAtividade } = require('../carrinho/inatividade');
const { abrirCanalVenda, handleSelecionarProduto, handleModalCodigo, handleModalCupom } = require('./compra');
const { handlePagar, handleVerificar, handleCopiar, handleReentregar, handleCancelar, handleCancelarPix } = require('./pagamento');
const { handleAvaliacao } = require('./avaliacao');
const { handleModalProduto } = require('./cadastroProduto');
const tickets = require('./tickets');
const { handleBotaoVerificar, handleModalVerificacao, handleRevisao } = require('./youtube');
const { handleDesbanir } = require('../servicos/honeypot');
const { configurarAntilink } = require('./antilink');
const { Cores, CATEGORIA_VENDAS_ID } = require('../../shared/constants');

/**
 * Passos do carrinho só funcionam em carrinhos no formato novo: uma mensagem
 * antiga (embed) não pode virar cartão. Carrinhos abertos antes da
 * atualização só conseguem cancelar (e os Pix já gerados seguem normais).
 */
const soCarrinhoNovo = handler => interaction =>
  ehV2(interaction.message) ? handler(interaction) : avisar(interaction, TX.avisos.versaoAntiga);

const ROTAS = [
  [i => i.isButton() && i.customId === ID.ABRIR,                 abrirCanalVenda],
  [i => i.isButton() && i.customId === ID.CANCELAR,              handleCancelar],
  [i => i.isStringSelectMenu() && i.customId === ID.SELECIONAR,  soCarrinhoNovo(handleSelecionarProduto)],
  [i => i.isButton() && i.customId.startsWith(ID.PAGINA_MENU),   soCarrinhoNovo(i =>
    i.update(telaMenuPara(i.member, false, parseInt(i.customId.slice(ID.PAGINA_MENU.length), 10) || 0)))],
  [i => i.isButton() && i.customId.startsWith(ID.INSERIR_CODIGO), soCarrinhoNovo(i => {
    produtoDoPasso(i, idNumerico(i, ID.INSERIR_CODIGO));
    return i.showModal(telas.modalCodigo());
  })],
  [i => i.isButton() && i.customId.startsWith(ID.PULAR_CODIGO),  i => avisar(i, TX.avisos.versaoAntiga)], // só existe em carrinhos antigos
  [i => i.isModalSubmit() && i.customId === ID.MODAL_CODIGO,     soCarrinhoNovo(handleModalCodigo)],
  [i => i.isButton() && i.customId === ID.CUPOM,                 soCarrinhoNovo(i => i.showModal(telas.modalCupom()))],
  [i => i.isModalSubmit() && i.customId === ID.MODAL_CUPOM,      soCarrinhoNovo(handleModalCupom)],
  [i => i.isButton() && i.customId.startsWith(ID.PAGAR),         soCarrinhoNovo(i => handlePagar(i, idNumerico(i, ID.PAGAR)))],
  [i => i.isButton() && i.customId.startsWith(ID.VERIFICAR),     handleVerificar],
  [i => i.isButton() && i.customId.startsWith(ID.COPIAR),        handleCopiar],
  [i => i.isButton() && i.customId.startsWith(ID.CANCELAR_PIX),  handleCancelarPix],
  [i => i.isButton() && i.customId.startsWith(ID.REENTREGAR),    handleReentregar],
  [i => i.isButton() && i.customId.startsWith(ID.AVALIACAO),     handleAvaliacao],
  [i => i.isModalSubmit() && i.customId.startsWith(ID.AVALIACAO), handleAvaliacao],
  [i => i.isModalSubmit() && i.customId.startsWith(ID.MODAL_PRODUTO), handleModalProduto],
  // Tickets
  [i => i.isStringSelectMenu() && i.customId === ID.TICKET_ABRIR,  tickets.handleAbrirTicket],
  [i => i.isButton() && i.customId === ID.TICKET_ASSUMIR,          tickets.handleAssumir],
  [i => i.isButton() && i.customId === ID.TICKET_CONFIG,           tickets.handleConfig],
  [i => i.isButton() && i.customId === ID.TICKET_EQUIPE,           tickets.handleEquipe],
  [i => i.isUserSelectMenu() && i.customId === ID.TICKET_ADICIONAR, i => tickets.handleMembro(i, true)],
  [i => i.isUserSelectMenu() && i.customId === ID.TICKET_REMOVER,  i => tickets.handleMembro(i, false)],
  [i => i.isButton() && i.customId === ID.TICKET_FECHAR,           tickets.handleFechar],
  [i => i.isStringSelectMenu() && i.customId === ID.TICKET_MOTIVO, tickets.handleMotivoFechar],
  [i => i.isButton() && i.customId.startsWith(ID.TICKET_AVALIAR),  tickets.handleAvaliarTicket],
  [i => i.isModalSubmit() && i.customId.startsWith(ID.TICKET_AVALIAR), tickets.handleAvaliarTicket],
  // Verificação de inscrito no YouTube
  [i => i.isButton() && i.customId === ID.YT_VERIFICAR,            handleBotaoVerificar],
  [i => i.isModalSubmit() && i.customId === ID.YT_MODAL,           handleModalVerificacao],
  [i => i.isButton() && i.customId.startsWith(ID.YT_REVISAO),      handleRevisao],
  [i => i.isModalSubmit() && i.customId.startsWith(ID.YT_REVISAO), handleRevisao],
  // Honeypot
  [i => i.isButton() && i.customId.startsWith(ID.HONEYPOT_DESBANIR), handleDesbanir],
  // Anti-links
  [i => i.isButton() && [ID.ANTILINK_ATIVAR, ID.ANTILINK_DESATIVAR, ID.ANTILINK_LIMPAR].includes(i.customId), configurarAntilink],
  [i => i.isChannelSelectMenu() && i.customId === ID.ANTILINK_CANAIS, configurarAntilink],
  [i => i.isMentionableSelectMenu() && i.customId === ID.ANTILINK_MEMBROS, configurarAntilink],
];

// O Discord só aceita a primeira resposta até 3 s depois do clique; passou
// disso, devolve "Unknown interaction" e não há mais como responder.
const INTERACAO_VENCIDA = 10062;

async function rotearInteracao(interaction) {
  const chegouEm = Date.now();
  if (!interaction.isMessageComponent() && !interaction.isModalSubmit()) return;
  const rota = ROTAS.find(([combina]) => combina(interaction));
  if (!rota) return;
  if (interaction.channel?.parentId === CATEGORIA_VENDAS_ID) marcarAtividade(interaction.channel);
  try {
    await rota[1](interaction);
  } catch (e) {
    if (e?.code === INTERACAO_VENCIDA) {
      // Lentidão da rede ou da hospedagem, não erro do botão: basta clicar de novo
      console.warn(`[Vendas/Interação] "${interaction.customId}" venceu: o clique chegou ao bot após ` +
        `${chegouEm - interaction.createdTimestamp} ms e a resposta falhou ${Date.now() - chegouEm} ms depois.`);
      return;
    }
    console.error(`[Vendas/Interação] Erro em "${interaction.customId}":`, e);
    logStaff(Cores.erro, '🛑 Erro inesperado numa interação',
      { Usuário: `<@${interaction.user?.id}>`, Botão: `${interaction.customId}`, Canal: interaction.channelId && `<#${interaction.channelId}>` },
      `\`\`\`${String(e?.message ?? e).slice(0, 900)}\`\`\``);
    await avisar(interaction, TX.avisos.erroInesperado).catch(() => {});
  }
}

module.exports = { rotearInteracao };
