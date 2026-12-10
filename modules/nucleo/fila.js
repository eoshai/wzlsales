// modules/nucleo/fila.js
// Fila que roda uma tarefa por vez, na ordem em que chegaram.

/**
 * Cria uma fila. Uso: `const vez = criarFila(); await vez(() => tarefa());`
 * Cada tarefa só começa quando a anterior termina (com sucesso ou erro), e o
 * resultado (ou o erro) volta para quem chamou.
 */
function criarFila() {
  let ultima = Promise.resolve();
  return tarefa => {
    const resultado = ultima.then(() => tarefa());
    ultima = resultado.catch(() => {});
    return resultado;
  };
}

/**
 * Entregas de arquivo, uma por vez. O discord.js carrega o arquivo inteiro na
 * RAM para enviar; duas entregas grandes ao mesmo tempo estourariam o teto.
 */
const filaArquivos = criarFila();

module.exports = { criarFila, filaArquivos };
