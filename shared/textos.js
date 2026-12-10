// shared/textos.js
// Todos os textos que o CLIENTE vê, num lugar só. Para mudar uma frase do bot,
// mexa aqui. Textos com valores variáveis são funções.
const { EMOJIS, ICONE } = require('./theme');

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
    entregue:          ['sucesso', 'Pagamento aprovado e produto entregue!', 'Confira sua DM.'],
    falhou:            ['alerta',  'Pagamento aprovado, mas a entrega falhou.', 'Veja o aviso neste canal: seu pagamento está garantido.'],
    recusado:          ['erro',    'O pagamento foi recusado ou cancelado.', 'Abra um novo carrinho para tentar de novo.'],
    expirado:          ['erro',    'Este Pix expirou.', 'Abra um novo carrinho para gerar outro.'],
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
};
