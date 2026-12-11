// modules/servicos/atualizacoes.js
// NOVA VERSÃO DE UM PRODUTO (/produto atualizar): manda o arquivo novo na DM
// de todos que compraram (vendas não reembolsadas, inclusive resgates grátis).
// Envia um por vez, pela mesma fila das entregas (um arquivo na RAM por vez),
// com uma pausa entre as DMs para não esbarrar no limite do Discord.
const telas = require('../telas');
const { vendas } = require('../dados/historico');
const { montarAttachment } = require('../dados/arquivos');
const { bot } = require('../nucleo/bot');
const { logStaff } = require('../nucleo/logs');
const { filaArquivos } = require('../nucleo/fila');
const { esperar } = require('../nucleo/tempo');
const { Cores } = require('../../shared/constants');

const PAUSA_ENTRE_DMS_SEG = 1.5;
const enviando = new Set(); // produtos com envio em andamento

const compradoresDe = produtoId =>
  [...new Set(vendas().filter(v => v.produtoId === produtoId && !v.reembolso).map(v => v.userId))];

const emAndamento = produtoId => enviando.has(produtoId);

/**
 * Começa o envio em segundo plano e devolve na hora quantos vão receber.
 * O resumo (enviadas, DM fechada, erros) vai para o log da staff no fim.
 */
function avisarCompradores(produto, novidades, porId) {
  const ids = compradoresDe(produto.id);
  if (!ids.length || enviando.has(produto.id)) return ids.length;
  enviando.add(produto.id);

  (async () => {
    const r = { enviadas: 0, dmFechada: 0, erros: 0 };
    try {
      for (const userId of ids) {
        const res = await filaArquivos(async () => {
          const usuario = await bot().users.fetch(userId).catch(() => null);
          if (!usuario) return 'erros';
          const anexo = await montarAttachment(produto).catch(() => null);
          if (!anexo) throw new Error('Arquivo do produto não encontrado');
          return usuario.send(telas.dmAtualizacao(produto, anexo, novidades))
            .then(() => 'enviadas', e => (e.code === 50007 ? 'dmFechada' : 'erros'));
        });
        r[res] += 1;
        await esperar(PAUSA_ENTRE_DMS_SEG);
      }
    } catch (e) {
      console.error('[Vendas/Atualização] Envio interrompido:', e.message);
      r.interrompido = e.message;
    } finally {
      enviando.delete(produto.id);
    }
    logStaff(r.interrompido ? Cores.erro : Cores.sucesso, '📢 Nova versão enviada aos compradores', {
      Produto: `${produto.nome} (ID ${produto.id})`, Compradores: ids.length,
      Enviadas: r.enviadas, 'DM fechada': r.dmFechada || null, Erros: r.erros || null, Por: `<@${porId}>`,
    }, r.interrompido ? `Envio interrompido: ${r.interrompido}` : null);
  })();

  return ids.length;
}

module.exports = { compradoresDe, emAndamento, avisarCompradores };
