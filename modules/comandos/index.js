// modules/comandos/index.js
// Todos os comandos de barra. Os de admin ficam agrupados por assunto em
// subcomandos (ex.: /produto adicionar); /minhascomissoes e /darp ficam
// separados porque têm outra permissão.
const { produto } = require('./produtos');
const { estoque, chaves } = require('./estoque');
const { cupom } = require('./cupons');
const { codigo, comissao, minhascomissoes } = require('./comissoes');
const { vendas, darp } = require('./vendas');
const { pix } = require('./pix');
const { cliente } = require('./clientes');
const { ram, antilink } = require('./sistema');
const { ticket, youtube, honeypot } = require('./atendimento');
const { previaanonovo } = require('./anoNovo');

const COMANDOS = [
  vendas, pix, produto, estoque, chaves, cupom, codigo, comissao, cliente, ticket, youtube, honeypot,
  minhascomissoes, darp, ram, antilink, previaanonovo,
];

module.exports = { COMANDOS };
