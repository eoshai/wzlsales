// shared/constants.js
// IDs do servidor, valores e tempos. A parte visual (cores, emojis, nome da
// loja) fica em shared/theme.js e é repassada aqui para compatibilidade.
const { Cores, EMOJIS, MARCA } = require('./theme');

module.exports = {
  // ─── Visual (definido em theme.js) ───────────────────────────────────────
  Cores,
  EMOJIS,
  NOME_LOJA: MARCA.nome,

  // ─── Canais e categorias ─────────────────────────────────────────────────
  // Log PRIVADO da staff: tudo das vendas (carrinhos, Pix, pagamentos,
  // entregas, falhas, comissões, /darp e mudanças em produtos/cupons/códigos)
  LOG_VENDAS_ID: '1579611818454945972',
  // Log PÚBLICO: anúncio "Entrega Realizada" para os membros
  LOG_ENTREGAS_ID: '1579582002800234537',
  // Botões "Termos" e "Suporte" do painel da loja (null = sem o botão)
  TERMOS_CANAL_ID: '1579631684385775626',
  SUPORTE_CANAL_ID: '1579575424223023234', // canal de abrir tickets
  AVALIACOES_ID: '1579582088028491776',
  CATEGORIA_VENDAS_ID: '1579585910457114655',

  // ─── Cargos ──────────────────────────────────────────────────────────────
  CARGO_NOTIFICACAO_ID: '1438261937635852488',
  CARGO_CLIENTE_ID: '1438261927141838920',
  // Cargo que pode usar o comando /darp
  CARGO_DARP_ID: '1438261908783370341',
  // Cargo marcado quando uma entrega falha (ex.: cliente com DM fechada).
  // null = não marca ninguém.
  CARGO_SUPORTE_ID: '1416913194169012384',

  // Quem tem este cargo ganha desconto automático em toda compra
  CARGO_DESCONTO_ID: '1465088901512433980',
  CARGO_DESCONTO_PERCENT: 15,

  // Cargo → % de comissão sobre o valor PAGO nas vendas com o código da pessoa.
  // Quem tiver mais de um cargo da lista recebe o maior %. O bot só registra
  // (/comissao ver, /minhascomissoes); o pagamento é feito por fora.
  CARGOS_COMISSAO: {
    '1416913194169012384': 10, // Staff
  },

  // ─── Pagamento (Pix) ─────────────────────────────────────────────────────
  PIX_EXPIRACAO_SEG: 600,
  POLL_INTERVAL_SEG: 5,
  VALOR_MINIMO_CUPOM: 1.00,
  // Desconto padrão de um código de comissão novo (dá para mudar por código no /codigo criar)
  DESCONTO_CODIGO_COMISSAO: 5,
  // Teto da soma dos descontos (Booster + código + cupom). Ex.: 15 + 5 + 20 = 40
  // vira 30. Um cupom de 100% não passa pelo teto: continua deixando grátis.
  DESCONTO_MAXIMO_PERCENT: 30,

  // ─── Estoque ─────────────────────────────────────────────────────────────
  // Avisa no log da staff quando o estoque de um produto chega a este número
  ESTOQUE_ALERTA: 3,

  // ─── Cupom de agradecimento pela avaliação ───────────────────────────────
  // Quem avalia uma compra ganha um cupom pessoal, de uso único, na DM.
  // 0 desliga o presente.
  CUPOM_AVALIACAO_PERCENT: 10,
  CUPOM_AVALIACAO_DIAS: 7,

  // ─── Reembolsos ──────────────────────────────────────────────────────────
  // De quanto em quanto tempo o bot procura no Mercado Pago reembolsos e
  // contestações feitos fora do bot (pelo painel do MP ou pelo banco do cliente)
  VERIFICAR_REEMBOLSOS_MIN: 15,
  // Cliente que contesta um pagamento (chargeback) é bloqueado na loja
  BLOQUEAR_EM_CONTESTACAO: true,

  // ─── Tempos (em segundos) ────────────────────────────────────────────────
  // Espera antes de apagar o canal após compra concluída ou cancelada
  TEMPO_FECHAR_CANAL_SEG: 5,
  // Espera antes de apagar o canal após Pix recusado ou expirado
  TEMPO_FECHAR_CANAL_FALHA_SEG: 10,
  // Carrinho sem nenhum clique por este tempo (em minutos) é fechado. Não vale
  // para carrinhos com Pix aguardando pagamento, pago ou com entrega que falhou.
  TEMPO_INATIVIDADE_CARRINHO_MIN: 15,
  // Quantos minutos antes de fechar o cliente é avisado (com menção)
  AVISO_INATIVIDADE_MIN: 5,

  // ─── Memória (a hospedagem tem 100 MB) ───────────────────────────────────
  // De quanto em quanto tempo o uso de RAM é registrado no console
  MONITOR_RAM_MIN: 10,
  // Acima disto (RSS, em MB) a staff é avisada no log, no máximo 1x por hora
  ALERTA_RAM_MB: 90,

  // ─── Donos (acesso aos comandos de admin) ────────────────────────────────
  OWNER_IDS: new Set([BigInt('905874224437157959')]),
};
