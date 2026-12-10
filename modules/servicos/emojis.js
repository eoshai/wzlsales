// modules/servicos/emojis.js
// CONFERÊNCIA DOS EMOJIS
// O Discord recusa a mensagem inteira se um botão usar um emoji que o bot não
// alcança. Ao ligar, troca esses emojis pela reserva (theme.js) e avisa.
const { EMOJIS, RESERVA } = require('../../shared/theme');
const { produtos } = require('../dados/armazenamento');
const { bot } = require('../nucleo/bot');

/** IDs dos emojis que o bot alcança (null = ainda não conferido, aceita todos). */
let emojisDoBot = null;
const emojiAcessivel = id =>
  !emojisDoBot || emojisDoBot.has(String(id)) || Boolean(bot()?.emojis?.cache?.has(String(id)));

async function conferirEmojis(client) {
  if (!client.emojis?.cache) return;
  const acessiveis = new Set(client.emojis.cache.keys()); // emojis dos servidores onde o bot está
  const doBot = await client.application?.emojis?.fetch().catch(() => null); // emojis enviados ao próprio bot
  doBot?.forEach(e => acessiveis.add(e.id));
  emojisDoBot = acessiveis;

  const semEmoji = produtos().filter(p => p.emoji_id && !acessiveis.has(p.emoji_id));
  if (semEmoji.length) {
    console.warn('[Vendas/Emojis] Produtos com emoji que o bot não alcança (aparecem sem emoji): ' +
      semEmoji.map(p => `${p.nome} (ID ${p.id})`).join(', '));
  }

  const trocados = [];
  for (const [chave, valor] of Object.entries(EMOJIS)) {
    const id = valor?.match(/:(\d+)>$/)?.[1];
    if (!id || acessiveis.has(id)) continue;
    EMOJIS[chave] = RESERVA[chave] ?? '▫️';
    trocados.push(`${chave} (${valor})`);
  }
  if (trocados.length) {
    console.warn(`[Vendas/Emojis] O bot não tem acesso a ${trocados.length} emoji(s); usando a reserva:\n  ` +
      trocados.join('\n  ') +
      '\n  Para corrigir: envie esses emojis a um servidor onde o bot está (ou ao bot no Developer Portal) e atualize os IDs em shared/theme.js.');
  }
}

module.exports = { emojiAcessivel, conferirEmojis };
