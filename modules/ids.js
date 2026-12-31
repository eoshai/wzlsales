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
  CANCELAR_PIX:   'cancelar_pix_',       // + paymentId (cobrança do /pix; não fecha o canal)
  REENTREGAR:     'reentregar_',         // + paymentId
  AVALIACAO:      'dmav_',               // <acao>_<estrelas>_<produtoId>_<guildId>_<numeroDaVenda>
  MODAL_PRODUTO:  'modal_produto_',      // + produtoId (arquivo/cargo do /produto adicionar)
  // Tickets (o ticket é achado pelo canal; os botões não levam número)
  TICKET_ABRIR:    'tk_abrir',           // menu do painel (valor = id do motivo)
  TICKET_ASSUMIR:  'tk_assumir',
  TICKET_CONFIG:   'tk_config',
  TICKET_ADICIONAR:'tk_adicionar',       // menu de usuários
  TICKET_REMOVER:  'tk_remover',         // menu de usuários
  TICKET_FECHAR:   'tk_fechar',
  TICKET_EQUIPE:   'tk_equipe',          // membro pede a staff (a IA avalia antes)
  TICKET_MOTIVO:   'tk_motivo_fechar',   // menu do motivo de encerramento
  TICKET_AVALIAR:  'tkav_',              // <acao>_<nota>_<número>_<staffId|0>_<motivo> (DM)
  // Verificação de inscrito no YouTube
  YT_VERIFICAR:    'yt_verificar',
  YT_MODAL:        'yt_modal',
  YT_REVISAO:      'ytrev_',             // <a|r|m>_<userId>: Aprovar, Recusar e o formulário do motivo (chat da staff)
  // Honeypot
  HONEYPOT_DESBANIR: 'hp_desbanir_',     // + userId (log do honeypot)
  ANTILINK_ATIVAR:    'al_ativar',
  ANTILINK_DESATIVAR: 'al_desativar',
  ANTILINK_CANAIS:    'al_canais',
  ANTILINK_MEMBROS:   'al_membros',      // cargos e pessoas liberados
  ANTILINK_LIMPAR:    'al_limpar',
};

module.exports = { ID };
