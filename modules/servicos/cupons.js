// modules/servicos/cupons.js
// CUPONS: validação, uso, resumo e cupons pessoais de agradecimento.
/*
 * Cupom: { desconto, usados: [userId, ...], criadoEm,
 *          expiraEm?    (ms; null = não expira),
 *          limiteUsos?  (total de usos; null = sem limite),
 *          porPessoa?   (usos por cliente; padrão 1),
 *          valorMinimo? (R$; vale o maior entre este e VALOR_MINIMO_CUPOM),
 *          produtoId?   (só vale para este produto; null = todos),
 *          ativo?       (false = pausado),
 *          userId?      (cupom pessoal: só esta pessoa usa, ex.: presente da avaliação),
 *          origem?      (de onde veio, ex.: "avaliacao:123") }
 * Cupons antigos (só desconto e usados) continuam valendo como antes.
 */
const TX = require('../../shared/textos');
const { reais } = require('../ui');
const { gravar, cupons, pagamentos, buscarProduto } = require('../dados/armazenamento');
const { vendas, salvarVendas } = require('../dados/historico');
const { logStaff } = require('../nucleo/logs');
const { quando } = require('../nucleo/tempo');
const { precoBase } = require('./promocoes');
const {
  Cores, VALOR_MINIMO_CUPOM, CUPOM_AVALIACAO_PERCENT, CUPOM_AVALIACAO_DIAS,
} = require('../../shared/constants');

/**
 * Usos "reservados": Pix em aberto com o cupom, ainda não contados em `usados`.
 * Entram no limite para dois clientes não pegarem a última vaga ao mesmo tempo.
 */
const reservasCupom = (codigo, filtro = () => true) => Object.values(pagamentos())
  .filter(r => r.cupomCodigo === codigo && filtro(r)
    && (r.status === 'pendente' || (r.status === 'aprovado' && !r.contabilizado)))
  .length;

function validarCupom(codigo, userId, produto) {
  const cupom = cupons()[codigo];
  if (!cupom) return { motivo: TX.avisos.cupomInvalido(codigo) };
  if (cupom.userId && cupom.userId !== String(userId)) return { motivo: TX.avisos.cupomDeOutro(codigo) };
  if (cupom.ativo === false) return { motivo: TX.avisos.cupomPausado(codigo) };
  if (cupom.expiraEm && Date.now() >= cupom.expiraEm) return { motivo: TX.avisos.cupomExpirado(codigo) };
  if (cupom.produtoId && cupom.produtoId !== produto.id) return { motivo: TX.avisos.cupomOutroProduto(codigo) };

  const uid       = String(userId);
  const porPessoa = cupom.porPessoa ?? 1;
  const meusUsos  = cupom.usados.filter(u => u === uid).length;
  if (meusUsos >= porPessoa) return { motivo: TX.avisos.cupomUsado(codigo, porPessoa) };
  if (meusUsos + reservasCupom(codigo, r => r.userId === uid) >= porPessoa) {
    return { motivo: TX.avisos.cupomReservado(codigo) };
  }
  if (cupom.limiteUsos && cupom.usados.length + reservasCupom(codigo) >= cupom.limiteUsos) {
    return { motivo: TX.avisos.cupomEsgotado(codigo) };
  }

  const minimo = Math.max(VALOR_MINIMO_CUPOM, cupom.valorMinimo ?? 0);
  if (precoBase(produto) < minimo) return { motivo: TX.avisos.cupomMinimo(reais(minimo)) };
  return { desconto: cupom.desconto };
}

function registrarUsoCupom(codigo, userId) {
  const todos = cupons();
  const cupom = todos[codigo];
  if (!cupom) return; // cupom apagado depois da compra
  cupom.usados.push(String(userId));
  gravar('cupons', todos);
  if (cupom.limiteUsos && cupom.usados.length === cupom.limiteUsos) {
    logStaff(Cores.aviso, '🎟️ Cupom esgotado', { Cupom: codigo, Usos: `${cupom.usados.length}/${cupom.limiteUsos}` });
  }
}

/** Resumo de um cupom para /cupom listar e para as respostas dos comandos. */
function resumoCupom(cod, c) {
  const agora   = Date.now();
  const status  = c.ativo === false ? '⏸️'
    : c.expiraEm && agora >= c.expiraEm ? '⌛'
    : c.limiteUsos && c.usados.length >= c.limiteUsos ? '🚫'
    : '✅';
  const produto = c.produtoId && buscarProduto(c.produtoId);
  const partes  = [
    c.desconto >= 100 ? '100% (grátis)' : `${c.desconto}% off`,
    c.limiteUsos ? `${c.usados.length}/${c.limiteUsos} usos` : `${c.usados.length} uso(s)`,
    (c.porPessoa ?? 1) !== 1 && `${c.porPessoa}x por pessoa`,
    c.valorMinimo && `mín. ${reais(c.valorMinimo)}`,
    c.produtoId && `só ${produto ? produto.nome : `produto ${c.produtoId} (removido)`}`,
    c.userId && `só <@${c.userId}>`,
    c.expiraEm && (agora >= c.expiraEm ? `expirou <t:${Math.floor(c.expiraEm / 1000)}:R>` : `até ${quando(c.expiraEm)}`),
  ].filter(Boolean);
  return `${status} **${cod}** — ${partes.join(' | ')}`;
}

/**
 * Cupom pessoal de agradecimento pela avaliação: um por venda, de uso único,
 * válido por CUPOM_AVALIACAO_DIAS. Vale qualquer nota (não é "pagar por
 * 5 estrelas"). Retorna { codigo, pct, dias } ou null.
 */
function cupomDeAgradecimento(userId, numero) {
  if (!CUPOM_AVALIACAO_PERCENT || !numero) return null;
  const venda = vendas().find(v => String(v.numero) === String(numero) && v.userId === String(userId));
  if (!venda) return null;
  const todos = cupons();
  if (venda.cupomAvaliacao) {
    // Já ganhou (ex.: clique duplo): mostra o mesmo cupom
    const c = todos[venda.cupomAvaliacao];
    return c ? { codigo: venda.cupomAvaliacao, pct: c.desconto, dias: CUPOM_AVALIACAO_DIAS } : null;
  }

  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem 0/O e 1/I, que confundem
  let codigo;
  do {
    codigo = 'VALEU-' + Array.from({ length: 5 }, () => letras[Math.floor(Math.random() * letras.length)]).join('');
  } while (todos[codigo]);

  todos[codigo] = {
    desconto: CUPOM_AVALIACAO_PERCENT, usados: [], criadoEm: Date.now(), ativo: true,
    expiraEm: Date.now() + CUPOM_AVALIACAO_DIAS * 86_400_000,
    limiteUsos: 1, porPessoa: 1, valorMinimo: null, produtoId: null,
    userId: String(userId), origem: `avaliacao:${numero}`,
  };
  gravar('cupons', todos);
  venda.cupomAvaliacao = codigo;
  salvarVendas();
  logStaff(Cores.padrao, '🎟️ Cupom de agradecimento criado', {
    Cliente: `<@${userId}>`, Cupom: codigo, Desconto: `${CUPOM_AVALIACAO_PERCENT}%`, Venda: `nº ${numero}`,
  });
  return { codigo, pct: CUPOM_AVALIACAO_PERCENT, dias: CUPOM_AVALIACAO_DIAS };
}

/** Apaga cupons pessoais já usados ou vencidos há mais de 1 dia (não poluem o /cupom listar). */
function limparCuponsPessoais() {
  const todos  = cupons();
  const limite = Date.now() - 86_400_000;
  let apagou = false;
  for (const [cod, c] of Object.entries(todos)) {
    if (!c.userId) continue;
    const usado   = c.limiteUsos && c.usados.length >= c.limiteUsos;
    const vencido = c.expiraEm && c.expiraEm < limite;
    if (usado || vencido) { delete todos[cod]; apagou = true; }
  }
  if (apagou) gravar('cupons', todos);
}

module.exports = {
  validarCupom, registrarUsoCupom, resumoCupom, cupomDeAgradecimento, limparCuponsPessoais,
};
