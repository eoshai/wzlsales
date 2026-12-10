// modules/dados/arquivos.js
// Arquivos e imagens dos produtos, guardados em data/arquivos.
const fs   = require('fs');
const path = require('path');
const { AttachmentBuilder } = require('discord.js');

const http = require('../nucleo/http');
const { PASTA_ARQUIVOS, produtos } = require('./armazenamento');

const nomeArquivoSeguro = nome => nome.replace(/[^\w.\-]+/g, '_').slice(0, 100);

/** Baixa o arquivo para data/arquivos (em pedaços, sem passar inteiro pela RAM). Retorna só o nome. */
async function baixarArquivo(url, nomeArquivo) {
  await http.baixarParaArquivo(url, path.join(PASTA_ARQUIVOS, nomeArquivo));
  return nomeArquivo;
}

/** Nome original do arquivo a partir da URL (mantém a extensão, ex.: .rbxm). */
function nomeDaUrl(url) {
  try { return decodeURIComponent(path.basename(new URL(url).pathname)) || 'arquivo'; }
  catch { return 'arquivo'; }
}

/**
 * Acha o arquivo local de um produto. Aceita só o nome do arquivo (formato
 * atual) ou um caminho absoluto antigo, ex.: /home/node/data/arquivos/...
 */
function resolverArquivoLocal(conteudo) {
  if (!conteudo || conteudo.startsWith('http')) return null;
  if (path.isAbsolute(conteudo) && fs.existsSync(conteudo)) return conteudo;
  const local = path.join(PASTA_ARQUIVOS, path.basename(conteudo));
  return fs.existsSync(local) ? local : null;
}

/** Apaga o arquivo local se nenhum outro produto usa ele. */
function removerArquivoSeOrfao(conteudo, ignorarId) {
  const local = resolverArquivoLocal(conteudo);
  if (!local) return;
  const nome  = path.basename(local);
  const usado = produtos().some(p => p.id !== ignorarId && p.conteudo && path.basename(p.conteudo) === nome);
  if (!usado) fs.rm(local, { force: true }, () => {});
}

async function montarAttachment(produto) {
  const local = resolverArquivoLocal(produto.conteudo);
  if (local) return new AttachmentBuilder(local, { name: path.basename(local) });

  if (produto.conteudo?.startsWith('http')) {
    const dados = await http.baixarBuffer(produto.conteudo);
    return new AttachmentBuilder(dados, { name: nomeDaUrl(produto.conteudo) });
  }
  return null;
}

/** Baixa o arquivo, vincula ao produto e apaga o arquivo anterior se ficou sem uso. */
async function vincularArquivo(produto, url, nomeOriginal) {
  const antigo = produto.conteudo;
  produto.conteudo = await baixarArquivo(url, nomeArquivoSeguro(`produto_${produto.id}_${nomeOriginal}`));
  produto.pendente = false;
  if (antigo && path.basename(antigo) !== produto.conteudo) removerArquivoSeOrfao(antigo, produto.id);
}

/** Caminho local da imagem de vitrine do produto, ou null. */
const imagemDoProduto = produto => resolverArquivoLocal(produto.imagem);

/** Baixa a imagem de vitrine e vincula ao produto, apagando a anterior. */
async function vincularImagem(produto, url, nomeOriginal) {
  const antiga = produto.imagem;
  const ext    = path.extname(nomeOriginal).toLowerCase() || '.png';
  produto.imagem = await baixarArquivo(url, `imagem_produto_${produto.id}_${Date.now()}${ext}`);
  if (antiga) fs.rm(path.join(PASTA_ARQUIVOS, path.basename(antiga)), { force: true }, () => {});
}

function removerImagem(produto) {
  if (produto.imagem) fs.rm(path.join(PASTA_ARQUIVOS, path.basename(produto.imagem)), { force: true }, () => {});
  produto.imagem = null;
}

module.exports = {
  nomeDaUrl, resolverArquivoLocal, removerArquivoSeOrfao, montarAttachment,
  vincularArquivo, imagemDoProduto, vincularImagem, removerImagem,
};
