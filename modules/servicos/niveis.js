// modules/servicos/niveis.js
// NÍVEIS DE CLIENTE
// Nível 1 é o CARGO_CLIENTE_ID (primeira compra, dado na entrega). Os
// seguintes (NIVEIS_CLIENTE) dependem do total gasto: soma das vendas pagas,
// sem resgates grátis e sem as reembolsadas.
const { reais } = require('../ui');
const { vendas } = require('../dados/historico');
const { buscarCargo } = require('../nucleo/discord');
const { logStaff } = require('../nucleo/logs');
const { Cores, NIVEIS_CLIENTE } = require('../../shared/constants');

const totalGasto = userId => vendas()
  .filter(v => v.userId === String(userId) && !v.gratis && !v.reembolso)
  .reduce((soma, v) => soma + v.valorFinal, 0);

/**
 * Dá ao membro os cargos de nível que ele alcançou. Com `remover`, também
 * tira os que ele não alcança mais (usado depois de um reembolso).
 * Retorna { ganhos: [{ nivel, nome }], perdidos: [...], total }.
 */
async function aplicarNiveis(membro, { remover = false } = {}) {
  const total = totalGasto(membro.id);
  const ganhos = [], perdidos = [];
  for (const n of NIVEIS_CLIENTE) {
    const tem  = membro.roles.cache.has(n.cargoId);
    const deve = total >= n.minimo;
    if (tem === deve || (!deve && !remover)) continue;
    const cargo = await buscarCargo(membro.guild, n.cargoId);
    if (!cargo) { console.warn(`[Vendas/Níveis] Cargo do nível ${n.nivel} (${n.cargoId}) não encontrado.`); continue; }
    try {
      if (deve) { await membro.roles.add(cargo, `Cliente nível ${n.nivel}`); ganhos.push({ nivel: n.nivel, nome: cargo.name }); }
      else      { await membro.roles.remove(cargo, 'Reembolso: total gasto abaixo do nível'); perdidos.push({ nivel: n.nivel, nome: cargo.name }); }
    } catch (e) {
      console.error(`[Vendas/Níveis] Não consegui ${deve ? 'dar' : 'tirar'} o cargo ${cargo.name}:`, e.message);
    }
  }
  if (ganhos.length) {
    logStaff(Cores.sucesso, '🏅 Cliente subiu de nível', {
      Cliente: `<@${membro.id}>`, 'Total gasto': reais(total), Cargo: ganhos.map(g => g.nome).join(', '),
    });
  }
  return { ganhos, perdidos, total };
}

/** Quem já comprou algo pago (para o /cliente niveis). */
const compradores = () => [...new Set(vendas().filter(v => !v.gratis && !v.reembolso).map(v => v.userId))];

module.exports = { totalGasto, aplicarNiveis, compradores };
