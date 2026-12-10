// modules/comandos/vendas.js
// /vendas painel | bloquear | abrir | relatorio | reembolsar e /darp
// (/darp fica separado: é da staff com CARGO_DARP_ID, não só dos donos)
const { SlashCommandBuilder } = require('discord.js');
const telas = require('../telas');
const { EFEMERO, reais } = require('../ui');
const TX = require('../../shared/textos');
const { gravar, buscarProduto, loja } = require('../dados/armazenamento');
const { acharVenda } = require('../dados/historico');
const { montarAttachment } = require('../dados/arquivos');
const { responder, ehDono } = require('../nucleo/discord');
const { logStaff, logAdmin } = require('../nucleo/logs');
const { filaArquivos } = require('../nucleo/fila');
const { produtoDisponivel } = require('../servicos/estoque');
const { reembolsarMP } = require('../servicos/mercadopago');
const { aplicarReembolso } = require('../servicos/reembolsos');
const { PERIODOS, embedRelatorio } = require('../servicos/relatorio');
const { comando, subcomando, grupo } = require('./base');
const { Cores, CARGO_DARP_ID } = require('../../shared/constants');

const darp = comando(new SlashCommandBuilder()
  .setName('darp')
  .setDescription('[STAFF] Envia o arquivo de um produto na DM de um usuário')
  .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
  .addUserOption(o => o.setName('usuario').setDescription('Quem vai receber o arquivo na DM').setRequired(true)),
async interaction => {
  // Pode usar: quem tem o cargo do /darp ou os donos
  if (!interaction.member?.roles.cache.has(CARGO_DARP_ID) && !ehDono(interaction.user.id)) {
    return responder(interaction, 'Você não tem permissão para usar este comando.');
  }
  const destino = interaction.options.getUser('usuario');
  const produto = buscarProduto(interaction.options.getInteger('id'));
  if (destino.bot)                 return responder(interaction, 'Não dá para enviar produtos para um bot.');
  if (!produto)                    return responder(interaction, 'Produto não encontrado.');
  if (produto.tipo !== 'anexo')    return responder(interaction, `O produto **${produto.nome}** não é um arquivo.${produto.tipo === 'chave' ? ' Para chaves, veja `/estoque ver`.' : ''}`);
  if (!produtoDisponivel(produto)) return responder(interaction, `O produto **${produto.nome}** não tem arquivo configurado.`);

  await interaction.deferReply({ flags: EFEMERO });

  // Mesma fila das entregas: um arquivo por vez na RAM
  const erro = await filaArquivos(async () => {
    let anexo;
    try { anexo = await montarAttachment(produto); }
    catch (e) { console.error('[darp] Erro ao carregar arquivo:', e.message); }
    if (!anexo) return `Erro: não consegui carregar o arquivo de **${produto.nome}**.`;

    try {
      await destino.send(telas.dmDarp(produto, anexo));
    } catch (e) {
      return e.code === 50007
        ? `<@${destino.id}> está com a DM fechada. Peça para ativar **Mensagens diretas** nas configurações de privacidade do servidor e tente de novo.`
        : `Erro ao enviar a DM: ${e.message}`;
    }
    return null;
  });
  if (erro) return interaction.editReply(erro);

  console.log(`[darp] ${interaction.user.username} (${interaction.user.id}) enviou "${produto.nome}" para ${destino.username} (${destino.id})`);
  logStaff(Cores.aviso, '📤 Produto enviado manualmente (/darp)', {
    'Enviado por':  `<@${interaction.user.id}>`,
    'Para':         `<@${destino.id}>`,
    Produto:        `${produto.nome} (ID ${produto.id})`,
    Canal:          `<#${interaction.channelId}>`,
  });
  await interaction.editReply(`✅ **${produto.nome}** enviado na DM de <@${destino.id}>.`);
}, { dono: false });

// ─── /vendas ───────────────────────────────────────────────────────────────
const painel = subcomando(s => s
  .setName('painel')
  .setDescription('Cria o painel de vendas no canal atual'),
async interaction => {
  await interaction.channel.send(telas.telaPainel(interaction.guildId));
  await responder(interaction, TX.painel.criado);
});

const bloquearVendas = subcomando(s => s
  .setName('bloquear')
  .setDescription('Paralisa as vendas até o /vendas abrir')
  .addStringOption(o => o.setName('motivo').setDescription('Aparece para os clientes (ex.: "Manutenção")').setMaxLength(200)),
async interaction => {
  const motivo = interaction.options.getString('motivo');
  const l = loja();
  const jaFechada = l.fechada;
  Object.assign(l, { fechada: true, motivo: motivo ?? null, por: interaction.user.id, em: Date.now() });
  gravar('loja', l);
  logAdmin(interaction, jaFechada ? 'Motivo do fechamento alterado' : '🔒 Vendas paralisadas', { Motivo: motivo });
  await responder(interaction, `🔒 Vendas paralisadas${motivo ? ` (motivo: ${motivo})` : ''}.\n` +
    'Ninguém abre carrinho nem gera Pix novo. Pix que já foram gerados continuam valendo e são entregues normalmente. Use `/vendas abrir` para reabrir.');
});

const abrirVendas = subcomando(s => s
  .setName('abrir')
  .setDescription('Reabre as vendas depois do /vendas bloquear'),
async interaction => {
  const l = loja();
  if (!l.fechada) return responder(interaction, 'As vendas já estão abertas.');
  const desde = l.em;
  gravar('loja', { fechada: false });
  logAdmin(interaction, '🔓 Vendas reabertas', { 'Fechada desde': desde && `<t:${Math.floor(desde / 1000)}:f>` });
  await responder(interaction, '🔓 Vendas reabertas!');
});

const relatorio = subcomando(s => s
  .setName('relatorio')
  .setDescription('Relatório de vendas e faturamento')
  .addStringOption(o => o.setName('periodo').setDescription('Período (padrão: este mês)')
    .addChoices(...Object.entries(PERIODOS).map(([value, name]) => ({ name, value })))),
async interaction => {
  const periodo = interaction.options.getString('periodo') ?? 'mes';
  await interaction.reply({ embeds: [embedRelatorio(periodo)], flags: EFEMERO });
});

const reembolsar = subcomando(s => s
  .setName('reembolsar')
  .setDescription('Devolve o dinheiro de uma venda pelo Mercado Pago')
  .addStringOption(o => o.setName('venda').setDescription('Nº do pedido ou ID do pagamento (estão no comprovante e no log)').setRequired(true))
  .addStringOption(o => o.setName('motivo').setDescription('Aparece para o cliente na DM').setMaxLength(300))
  .addBooleanOption(o => o.setName('remover_cargo').setDescription('Produto de cargo: tirar o cargo do cliente (padrão: sim)')),
async interaction => {
  const venda = acharVenda(interaction.options.getString('venda'));
  const motivo = interaction.options.getString('motivo');
  if (!venda) return responder(interaction, 'Venda não encontrada. Use o nº do pedido ou o ID do pagamento (vendas anteriores a esta atualização só aparecem se forem dos últimos 30 dias).');
  if (venda.reembolso) return responder(interaction, `Essa venda já foi reembolsada <t:${Math.floor(venda.reembolso.em / 1000)}:R>.`);
  if (venda.gratis) return responder(interaction, 'Essa venda foi um resgate grátis: não há valor para devolver.');
  await interaction.deferReply({ flags: EFEMERO });

  try {
    await reembolsarMP(venda.id);
  } catch (e) {
    const detalhe = e.response?.data?.message ?? e.message;
    logStaff(Cores.erro, '🛑 Reembolso recusado pelo Mercado Pago', { Pagamento: `\`${venda.id}\``, Erro: detalhe, Por: `<@${interaction.user.id}>` });
    return interaction.editReply(`O Mercado Pago recusou o reembolso: \`${detalhe}\`\nMotivos comuns: saldo insuficiente na conta, pagamento com mais de 180 dias ou já reembolsado no painel.`);
  }

  const r = await aplicarReembolso(venda, {
    origem: 'comando', motivo, porId: interaction.user.id,
    removerCargo: interaction.options.getBoolean('remover_cargo') ?? true,
  });
  if (!r) return interaction.editReply('Reembolso feito no Mercado Pago (a verificação automática já tinha registrado).');
  const linhas = [
    `↩️ **${reais(venda.valorFinal)}** devolvido a <@${venda.userId}> (${venda.produtoNome}).`,
    r.comissao && `Comissão de ${reais(r.comissao.valor)} estornada${r.comissao.paga ? ' (já paga: será descontada no próximo /comissao pagar)' : ''}.`,
    r.cargoRemovido && `Cargo removido: ${r.cargoRemovido}.`,
    r.avisado ? 'Cliente avisado por DM.' : 'Não consegui avisar o cliente por DM.',
  ].filter(Boolean);
  await interaction.editReply(linhas.join('\n'));
});

const vendas = grupo('vendas', 'Painel, abertura da loja, relatório e reembolsos (Admin)',
  [painel, bloquearVendas, abrirVendas, relatorio, reembolsar]);

module.exports = { vendas, darp };
