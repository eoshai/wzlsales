// modules/nucleo/memoria.js
// Monitor leve de RAM: mede RSS e heap, registra no console de tempos em
// tempos e chama um alerta quando o RSS passa do limite.
const MB = 1024 * 1024;
const mb = bytes => Math.round((bytes / MB) * 10) / 10;

/** Uso de memória do processo, em MB. */
function medir() {
  const m = process.memoryUsage();
  return {
    rss:       mb(m.rss),           // total que a hospedagem enxerga
    heapUsado: mb(m.heapUsed),      // objetos JS vivos
    heapTotal: mb(m.heapTotal),     // reservado pelo V8 para o heap
    externo:   mb(m.external),      // buffers e afins fora do heap
  };
}

const resumo = (m = medir()) =>
  `RSS ${m.rss} MB | heap ${m.heapUsado}/${m.heapTotal} MB | externo ${m.externo} MB`;

/**
 * Registra o uso a cada `intervaloMin` e chama `aoPassar(medida)` quando o RSS
 * passa de `limiteMb` (no máximo uma vez por hora). Retorna o handle do timer.
 */
function iniciarMonitor({ intervaloMin, limiteMb, aoPassar }) {
  let ultimoAlerta = 0;
  const timer = setInterval(() => {
    const m = medir();
    console.log(`[RAM] ${resumo(m)}`);
    if (m.rss >= limiteMb && Date.now() - ultimoAlerta >= 3600_000) {
      ultimoAlerta = Date.now();
      aoPassar?.(m);
    }
  }, intervaloMin * 60_000);
  timer.unref();
  return timer;
}

module.exports = { medir, resumo, iniciarMonitor };
