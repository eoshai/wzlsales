// modules/servicos/anoNovo.js
// Envio único da mensagem de ano novo no canal oficial.
//
// Para nunca sair duas vezes: o envio fica registrado em data/ano_novo.json e,
// antes de cada tentativa, o bot procura a mensagem no histórico do canal
// (cobre a perda da pasta data/ e um envio que deu erro mas chegou). Se não
// conseguir ler o histórico, não envia: registra o erro e tenta de novo.
const { PermissionFlagsBits, SnowflakeUtil } = require('discord.js');
const { bot } = require('../nucleo/bot');
const { ler, gravar } = require('../dados/armazenamento');
const { telaAnoNovo } = require('../telas/anoNovo');
const TX = require('../../shared/textos').anoNovo;
const {
  ANO_NOVO_CANAL_ID, ANO_NOVO_ENVIO_UTC, ANO_NOVO_LIMITE_UTC,
} = require('../../shared/constants');

const ENVIO  = Date.parse(ANO_NOVO_ENVIO_UTC);
const LIMITE = Date.parse(ANO_NOVO_LIMITE_UTC);
const NOVA_TENTATIVA_MS = 5 * 60_000;
// O setTimeout não aceita mais de ~24 dias: espera em etapas de até 1 h
const ETAPA_MS = 3600_000;

const PERMISSOES = {
  ViewChannel:        'Ver canal',
  SendMessages:       'Enviar mensagens',
  ReadMessageHistory: 'Ver histórico de mensagens',
  MentionEveryone:    'Mencionar @everyone',
};

let timer = null;
let parado = false;

const horario = ms => `${new Date(ms).toISOString()} (UTC) = ` +
  `${new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Fortaleza' })} (Fortaleza)`;

const canalOficial = () => bot().channels.fetch(ANO_NOVO_CANAL_ID);

/** Nomes das permissões que faltam ao bot no canal oficial. */
async function permissoesFaltando(canal) {
  const eu = canal.guild.members.me ?? await canal.guild.members.fetchMe();
  const atuais = canal.permissionsFor(eu);
  return Object.keys(PERMISSOES).filter(p => !atuais?.has(PermissionFlagsBits[p])).map(p => PERMISSOES[p]);
}

async function conferirCanal() {
  try {
    const faltando = await permissoesFaltando(await canalOficial());
    if (faltando.length) console.warn(`[AnoNovo] Faltam permissões no canal oficial ${ANO_NOVO_CANAL_ID}: ${faltando.join(', ')}.`);
    else console.log('[AnoNovo] Permissões no canal oficial conferidas: tudo certo.');
  } catch (e) {
    console.warn(`[AnoNovo] O bot não consegue ver o canal oficial ${ANO_NOVO_CANAL_ID}: ${e.message}`);
  }
}

/** Mensagem de ano novo já postada pelo bot no canal, ou null. */
async function procurarNoHistorico(canal) {
  const titulo = TX.abertura.split('\n')[0];
  // Só interessa o que veio depois do horário (com folga para relógio adiantado)
  let after = String(SnowflakeUtil.generate({ timestamp: ENVIO - 10 * 60_000 }));
  for (;;) {
    const pagina = [...(await canal.messages.fetch({ after, limit: 100, cache: false })).values()];
    const achada = pagina.find(m => m.author.id === bot().user.id &&
      m.components.some(c => (c.toJSON().components ?? []).some(f => f.content?.startsWith(titulo))));
    if (achada) return achada;
    if (pagina.length < 100) return null;
    after = pagina.map(m => m.id).reduce((a, b) => (BigInt(a) > BigInt(b) ? a : b));
  }
}

function registrarEnvio(mensagem) {
  try {
    gravar('anoNovo', { enviadaEm: new Date(mensagem.createdTimestamp).toISOString(), mensagemId: mensagem.id });
  } catch (e) {
    // Sem o registro, o histórico do canal ainda impede um segundo envio
    console.error('[AnoNovo] A mensagem está no canal, mas não consegui gravar o registro:', e);
  }
}

/** Tenta enviar. Devolve true quando não há mais nada a fazer. */
async function enviar() {
  try {
    const canal = await canalOficial();
    const anterior = await procurarNoHistorico(canal);
    if (anterior) {
      registrarEnvio(anterior);
      console.log(`[AnoNovo] A mensagem já estava no canal oficial (${anterior.id}): não vou enviar de novo.`);
      return true;
    }
    // Ler o histórico pode ter demorado ou o bot pode estar desligando
    if (parado || Date.now() > LIMITE) return false;
    const mensagem = await canal.send({
      ...telaAnoNovo(canal.guildId, { mencionar: true }),
      // O Discord descarta repetições com o mesmo nonce em poucos minutos
      nonce: 'ano-novo-2027', enforceNonce: true,
    });
    registrarEnvio(mensagem);
    console.log(`[AnoNovo] Mensagem enviada no canal oficial (${mensagem.id}) em ${horario(mensagem.createdTimestamp)}.`);
    return true;
  } catch (e) {
    console.error(`[AnoNovo] Falha no envio, não marcado como enviado. Nova tentativa em ${NOVA_TENTATIVA_MS / 60_000} min, dentro do prazo:`, e);
    return false;
  }
}

function esperar(ms) {
  if (!parado) timer = setTimeout(verificar, Math.min(ms, ETAPA_MS));
}

async function verificar() {
  const agora = Date.now();
  if (agora < ENVIO) return esperar(ENVIO - agora);
  if (agora > LIMITE) return console.warn(`[AnoNovo] O prazo (${horario(LIMITE)}) passou: a mensagem não será enviada.`);
  if (!await enviar()) esperar(NOVA_TENTATIVA_MS);
}

/** Ao ligar: confere o canal e agenda (ou envia, se o bot ligou atrasado mas no prazo). */
async function iniciarAnoNovo() {
  parado = false;
  const registro = ler('anoNovo');
  if (registro) return console.log(`[AnoNovo] Mensagem já enviada em ${registro.enviadaEm}: nada a fazer.`);
  if (Date.now() <= LIMITE) {
    console.log(`[AnoNovo] Envio agendado para ${horario(ENVIO)}.`);
    await conferirCanal();
  }
  await verificar();
}

function pararAnoNovo() {
  parado = true;
  clearTimeout(timer);
}

module.exports = { iniciarAnoNovo, pararAnoNovo };
