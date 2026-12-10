// modules/telas/index.js
// Tudo o que o cliente VÊ: cada função monta uma tela (payload de mensagem).
// Recebe dados prontos e não acessa arquivos de dados, pagamentos nem o Discord.
//
// Formato: tudo o que o cliente vê usa Components V2 (cartões); as respostas
// privadas curtas continuam em texto ou embed.
//
//   loja.js       painel, carrinho (menu e produto), formulários de código/cupom
//   pagamento.js  Pix, estados da compra, avisos privados, falha na entrega
//   dm.js         comprovante, /darp, anúncio, avaliação, reembolso
module.exports = {
  ...require('./loja'),
  ...require('./pagamento'),
  ...require('./dm'),
};
