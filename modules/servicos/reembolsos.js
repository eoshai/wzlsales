// modules/servicos/reembolsos.js
// REEMBOLSOS
// Dois caminhos levam a aplicarReembolso():
//   • /vendas reembolsar: devolve o dinheiro pelo Mercado Pago e aplica na hora;
//   • verificarReembolsosMP(): a cada VERIFICAR_REEMBOLSOS_MIN, procura no
//     Mercado Pago pagamentos reembolsados (pelo painel do MP), contestados
//     pelo banco do cliente (chargeback) ou em disputa.
// Aplicar = marcar a venda, estornar a comissão, devolver o uso do cupom,
// tirar o cargo vendido e avisar o cliente e a staff. Arquivos e chaves já
// enviados não têm como voltar.
const telas = require('../telas');
const { reais } = require('../ui');
const {
  gravar, cupons, comissoes, pagamentos, salvarPagamentos, bloqueados, buscarProduto,
} = require('../dados/armazenamento');
const { buscarVenda, salvarVendas } = require('../dados/historico');
const { bot } = require('../nucleo/bot');
const { buscarCargo, buscarMembro } = require('../nucleo/discord');
const { logStaff } = require('../nucleo/logs');
const { comTrava } = require('./travas');
const { MP_TOKEN, pagamentosAtualizados } = require('./mercadopago');
const { bloquearUsuario } = require('./bloqueios');
const { aplicarNiveis } = require('./niveis');
const { Cores, BLOQUEAR_EM_CONTESTACAO } = require('../../shared/constants');

const ORIGEM_REEMBOLSO = {
  comando:      'Reembolso pelo /vendas reembolsar',
  mercadopago:  'Reembolso feito no Mercado Pago',
  contestacao:  'Contestação (chargeback) pelo banco do cliente',
};

/**
 * Aplica um reembolso já feito no Mercado Pago. Idempotente: uma venda só é
 * reembolsada uma vez. Retorna um resumo do que foi feito, ou null se já estava.
 */
function aplicarReembolso(venda, { origem, motivo = null, porId = null, removerCargo = true }) {
  return comTrava(`reembolso:${venda.id}`, async () => {
    if (venda.reembolso) return null;
    venda.reembolso = { em: Date.now(), origem, motivo, por: porId };
    salvarVendas();

    // Entrega pendente (falhou): para de oferecer "Tentar novamente"
    const reg = pagamentos()[venda.id];
    if (reg && reg.status !== 'entregue') { reg.status = 'reembolsado'; salvarPagamentos(); }

    // Comissão: estornada. Se já tinha sido paga, é descontada no próximo /comissao pagar.
    const lista = comissoes();
    const comissao = lista.find(c => c.pagamento === venda.id && !c.estornada) ?? null;
    if (comissao) { comissao.estornada = Date.now(); gravar('comissoes', lista); }

    // Cupom: o cliente pode usá-lo de novo
    const cupom = venda.cupom && cupons()[venda.cupom];
    const idx   = cupom ? cupom.usados.indexOf(venda.userId) : -1;
    if (idx >= 0) { cupom.usados.splice(idx, 1); gravar('cupons', cupons()); }

    // Cargo vendido: sai da conta do cliente
    let cargoRemovido = null;
    if (removerCargo && venda.tipo === 'cargo') {
      const guild  = bot().guilds.cache.get(venda.guildId);
      const cargo  = guild && await buscarCargo(guild, venda.cargoId ?? buscarProduto(venda.produtoId)?.conteudo);
      const membro = cargo && await buscarMembro(guild, venda.userId);
      if (membro?.roles.cache.has(cargo.id)) {
        cargoRemovido = await membro.roles.remove(cargo).then(() => cargo.name, () => `falhou (${cargo.name})`);
      }
    }

    // Níveis de cliente: o total gasto caiu, então pode perder um nível
    let niveisRemovidos = null;
    const guildNivel  = bot().guilds.cache.get(venda.guildId);
    const membroNivel = guildNivel && await buscarMembro(guildNivel, venda.userId);
    if (membroNivel) {
      const { perdidos } = await aplicarNiveis(membroNivel, { remover: true }).catch(() => ({ perdidos: [] }));
      niveisRemovidos = perdidos.map(p => p.nome).join(', ') || null;
    }

    let bloqueado = false;
    if (origem === 'contestacao' && BLOQUEAR_EM_CONTESTACAO && !bloqueados()[venda.userId]) {
      bloquearUsuario(venda.userId, `Contestação do pagamento ${venda.id}`, null);
      bloqueado = true;
    }

    // Numa contestação quem devolveu foi o banco: o cliente já sabe.
    let avisado = false;
    if (origem !== 'contestacao') {
      const usuario = await bot().users.fetch(venda.userId).catch(() => null);
      avisado = Boolean(await usuario?.send(telas.dmReembolso(venda, motivo)).catch(() => null));
    }

    const notas = [
      comissao?.paga && `⚠️ A comissão de ${reais(comissao.valor)} de <@${comissao.staffId}> já tinha sido paga: ela será descontada no próximo \`/comissao pagar\`.`,
      ['anexo', 'chave'].includes(venda.tipo) && 'O arquivo/chave já enviado não tem como ser retirado.',
      bloqueado && '🚫 Cliente bloqueado na loja (desbloqueie com `/cliente desbloquear`).',
    ].filter(Boolean).join('\n');
    logStaff(origem === 'contestacao' ? Cores.erro : Cores.aviso, `↩️ ${ORIGEM_REEMBOLSO[origem] ?? 'Reembolso'}`, {
      Cliente:   `<@${venda.userId}>`,
      Produto:   venda.produtoNome,
      Valor:     reais(venda.valorFinal),
      Pedido:    venda.numero && `nº ${venda.numero}`,
      Pagamento: `\`${venda.id}\``,
      Motivo:    motivo,
      Por:       porId && `<@${porId}>`,
      Comissão:  comissao && `${reais(comissao.valor)} estornada`,
      'Cargo removido': cargoRemovido,
      'Nível removido': niveisRemovidos,
      'Cliente avisado': origem !== 'contestacao' ? (avisado ? 'Sim, por DM' : 'Não (DM fechada)') : null,
    }, notas || null);

    return { comissao, cargoRemovido, bloqueado, avisado };
  });
}

/** Procura no Mercado Pago reembolsos e contestações feitos fora do bot. */
let verificandoReembolsos = false;
async function verificarReembolsosMP() {
  if (!MP_TOKEN || verificandoReembolsos) return;
  verificandoReembolsos = true;
  try {
    for (const status of ['refunded', 'charged_back', 'in_mediation']) {
      let res;
      try {
        res = await pagamentosAtualizados(status);
      } catch (e) {
        console.error(`[Vendas/Reembolso] Erro ao consultar "${status}":`, e.response?.data?.message ?? e.message);
        continue;
      }
      for (const pagamento of res.results ?? []) {
        const venda = buscarVenda(pagamento.id);
        if (!venda || venda.reembolso) continue;
        if (status === 'in_mediation') {
          if (venda.disputa) continue;
          venda.disputa = Date.now();
          salvarVendas();
          logStaff(Cores.erro, '⚖️ Cliente abriu uma disputa no Mercado Pago', {
            Cliente: `<@${venda.userId}>`, Produto: venda.produtoNome, Valor: reais(venda.valorFinal),
            Pedido: venda.numero && `nº ${venda.numero}`, Pagamento: `\`${venda.id}\``,
          }, 'Responda a disputa no painel do Mercado Pago. Se o cliente ganhar, o bot aplica o reembolso sozinho.');
          continue;
        }
        await aplicarReembolso(venda, { origem: status === 'charged_back' ? 'contestacao' : 'mercadopago' });
      }
    }
  } finally {
    verificandoReembolsos = false;
  }
}

module.exports = { aplicarReembolso, verificarReembolsosMP };
