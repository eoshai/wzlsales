// modules/comandos/pix.js
// /pix: cobrança avulsa no canal atual (ex.: sistema sob encomenda). Usa a mesma
// verificação automática do carrinho, mas sem produto da loja, entrega
// automática nem fechamento do canal (reg.avulso, ver servicos/pagamentos.js).
const { SlashCommandBuilder } = require('discord.js');
const telas = require('../telas');
const { reais, lerReais } = require('../ui');
const { pagamentos, salvarPagamentos } = require('../dados/armazenamento');
const { ticketDoCanal } = require('../dados/tickets');
const { responder } = require('../nucleo/discord');
const { logStaff, camposPagamento } = require('../nucleo/logs');
const { criarCobrancaPix } = require('../servicos/mercadopago');
const { comando, VALOR_INVALIDO } = require('./base');
const { Cores, CATEGORIA_VENDAS_ID, PIX_COMANDO_VALIDADE_MIN } = require('../../shared/constants');

const pix = comando(new SlashCommandBuilder()
  .setName('pix')
  .setDescription('Gera um Pix no canal atual, com QR Code e copia e cola (Admin)')
  .addStringOption(o => o.setName('preco').setDescription('Valor em reais (ex.: 49,99)').setRequired(true))
  .addStringOption(o => o.setName('descricao').setDescription('Sobre o que é o produto').setMaxLength(150).setRequired(true))
  .addUserOption(o => o.setName('cliente').setDescription('Quem vai pagar (num ticket, o padrão é quem abriu)'))
  .addIntegerOption(o => o.setName('validade').setDescription(`Minutos até o Pix expirar (padrão: ${PIX_COMANDO_VALIDADE_MIN})`)
    .setMinValue(30).setMaxValue(1440)),
async interaction => {
  const valor   = lerReais(interaction.options.getString('preco'));
  const cliente = interaction.options.getUser('cliente');
  const userId  = cliente?.id ?? ticketDoCanal(interaction.channelId)?.userId;
  if (!valor)       return responder(interaction, VALOR_INVALIDO);
  if (!userId)      return responder(interaction, 'Este canal não é um ticket aberto: informe quem vai pagar na opção `cliente`.');
  if (cliente?.bot) return responder(interaction, 'Não dá para cobrar um bot.');
  // Carrinhos se apagam sozinhos e levariam a cobrança junto
  if (interaction.channel?.parentId === CATEGORIA_VENDAS_ID) return responder(interaction, 'Não use o `/pix` dentro de um carrinho: use num ticket ou em outro canal.');
  // Sem isto, o bot não conseguiria mostrar a confirmação depois
  if (!interaction.appPermissions.has(['ViewChannel', 'SendMessages', 'ReadMessageHistory'])) {
    return responder(interaction, 'Preciso das permissões **Ver canal**, **Enviar mensagens** e **Ver histórico de mensagens** neste canal.');
  }

  const resposta = await interaction.deferReply({ withResponse: true });
  const agora = Date.now();
  const reg = {
    id:            null,
    avulso:        true,
    geradoPor:     interaction.user.id,
    userId,
    guildId:       interaction.guildId,
    canalId:       interaction.channelId,
    mensagemId:    resposta.resource.message.id,
    produto:       { id: null, nome: interaction.options.getString('descricao').trim() || 'Pagamento', tipo: 'avulso' },
    valorOriginal: valor,
    valorFinal:    valor,
    criadoEm:      agora,
    expiraEm:      agora + (interaction.options.getInteger('validade') ?? PIX_COMANDO_VALIDADE_MIN) * 60_000,
    status:        'pendente',
    contabilizado: false,
  };

  let cobranca;
  try {
    cobranca = await criarCobrancaPix(reg);
  } catch (e) {
    const detalhe = e.response?.data ? JSON.stringify(e.response.data) : e.message;
    console.error('[Vendas/Pix] Erro ao criar cobrança do /pix:', detalhe);
    logStaff(Cores.erro, '🛑 Erro ao gerar Pix (/pix)', { Cliente: `<@${userId}>`, Descrição: reg.produto.nome, Valor: reais(valor) },
      `\`\`\`${detalhe.slice(0, 900)}\`\`\``);
    await interaction.deleteReply().catch(() => {}); // a resposta pública sai; o erro vai em privado
    return responder(interaction, 'O Mercado Pago recusou a cobrança. O motivo está no log da staff.');
  }

  reg.id = cobranca.payment_id;
  reg.pixCopiaCola = cobranca.pix_copia_cola; // para o botão "Copiar código"
  pagamentos()[reg.id] = reg;
  salvarPagamentos();
  await interaction.editReply(telas.telaPix(reg, cobranca));
  logStaff(Cores.padrao, '💠 Pix gerado (/pix)', camposPagamento(reg));
});

module.exports = { pix };
