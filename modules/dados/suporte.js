// modules/dados/suporte.js
// HISTÓRICO DO SUPORTE (data/suporte_historico.json)
// { fechados: [{ numero, userId, staffId, motivo, abertoEm, assumidoEm, fechadoEm, nota }], ultimoRanking }
// Só guarda números e IDs (nada das conversas) e apaga o que passa de 90 dias.
const { ler, gravar } = require('./armazenamento');

const GUARDAR_DIAS = 90;
const dados  = () => ler('suporte');
const salvar = () => gravar('suporte', dados());

function registrarFechado(t) {
  const d = dados();
  const limite = Date.now() - GUARDAR_DIAS * 86_400_000;
  d.fechados = d.fechados.filter(f => f.fechadoEm >= limite);
  d.fechados.push({
    numero: t.numero, userId: t.userId, staffId: t.staffId ?? null, motivo: t.motivo,
    abertoEm: t.abertoEm, assumidoEm: t.assumidoEm ?? null, fechadoEm: Date.now(), nota: null,
  });
  salvar();
}

/** Guarda a nota que o membro deu ao atendimento (a última vale). */
function registrarNotaTicket(numero, nota) {
  const f = dados().fechados.find(x => x.numero === String(numero));
  if (!f) return;
  f.nota = nota;
  salvar();
}

const fechadosDesde = inicio => dados().fechados.filter(f => f.fechadoEm >= inicio);

const ultimoRanking = () => dados().ultimoRanking ?? 0;
function marcarRanking(em) { dados().ultimoRanking = em; salvar(); }

module.exports = { registrarFechado, registrarNotaTicket, fechadosDesde, ultimoRanking, marcarRanking };
