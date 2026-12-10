// modules/ids.js
// customId de cada botão, menu e formulário do bot.
// NÃO mude os valores: botões já publicados (ex.: o painel da loja) usam estes IDs.
const ID = {
  ABRIR:          'abrir_venda',
  SELECIONAR:     'selecionar_produto',
  PAGINA_MENU:    'menu_pagina_',        // + número da página (0 = primeira)
  CANCELAR:       'btn_cancelar',
  INSERIR_CODIGO: 'btn_inserir_codigo_', // + produtoId
  PULAR_CODIGO:   'btn_pular_codigo_',   // + produtoId
  MODAL_CODIGO:   'modal_codigo_comissao',
  CUPOM:          'btn_cupom',
  MODAL_CUPOM:    'modal_cupom',
  PAGAR:          'pagar_pix_',          // + produtoId
  VERIFICAR:      'verificar_',          // + paymentId (formato antigo: produtoId_paymentId)
  COPIAR:         'copiar_pix_',         // + paymentId
  REENTREGAR:     'reentregar_',         // + paymentId
  AVALIACAO:      'dmav_',               // <acao>_<estrelas>_<produtoId>_<guildId>_<numeroDaVenda>
  MODAL_PRODUTO:  'modal_produto_',      // + produtoId (arquivo/cargo do /produto adicionar)
};

module.exports = { ID };
