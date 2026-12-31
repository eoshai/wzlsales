// modules/interacoes/pagamento.js
// Botões do pagamento: Pagar, Verificar agora, Copiar código, Tentar novamente e
// Cancelar (do carrinho e da cobrança do /pix).
const telas = require('../telas');
const TX = require('../../shared/textos');
const { ID } = require('../ids');
const { EFEMERO, reais, ehV2 } = require('../ui');
const { pagamentos, salvarPagamentos } = require('../dados/armazenamento');
const { avisar, editarAviso, responder, ehDono, apagarCanalDepois } = require('../nucleo/discord');
const { logStaff, camposPagamento } = require('../nucleo/logs');
const { criarCobrancaPix } = require('../servicos/mercadopago');
const { estoqueLivre, motivoNaoEntregavel } = require('../servicos/estoque');
const { validarCupom } = require('../servicos/cupons');
const { impedimentoDeCompra } = require('../servicos/bloqueios');
const { pagamentoAbertoDoCanal, verificarPagamento, processarAprovado, cancelarPendente } = require('../servicos/pagamentos');
const { tentarEntrega } = require('../servicos/entrega');
const { estadoDe, produtoDoPasso, calcularPreco, telaProdutoPara } = require('../carrinho/estado');
const { Cores, PIX_EXPIRACAO_SEG, TEMPO_FECHAR_CANAL_SEG } = require('../../shared/constants');

async function handlePagar(interaction, produtoId) {
  const produto = produtoDoPasso(interaction, produtoId);
  if (!produto) return avisar(interaction, TX.avisos.produtoPerdido);
  if (pagamentoAbertoDoCanal(interaction.channelId)) return avisar(interaction, TX.avisos.pixEmAndamento);
  const impedimento = impedimentoDeCompra(interaction.user.id);
  if (impedimento) return avisar(interaction, impedimento);
  if (estoqueLivre(produto) === 0) return avisar(interaction, TX.avisos.produtoEsgotado);

  const motivo = await motivoNaoEntregavel(produto, interaction.guild);
  if (motivo) {
    // O cliente não vê o motivo técnico; a staff vê no log
    logStaff(Cores.aviso, '⚠️ Venda bloqueada: produto não pode ser entregue',
      { Cliente: `<@${interaction.user.id}>`, Produto: `${produto.nome} (ID ${produto.id})`, Motivo: motivo });
    return avisar(interaction, TX.avisos.produtoIndisponivel);
  }

  const estado = estadoDe(interaction.channelId);
  if (estado.cupomCodigo) {
    const cupom = validarCupom(estado.cupomCodigo, interaction.user.id, produto);
    if (cupom.motivo) {
      delete estado.cupomCodigo;
      delete estado.descontoCupom;
      return interaction.update(telaProdutoPara(produto, estado, interaction.member, TX.produto.cupomRemovido(cupom.motivo[1])));
    }
  }

  const preco = calcularPreco(produto, estado, interaction.member);
  const reg = {
    id:            null,
    userId:        interaction.user.id,
    guildId:       interaction.guildId,
    canalId:       interaction.channelId,
    mensagemId:    interaction.message.id,
    produto:       { id: produto.id, nome: produto.nome, tipo: produto.tipo },
    valorOriginal: produto.valor,
    valorFinal:    preco.valorFinal,
    descontoTotal: preco.total,
    promocao:      preco.promo ? preco.base : null, // preço promocional usado, se havia promoção
    cupomCodigo:   estado.cupomCodigo ?? null,
    staffId:       estado.staffId ?? null,
    codigoComissao: estado.codigoComissao ?? null,
    gratis:        preco.gratis,
    criadoEm:      Date.now(),
    expiraEm:      Date.now() + PIX_EXPIRACAO_SEG * 1000,
    status:        'pendente',
    contabilizado: false,
  };

  // Cupom de 100%: entrega direto, sem Pix.
  if (preco.gratis) {
    reg.id = `gratis_${reg.criadoEm}_${reg.userId}`;
    pagamentos()[reg.id] = reg;
    salvarPagamentos();
    await interaction.update(telas.estado('resgatando'));
    await processarAprovado(reg);
    return;
  }

  await interaction.update(telas.estado('gerandoPix'));

  let cobranca;
  try {
    cobranca = await criarCobrancaPix(reg);
  } catch (e) {
    const detalhe = e.response?.data ? JSON.stringify(e.response.data) : e.message;
    console.error('[Vendas/Pix] Erro ao criar cobrança:', detalhe);
    logStaff(Cores.erro, '🛑 Erro ao gerar Pix', { Cliente: `<@${reg.userId}>`, Produto: reg.produto.nome, Valor: reais(reg.valorFinal) },
      `O Mercado Pago recusou a cobrança. Confira o \`MP_TOKEN\` e a chave Pix da conta.\n\`\`\`${detalhe.slice(0, 900)}\`\`\``);
    return interaction.editReply(telaProdutoPara(produto, estado, interaction.member, TX.produto.erroPix));
  }

  reg.id = cobranca.payment_id;
  reg.pixCopiaCola = cobranca.pix_copia_cola; // para o botão "Copiar código"
  pagamentos()[reg.id] = reg;
  salvarPagamentos();
  await interaction.editReply(telas.telaPix(reg, cobranca));
  logStaff(Cores.padrao, '💠 Pix gerado', camposPagamento(reg));
}

async function handleVerificar(interaction) {
  const id = interaction.customId.slice(ID.VERIFICAR.length).split('_').pop();
  await interaction.deferReply({ flags: EFEMERO });

  const reg = pagamentos()[id];
  if (!reg) return editarAviso(interaction, TX.avisos.pagamentoNaoEncontrado);

  const status = await verificarPagamento(id);
  await interaction.editReply(telas.avisoVerificar(status, { edicao: true, avulso: Boolean(reg.avulso) }));
}

/** Manda só o código Pix, em privado, para copiar fácil no celular. */
async function handleCopiar(interaction) {
  const reg = pagamentos()[interaction.customId.slice(ID.COPIAR.length)];
  if (!reg?.pixCopiaCola) return avisar(interaction, TX.avisos.semCodigoPix);
  await responder(interaction, reg.pixCopiaCola); // só o código, para copiar fácil
}

async function handleReentregar(interaction) {
  const reg = pagamentos()[interaction.customId.slice(ID.REENTREGAR.length)];
  if (!reg) return avisar(interaction, TX.avisos.pagamentoNaoEncontrado);
  if (interaction.user.id !== reg.userId && !ehDono(interaction.user.id)) {
    return avisar(interaction, TX.avisos.soComprador);
  }
  if (reg.status === 'entregue') return avisar(interaction, TX.avisos.jaEntregue);
  if (reg.status !== 'falhou')   return avisar(interaction, TX.avisos.naoAguardaEntrega);

  await interaction.deferUpdate();
  // Tira o botão. No formato novo, a tela inteira são componentes: redesenha sem o botão.
  const semBotao = ehV2(interaction.message) ? telas.falhaEntrega(reg, reg.motivoFalha, false) : { components: [] };
  await interaction.message.edit(semBotao).catch(() => {});
  await tentarEntrega(reg);
}

async function handleCancelar(interaction) {
  const reg = pagamentoAbertoDoCanal(interaction.channelId);

  if (reg && reg.status !== 'pendente') {
    return avisar(interaction, TX.avisos.naoCancelaAprovado);
  }

  // A própria mensagem do carrinho vira o aviso de cancelamento (sem botões)
  await interaction.deferUpdate();

  if (reg) {
    const resultado = await cancelarPendente(reg);

    if (resultado === null) return avisar(interaction, TX.avisos.cancelarOcupado);
    if (resultado !== 'cancelado') return avisar(interaction, TX.avisos.pagoAntesDeCancelar);
    logStaff(Cores.aviso, '🚫 Compra cancelada pelo cliente (Pix cancelado)', camposPagamento(reg));
  } else {
    logStaff(Cores.aviso, '🚫 Carrinho cancelado', { Por: `<@${interaction.user.id}>`, Carrinho: `#${interaction.channel?.name ?? interaction.channelId}` });
  }

  await interaction.editReply(ehV2(interaction.message) ? telas.estado('cancelado') : telas.estadoClassico('cancelado'));
  apagarCanalDepois(interaction.channelId, TEMPO_FECHAR_CANAL_SEG);
}

/** Cancelar da cobrança do /pix: só o cliente ou o dono, e o canal continua aberto. */
async function handleCancelarPix(interaction) {
  const reg = pagamentos()[interaction.customId.slice(ID.CANCELAR_PIX.length)];
  if (!reg) return avisar(interaction, TX.avisos.pagamentoNaoEncontrado);
  if (interaction.user.id !== reg.userId && !ehDono(interaction.user.id)) return avisar(interaction, TX.avisos.soClienteOuDono);
  if (reg.status !== 'pendente') return avisar(interaction, TX.avisos.pixNaoPendente);

  await interaction.deferUpdate();
  const resultado = await cancelarPendente(reg);
  if (resultado === null) return avisar(interaction, TX.avisos.cancelarOcupado);
  if (resultado === 'aprovado') return avisar(interaction, TX.avisos.pagoAntesDeCancelarAvulso);
  if (resultado !== 'cancelado') return avisar(interaction, TX.avisos.pixNaoPendente);
  logStaff(Cores.aviso, '🚫 Cobrança do /pix cancelada', { ...camposPagamento(reg), 'Cancelada por': `<@${interaction.user.id}>` });
  await interaction.editReply(telas.estado('canceladoAvulso'));
}

module.exports = { handlePagar, handleVerificar, handleCopiar, handleReentregar, handleCancelar, handleCancelarPix };
