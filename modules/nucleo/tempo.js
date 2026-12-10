// modules/nucleo/tempo.js
// Datas e esperas. O horário da loja é o de Brasília (UTC-3, sem horário de verão).
const FUSO_BRASILIA_MS = 3 * 3600_000;
const dois = n => String(n).padStart(2, '0');

const esperar = seg => new Promise(r => setTimeout(r, seg * 1000));
const minutos = ms => ms / 60_000;

/**
 * Lê a validade de um cupom, no horário de Brasília:
 *   prazo: "7d", "12h", "30min"
 *   data:  "31/12", "31/12/2026", "31/12/2026 18:00" (sem hora, vale até 23:59)
 * Retorna o instante em ms, ou null se o texto não for válido.
 */
function lerValidade(texto) {
  const t = String(texto ?? '').trim().toLowerCase();

  const prazo = t.match(/^(\d+)\s*(d|dias?|h|horas?|m|min|minutos?)$/);
  if (prazo) {
    const n    = parseInt(prazo[1], 10);
    const mult = prazo[2].startsWith('d') ? 86_400_000 : prazo[2].startsWith('h') ? 3_600_000 : 60_000;
    return n > 0 ? Date.now() + n * mult : null;
  }

  const data = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?:\s+(\d{1,2})(?:[:h](\d{2}))?h?)?$/);
  if (!data) return null;
  const [, d, m, a, hh, mm] = data;
  const agoraBr = new Date(Date.now() - FUSO_BRASILIA_MS);
  const montar = ano => {
    const hora = hh === undefined ? '23:59:59' : `${dois(hh)}:${dois(mm ?? '00')}:00`;
    const ms   = Date.parse(`${ano}-${dois(m)}-${dois(d)}T${hora}-03:00`);
    if (Number.isNaN(ms)) return null;
    // Date.parse aceita 31/02 e joga para março: confere se o dia é o mesmo
    const br = new Date(ms - FUSO_BRASILIA_MS);
    return br.getUTCDate() === +d && br.getUTCMonth() + 1 === +m ? ms : null;
  };
  if (a) return montar(a.length === 2 ? 2000 + parseInt(a, 10) : parseInt(a, 10));
  // Sem ano: a próxima vez que essa data acontece
  const esteAno = montar(agoraBr.getUTCFullYear());
  return esteAno && esteAno <= Date.now() ? montar(agoraBr.getUTCFullYear() + 1) : esteAno;
}

/** Data no formato do Discord (cada um vê no próprio fuso), ex.: "31 de dezembro de 2026 23:59 (em 3 dias)". */
const quando = ms => `<t:${Math.floor(ms / 1000)}:f> (<t:${Math.floor(ms / 1000)}:R>)`;

/** Data no horário de Brasília (-03:00), no formato que o Mercado Pago pede. */
const dataBrasilia = ms => new Date(ms - FUSO_BRASILIA_MS).toISOString().replace('Z', '-03:00');

module.exports = { FUSO_BRASILIA_MS, esperar, minutos, lerValidade, quando, dataBrasilia };
