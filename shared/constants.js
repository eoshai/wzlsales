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
  // Cliente nível 1: ganho na primeira compra
  CARGO_CLIENTE_ID: '1438261927141838920',
  // Níveis seguintes, pelo total GASTO (vendas pagas, sem reembolsos). O
  // cliente fica com todos os níveis que alcançou; num reembolso que o tira
  // de um nível, o cargo sai. Rode /cliente niveis para aplicar a quem já comprou.
  NIVEIS_CLIENTE: [
    { nivel: 2, cargoId: '1580709440255172648', minimo: 150 },
    { nivel: 3, cargoId: '1580709413243588761', minimo: 400 },
  ],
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
  // Quantos minutos antes de o Pix expirar o cliente é lembrado no carrinho (0 = desliga)
  LEMBRETE_PIX_MIN: 2,
  // Validade padrão da cobrança do /pix, em minutos (dá para mudar em cada uso)
  PIX_COMANDO_VALIDADE_MIN: 60,
  VALOR_MINIMO_CUPOM: 1.00,
  // Desconto padrão de um código de comissão novo (dá para mudar por código no /codigo criar)
  DESCONTO_CODIGO_COMISSAO: 5,
  // Teto da soma dos descontos (Booster + código + cupom). Ex.: 15 + 5 + 20 = 40
  // vira 30. Um cupom de 100% não passa pelo teto: continua deixando grátis.
  DESCONTO_MAXIMO_PERCENT: 30,

  // ─── Estoque ─────────────────────────────────────────────────────────────
  // Avisa no log da staff quando o estoque de um produto chega a este número
  ESTOQUE_ALERTA: 3,

  // ─── Avaliações das compras ──────────────────────────────────────────────
  // A nota média aparece no carrinho a partir deste número de avaliações
  MINIMO_AVALIACOES_MEDIA: 1,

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

  // ─── Tickets (/ticket painel) ────────────────────────────────────────────
  CATEGORIA_TICKETS_ID: '1579575866390880327',
  // Transcripts, aberturas, fechamentos e avaliações dos atendimentos
  LOG_TICKETS_ID: '1438262078472458366',
  // Canal PÚBLICO onde as avaliações dos atendimentos são postadas
  AVALIACOES_TICKET_ID: '1580699198884683806',
  // Cargos que enxergam e atendem os tickets (são marcados na abertura)
  CARGOS_STAFF_TICKET: ['1416913194169012384'],
  // Chat da staff: ranking semanal do suporte e revisão manual do YouTube
  CANAL_STAFF_ID: '1579579848559566858',
  // Categorias do menu do painel. O `id` fica salvo no ticket: não mude o de uma categoria existente.
  // `categoriaId` (opcional): categoria do Discord onde o canal é criado, no lugar da CATEGORIA_TICKETS_ID.
  // `semInatividade: true` (opcional): o ticket nunca fecha sozinho por ficar parado.
  MOTIVOS_TICKET: [
    { id: 'duvidas',   emoji: '💬', nome: 'Dúvidas gerais',       descricao: 'Perguntas sobre a loja, os produtos ou o servidor' },
    { id: 'compras',   emoji: '🛒', nome: 'Problema com compra',  descricao: 'Pagamento, entrega ou acesso a um produto' },
    { id: 'encomendas', emoji: '🛠️', nome: 'Sistema sob encomenda', descricao: 'Peça um sistema feito só para você, direto com a equipe', categoriaId: '1588044260710551654', semInatividade: true },
    { id: 'denuncias', emoji: '🚨', nome: 'Denúncia',             descricao: 'Relate um membro ou uma situação à moderação' },
    { id: 'outros',    emoji: '📌', nome: 'Outros assuntos',      descricao: 'Parcerias, sugestões e o que mais precisar' },
  ],
  // Motivos do menu de encerrar. `categoria`: só aparece em tickets dessa categoria,
  // que passa a mostrar apenas os motivos dela. `venda: true`: encerrar com ele
  // publica a venda no LOG_ENTREGAS_ID.
  MOTIVOS_FECHAMENTO: [
    { id: 'enc_vendido',      emoji: '💰', nome: 'Sistema vendido', descricao: 'Venda concluída: é anunciada no canal público', categoria: 'encomendas', venda: true },
    { id: 'enc_recusado',     emoji: '💸', nome: 'Orçamento não aprovado', descricao: 'O cliente não aceitou o valor ou o prazo', categoria: 'encomendas' },
    { id: 'enc_desistiu',     emoji: '🚪', nome: 'Cliente desistiu', descricao: 'Desistiu da encomenda por outro motivo', categoria: 'encomendas' },
    { id: 'enc_inviavel',     emoji: '🚫', nome: 'Projeto não aceito', descricao: 'A equipe não pode fazer este sistema', categoria: 'encomendas' },
    { id: 'enc_sem_resposta', emoji: '💤', nome: 'Cliente não respondeu', descricao: 'Parou de responder durante a negociação', categoria: 'encomendas' },
    { id: 'enc_outro',        emoji: '📌', nome: 'Outro motivo', descricao: 'Pedido repetido, aberto por engano, etc.', categoria: 'encomendas' },
    { id: 'resolvido',    emoji: '✅', nome: 'Problema resolvido' },
    { id: 'sem_resposta', emoji: '💤', nome: 'Membro não respondeu' },
    { id: 'duplicado',    emoji: '📑', nome: 'Atendimento repetido' },
    { id: 'outro',        emoji: '📌', nome: 'Outro motivo' },
    // oculto: usado só pelo bot, não aparece no menu de encerrar
    { id: 'resolvido_robo', emoji: '🤖', nome: 'Resolvido por suporte automatizado', oculto: true },
    { id: 'inatividade',  emoji: '⌛', nome: 'Sem mensagens por 24h', oculto: true },
  ],
  // Na categoria "compras", o cartão do atendimento mostra as últimas compras do membro
  MOTIVO_TICKET_COMPRAS: 'compras',
  COMPRAS_NO_TICKET: 3,
  // Atendimento sem nenhuma mensagem por este tempo é encerrado sozinho;
  // o membro é avisado AVISO_INATIVIDADE_TICKET_H antes (0 = não fecha nunca)
  INATIVIDADE_TICKET_H: 24,
  AVISO_INATIVIDADE_TICKET_H: 1,
  // Ranking semanal da staff no CANAL_STAFF_ID: dia (0 = domingo) e hora de Brasília
  RANKING_DIA_SEMANA: 0,
  RANKING_HORA: 20,
  // Espera antes de apagar o canal de um ticket fechado
  TEMPO_FECHAR_TICKET_SEG: 5,
  // Máximo de mensagens no transcript (as mais antigas além disso ficam de fora)
  LIMITE_TRANSCRIPT: 2000,

  // ─── IA no suporte (Groq, a mesma GROQ_API_KEY do YouTube) ──────────────
  // Nos tickets de categorias fora desta lista, uma IA responde primeiro no
  // chat e só marca a staff quando precisar. Nestas, a staff é marcada na hora.
  // A IA lê as informações da loja em shared/faq-suporte.md e a lista de produtos.
  MOTIVOS_SEM_IA: ['compras', 'encomendas'],
  // Depois de tantas respostas da IA no mesmo ticket, ela chama a staff
  IA_TICKET_MAX_RESPOSTAS: 12,
  // Quantas mensagens recentes do canal a IA lê para responder
  IA_TICKET_HISTORICO: 40,
  // Tamanho máximo da conversa enviada à IA, em caracteres (passando disso, as
  // mensagens mais antigas saem). 4 mil ≈ 1.100 tokens; a Groq grátis aceita ~8 mil/min
  IA_TICKET_CONTEXTO: 4000,
  // Espera depois da última mensagem do membro antes de responder (junta mensagens seguidas)
  IA_TICKET_ESPERA_SEG: 4,

  // ─── Verificação de inscrito no YouTube (/youtube painel) ───────────────
  LOG_YOUTUBE_ID: '1463653406127423509',
  CARGO_INSCRITO_ID: '1438261929964474560',
  CANAL_YOUTUBE: { nome: 'Shai WZL', handle: '@shaiwzl', url: 'https://www.youtube.com/@shaiwzl' },
  // Espera entre duas tentativas da mesma pessoa
  COOLDOWN_VERIFICACAO_SEG: 60,
  // Confiança mínima da IA para entregar o cargo (0 a 1)
  CONFIANCA_MINIMA: 0.8,
  TAMANHO_MAX_PRINT_MB: 10,
  // Plano gratuito da Groq: ~8 mil tokens/min; cada print gasta ~2,7 mil → 3 por minuto
  GROQ_POR_MINUTO: 3,
  // Quantas verificações podem esperar na fila; além disso, a pessoa tenta mais tarde
  GROQ_FILA_MAX: 5,
  // Zona cinza: a IA viu a inscrição sem sinal de fraude, mas com confiança
  // entre este valor e CONFIANCA_MINIMA. Esses prints vão para a staff decidir
  // no CANAL_STAFF_ID, com botões Aprovar e Recusar. null desliga.
  CONFIANCA_REVISAO: 0.6,

  LOG_ANTILINK_ID: '1463653406127423509',

  // ─── Honeypot (contas hackeadas) ─────────────────────────────────────────
  // Canal-isca: quem mandar mensagem nele é banido na hora (contas invadidas
  // costumam postar spam em todos os canais). Dono, staff, bots e quem tem
  // "Gerenciar mensagens" só têm a mensagem apagada, sem ban.
  HONEYPOT_CANAL_ID: '1583650382805209179',
  // Log de cada ban, com botão "Desbanir" para quando o dono recuperar a conta
  LOG_HONEYPOT_ID: '1463653406127423509',
  // Mensagens da pessoa apagadas no servidor todo ao banir (máx. 604800 = 7 dias)
  HONEYPOT_APAGAR_SEG: 86400, // últimas 24 h

  // ─── Mensagem de ano novo (envio único) ──────────────────────────────────
  ANO_NOVO_CANAL_ID: '1438262033001746452',     // canal oficial: recebe a mensagem
  ANO_NOVO_SUGESTOES_ID: '1582453791066816652', // destino do botão (enviar sugestão)
  // Onde as sugestões aparecem: só referência, nada é enviado nem aponta para ele
  ANO_NOVO_SUGESTOES_LISTA_ID: '1582453151091396738',
  ANO_NOVO_TESTES_ID: '1582378395939901481',    // recebe a prévia (/previaanonovo)
  // Horários absolutos em UTC (Fortaleza = UTC-3)
  ANO_NOVO_ENVIO_UTC:  '2027-01-01T03:00:00Z',  // 00:00 em Fortaleza
  ANO_NOVO_LIMITE_UTC: '2027-01-01T15:00:00Z',  // 12:00 em Fortaleza: depois disso não envia

  // ─── Donos (acesso aos comandos de admin) ────────────────────────────────
  OWNER_IDS: new Set([BigInt('905874224437157959')]),
};
