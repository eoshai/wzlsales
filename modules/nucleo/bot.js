// modules/nucleo/bot.js
// Referência ao cliente do Discord, definida uma vez ao ligar (registrar.js).
// Fica num módulo próprio para que qualquer parte do bot alcance o cliente
// sem depender de quem o criou.
let cliente = null;

const definirBot = client => { cliente = client; };

/** Cliente do Discord (null antes do registrar). */
const bot = () => cliente;

module.exports = { definirBot, bot };
