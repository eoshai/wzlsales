// modules/carrinho/inatividade.js
// INATIVIDADE DO CARRINHO
// Carrinho sem cliques por TEMPO_INATIVIDADE_CARRINHO_MIN é fechado; o cliente
// é avisado AVISO_INATIVIDADE_MIN antes. Carrinhos com Pix aguardando, pago ou
// com entrega que falhou nunca fecham por aqui (eles têm o próprio fluxo).
// A contagem fica na memória: após um reinício, recomeça do zero.
const { ChannelType } = require('discord.js');
const telas = require('../telas');
const { buscarCanal } = require('../nucleo/discord');
const { logStaff } = require('../nucleo/logs');
const { minutos } = require('../nucleo/tempo');
const { pagamentoAbertoDoCanal } = require('../servicos/pagamentos');
const {
  Cores, CATEGORIA_VENDAS_ID, TEMPO_INATIVIDADE_CARRINHO_MIN, AVISO_INATIVIDADE_MIN,
} = require('../../shared/constants');

const atividade = new Map(); // canalId → { ultima, avisoId }

/** Carrinho recém-aberto: a contagem começa agora. */
const iniciarAtividade = canalId => atividade.set(canalId, { ultima: Date.now() });

/** Canal apagado: esquece a contagem. */
const esquecerAtividade = canalId => atividade.delete(canalId);

/** Clique no carrinho: zera a contagem e apaga o aviso de inatividade, se houver. */
function marcarAtividade(canal) {
  const anterior = atividade.get(canal.id);
  atividade.set(canal.id, { ultima: Date.now() });
  if (anterior?.avisoId) canal.messages.delete(anterior.avisoId).catch(() => {});
}

async function varrerCarrinhos() {
  const categoria = await buscarCanal(CATEGORIA_VENDAS_ID);
  if (!categoria || categoria.type !== ChannelType.GuildCategory) return;
  const agora = Date.now();

  for (const canal of categoria.children.cache.values()) {
    const userId = canal.topic?.match(/• (\d+)$/)?.[1];
    if (!userId || pagamentoAbertoDoCanal(canal.id)) continue;

    const a = atividade.get(canal.id);
    if (!a) { atividade.set(canal.id, { ultima: agora }); continue; }
    const parado = minutos(agora - a.ultima);

    if (parado >= TEMPO_INATIVIDADE_CARRINHO_MIN) {
      atividade.delete(canal.id);
      const apagou = await canal.delete('Carrinho inativo').then(() => true, () => false);
      if (apagou) logStaff(Cores.aviso, '⌛ Carrinho fechado por inatividade',
        { Cliente: `<@${userId}>`, Carrinho: `#${canal.name}`, Parado: `${TEMPO_INATIVIDADE_CARRINHO_MIN} min` });
    } else if (!a.avisoId && parado >= TEMPO_INATIVIDADE_CARRINHO_MIN - AVISO_INATIVIDADE_MIN) {
      const msg = await canal.send(telas.avisoInatividade(userId, AVISO_INATIVIDADE_MIN)).catch(() => null);
      a.avisoId = msg?.id ?? 'falhou'; // não tenta avisar de novo
    }
  }
}

module.exports = { iniciarAtividade, esquecerAtividade, marcarAtividade, varrerCarrinhos };
