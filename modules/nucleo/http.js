// modules/nucleo/http.js
// Requisições HTTP com o fetch nativo do Node (substitui o axios).
// Erros de status (4xx/5xx) lançam ErroHttp com `response: { status, data }`,
// no mesmo formato que o resto do código já lia do axios (e.response?.data).
const fs   = require('fs');
const { Readable }  = require('stream');
const { pipeline }  = require('stream/promises');

class ErroHttp extends Error {
  constructor(status, data) {
    super(`Request failed with status code ${status}`);
    this.name     = 'ErroHttp';
    this.response = { status, data };
  }
}

/** Corpo da resposta como JSON, ou texto se não for JSON. */
async function lerCorpo(res) {
  const texto = await res.text();
  try { return JSON.parse(texto); } catch { return texto; }
}

/**
 * fetch com tempo limite. Lança ErroHttp se o status não for 2xx.
 * @param {object} o
 * @param {*}      [o.json]    corpo enviado como JSON
 * @param {number} [o.timeout] ms (vale também para ler o corpo)
 */
async function requisicao(url, { method = 'GET', headers = {}, json, timeout = 15_000 } = {}) {
  const res = await fetch(url, {
    method,
    headers: json === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
    body:    json === undefined ? undefined : JSON.stringify(json),
    signal:  AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new ErroHttp(res.status, await lerCorpo(res).catch(() => null));
  return res;
}

/** Requisição que devolve o corpo já lido (JSON ou texto). */
const pedir = async (url, opcoes) => lerCorpo(await requisicao(url, opcoes));

/**
 * Baixa direto para o disco, em pedaços: o arquivo nunca fica inteiro na RAM.
 * Grava num .tmp e renomeia no fim, então um download interrompido não deixa
 * arquivo pela metade.
 */
async function baixarParaArquivo(url, destino, { timeout = 60_000 } = {}) {
  const res = await requisicao(url, { timeout });
  const tmp = `${destino}.tmp`;
  try {
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
    await fs.promises.rename(tmp, destino);
  } catch (e) {
    await fs.promises.rm(tmp, { force: true });
    throw e;
  }
}

/** Baixa para a memória (só para arquivos pequenos ou produtos antigos por URL). */
async function baixarBuffer(url, { timeout = 60_000 } = {}) {
  const res = await requisicao(url, { timeout });
  return Buffer.from(await res.arrayBuffer());
}

async function baixarTexto(url, { timeout = 30_000 } = {}) {
  const res = await requisicao(url, { timeout });
  return res.text();
}

module.exports = { ErroHttp, requisicao, pedir, baixarParaArquivo, baixarBuffer, baixarTexto };
