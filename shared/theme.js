// shared/theme.js
// Identidade visual da loja: cores, emojis e marca.
// Para mudar a aparência do bot, mexa aqui. (IDs de canais e cargos ficam no constants.js.)

// ─── Cores ─────────────────────────────────────────────────────────────────
// Regra: tudo que aparece DENTRO do canal do carrinho usa `loja` (cinza);
// a única exceção é o aviso de cancelamento, que usa `erro`.
const Cores = {
  loja:    0xC7C7C7, // cinza: painel, TODOS os cartões do carrinho, avaliações
  padrao:  0x5865F2, // azul: logs e respostas da staff
  sucesso: 0x57F287, // verde: confirmações (fora do carrinho) e logs de sucesso
  aviso:   0xFEE75C, // amarelo: alertas e logs de atenção
  erro:    0xED4245, // vermelho: cancelamento e logs de erro
  dourado: 0xFFD700, // dourado: mensagem de ano novo
};

// ─── Emojis personalizados do servidor (formato <:nome:id>) ────────────────
const EMOJIS = {
  star:     '<:star:1529971399274532997>',
  caixa:    '<:caixa:1529974390995812484>',
  cadeado:  '<:cadeado:1529969241036685432>',
  fala:     '<:fala:1529971435978625136>',
  upsell:   '<:upsell:1533520128367657044>',  // botão "Comprar agora"
  pix:      '<:db_PIX:1442524737900249230>',  // botão "Pagar com Pix"
  cancelar: '<:xx:1579641179287322624>',      // todos os botões "Cancelar"
  cupom:    '🎟️',                              // botão "Tenho um cupom"
  presente: '🎁',                              // botão "Resgatar" (cupom 100%)
  anterior: '◀️',                              // páginas do menu de produtos
  proxima:  '▶️',
  staff:     '<:Etiquetabrancaminimalistacomfuro:1579637647993741332>', // botão "Código de staff"
  copiar:    '<:prancheta:1579637986302103622>',                        // botão "Copiar código" do Pix
  atualizar: '<:conedesincronizaocircularbrancos:1579638356025802864>', // botão "Verificar agora"
  termos:    '<:pergaminho:1579636752317030610>',                       // botão "Termos" do painel
  suporte:   '<:suporte:1579637200440659978>',                          // botão "Suporte" do painel
  ticket:    '<:yellowTicket:1580683290728472718>',                     // tickets
  youtube:   '<:youtube:1579978239638769664>',                          // verificação de inscrito
  checkmark: '<:checkmark:1580698231963390097>',                        // botão "Verificar inscrição", ticket criado, avaliação
  config:    '⚙️',                                                       // botão "Gerenciar" do atendimento
  atender:   '🙋',                                                       // botão "Atender" do atendimento
};

// ─── Reserva ───────────────────────────────────────────────────────────────
// Um emoji personalizado só funciona em botões se o bot estiver no servidor
// dele (ou se ele foi enviado ao próprio bot, no Developer Portal). Ao ligar,
// o bot confere cada um; os que não estiverem acessíveis são trocados por
// estes, com um aviso no console, em vez de quebrar a mensagem.
const RESERVA = {
  star: '⭐', caixa: '📦', cadeado: '🔒', fala: '💬', upsell: '🛒', pix: '💠',
  cancelar: '✖️', staff: '🏷️', copiar: '📋', atualizar: '🔄', termos: '📜', suporte: '🎧',
  ticket: '🎫', youtube: '▶️', checkmark: '✅',
};

// ─── Ícones de estado (usados nos avisos e status) ────────────────────────
// Unicode por enquanto; podem virar emojis customizados da loja.
const ICONE = {
  sucesso:  '✅',
  erro:     '❌',
  alerta:   '⚠️',
  carrinho: '🛒',
  festa:    '🎉',
};

// ─── Marca ─────────────────────────────────────────────────────────────────
// Imagens ficam em assets/ (vão junto no git) e são anexadas nas mensagens.
// null = não usar. Os canais de termos e suporte ficam no constants.js.
const MARCA = {
  nome:   'WZL Sales',          // aparece nos rodapés
  banner: 'assets/banner.png',  // topo do painel (1200×400)
  logo:   'assets/logo.png',    // miniatura do carrinho (quadrada)
};

module.exports = { Cores, EMOJIS, RESERVA, ICONE, MARCA };
