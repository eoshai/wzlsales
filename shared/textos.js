// shared/textos.js
// Todos os textos que o CLIENTE vê, num lugar só. Para mudar uma frase do bot,
// mexa aqui. Textos com valores variáveis são funções.
const { EMOJIS, ICONE, MARCA } = require('./theme');

const s = n => (n !== 1 ? 's' : ''); // plural de "estrela"

module.exports = {
  // ─── Painel da loja (/vendas painel) ──────────────────────────────────────
  painel: {
    titulo: 'Boas vindas à nossa loja!',
    descricao:
      `${EMOJIS.star} Compre produtos profissionais e autorais, de altíssima qualidade.\n\n` +
      `- ${EMOJIS.caixa} **| Entrega Automática**\n` +
      `- ${EMOJIS.cadeado} **| Compra Segura**\n` +
      `- ${EMOJIS.fala} **| Confira as cláusulas antes de efetuar sua compra**\n\n` +
      '*Aperte o botão abaixo para abrir o seu carrinho e dar início às suas compras.*',
    botaoComprar: 'Comprar agora',
    botaoTermos:  'Termos',
    botaoSuporte: 'Suporte',
    criado: 'Painel de vendas criado!',
  },

  // ─── Abrir carrinho (resposta privada no canal da loja) ──────────────────
  carrinho: {
    criado:   canal => `${ICONE.sucesso} Carrinho criado: ${canal}`,
    nomeCanal: usuario => `💰・carrinho-${usuario}`,
    topico:   (usuario, id) => `Carrinho de ${usuario} • ${id}`,
    inatividadeTitulo: `${ICONE.alerta} Carrinho parado`,
    inatividade: (userId, min) =>
      `<@${userId}>, este carrinho fecha em **${min} minutos** por inatividade.\n` +
      '-# Para mantê-lo aberto, clique em qualquer botão ou escolha um produto.',
  },

  // ─── Menu de produtos ────────────────────────────────────────────────────
  menu: {
    titulo:       nome => `Olá, ${nome}!`,
    comProdutos:  'Selecione um produto no menu abaixo para ver os detalhes e realizar sua compra.',
    semProdutos:  'Nenhum produto disponível no momento. Volte mais tarde!',
    placeholder:  'Selecione um produto...',
    boosterTitulo: `${ICONE.festa} Desconto Server Booster`,
    booster:      pct => `Você tem **${pct}% off** em toda a loja!`,
    pagina:       (atual, total) => `Página ${atual} de ${total}`,
    botaoAnterior: 'Anterior',
    botaoProxima: 'Próxima',
    esgotado:     'Esgotado',
  },

  // ─── Código de comissão (opcional, botão na tela do produto) ─────────────
  comissao: {
    modalTitulo:  'Código de Comissão',
    modalLabel:   'Digite o código do membro da staff',
    modalExemplo: 'Ex: STAFF-NOME',
    aplicado:     (codigo, pct) => `${ICONE.sucesso} Código **${codigo}** aplicado! **${pct}% de desconto**.`,
  },

  // ─── Produto ─────────────────────────────────────────────────────────────
  produto: {
    instrucaoPagar:   'Confirme os detalhes e clique em **Pagar com Pix** para gerar o QR Code.',
    instrucaoGratis:  'Seu cupom cobre o valor total. Clique em **Resgatar** para receber o produto.',
    campoValor:       'Valor',
    campoEntrega:     'Entrega',
    campoDescontos:   'Descontos',
    entrega: {
      anexo: 'Arquivo enviado automaticamente na sua DM',
      cargo: 'Cargo entregue automaticamente',
      chave: 'Chave enviada automaticamente na sua DM',
    },
    campoPromocao:    '🔥 Promoção',
    promocao:         seg => `termina <t:${seg}:R>`,
    campoAvaliacoes:  'Avaliações',
    avaliacoes:       (estrela, media, total) => `${estrela} **${media}** de 5 (${total} avaliaç${total === 1 ? 'ão' : 'ões'})`,
    campoEstoque:     'Estoque',
    estoque:          n => (n === 1 ? '**Última unidade!**' : `${n} disponíveis`),
    dicaCodigo:       pct => `Tem um código de algum membro da staff? Ele dá **${pct}% de desconto**.`,
    botaoPagar:       'Pagar com Pix',
    botaoResgatar:    'Resgatar',
    botaoCupom:       'Tenho um cupom',
    botaoCodigo:      'Código de staff',
    gratis:           'Grátis',
    cupomRemovido:    motivo => `${ICONE.alerta} ${motivo} O cupom foi removido.`,
    erroPix:          `${ICONE.erro} Não foi possível gerar o Pix agora. Nenhuma cobrança foi feita: tente de novo em instantes.`,
  },

  // ─── Cupom ───────────────────────────────────────────────────────────────
  cupom: {
    modalTitulo:  'Inserir Cupom',
    modalLabel:   'Digite o código do cupom',
    modalExemplo: 'Ex: MODELLAB',
    aplicado:     (codigo, pct) => `${ICONE.sucesso} Cupom **${codigo}** aplicado! **${pct}% de desconto**.`,
  },

  // ─── Pix ─────────────────────────────────────────────────────────────────
  pix: {
    titulo:       'Pague via Pix',
    instrucao:    'Copie o código abaixo e pague no app do seu banco.',
    campoCodigo:  'Código Pix',
    campoProduto: 'Produto',
    campoValor:   'Valor',
    campoExpira:  'Expira',
    rodape:       (id, seg) => `ID: ${id} • Verificação automática a cada ${seg}s`,
    botaoVerificar: 'Verificar agora',
    botaoCopiar:  'Copiar código',
    lembreteTitulo: `⏰ Seu Pix está quase expirando`,
    lembrete:     (userId, seg) => `<@${userId}>, o Pix acima expira <t:${seg}:R>. Se ainda quer o produto, pague agora.\n` +
                  '-# Depois disso o carrinho fecha e você precisa abrir outro.',
  },

  // ─── Cobrança do /pix (sem produto da loja nem entrega automática) ────────
  pixAvulso: {
    campoCliente:       'Cliente',
    campoDescricao:     'Descrição',
    lembrete:           (userId, seg) => `<@${userId}>, o Pix acima expira <t:${seg}:R>.\n-# Depois disso, peça à equipe para gerar outro.`,
    identificado:       'Obrigado! Este Pix já foi pago.',
    confirmado:         (userId, produto, valor) => `<@${userId}>, recebemos seu pagamento de **${valor}** por **${produto}**. Obrigado!\nA equipe já foi avisada e continua com você por aqui.`,
    expirado:           'O Pix expirou sem pagamento. Se ainda quiser pagar, peça à equipe para gerar outro.',
    recusado:           'O pagamento foi recusado ou cancelado. Peça à equipe para gerar outro Pix.',
    cancelado:          `${ICONE.erro} Cobrança cancelada. Este Pix não deve mais ser pago.`,
  },

  // ─── Estados da compra (mesma mensagem do carrinho) ──────────────────────
  status: {
    gerandoTitulo:      'Gerando Pix…',
    gerando:            'Aguarde, criando a cobrança…',
    resgatandoTitulo:   'Resgatando…',
    entregando:         'Entregando seu produto…',
    identificadoTitulo: 'Pagamento identificado!',
    expiradoTitulo:     'Pix expirado',
    expirado:           seg => `O Pix expirou sem pagamento.\nCanal fechando em ${seg} segundos.`,
    recusadoTitulo:     'Pagamento recusado',
    recusado:           seg => `O pagamento foi recusado ou cancelado.\nCanal fechando em ${seg} segundos.`,
    cancelado:          `${ICONE.erro} Compra cancelada. Este canal será fechado em instantes.`,
    confirmadoTitulo:   'Pagamento confirmado!',
    confirmado:         (produto, seg) => `Compra de **${produto}** concluída! Produto enviado no privado.\nCanal fechando em **${seg} segundos**.`,
  },

  // ─── Entrega ─────────────────────────────────────────────────────────────
  entrega: {
    // Comprovante na DM
    dmTitulo:   `Compra aprovada! ${ICONE.festa}`,
    dm:         produto => `Obrigado pela compra de **${produto}**!`,
    pedido:     'Pedido',
    valorPago:  'Valor pago',
    gratis:     'Grátis (cupom)',
    data:       'Data',
    pagamento:  'Pagamento',
    arquivoAbaixo: 'Seu arquivo está logo abaixo:',
    cargoEntregue: cargo => `O cargo **${cargo}** já está na sua conta.`,
    cargoCliente:  'Você também recebeu o cargo de **Cliente**!',
    subiuNivel:    cargo => `${ICONE.festa} Você subiu de nível e ganhou o cargo **${cargo}**!`,
    chaveEntregue: 'Sua chave:',
    guarde:     'Guarde esta mensagem: ela é o comprovante da sua compra.',
    botaoSuporte: 'Precisa de ajuda?',
    falhaTitulo: 'Pagamento recebido, mas a entrega falhou',
    falha:      motivo => `${motivo}\n\nSeu pagamento está garantido. Depois de resolver, clique em **Tentar novamente**, ` +
                          'ou aguarde a equipe neste canal.',
    falhaRodape: id => `Pagamento ${id}`,
    botaoTentarNovamente: 'Tentar novamente',
  },

  // ─── Anúncio público de venda ────────────────────────────────────────────
  // O mesmo formato de antes, agora dentro de um cartão (a menção ao cargo fica embaixo)
  anuncio: {
    titulo:  '# Venda realizada!',
    informacoes: (numero, produto, userId) =>
      '**Informações**\n' +
      `> -# Número de vendas concluídas: **${numero}**\n` +
      `> -# Produto: **${produto}**\n` +
      `> -# Cliente: **<@${userId}>**`,
    status:
      '**Status**\n' +
      '> -# Entrega realizada com sucesso\n' +
      '> -# Agradecemos pela preferência 💚',
  },

  // ─── Avaliação ───────────────────────────────────────────────────────────
  avaliacao: {
    // DM (uma única mensagem, que muda a cada clique)
    pedidoTitulo:     'Como foi sua compra?',
    pedido:           produto => `Obrigado pela compra de **${produto}**!\nSelecione uma nota de **1 a 5**:`,
    pedidoRodape:     'Sua avaliação é muito importante para nós!',
    suaNota:          (estrelas, n) => `Sua nota: ${estrelas} (${n}/5)`,
    perguntaComentario: 'Quer deixar um comentário? Ele aparece junto da sua avaliação.',
    botaoComentar:    'Comentar',
    botaoSemComentario: 'Enviar sem comentário',
    modalTitulo:      'Sua avaliação',
    modalLabel:       'Comentário',
    modalExemplo:     'Conte como foi sua experiência com o produto',
    enviadaTitulo:    'Avaliação enviada!',
    enviada:          'Obrigado! Sua avaliação já está no canal de avaliações.',
    presente:         (pct, dias) => `${ICONE.festa} **Um presente para você:** um cupom de **${pct}% de desconto** na próxima compra.`,
    presenteRodape:   dias => `Vale por ${dias} dias, uma vez, só para você. Use no botão "Tenho um cupom".`,
    estrela:          n => `${n} estrela${s(n)}`,
    // Post no canal de avaliações
    postTitulo:       numero => (numero ? `Avaliação・Entrega ${numero}` : 'Avaliação'),
    postUsuario:      'Usuário',
    postProduto:      `${EMOJIS.caixa} Produto`,
    postNota:         `${EMOJIS.star} Avaliação`,
    postObservacoes:  `${EMOJIS.fala} Observações`,
    semObservacoes:   'Sem observações',
  },

  // ─── Avisos privados ao cliente ──────────────────────────────────────────
  // Cada aviso: [tipo, texto, próximo passo, mostrar o canal de tickets?].
  // Tipos: sucesso, erro, alerta, info, carrinho (definem o ícone).
  // Detalhes técnicos nunca aparecem aqui: vão para o log da staff.
  avisos: {
    ticket:            canal => (canal ? `Se continuar, abra um ticket em <#${canal}>.` : 'Se continuar, chame a equipe.'),
    erroInesperado:    ['erro',   'Algo deu errado do nosso lado.', 'Tente de novo em instantes. Se você já pagou, seu pagamento está seguro.', true],
    jaAberto:          canal => ['carrinho', `Você já tem um carrinho aberto: ${canal}`, 'Continue a sua compra por lá.'],
    carrinhoIndisponivel: ['erro', 'Não consegui abrir seu carrinho agora.', 'Tente de novo em instantes.', true],
    produtoIndisponivel: ['alerta', 'Este produto não está disponível no momento.', 'Escolha outro produto no menu ou volte mais tarde.', true],
    produtoEsgotado:   ['alerta', 'Este produto esgotou.', 'Escolha outro produto no menu ou volte mais tarde.'],
    lojaFechada:       motivo => ['alerta', 'A loja está fechada no momento.', motivo ? `Motivo: ${motivo}` : 'Volte mais tarde!'],
    bloqueado:         ['erro', 'Você não pode fazer compras nesta loja.', null, true],
    produtoPerdido:    ['alerta', 'Não encontrei o produto deste carrinho.', 'Escolha o produto de novo no menu. Se o menu sumiu, cancele e abra outro carrinho.'],
    pixEmAndamento:    ['alerta', 'Já existe um Pix aberto neste carrinho.', 'Pague o Pix acima ou cancele para começar de novo.'],
    // Código de comissão
    codigoInvalido:    codigo => ['erro', `O código **${codigo}** não existe.`, 'Confira se digitou certo ou continue sem código.'],
    codigoProprio:     ['alerta', 'Você não pode usar o seu próprio código de comissão.', 'Continue sem código ou use o de outro membro da staff.'],
    // Cupom
    cupomInvalido:     codigo => ['erro', `O cupom **${codigo}** não existe.`, 'Confira se digitou certo ou continue sem cupom.'],
    cupomUsado:        (codigo, vezes = 1) => vezes > 1
      ? ['alerta', `Você já usou o cupom **${codigo}** ${vezes} vezes.`, `Ele vale ${vezes} vezes por pessoa.`]
      : ['alerta', `Você já usou o cupom **${codigo}**.`, 'Ele vale uma vez por pessoa.'],
    cupomExpirado:     codigo => ['alerta', `O cupom **${codigo}** expirou.`, 'Continue sem cupom.'],
    cupomEsgotado:     codigo => ['alerta', `O cupom **${codigo}** já atingiu o limite de usos.`, 'Continue sem cupom.'],
    cupomPausado:      codigo => ['alerta', `O cupom **${codigo}** não está disponível no momento.`, 'Continue sem cupom.'],
    cupomDeOutro:      codigo => ['alerta', `O cupom **${codigo}** é pessoal e pertence a outra pessoa.`, 'Continue sem cupom.'],
    cupomOutroProduto: codigo => ['alerta', `O cupom **${codigo}** não vale para este produto.`, 'Continue sem cupom ou escolha outro produto.'],
    cupomReservado:    codigo => ['alerta', `O cupom **${codigo}** está num Pix seu que ainda não foi pago.`, 'Pague ou cancele aquele Pix para usar o cupom aqui.'],
    cupomMinimo:       valor => ['alerta', `Este cupom vale só em compras a partir de ${valor}.`, 'Continue sem cupom.'],
    // Verificar pagamento
    pagamentoNaoEncontrado: ['erro', 'Não encontrei este pagamento.', 'Se você já pagou, seu dinheiro está seguro.', true],
    verificando:       ['info',    'Já estou verificando este pagamento.', 'Aguarde um instante.'],
    pendente:          seg => ['info', 'Ainda não identificamos o pagamento.', `Depois de pagar, a confirmação chega sozinha em até ${seg} segundos.`],
    aprovado:          ['sucesso', 'Pagamento aprovado!', 'Seu produto está sendo entregue.'],
    pago:              ['sucesso', 'Pagamento aprovado!', 'A equipe já foi avisada.'],
    entregue:          ['sucesso', 'Pagamento aprovado e produto entregue!', 'Confira sua DM.'],
    falhou:            ['alerta',  'Pagamento aprovado, mas a entrega falhou.', 'Veja o aviso neste canal: seu pagamento está garantido.'],
    recusado:          ['erro',    'O pagamento foi recusado ou cancelado.', 'Abra um novo carrinho para tentar de novo.'],
    expirado:          ['erro',    'Este Pix expirou.', 'Abra um novo carrinho para gerar outro.'],
    recusadoAvulso:    ['erro',    'O pagamento foi recusado ou cancelado.', 'Peça à equipe para gerar outro Pix.'],
    expiradoAvulso:    ['erro',    'Este Pix expirou.', 'Peça à equipe para gerar outro.'],
    canceladoAvulso:   ['info',    'Esta cobrança foi cancelada.', null],
    soClienteOuDono:   ['alerta',  'Só o cliente desta cobrança ou o dono pode cancelar.', null],
    pixNaoPendente:    ['info',    'Esta cobrança não está mais aguardando pagamento.', null],
    pagoAntesDeCancelarAvulso: ['sucesso', 'O pagamento já tinha sido aprovado, então a cobrança não foi cancelada.', null],
    cancelado:         ['info',    'Esta compra foi cancelada.', null],
    statusDesconhecido: status => ['info', `Status do pagamento: ${status}.`, null],
    semCodigoPix:      ['alerta',  'Não encontrei o código deste Pix.', 'Use o código mostrado no carrinho.'],
    // Nova tentativa de entrega
    soComprador:       ['alerta',  'Só quem fez a compra pode usar este botão.', null],
    jaEntregue:        ['info',    'Este produto já foi entregue.', 'Confira sua DM.'],
    naoAguardaEntrega: ['info',    'Este pagamento não está aguardando nova entrega.', null],
    // Cancelar
    naoCancelaAprovado: ['alerta', 'O pagamento deste carrinho já foi aprovado, então não dá para cancelar.', 'Use **Tentar novamente** no aviso de entrega ou fale com a equipe.'],
    cancelarOcupado:   ['info',    'Estou verificando o pagamento agora.', 'Tente cancelar de novo em alguns segundos.'],
    pagoAntesDeCancelar: ['sucesso', 'Seu pagamento já tinha sido aprovado, então a compra não foi cancelada.', 'Seu produto está sendo entregue.'],
    // Carrinho de antes da atualização
    versaoAntiga:      ['alerta',  'Este carrinho é de uma versão anterior da loja.', 'Clique em **Cancelar** e abra um novo carrinho.'],
  },

  // ─── Reembolso (DM do cliente) ───────────────────────────────────────────
  reembolso: {
    dmTitulo: 'Reembolso realizado',
    dm:       (produto, valor) => `O valor de **${valor}** da compra de **${produto}** foi devolvido para você pelo Pix.`,
    motivo:   motivo => `**Motivo:** ${motivo}`,
    prazo:    'O dinheiro pode levar alguns minutos para aparecer no seu banco.',
  },

  // ─── /darp (DM de quem recebe) ───────────────────────────────────────────
  darp: {
    dmTitulo: produto => `Você recebeu: ${produto}`,
    dm:       produto => `A equipe da loja te enviou o produto **${produto}**. O arquivo está logo abaixo:`,
  },

  // ─── Nova versão de um produto (DM de quem comprou) ───────────────────────
  atualizacao: {
    titulo:        produto => `Atualização: ${produto}`,
    intro:         produto => `Saiu uma nova versão de **${produto}**, que você comprou. Ela já é sua, sem custo nenhum.`,
    novidades:     'O que mudou',
    arquivoAbaixo: 'O arquivo atualizado está logo abaixo:',
  },

  // ─── Suporte (tickets) ───────────────────────────────────────────────────
  // As categorias do menu ficam no constants.js (MOTIVOS_TICKET e MOTIVOS_FECHAMENTO).
  tickets: {
    // Painel
    painelTitulo:     `Suporte ${MARCA.nome}`,
    painelSubtitulo:  'Precisa de ajuda? Abra um atendimento e nossa equipe fala com você num canal só seu.',
    categoriasTitulo: 'Escolha a categoria',
    painelNota:       'Cada pessoa pode ter 1 atendimento aberto por vez. Quanto mais detalhes você mandar, mais rápido resolvemos.',
    placeholder:      '📩 Escolha uma categoria para começar',
    rodape:           `${MARCA.nome} • Suporte`,
    painelCriado:     'Painel de suporte criado!',
    // Canal do atendimento
    nomeCanal: numero => `📩・suporte-${numero}`,
    // Nome próprio de uma categoria (id em MOTIVOS_TICKET); as outras usam o de cima
    nomeCanalPorMotivo: { encomendas: (numero, usuario) => `🛠️・sistema-${usuario}` },
    topico:    (usuario, numero, id) => `Suporte #${numero} • ${usuario} • ${id}`,
    criado:    canal => `Seu atendimento foi aberto em ${canal}.`,
    botaoIr:   'Abrir canal',
    // Cartão do atendimento
    titulo:        numero => `Atendimento #${numero}`,
    boasVindas:    userId => `Olá, <@${userId}>! Já chamamos a equipe. Enquanto isso, conte com detalhes o que aconteceu (prints ajudam bastante).`,
    // Cartão próprio de uma categoria (id em MOTIVOS_TICKET); as outras usam o de cima
    cartaoPorMotivo: {
      encomendas: {
        titulo: numero => `Encomenda de sistema #${numero}`,
        intro:  userId => `Olá, <@${userId}>! Vamos tirar seu sistema do papel. A equipe já foi chamada e fala com você por aqui.`,
        blocos: [
          '### 📝 Conte sobre o seu projeto\n' +
          '- **O que o sistema faz:** as funções principais e como o jogador usa\n' +
          '- **Referências:** vídeos, prints ou jogos parecidos\n' +
          '- **Seu jogo:** o estilo e o que ele já tem pronto\n' +
          '- **Prazo e orçamento:** para quando precisa e quanto pretende investir',
          '### 🧭 Como funciona\n' +
          '1. Você descreve a ideia neste canal\n' +
          '2. A equipe analisa e combina valor e prazo com você\n' +
          '3. O pagamento é por Pix, gerado aqui mesmo\n' +
          '4. O sistema é entregue como combinado',
        ],
      },
    },
    boasVindasIa:  userId => `Olá, <@${userId}>! Conte com detalhes o que você precisa.\nVocê começa com nosso atendimento especializado por robô. Se ele não conseguir resolver, a equipe é chamada.`,
    // IA do suporte
    triagem:          'Triagem',
    triagemIa:        '🤖 Atendimento especializado por robô',
    triagemEquipe:    '🙋 Com a equipe',
    botaoEquipe:      'Falar com a equipe',
    iaChamouEquipe:   (cargos, motivo) => `🔔 ${cargos} este atendimento precisa da equipe.${motivo ? `\n-# Motivo: ${motivo}` : ''}`,
    iaJaComEquipe:    ['info',   'Este atendimento já está com a equipe.'],
    iaSoAutor:        ['erro',   'Só quem abriu o atendimento pode chamar a equipe por aqui.'],
    iaAvaliando:      ['info',   'Recebi seu pedido. Vou ver se consigo resolver por aqui.', 'Se for algo que só a equipe resolve, ela será chamada neste canal.'],
    iaConteAntes:     ['info',   'Antes de chamar a equipe, escreva aqui no canal o que você precisa ou o que não funcionou.', 'Se o atendimento automatizado não conseguir resolver, a equipe será chamada.'],
    iaLimite:         'O suporte automatizado já respondeu várias vezes neste atendimento',
    iaIndisponivel:   'O suporte automatizado não conseguiu responder agora',
    iaEquipeEntrou:   'Alguém da equipe entrou na conversa',
    categoria:     'Categoria',
    atendente:     'Atendente',
    abertoEm:      'Aberto',
    aguardando:    '*ninguém ainda*',
    botaoAssumir:  'Atender',
    botaoAssumido: 'Em atendimento',
    botaoConfig:   'Gerenciar',
    botaoFechar:   'Encerrar',
    // Últimas compras (só em "Problema com compra")
    comprasTitulo:   'Compras recentes deste membro',
    semCompras:      'Nenhuma compra encontrada com esta conta.',
    comprasNota:     'Dados do momento em que o atendimento foi aberto.',
    compraSemNumero: 'Pix',
    compraGratis:    'grátis',
    statusCompra: {
      pix:         '⏳ Pix aguardando pagamento',
      pago:        '✅ Pago',
      entregando:  '📦 Pago, entregando',
      falhou:      '⚠️ Pago, entrega falhou',
      entregue:    '✅ Entregue',
      reembolsada: '↩️ Reembolsada',
    },
    // Inatividade
    avisoInatividade:   (userId, seg) => `⏰ <@${userId}>, este atendimento está parado. Se ninguém mandar mensagem, ele será encerrado <t:${seg}:R>.`,
    fechadoInatividade: (horas, seg) => `⌛ Atendimento encerrado por ficar ${horas} horas sem mensagens.\n-# Este canal some em ${seg} segundos.`,
    // Ranking da staff (chat da staff, toda semana, e /ticket ranking)
    ranking: {
      titulo:       'Ranking do suporte',
      periodo:      (dias, seg) => `Atendimentos encerrados nos últimos ${dias} dias (desde <t:${seg}:d>)`,
      atendimentos: n => (n === 1 ? 'atendimento' : 'atendimentos'),
      total:        'Atendimentos encerrados',
      notaGeral:    'Nota média do suporte',
      semAtendente: 'Encerrados sem ninguém assumir',
      vazio:        'Nenhum atendimento assumido no período.',
      legenda:      '⭐ nota média dada pelos membros · ⏱️ tempo médio até clicar em Atender',
    },
    assumiu:       (staffId, userId) => `🙋 <@${staffId}> vai cuidar do seu caso a partir de agora, <@${userId}>.`,
    // Gerenciar
    configTitulo:         'Gerenciar atendimento',
    configSubtitulo:      'Libere ou tire o acesso de alguém a este canal.',
    placeholderAdicionar: '➕ Dar acesso a um membro',
    placeholderRemover:   '➖ Tirar o acesso de um membro',
    adicionado: (por, alvo) => `➕ <@${alvo}> agora tem acesso a este atendimento (por <@${por}>).`,
    removido:   (por, alvo) => `➖ <@${alvo}> não tem mais acesso a este atendimento (por <@${por}>).`,
    // Encerrar
    fecharTitulo:      'Encerrar atendimento',
    fecharSubtitulo:   'Antes de encerrar, diga o porquê:',
    placeholderFechar: 'Motivo do encerramento',
    fechando:          'Encerrando o atendimento...',
    fechadoPelaIa: (motivo, seg) => `🔒 Atendimento encerrado · **${motivo}**\n-# Este canal some em ${seg} segundos. Se precisar, abra outro pelo painel de suporte.`,
    fechadoPor: (por, motivo, seg) => `🔒 <@${por}> encerrou este atendimento · **${motivo}**\n-# Este canal some em ${seg} segundos.`,
    // Avaliação na DM de quem abriu (mesmo fluxo da avaliação de compra)
    avTitulo:        'Avalie nosso suporte',
    avPedido:        numero => `Seu atendimento **#${numero}** foi encerrado.\nQue nota você dá para ele, de **1 a 5**?`,
    avEncerramento:  motivo => `Encerrado como: ${motivo}`,
    avRodape:        'Leva só alguns segundos e ajuda a gente a melhorar!',
    avModalExemplo:  'O que achou do atendimento? O que podemos melhorar?',
    // Post no canal público de avaliações do suporte
    postTitulo:      numero => `Avaliação do suporte・#${numero}`,
    postAtendente:   'Atendente',
    postMotivo:      'Categoria',
    semAtendente:    'Ninguém assumiu',
    atendenteRobo:   '🤖 Suporte automatizado', // quando o próprio robô encerra
    // Nome no anúncio público, quando não há uma descrição única nos /pix pagos do ticket
    vendaSemNome:    'Sistema sob encomenda',
    // Avisos [tipo, texto, próximo passo]
    jaAberto:        canal => ['alerta', `Você já tem um atendimento aberto: ${canal}`, 'Continue a conversa por lá.'],
    indisponivel:    ['erro',   'Não consegui abrir seu atendimento agora.', 'Tente de novo daqui a pouco ou chame alguém da equipe.'],
    soStaff:         ['erro',   'Só a equipe de suporte pode usar este botão.'],
    naoEncontrado:   ['alerta', 'Este atendimento já foi encerrado.', 'Se ainda precisar de ajuda, abra outro pelo painel de suporte.'],
    jaAssumido:      staffId => ['info', `<@${staffId}> já está cuidando deste atendimento.`],
    semPermissao:    ['erro',   'Só a equipe pode encerrar o atendimento.', 'Se já resolveu, é só avisar aqui no canal.'],
    jaFechando:      ['info',   'Este atendimento já está sendo encerrado.'],
    naoRemoverAutor: ['alerta', 'Quem abriu o atendimento não pode perder o acesso.'],
    naoAdicionarBot: ['alerta', 'Bots não podem entrar no atendimento.'],
  },

  // ─── Verificação de inscrito no YouTube ──────────────────────────────────
  youtube: {
    // Painel
    painelTitulo:    'Verificação de inscrito',
    painelSubtitulo: canal => `Comprove que você é inscrito no canal **${canal}** e receba o cargo de Inscrito na hora.`,
    comoFuncionaTitulo: 'Como funciona',
    comoFunciona: (nome, url) => [
      `Inscreva-se no canal [${nome}](${url})`,
      'Tire um print mostrando o canal e o botão **Inscrito**',
      'Clique em **Verificar inscrição** e envie o print',
      'A análise é automática e o cargo sai na hora',
    ],
    dicasTitulo: 'Dicas para o print',
    dicas: mb => [
      'Mostre o **nome do canal** e o botão **Inscrito** na mesma imagem',
      'Vale print do celular ou do computador, sem cortes nem edições',
      `PNG, JPG ou WEBP, até ${mb} MB`,
    ],
    botaoVerificar: 'Verificar inscrição',
    botaoCanal:     'Abrir canal',
    rodape:         'Verificação automática',
    painelCriado:   'Painel de verificação criado!',
    // Formulário
    modalTitulo:    'Verificar inscrição',
    modalTexto:     nome => `Envie um print da tela mostrando que você está **inscrito** no canal **${nome}**.`,
    modalCampo:     'Print da inscrição',
    modalDescricao: mb => `PNG, JPG ou WEBP, até ${mb} MB.`,
    // Resultado
    analisandoTitulo: 'Analisando comprovante...',
    analisando:       'Isso costuma levar poucos segundos.',
    aprovadoTitulo:   'Inscrição verificada!',
    aprovado:         cargoId => `Você recebeu o cargo <@&${cargoId}>. Obrigado por se inscrever!`,
    recusadoTitulo:   'Não consegui confirmar sua inscrição',
    recusado:         motivo => `**Motivo:** ${motivo}`,
    semMotivo:        'A análise não explicou o motivo. Envie um print mais nítido, mostrando o canal e o botão Inscrito.',
    tenteDeNovo:      seg => `Você pode tentar de novo em ${seg} segundos, com um novo print.`,
    // Revisão manual (zona cinza)
    emRevisaoTitulo:  'Seu print foi para a equipe',
    emRevisaoTexto:   'A análise automática não teve certeza suficiente, então alguém da equipe vai conferir seu print. ' +
                      'Você recebe o resultado por DM.\n-# Mantenha as mensagens diretas do servidor abertas para receber a resposta.',
    revisaoStaff:     conf => `A IA viu a inscrição sem sinal de fraude, mas com confiança de **${conf}** (abaixo do mínimo para aprovar sozinha). Confira o print e decida.`,
    botaoAprovar:     'Aprovar',
    botaoRecusar:     'Recusar',
    recusaModalTitulo:  'Recusar verificação',
    recusaModalCampo:   'Motivo (a pessoa recebe por DM)',
    recusaModalExemplo: 'Ex.: o print não mostra o botão Inscrito',
    dmRevisaoAprovada:  cargo => `A equipe conferiu seu print e confirmou a inscrição. Você recebeu o cargo **${cargo}**. Obrigado por se inscrever!`,
    dmRevisaoRecusada:  motivo => `A equipe conferiu seu print e não conseguiu confirmar a inscrição.${motivo ? `\n**Motivo:** ${motivo}` : ''}\n` +
                        '-# Você pode tentar de novo com um print novo, mostrando o nome do canal e o botão Inscrito.',
    decisaoAprovada:  staffId => `✅ Aprovado por <@${staffId}>`,
    decisaoRecusada:  (staffId, motivo) => `❌ Recusado por <@${staffId}>${motivo ? `: ${motivo}` : ''}`,
    // Avisos [tipo, texto, próximo passo]
    jaVerificado:   ['sucesso', 'Você já é um inscrito verificado!'],
    cargoDevolvido: cargoId => ['sucesso', `Você já tinha sido verificado. Devolvi o cargo <@&${cargoId}>.`],
    cooldown:       seg => ['alerta', `Aguarde ${seg} segundos para tentar de novo.`],
    emAnalise:      ['info',  'Seu print anterior ainda está em análise.', 'Aguarde o resultado.'],
    emRevisao:      ['info',  'Seu print está com a equipe para revisão.', 'Você recebe o resultado por DM.'],
    revisaoDecidida: ['info', 'Esta verificação já foi decidida.'],
    soStaff:        ['erro',  'Só a equipe pode decidir as verificações.'],
    indisponivel:   ['erro',  'A verificação está indisponível no momento.', 'Tente de novo mais tarde.'],
    tipoInvalido:   ['erro',  'Envie uma imagem PNG, JPG ou WEBP.'],
    grandeDemais:   mb => ['erro', `A imagem passa de ${mb} MB.`, 'Envie um print menor.'],
    ocupado:        seg => ['alerta', 'Muitas verificações acontecendo agora.', `Tente de novo em ${seg} segundos. Seu print não foi analisado, então não conta como tentativa.`],
    erroAnalise:    ['erro',  'Não consegui analisar seu print agora.', 'Tente de novo em instantes.'],
    erroCargo:      ['alerta', 'Sua inscrição foi confirmada, mas não consegui entregar o cargo.', 'A equipe já foi avisada e vai resolver.'],
  },

  // ─── Mensagem de ano novo ─────────────────────────────────────────────────
  anoNovo: {
    abertura:
      '# O próximo projeto do canal pode ser ideia sua 👀\n' +
      'Mas antes: **feliz ano novo, pessoal!** 🎆',
    corpo:
      'Obrigado a todo mundo que assistiu, comentou e participou do servidor em 2026. ' +
      'Fazer vídeo e sistema pra Roblox dá trabalho, e ver vocês acompanhando faz valer a pena.\n\n' +
      'Em 2027 tem mais vídeo e mais projeto de Roblox chegando. ' +
      '***Clica no botão e manda o que você quer ver no canal!***\n\n' +
      'Bom ano pra todos e suas famílias.',
    botao:  'Enviar minha sugestão',
    rodape: 'Mensagem de Shai, enviada pelo bot',
  },
};
