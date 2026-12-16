// modules/servicos/groq.js
// GROQ: chamadas à API de chat por fetch nativo, sempre com resposta em JSON.
//   • analisarImagem: verificação do YouTube. A imagem vai como URL (o anexo
//     do Discord): o bot não baixa nem converte para base64, então ela não
//     passa pela RAM.
//   • conversar: IA do suporte (texto), nos tickets.
//
// As duas dividem a mesma fila e os mesmos limites. Plano gratuito: ~8 mil
// tokens/min de entrada (um print gasta ~2,7 mil, uma resposta de ticket de
// 1 a 2,5 mil) e só 1.000 tokens/min de SAÍDA, contados pelo máximo pedido
// (TOKENS_*): 3 chamadas × 300 ainda cabem.
//
//   • no máximo GROQ_POR_MINUTO chamadas por minuto (janela deslizante);
//   • uma chamada por vez, na ordem de chegada (fila em memória);
//   • fila com mais de GROQ_FILA_MAX pessoas → GroqOcupado na hora;
//   • 429 da Groq → pausa até o `retry-after` e GroqOcupado.
const { criarFila } = require('../nucleo/fila');
const { esperar } = require('../nucleo/tempo');
const { GROQ_POR_MINUTO, GROQ_FILA_MAX } = require('../../shared/constants');

const URL_GROQ    = 'https://api.groq.com/openai/v1/chat/completions';
const TOKENS_IMAGEM   = 250;
const TOKENS_CONVERSA = 300; // uma resposta de ticket usa ~70 a 150
const ESPERA_MAX  = 90; // segundos: mais que isso, a pessoa tenta depois

const chave  = () => process.env.GROQ_API_KEY?.trim() || null;
const modelo = () => process.env.GROQ_VISION_MODEL?.trim() || 'qwen/qwen3.8-27b';
// Modelo do suporte (só texto). Sem GROQ_TEXT_MODEL, usa o mesmo da visão.
const modeloTexto = () => process.env.GROQ_TEXT_MODEL?.trim() || modelo();
const groqDisponivel = () => Boolean(chave());

/** A Groq está no limite: tente de novo em `segundos`. */
class GroqOcupado extends Error {
  constructor(segundos) {
    super(`Groq no limite por ${Math.ceil(segundos)} s`);
    this.name = 'GroqOcupado';
    this.segundos = Math.max(5, Math.ceil(segundos));
  }
}

class ErroGroq extends Error {
  constructor(status, mensagem) {
    super(`Groq respondeu ${status}: ${mensagem}`);
    this.name = 'ErroGroq';
    this.status = status;
  }
}

const recentes = [];  // horários das últimas chamadas (janela de 60 s)
let pausaAte   = 0;   // 429: não chamar antes disso
let esperando  = 0;   // pessoas na fila
let semRaciocinio = false; // o modelo recusou os parâmetros de raciocínio: não manda mais
const vez = criarFila();

/** Segundos até poder fazer a próxima chamada (0 = agora). */
function segundosAteVaga() {
  const agora = Date.now();
  while (recentes.length && agora - recentes[0] >= 60_000) recentes.shift();
  const porLimite = recentes.length >= GROQ_POR_MINUTO ? recentes[0] + 60_000 - agora : 0;
  return Math.max(porLimite, pausaAte - agora, 0) / 1000;
}

/** Lê o JSON da resposta (tolera ```json``` ou <think> em volta). null se não der. */
function lerJson(conteudo) {
  const t = String(conteudo ?? '').replace(/<think>[\s\S]*?<\/think>/g, '');
  const ini = t.indexOf('{');
  const fim = t.lastIndexOf('}');
  if (ini < 0 || fim < ini) return null;
  try { return JSON.parse(t.slice(ini, fim + 1)); } catch { return null; }
}

async function chamar(nomeModelo, mensagens, maxTokens, temperatura = 0) {
  recentes.push(Date.now());
  const corpo = {
    model: nomeModelo,
    temperature: temperatura,
    max_completion_tokens: maxTokens,
    response_format: { type: 'json_object' },
    messages: mensagens,
  };
  // Sem raciocínio: os tokens vão todos para a resposta (e o JSON mode exige o formato "hidden")
  if (!semRaciocinio) Object.assign(corpo, { reasoning_effort: 'none', reasoning_format: 'hidden' });

  const res = await fetch(URL_GROQ, {
    method:  'POST',
    headers: { Authorization: `Bearer ${chave()}`, 'Content-Type': 'application/json' },
    body:    JSON.stringify(corpo),
    signal:  AbortSignal.timeout(60_000),
  });

  if (res.status === 429) {
    const segundos = Number(res.headers.get('retry-after')) || 30;
    pausaAte = Date.now() + segundos * 1000;
    await res.body?.cancel().catch(() => {});
    console.warn(`[Groq] Limite atingido (429): pausa de ${segundos} s.`);
    throw new GroqOcupado(segundos);
  }

  const dados = await res.json().catch(() => null);
  if (!res.ok) {
    const mensagem = dados?.error?.message ?? `HTTP ${res.status}`;
    if (res.status === 400 && !semRaciocinio && /reasoning/i.test(mensagem)) {
      semRaciocinio = true;
      console.warn(`[Groq] O modelo recusou os parâmetros de raciocínio; seguindo sem eles. (${mensagem})`);
      return chamar(nomeModelo, mensagens, maxTokens, temperatura);
    }
    // "Failed to generate JSON": o texto rejeitado vem junto e às vezes dá para ler
    const rejeitado = dados?.error?.failed_generation;
    if (rejeitado) {
      const resultado = lerJson(rejeitado);
      if (resultado) return { resultado, uso: null, modelo: corpo.model };
      console.warn(`[Groq] Resposta fora do JSON: ${String(rejeitado).slice(0, 200)}`);
    }
    const erro = new ErroGroq(res.status, mensagem);
    erro.textoRejeitado = rejeitado ?? null;
    throw erro;
  }
  return { resultado: lerJson(dados?.choices?.[0]?.message?.content), uso: dados?.usage ?? null, modelo: corpo.model };
}

/** Entra na fila (uma chamada por vez) respeitando o limite por minuto. */
async function naFila(nomeModelo, mensagens, maxTokens, temperatura) {
  if (!groqDisponivel()) throw new Error('GROQ_API_KEY não definida no .env');
  if (esperando >= GROQ_FILA_MAX || segundosAteVaga() > ESPERA_MAX) {
    throw new GroqOcupado(Math.max(segundosAteVaga(), 20));
  }
  esperando += 1;
  try {
    return await vez(async () => {
      const espera = segundosAteVaga();
      if (espera > ESPERA_MAX) throw new GroqOcupado(espera); // um 429 chegou enquanto esperava
      if (espera > 0) await esperar(espera);
      return chamar(nomeModelo, mensagens, maxTokens, temperatura);
    });
  } finally {
    esperando -= 1;
  }
}

/**
 * Analisa uma imagem. Devolve { resultado (objeto do JSON ou null), uso, modelo }.
 * Lança GroqOcupado (tente depois) ou ErroGroq/erro de rede.
 */
const analisarImagem = (sistema, pedido, urlImagem) => naFila(modelo(), [
  { role: 'system', content: sistema },
  { role: 'user', content: [
    { type: 'text', text: pedido },
    { type: 'image_url', image_url: { url: urlImagem } },
  ] },
], TOKENS_IMAGEM);

/**
 * Conversa só de texto: `mensagens` = [{ role: 'user' | 'assistant', content }].
 * Devolve e lança o mesmo que analisarImagem. Com `temperatura` 0, repetir a
 * mesma chamada tende a dar a mesma resposta (e o mesmo erro).
 */
const conversar = (sistema, mensagens, temperatura = 0) =>
  naFila(modeloTexto(), [{ role: 'system', content: sistema }, ...mensagens], TOKENS_CONVERSA, temperatura);

module.exports = { GroqOcupado, ErroGroq, groqDisponivel, analisarImagem, conversar, lerJson };
