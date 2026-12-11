// modules/comandos/produtos.js
// /produto adicionar | editar | atualizar | promocao | deletar | listar
const { EFEMERO, reais, lerReais, tipoLabel, embed } = require('../ui');
const { gravar, produtos, buscarProduto, proximoIdProduto } = require('../dados/armazenamento');
const {
  nomeDaUrl, resolverArquivoLocal, removerArquivoSeOrfao, vincularArquivo, vincularImagem, removerImagem,
} = require('../dados/arquivos');
const { responder } = require('../nucleo/discord');
const { lerValidade, quando } = require('../nucleo/tempo');
const { logAdmin } = require('../nucleo/logs');
const { produtoDisponivel, estoqueLivre } = require('../servicos/estoque');
const { promocaoAtiva } = require('../servicos/promocoes');
const { emAndamento, avisarCompradores } = require('../servicos/atualizacoes');
const { textoProdutoCriado, avisoCargoAcima, modalConteudoProduto } = require('../interacoes/cadastroProduto');
const { subcomando, grupo, VALOR_INVALIDO } = require('./base');
const { Cores } = require('../../shared/constants');

const MAX_DESCRICAO = 300;
const ehImagem = anexo => /^image\/(png|jpe?g|gif|webp)$/.test(anexo.contentType ?? '');
const IMAGEM_INVALIDA = 'A opção **imagem** precisa ser um PNG, JPG, GIF ou WEBP.';

function parseEmoji(emoji) {
  const m = emoji?.match(/<a?:(\w+):(\d+)>/);
  return { emoji_raw: emoji || null, emoji_nome: m?.[1] ?? null, emoji_id: m?.[2] ?? null };
}

const adicionar = subcomando(s => s
  .setName('adicionar')
  .setDescription('Adiciona um produto à loja')
  .addStringOption(o => o.setName('nome').setDescription('Nome do produto').setRequired(true).setMaxLength(100))
  .addStringOption(o => o.setName('valor').setDescription('Valor em R$ (ex.: 49,99)').setRequired(true).setMaxLength(20))
  .addStringOption(o => o.setName('tipo').setDescription('Tipo de entrega').setRequired(true)
    .addChoices({ name: 'Arquivo (anexo)', value: 'anexo' }, { name: 'Cargo', value: 'cargo' }, { name: 'Chave / licença', value: 'chave' }))
  .addAttachmentOption(o => o.setName('arquivo').setDescription('Arquivo do produto (tipo Arquivo)'))
  .addRoleOption(o => o.setName('cargo').setDescription('Cargo entregue (tipo Cargo)'))
  .addStringOption(o => o.setName('emoji').setDescription('Emoji do produto'))
  .addStringOption(o => o.setName('descricao').setDescription('Descrição curta, mostrada na tela do produto').setMaxLength(MAX_DESCRICAO))
  .addAttachmentOption(o => o.setName('imagem').setDescription('Imagem do produto (PNG/JPG), mostrada ao lado do nome'))
  .addIntegerOption(o => o.setName('estoque').setDescription('Unidades à venda (vazio = ilimitado; chaves usam /chaves adicionar)').setMinValue(0)),
async interaction => {
  const nome    = interaction.options.getString('nome');
  const tipo    = interaction.options.getString('tipo');
  const arquivo = interaction.options.getAttachment('arquivo');
  const cargo   = interaction.options.getRole('cargo');
  const imagem  = interaction.options.getAttachment('imagem');
  const valor   = lerReais(interaction.options.getString('valor'));
  if (!valor) return responder(interaction, VALOR_INVALIDO);
  if (imagem && !ehImagem(imagem)) return responder(interaction, IMAGEM_INVALIDA);

  const produto = {
    id: proximoIdProduto(), nome, valor, tipo,
    conteudo: null, pendente: true, ...parseEmoji(interaction.options.getString('emoji')),
    descricao: interaction.options.getString('descricao') ?? null, imagem: null,
    estoque: tipo === 'chave' ? null : interaction.options.getInteger('estoque'),
  };
  if (tipo === 'chave') Object.assign(produto, { conteudo: 'chaves', pendente: false, chaves: [] });
  produtos().push(produto);
  gravar('produtos', produtos());
  if (imagem) {
    // Em paralelo: o Discord exige a primeira resposta em até 3 segundos
    vincularImagem(produto, imagem.url, imagem.name)
      .then(() => gravar('produtos', produtos()))
      .catch(e => console.error('[addproduto] Erro ao salvar imagem:', e.message));
  }
  logAdmin(interaction, 'Produto criado', { ID: produto.id, Nome: nome, Valor: reais(produto.valor), Tipo: tipoLabel(tipo) });

  const criado = textoProdutoCriado(produto);

  if (tipo === 'chave') {
    return responder(interaction, `${criado}\nAgora adicione as chaves com \`/chaves adicionar id:${produto.id}\`. ` +
      'Cada venda entrega uma chave diferente na DM; sem chaves, o produto aparece como esgotado.');
  }

  if (tipo === 'anexo') {
    if (arquivo) {
      await interaction.deferReply({ flags: EFEMERO });
      await vincularArquivo(produto, arquivo.url, arquivo.name);
      gravar('produtos', produtos());
      return interaction.editReply(`${criado}\nArquivo **${arquivo.name}** salvo e vinculado.`);
    }
    return interaction.showModal(modalConteudoProduto(produto)); // segue em interacoes/cadastroProduto.js
  }

  // tipo === 'cargo'
  if (cargo) {
    Object.assign(produto, { conteudo: cargo.id, pendente: false });
    gravar('produtos', produtos());
    return responder(interaction, `${criado}\nCargo **${cargo.name}** vinculado.${cargo.editable ? '' : avisoCargoAcima}`);
  }
  return interaction.showModal(modalConteudoProduto(produto)); // segue em interacoes/cadastroProduto.js
});

const editar = subcomando(s => s
  .setName('editar')
  .setDescription('Edita um produto existente')
  .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
  .addStringOption(o => o.setName('nome').setDescription('Novo nome').setMaxLength(100))
  .addStringOption(o => o.setName('valor').setDescription('Novo valor em R$ (ex.: 49,99)').setMaxLength(20))
  .addAttachmentOption(o => o.setName('arquivo').setDescription('Novo arquivo (tipo Arquivo)'))
  .addRoleOption(o => o.setName('cargo').setDescription('Novo cargo (tipo Cargo)'))
  .addStringOption(o => o.setName('conteudo').setDescription('URL do arquivo ou ID do cargo'))
  .addStringOption(o => o.setName('emoji').setDescription('Novo emoji'))
  .addStringOption(o => o.setName('descricao').setDescription('Nova descrição curta ("-" para apagar)').setMaxLength(MAX_DESCRICAO))
  .addAttachmentOption(o => o.setName('imagem').setDescription('Nova imagem do produto (PNG/JPG)'))
  .addBooleanOption(o => o.setName('remover_imagem').setDescription('Remove a imagem do produto')),
async interaction => {
  const id      = interaction.options.getInteger('id');
  const produto = buscarProduto(id);
  if (!produto) return responder(interaction, `ID \`${id}\` não encontrado.`);

  const nome      = interaction.options.getString('nome');
  const textoValor = interaction.options.getString('valor');
  const valor     = textoValor === null ? null : lerReais(textoValor);
  if (textoValor !== null && !valor) return responder(interaction, VALOR_INVALIDO);
  const arquivo   = interaction.options.getAttachment('arquivo');
  const cargo     = interaction.options.getRole('cargo');
  const conteudo  = interaction.options.getString('conteudo');
  const emoji     = interaction.options.getString('emoji');
  const descricao = interaction.options.getString('descricao');
  const imagem    = interaction.options.getAttachment('imagem');
  const semImagem = interaction.options.getBoolean('remover_imagem');
  if (imagem && !ehImagem(imagem)) return responder(interaction, IMAGEM_INVALIDA);
  if (produto.tipo === 'chave' && (arquivo || cargo || conteudo)) {
    return responder(interaction, 'Este produto é do tipo **Chave**: gerencie as chaves com `/chaves adicionar`, `/chaves remover` e `/estoque ver`.');
  }
  await interaction.deferReply({ flags: EFEMERO });

  if (nome)  produto.nome  = nome;
  if (valor) produto.valor = valor;
  if (emoji !== null) Object.assign(produto, parseEmoji(emoji));
  if (descricao !== null) produto.descricao = descricao.trim() === '-' ? null : descricao.trim();
  if (semImagem) removerImagem(produto);

  try {
    if (imagem) await vincularImagem(produto, imagem.url, imagem.name);
    if (arquivo) {
      await vincularArquivo(produto, arquivo.url, arquivo.name);
    } else if (cargo) {
      Object.assign(produto, { conteudo: cargo.id, pendente: false });
    } else if (conteudo?.startsWith('http')) {
      await vincularArquivo(produto, conteudo, nomeDaUrl(conteudo));
    } else if (conteudo) {
      Object.assign(produto, { conteudo, pendente: false });
    }
  } catch (e) {
    console.error('[editarproduto] Erro ao baixar arquivo:', e.message);
    gravar('produtos', produtos());
    return interaction.editReply(`Os outros campos foram salvos, mas houve erro ao baixar o arquivo: ${e.message}`);
  }

  gravar('produtos', produtos());
  const mudancas = [
    nome && `nome → ${nome}`,
    valor && `valor → ${reais(valor)}`,
    arquivo && `arquivo → ${arquivo.name}`,
    cargo && `cargo → ${cargo.name}`,
    conteudo && `conteúdo → ${conteudo.slice(0, 100)}`,
    emoji !== null && `emoji → ${emoji || '(nenhum)'}`,
    descricao !== null && `descrição → ${produto.descricao ? produto.descricao.slice(0, 100) : '(apagada)'}`,
    imagem && `imagem → ${imagem.name}`,
    semImagem && 'imagem removida',
  ].filter(Boolean);
  logAdmin(interaction, 'Produto editado', { Produto: `${produto.nome} (ID ${id})`, Mudanças: mudancas.join('\n') || '(nenhuma)' });
  const aviso = produtoDisponivel(produto) ? '' : '\n⚠️ Este produto continua sem arquivo/cargo válido e não aparece na loja.';
  await interaction.editReply(`Produto \`${id}\` atualizado!${aviso}`);
});

const atualizar = subcomando(s => s
  .setName('atualizar')
  .setDescription('Troca o arquivo do produto e manda a nova versão na DM de quem já comprou')
  .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
  .addAttachmentOption(o => o.setName('arquivo').setDescription('Arquivo da nova versão').setRequired(true))
  .addStringOption(o => o.setName('novidades').setDescription('O que mudou (aparece na DM)').setMaxLength(1000))
  .addBooleanOption(o => o.setName('avisar').setDescription('Mandar para quem já comprou (padrão: sim)')),
async interaction => {
  const id      = interaction.options.getInteger('id');
  const produto = buscarProduto(id);
  if (!produto) return responder(interaction, `ID \`${id}\` não encontrado.`);
  if (produto.tipo !== 'anexo') return responder(interaction, `**${produto.nome}** não é um produto de arquivo.`);
  if (emAndamento(id)) return responder(interaction, 'A versão anterior ainda está sendo enviada aos compradores. Espere terminar (o resumo aparece no log).');
  const arquivo   = interaction.options.getAttachment('arquivo');
  const novidades = interaction.options.getString('novidades')?.trim() || null;
  const avisar    = interaction.options.getBoolean('avisar') ?? true;
  await interaction.deferReply({ flags: EFEMERO });

  try { await vincularArquivo(produto, arquivo.url, arquivo.name); }
  catch (e) { return interaction.editReply(`Não consegui baixar o arquivo: ${e.message}. Nada foi alterado para os compradores.`); }
  produto.atualizadoEm = Date.now();
  gravar('produtos', produtos());

  const enviados = avisar ? avisarCompradores(produto, novidades, interaction.user.id) : 0;
  logAdmin(interaction, 'Produto atualizado (nova versão)', {
    Produto: `${produto.nome} (ID ${id})`, Arquivo: arquivo.name,
    Compradores: avisar ? `${enviados} vão receber na DM` : 'não avisados', Novidades: novidades?.slice(0, 300),
  });
  await interaction.editReply(`Arquivo de **${produto.nome}** trocado por **${arquivo.name}**. Novas compras já recebem esta versão.\n` +
    (!avisar ? 'Os compradores não foram avisados.'
      : enviados ? `Enviando para **${enviados}** comprador(es), um por vez. O resumo aparece no log de vendas quando terminar.`
      : 'Ninguém comprou este produto ainda, então não há quem avisar.'));
});

const promocao = subcomando(s => s
  .setName('promocao')
  .setDescription('Coloca um produto em promoção até uma data (ou encerra)')
  .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true))
  .addStringOption(o => o.setName('preco').setDescription('Preço promocional em R$ (ex.: 39,90)').setMaxLength(20))
  .addStringOption(o => o.setName('ate').setDescription('Até quando: "3d", "12h" ou "31/12 23:59" (horário de Brasília)').setMaxLength(30))
  .addBooleanOption(o => o.setName('encerrar').setDescription('Encerra a promoção agora')),
async interaction => {
  const id      = interaction.options.getInteger('id');
  const produto = buscarProduto(id);
  if (!produto) return responder(interaction, `ID \`${id}\` não encontrado.`);

  if (interaction.options.getBoolean('encerrar')) {
    if (!produto.promo) return responder(interaction, `**${produto.nome}** não está em promoção.`);
    delete produto.promo;
    gravar('produtos', produtos());
    logAdmin(interaction, 'Promoção encerrada', { Produto: `${produto.nome} (ID ${id})`, 'Preço de volta': reais(produto.valor) });
    return responder(interaction, `Promoção de **${produto.nome}** encerrada. Preço de volta a ${reais(produto.valor)}.`);
  }

  const textoPreco = interaction.options.getString('preco');
  const textoAte   = interaction.options.getString('ate');
  if (!textoPreco || !textoAte) return responder(interaction, 'Informe o **preco** promocional e **ate** quando vale (ou use `encerrar`).');
  const valor = lerReais(textoPreco);
  if (!valor) return responder(interaction, VALOR_INVALIDO);
  if (valor >= produto.valor) return responder(interaction, `O preço promocional precisa ser menor que o normal (${reais(produto.valor)}).`);
  const ate = lerValidade(textoAte);
  if (!ate || ate <= Date.now()) return responder(interaction, 'Data inválida. Use um prazo como **3d** ou **12h**, ou uma data como **31/12 23:59**.');

  produto.promo = { valor, ate, por: interaction.user.id };
  gravar('produtos', produtos());
  const pct = Math.round((1 - valor / produto.valor) * 100);
  logAdmin(interaction, '🔥 Promoção criada', {
    Produto: `${produto.nome} (ID ${id})`, Preço: `${reais(valor)} (de ${reais(produto.valor)}, ${pct}% off)`, Até: quando(ate),
  });
  await responder(interaction, `🔥 **${produto.nome}** por **${reais(valor)}** (${pct}% off) até ${quando(ate)}. ` +
    'Depois disso o preço volta sozinho ao normal.');
});

const deletar = subcomando(s => s
  .setName('deletar')
  .setDescription('Remove um produto da loja')
  .addIntegerOption(o => o.setName('id').setDescription('ID do produto').setRequired(true)),
async interaction => {
  const id    = interaction.options.getInteger('id');
  const lista = produtos();
  const idx   = lista.findIndex(p => p.id === id);
  if (idx === -1) return responder(interaction, `ID \`${id}\` não encontrado.`);
  const [removido] = lista.splice(idx, 1);
  gravar('produtos', lista);
  if (removido.tipo === 'anexo') removerArquivoSeOrfao(removido.conteudo, removido.id);
  removerImagem(removido);
  logAdmin(interaction, 'Produto removido', { Produto: `${removido.nome} (ID ${removido.id})`, Valor: reais(removido.valor) });
  await responder(interaction, `Produto **${removido.nome}** removido.`);
});

const listar = subcomando(s => s
  .setName('listar')
  .setDescription('Lista todos os produtos cadastrados'),
async interaction => {
  const lista = produtos();
  if (!lista.length) return responder(interaction, 'Nenhum produto cadastrado.');
  const linhas = lista.map(p => {
    const emoji  = p.emoji_raw ? `${p.emoji_raw} ` : '';
    const status = !produtoDisponivel(p) ? ' ⚠️ *indisponível*'
      : p.tipo === 'anexo' && resolverArquivoLocal(p.conteudo) ? ' 💾'
      : p.conteudo?.startsWith('http') ? ' 🔗' : '';
    const livre   = estoqueLivre(p);
    const estoque = !Number.isFinite(livre) ? '' : livre === 0 ? ' | 📦 **esgotado**' : ` | 📦 ${livre}`;
    const promo   = promocaoAtiva(p);
    const preco   = promo ? `~~${reais(p.valor)}~~ 🔥 ${reais(promo.valor)} até <t:${Math.floor(promo.ate / 1000)}:d>` : reais(p.valor);
    return `**[${p.id}]** ${emoji}${p.nome} — ${preco} | ${tipoLabel(p.tipo)}${estoque}${status}`;
  });
  await interaction.reply({
    embeds: [embed(Cores.aviso, 'Produtos cadastrados', linhas.join('\n').slice(0, 4096))
      .setFooter({ text: '💾 arquivo local  🔗 URL (legado)  📦 estoque livre  🔥 promoção  ⚠️ sem arquivo/cargo, fora da loja' })],
    flags: EFEMERO,
  });
});

const produto = grupo('produto', 'Gerencia os produtos da loja (Admin)', [adicionar, editar, atualizar, promocao, deletar, listar]);

module.exports = { produto };
