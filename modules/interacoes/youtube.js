// modules/interacoes/youtube.js
// Botão "Verificar inscrição" e o formulário com o print.
// O print chega pelo formulário (envio de arquivo): sem canal temporário, sem
// ler o chat e só a pessoa vê as respostas.
const TX = require('../../shared/textos');
const telas = require('../telas');
const telasYt = require('../telas/youtube');
const { EmbedBuilder } = require('discord.js');
const { ID } = require('../ids');
const { bot } = require('../nucleo/bot');
const { avisar, buscarCargo } = require('../nucleo/discord');
const { logEm } = require('../nucleo/logs');
const { comTrava } = require('../servicos/travas');
const { ehStaff } = require('../servicos/tickets');
const { GroqOcupado, groqDisponivel } = require('../servicos/groq');
const yt = require('../servicos/youtube');
const { Cores, CARGO_INSCRITO_ID, COOLDOWN_VERIFICACAO_SEG, LOG_YOUTUBE_ID } = require('../../shared/constants');

const Y = TX.youtube;

/** Barreiras antes de analisar. Devolve o aviso, ou null se pode seguir. */
function impedimento(userId) {
  if (yt.analisando.has(userId)) return Y.emAnalise;
  if (yt.pendenteDe(userId)) return Y.emRevisao;
  const s = yt.segundosDeCooldown(userId);
  return s ? Y.cooldown(s) : null;
}

async function handleBotaoVerificar(interaction) {
  const { user, member, guild } = interaction;
  if (yt.temCargoInscrito(member)) return avisar(interaction, Y.jaVerificado);
  if (yt.estaVerificado(user.id)) {
    // Já verificado antes, mas perdeu o cargo: devolve sem nova análise
    try { await yt.entregarCargo(guild, user.id); return avisar(interaction, Y.cargoDevolvido(CARGO_INSCRITO_ID)); }
    catch (e) { console.error('[YouTube] Não consegui devolver o cargo:', e.message); return avisar(interaction, Y.erroCargo); }
  }
  const barreira = impedimento(user.id);
  if (barreira) return avisar(interaction, barreira);
  if (!groqDisponivel()) {
    console.warn('[YouTube] GROQ_API_KEY não definida no .env: verificação desligada.');
    return avisar(interaction, Y.indisponivel);
  }
  return interaction.showModal(telasYt.modalVerificacao());
}

async function handleModalVerificacao(interaction) {
  const { user, guild } = interaction;
  const anexo = interaction.fields.getUploadedFiles('print', true).first();

  const invalida = yt.problemaNaImagem(anexo);
  if (invalida) return avisar(interaction, invalida);
  const barreira = impedimento(user.id);
  if (barreira) return avisar(interaction, barreira);

  yt.analisando.add(user.id);
  try {
    await interaction.reply(telasYt.ytAnalisando());

    let analise;
    try {
      analise = await yt.analisarPrint(anexo.url);
    } catch (e) {
      if (e instanceof GroqOcupado) return interaction.editReply(telas.aviso(Y.ocupado(e.segundos), { edicao: true }));
      yt.iniciarCooldown(user.id);
      console.error('[YouTube] Erro na análise:', e.message);
      yt.logVerificacao({ user, anexo, status: 'erro', detalhe: `Erro ao consultar a IA: ${e.message}` });
      return interaction.editReply(telas.aviso(Y.erroAnalise, { edicao: true }));
    }

    const { resultado, aprovado, modelo } = analise;
    if (yt.zonaCinza(resultado)) {
      // Nem aprovado nem recusado: a staff decide (sem cooldown; a revisão já bloqueia novos envios)
      yt.registrarPendente(user.id, resultado);
      await interaction.editReply(telasYt.ytEmRevisao());
      yt.pedirRevisao({ user, anexo, resultado, modelo });
      return;
    }
    yt.iniciarCooldown(user.id);
    if (!aprovado) {
      await interaction.editReply(telasYt.ytRecusado(yt.motivoParaMostrar(resultado), COOLDOWN_VERIFICACAO_SEG));
      yt.logVerificacao({ user, anexo, status: 'recusado', resultado, modelo,
        detalhe: resultado ? null : 'A IA não devolveu um JSON válido.' });
      return;
    }

    yt.registrarVerificado(user.id, resultado);
    try {
      await yt.entregarCargo(guild, user.id);
    } catch (e) {
      console.error('[YouTube] Aprovado, mas o cargo não foi entregue:', e.message);
      await interaction.editReply(telas.aviso(Y.erroCargo, { edicao: true }));
      yt.logVerificacao({ user, anexo, status: 'erro', resultado, modelo, detalhe: `Aprovado, mas o cargo não foi entregue: ${e.message}` });
      return;
    }
    await interaction.editReply(telasYt.ytAprovado(CARGO_INSCRITO_ID));
    yt.logVerificacao({ user, anexo, status: 'aprovado', resultado, modelo });
  } finally {
    yt.analisando.delete(user.id);
  }
}

/**
 * Botões da revisão manual no chat da staff: `ytrev_<a|r|m>_<userId>`.
 *   a = Aprovar, r = Recusar (abre o formulário do motivo), m = formulário enviado
 */
async function handleRevisao(interaction) {
  const [acao, userId] = interaction.customId.slice(ID.YT_REVISAO.length).split('_');
  if (!ehStaff(interaction)) return avisar(interaction, Y.soStaff);
  if (!yt.pendenteDe(userId)) {
    await interaction.update({ components: [] }).catch(() => {});
    return avisar(interaction, Y.revisaoDecidida);
  }
  if (acao === 'r') return interaction.showModal(telasYt.modalRecusaRevisao(userId));
  if (acao !== 'a' && acao !== 'm') return;

  const motivo = acao === 'm' ? interaction.fields.getTextInputValue('motivo')?.trim().slice(0, 300) || null : null;
  const feito = await comTrava(`ytrev:${userId}`, async () => {
    const pendente = yt.pendenteDe(userId);
    if (!pendente) return false;
    yt.removerPendente(userId);
    const staffId = interaction.user.id;
    const usuario = await bot().users.fetch(userId).catch(() => null);
    let decisao, dm, problema = null;

    if (acao === 'a') {
      yt.registrarVerificado(userId, { confianca: pendente.confianca, canal_detectado: pendente.canal });
      try { await yt.entregarCargo(interaction.guild, userId); }
      catch (e) { problema = `Aprovado, mas o cargo não foi entregue: ${e.message}`; }
      const cargo = await buscarCargo(interaction.guild, CARGO_INSCRITO_ID);
      decisao = Y.decisaoAprovada(staffId);
      dm = telasYt.dmRevisaoAprovada(cargo?.name ?? 'Inscrito');
    } else {
      decisao = Y.decisaoRecusada(staffId, motivo);
      dm = telasYt.dmRevisaoRecusada(motivo);
    }
    const avisado = Boolean(await usuario?.send(dm).catch(() => null));

    // A mensagem da staff fica com a decisão e sem os botões (o print continua)
    const original = interaction.message.embeds[0];
    const tela = original ? EmbedBuilder.from(original) : new EmbedBuilder(); // mantém o print (anexo da mensagem)
    tela.setColor(acao === 'a' ? Cores.sucesso : Cores.erro)
      .addFields({ name: 'Decisão', value: `${decisao}${problema ? `\n⚠️ ${problema}` : ''}`, inline: false });
    await interaction.update({ embeds: [tela], components: [] });

    logEm(LOG_YOUTUBE_ID, acao === 'a' ? Cores.sucesso : Cores.erro,
      acao === 'a' ? '✅ Aprovado na revisão manual' : '❌ Recusado na revisão manual', {
        Membro: `<@${userId}>`, Por: `<@${staffId}>`, Motivo: motivo,
        'Avisado por DM': avisado ? 'Sim' : 'Não (DM fechada)',
      }, problema);
    return true;
  });
  if (!feito) await avisar(interaction, Y.revisaoDecidida);
}

module.exports = { handleBotaoVerificar, handleModalVerificacao, handleRevisao };
