// modules/servicos/ranking.js
// RANKING DA STAFF: atendimentos encerrados, nota média e tempo até assumir.
// Postado toda semana no chat da staff (RANKING_DIA_SEMANA, RANKING_HORA) e
// sob demanda com /ticket ranking.
const telas = require('../telas/tickets');
const { fechadosDesde, ultimoRanking, marcarRanking } = require('../dados/suporte');
const { buscarCanal } = require('../nucleo/discord');
const { FUSO_BRASILIA_MS } = require('../nucleo/tempo');
const { CANAL_STAFF_ID, RANKING_DIA_SEMANA, RANKING_HORA } = require('../../shared/constants');

const media = l => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);

function montarRanking(dias = 7) {
  const inicio = Date.now() - dias * 86_400_000;
  const fechados = fechadosDesde(inicio);
  const porStaff = new Map();
  for (const f of fechados) {
    if (!f.staffId) continue;
    const s = porStaff.get(f.staffId) ?? { id: f.staffId, atendimentos: 0, notas: [], respostas: [] };
    s.atendimentos += 1;
    if (f.nota) s.notas.push(f.nota);
    if (f.assumidoEm) s.respostas.push(f.assumidoEm - f.abertoEm);
    porStaff.set(f.staffId, s);
  }
  const staff = [...porStaff.values()].map(s => ({
    id: s.id, atendimentos: s.atendimentos, notas: s.notas.length, media: media(s.notas), resposta: media(s.respostas),
  })).sort((a, b) => b.atendimentos - a.atendimentos || (b.media ?? 0) - (a.media ?? 0));

  const todasNotas = fechados.map(f => f.nota).filter(Boolean);
  return {
    dias, inicio, staff,
    total: fechados.length,
    semAtendente: fechados.filter(f => !f.staffId).length,
    notaGeral: todasNotas.length ? { media: media(todasNotas), notas: todasNotas.length } : null,
  };
}

/** Roda a cada 10 min: posta uma vez no dia e hora marcados (horário de Brasília). */
async function verificarRankingSemanal() {
  const agora = Date.now();
  const br = new Date(agora - FUSO_BRASILIA_MS);
  if (br.getUTCDay() !== RANKING_DIA_SEMANA || br.getUTCHours() < RANKING_HORA) return;
  const inicioDoDia = Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), br.getUTCDate()) + FUSO_BRASILIA_MS;
  if (ultimoRanking() >= inicioDoDia) return;

  const canal = await buscarCanal(CANAL_STAFF_ID);
  if (!canal) return console.warn(`[Tickets] Chat da staff ${CANAL_STAFF_ID} não encontrado: ranking não postado.`);
  marcarRanking(agora); // antes de enviar: uma falha não vira spam a cada 10 min
  await canal.send(telas.telaRanking(montarRanking(7))).catch(e => console.error('[Tickets] Ranking não postado:', e.message));
}

module.exports = { montarRanking, verificarRankingSemanal };
