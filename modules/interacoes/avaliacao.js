// modules/interacoes/avaliacao.js
// AVALIAÇÃO na DM do cliente e post no canal de avaliações.
const telas = require('../telas');
const { ehV2 } = require('../ui');
const { buscarProduto } = require('../dados/armazenamento');
const { registrarNota } = require('../dados/avaliacoes');
const { buscarCanal } = require('../nucleo/discord');
const { cupomDeAgradecimento } = require('../servicos/cupons');
const { AVALIACOES_ID } = require('../../shared/constants');

async function postarAvaliacao(guildId, usuario, produto, estrelas, comentario = null, numero = null) {
  try {
    const canal = await buscarCanal(AVALIACOES_ID);
    if (!canal || (guildId && canal.guildId !== guildId)) return;
    await canal.send(telas.avaliacaoPost(usuario, produto, estrelas, comentario, numero));
  } catch (e) { console.error('[Vendas/Avaliação] Erro:', e.message); }
}

/**
 * Avaliação na DM, numa mensagem só:
 *   e   (nota)               → mostra "Comentar" / "Enviar sem comentário"
 *   sim (Comentar)           → abre o formulário
 *   nao (sem comentário) e m (formulário enviado) → posta e mostra "Avaliação enviada"
 * DMs antigas (embed) seguem o mesmo caminho, trocando só os botões.
 */
async function handleAvaliacao(interaction) {
  const [, acao, est, prodId, guildId, numero] = interaction.customId.split('_');
  const estrelas = parseInt(est, 10);
  const produto  = buscarProduto(parseInt(prodId, 10));
  const novo     = ehV2(interaction.message);

  if (acao === 'e') {
    return interaction.update(novo
      ? telas.avaliacaoEscolha(produto, estrelas, prodId, guildId, numero)
      : { components: [telas.avaliacaoBotoesEscolha(estrelas, prodId, guildId, numero)] });
  }

  if (acao === 'sim') return interaction.showModal(telas.modalAvaliacao(estrelas, prodId, guildId, numero));

  // acao === 'nao' ou 'm'
  const comentario = acao === 'm' ? interaction.fields.getTextInputValue('valor') : null;
  registrarNota(parseInt(prodId, 10), interaction.user.id, estrelas, numero); // nota média do produto
  const presente   = novo ? cupomDeAgradecimento(interaction.user.id, numero) : null;
  await interaction.update(novo ? telas.avaliacaoEnviada(estrelas, comentario, presente) : telas.avaliacaoEnviadaClassica());
  await postarAvaliacao(guildId, interaction.user, produto, estrelas, comentario, numero);
}

module.exports = { handleAvaliacao };
