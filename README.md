# WZL Sales: bot de vendas para Discord

Bot de loja para Discord com pagamento por **Pix (Mercado Pago)** e **entrega automática**. O cliente abre um carrinho privado, escolhe o produto, paga pelo QR Code e recebe o arquivo (ou o cargo) na hora, com comprovante na DM.

## Funcionalidades

- **Painel da loja** com banner e os botões **Comprar agora**, **Termos** e **Suporte**.
- **Carrinho privado** por cliente: um canal só dele, que se apaga sozinho no fim da compra ou após 15 min sem uso (com aviso antes).
- **Pix automático**: QR Code, botão **Copiar código** (fácil de usar no celular) e confirmação sem precisar clicar em nada.
- **Cobrança avulsa** (`/pix`): Pix de qualquer valor no canal atual, com QR Code, copia e cola e confirmação automática. Feito para sistemas sob encomenda.
- **Entrega automática** de arquivo (ex.: `.rbxm`), cargo ou **chave/licença** (uma diferente por venda), com **comprovante na DM**.
- **Estoque** opcional por produto: Pix em aberto reservam a unidade, e a staff é avisada quando o estoque fica baixo ou acaba.
- **Menu com páginas**: mais de 25 produtos viram páginas com **Anterior/Próxima**.
- **Relatório de vendas** (`/vendas relatorio`): faturamento, reembolsos, ticket médio, produtos e cupons mais vendidos.
- **Reembolsos**: `/vendas reembolsar` devolve pelo Mercado Pago; reembolsos e contestações feitos fora do bot também são detectados.
- **Bloqueio** de clientes e **pausa das vendas** (`/vendas bloquear` / `/vendas abrir`).
- **Cupom de agradecimento** na DM para quem avalia a compra.
- **Descontos**: cargo Server Booster, cupons e códigos de staff, que se somam até um teto.
- **Comissão** para a staff que indicou a venda (por código).
- **Avaliação** pela DM: nota de 1 a 5 e comentário por formulário, publicada no canal de avaliações.
- **Anúncio público** de cada venda e **log privado** completo para a staff.
- **À prova de reinício**: Pix em andamento e entregas pendentes continuam depois que o bot reinicia, sem cobrar nem entregar duas vezes.
- **Nova tentativa de entrega**: se a DM do cliente estiver fechada, o pagamento fica garantido e ele tenta de novo com um botão.
- **Suporte (tickets)**: painel com menu de categorias, canal privado por membro (um por vez), botões Atender / Gerenciar (dar e tirar acesso) / Encerrar com motivo, transcript em HTML no log e avaliação do atendimento na DM, postada num canal público.
- **Verificação de inscrito no YouTube**: o membro envia um print por formulário, uma IA de visão (Groq) confere se ele está inscrito no canal e o cargo de Inscrito sai na hora. Casos duvidosos vão para a staff aprovar ou recusar.
- **Anti-links** com painel privado em Components V2, canais, cargos e pessoas liberados e registros de moderação.
- **Honeypot para contas hackeadas**: quem manda mensagem no canal-isca é banido na hora, com as mensagens recentes apagadas, e o caso vai para um log com o botão **Desbanir**.
- **Nota média** de cada produto no menu e na tela do produto, calculada com as avaliações das compras.
- **Promoção com prazo** (`/produto promocao`): preço riscado no carrinho até a data, depois volta sozinho.
- **Lembrete do Pix**: `LEMBRETE_PIX_MIN` minutos antes de expirar, o cliente é marcado no carrinho.
- **Níveis de cliente**: nível 1 na primeira compra; níveis 2 e 3 pelo total gasto (`NIVEIS_CLIENTE`).
- **Nova versão de produto** (`/produto atualizar`): troca o arquivo e manda a versão nova na DM de quem já comprou.
- **Suporte ligado às vendas**: no ticket de "Problema com compra", o cartão já mostra as últimas compras do membro.
- **Ranking semanal da staff** no chat da staff e encerramento automático de ticket parado por 24 h.
- **IA no suporte**: nos tickets fora de "Problema com compra" e "Sistema sob encomenda", uma IA (Groq) responde primeiro no chat, usando o FAQ (`shared/faq-suporte.md`) e a lista de produtos, e só marca a staff quando precisa.

## Como funciona uma compra

1. O cliente clica em **Comprar agora** no painel e o bot abre o canal `💰・carrinho-nome`.
2. Ele escolhe o produto no menu e vê a descrição, a imagem, o preço e os descontos.
3. Se quiser, aplica um **cupom** e/ou um **código de staff**.
4. Clica em **Pagar com Pix**, recebe o QR Code e paga no app do banco. O Pix expira em 10 minutos.
5. O bot identifica o pagamento, entrega o produto na DM, anuncia a venda e pede uma avaliação.
6. O canal do carrinho se apaga alguns segundos depois.

Com um cupom de 100%, o botão vira **Resgatar** e a entrega é feita sem Pix.

## Requisitos

- **Node.js 18** ou mais novo.
- Um bot no [Discord Developer Portal](https://discord.com/developers/applications) com as intents **Server Members** e **Message Content** ativadas. O transcript dos tickets, a IA do suporte e o anti-links usam **Message Content**.
- Uma conta no **Mercado Pago** com chave Pix cadastrada e uma aplicação em [Suas integrações](https://www.mercadopago.com.br/developers/panel/app).

## Instalação

```bash
npm ci
cp .env.example .env   # depois preencha o .env
npm start
```

### Variáveis de ambiente (`.env`)

| Variável | O que é |
|---|---|
| `DISCORD_TOKEN` | Token do bot (Developer Portal → sua aplicação → Bot → Reset Token) |
| `MP_TOKEN` | Access Token do Mercado Pago. Use o de **produção** (`APP_USR-...`) para vender de verdade; o de teste começa com `TEST-` |
| `GROQ_API_KEY` | Chave da API da Groq (console.groq.com → API Keys), usada na verificação de inscrito no YouTube. Sem ela, a verificação fica desligada |
| `GROQ_VISION_MODEL` | Opcional. Modelo de visão da Groq (padrão: `qwen/qwen3.8-27b`) |
| `GROQ_TEXT_MODEL` | Opcional. Modelo da IA do suporte (padrão: o mesmo de `GROQ_VISION_MODEL`) |

O `.env` **nunca** vai para o git. Na hospedagem, configure essas variáveis no painel dela.

### Permissões no Discord

- O cargo do bot precisa ficar **acima** do cargo de Cliente e de qualquer cargo vendido como produto.
- Permissões: **Gerenciar Canais**, **Gerenciar Cargos**, **Enviar Mensagens**, **Anexar Arquivos** e **Inserir Links**.
- O bot precisa ver a categoria dos carrinhos, a categoria dos tickets e os canais de log, anúncio e avaliações.
- O cargo do bot precisa ficar **acima** do cargo de Inscrito (`CARGO_INSCRITO_ID`). Se não estiver, aparece um aviso no console ao ligar.
- Para o anti-links, dê ao bot **Ver canal** e **Gerenciar mensagens** nos canais protegidos e **Ver canal** e **Enviar mensagens** no canal de logs.
- Honeypot: o bot precisa de **Banir Membros**, ver o canal-isca e ficar acima dos cargos de quem vai banir.

## Configuração

Toda a configuração fica em três arquivos da pasta `shared/`:

| Arquivo | O que fica nele |
|---|---|
| `constants.js` | IDs de canais e cargos, donos, tempos, Pix, descontos e comissões |
| `theme.js` | Identidade visual: cores, emojis, nome da loja, banner e logo |
| `textos.js` | Todas as frases que o cliente lê |

### Principais opções do `constants.js`

| Opção | Para que serve |
|---|---|
| `CATEGORIA_VENDAS_ID` | Categoria onde os carrinhos são criados |
| `LOG_VENDAS_ID` | Log **privado** da staff (pagamentos, entregas, erros, ações de admin) |
| `LOG_ENTREGAS_ID` | Anúncio **público** "Venda realizada!" (loja e encomendas vendidas) |
| `AVALIACOES_ID` | Canal das avaliações |
| `TERMOS_CANAL_ID` / `SUPORTE_CANAL_ID` | Destino dos botões Termos e Suporte (`null` esconde o botão) |
| `CARGO_CLIENTE_ID` | Cargo dado a quem compra |
| `CARGO_NOTIFICACAO_ID` | Cargo marcado no anúncio de cada venda |
| `CARGO_SUPORTE_ID` | Cargo chamado quando uma entrega falha |
| `CARGO_DESCONTO_ID` / `CARGO_DESCONTO_PERCENT` | Cargo Server Booster e o desconto dele |
| `CARGO_DARP_ID` | Cargo que pode usar o `/darp` |
| `CARGOS_COMISSAO` | Cargo → % de comissão |
| `ESTOQUE_ALERTA` | Avisa a staff quando o estoque de um produto chega a este número |
| `CUPOM_AVALIACAO_PERCENT` / `CUPOM_AVALIACAO_DIAS` | Cupom de agradecimento por avaliação (`0` desliga) |
| `VERIFICAR_REEMBOLSOS_MIN` | De quanto em quanto tempo procurar reembolsos/contestações no Mercado Pago |
| `BLOQUEAR_EM_CONTESTACAO` | Bloqueia na loja quem contesta um pagamento no banco |
| `DESCONTO_CODIGO_COMISSAO` | Desconto padrão de um código de staff |
| `DESCONTO_MAXIMO_PERCENT` | Teto da soma dos descontos |
| `PIX_EXPIRACAO_SEG` / `POLL_INTERVAL_SEG` | Validade do Pix e intervalo da verificação automática |
| `TEMPO_INATIVIDADE_CARRINHO_MIN` / `AVISO_INATIVIDADE_MIN` | Carrinho sem cliques fecha após 15 min; o cliente é avisado 5 min antes |
| `OWNER_IDS` | Donos: os únicos que usam os comandos de admin |
| `MONITOR_RAM_MIN` / `ALERTA_RAM_MB` | De quanto em quanto tempo o uso de RAM vai para o console, e acima de quantos MB a staff é avisada |
| `CATEGORIA_TICKETS_ID` / `LOG_TICKETS_ID` | Categoria onde os tickets são criados e canal dos transcripts |
| `AVALIACOES_TICKET_ID` | Canal **público** onde as avaliações dos atendimentos são postadas |
| `CARGOS_STAFF_TICKET` | Cargos que enxergam, assumem e fecham tickets (marcados na abertura, ou quando a IA chama) |
| `MOTIVOS_SEM_IA` | Categorias de ticket que vão direto para a staff, sem a IA (padrão: `compras` e `encomendas`) |
| `IA_TICKET_MAX_RESPOSTAS` / `IA_TICKET_HISTORICO` / `IA_TICKET_ESPERA_SEG` | Respostas da IA antes de chamar a staff, mensagens que ela lê e espera antes de responder |
| `MOTIVOS_TICKET` / `MOTIVOS_FECHAMENTO` | Categorias do menu de abertura e motivos de encerramento (nome, emoji e descrição) |
| `CARGO_INSCRITO_ID` / `CANAL_YOUTUBE` / `LOG_YOUTUBE_ID` | Cargo entregue, canal conferido pela IA e log das verificações (com o print) |
| `COOLDOWN_VERIFICACAO_SEG` / `CONFIANCA_MINIMA` | Espera entre tentativas e confiança mínima da IA para entregar o cargo |
| `GROQ_POR_MINUTO` / `GROQ_FILA_MAX` | Limite de análises por minuto (plano gratuito: 3) e tamanho da fila de espera |

### Visual

- **Cores:** tudo no canal do carrinho é **cinza** (`#c7c7c7`); só o aviso de cancelamento é vermelho.
- **Emojis personalizados** (formato `<:nome:id>`) ficam em `EMOJIS`, no `theme.js`. O bot só consegue usar emojis de servidores onde ele está, ou emojis enviados ao próprio bot no Developer Portal. Ao ligar, ele confere todos: os inacessíveis são trocados por um emoji comum (`RESERVA`) e aparece um aviso `[Vendas/Emojis]` no console.
- **Banner e logo** ficam em `assets/` (`banner.png` 1200×400 e `logo.png` quadrada).

## Comandos

### Admin (só os donos em `OWNER_IDS`)

Os comandos de admin ficam agrupados por assunto: digite `/produto` e o Discord mostra as opções (`adicionar`, `editar`...).

| Comando | O que faz |
|---|---|
| `/vendas painel` | Cria o painel da loja no canal atual |
| `/pix` | Gera um Pix no canal atual, visível para todos: `preco`, `descricao`, `cliente` (num ticket, é quem abriu) e `validade` em minutos |
| `/vendas bloquear` | Paralisa as vendas até o `/vendas abrir` (com motivo opcional, mostrado aos clientes) |
| `/vendas abrir` | Reabre as vendas |
| `/vendas relatorio` | Relatório de vendas: hoje, ontem, 7 ou 30 dias, este mês, mês passado, este ano ou tudo |
| `/vendas reembolsar` | Devolve o dinheiro de uma venda (pelo nº do pedido ou ID do pagamento) |
| `/produto adicionar` | Cadastra um produto: nome, valor, tipo (Arquivo, Cargo ou Chave), arquivo ou cargo, emoji, descrição, imagem e estoque. Sem `arquivo:`/`cargo:`, abre um formulário para enviar o arquivo ou escolher o cargo |
| `/produto editar` | Edita qualquer campo de um produto. `descricao:-` apaga a descrição; `remover_imagem` tira a imagem |
| `/produto atualizar` | Troca o arquivo e manda a nova versão (com `novidades:` opcional) na DM de quem comprou, um por vez; o resumo vai para o log |
| `/produto promocao` | `preco:` e `ate:` (`3d`, `12h`, `31/12 23:59`) colocam em promoção; `encerrar:` tira antes da hora |
| `/produto deletar` | Remove um produto (e o arquivo dele, se ninguém mais usa) |
| `/produto listar` | Lista os produtos, com estoque, e mostra quais estão indisponíveis |
| `/estoque ver` | Mostra o estoque de um produto (para chaves, manda a lista em .txt) |
| `/estoque definir` | Define uma quantidade ou deixa ilimitado (`ilimitado:True`) |
| `/chaves adicionar` | Adiciona chaves a um produto do tipo Chave (separadas por vírgula ou num .txt, uma por linha). Repetidas e já vendidas são ignoradas |
| `/chaves remover` | Remove uma chave ou todas |
| `/cupom criar` | Cria um cupom (1% a 100%), com regras opcionais: validade, limite de usos, usos por pessoa, valor mínimo e produto |
| `/cupom editar` | Muda qualquer regra de um cupom, ou pausa/reativa (`ativo`) |
| `/cupom deletar` / `/cupom listar` | Remove / lista cupons, com usos e situação (ativo, pausado, expirado, esgotado) |
| `/codigo criar` | Cria um código de comissão para um membro da staff |
| `/codigo deletar` / `/codigo listar` | Remove / lista códigos de comissão |
| `/comissao ver` | Mostra as comissões de um membro da staff: a receber, já pagas e estornadas |
| `/comissao pagar` | Marca as comissões de um staff como pagas (descontando estornos) e avisa ele por DM |
| `/cliente bloquear` / `desbloquear` / `bloqueados` | Impede alguém de comprar / libera / lista |
| `/ram` | Mostra o uso de memória do bot (RSS, heap) e o tamanho dos caches |
| `/cliente niveis` | Dá os cargos de nível 2 e 3 a quem já comprou (use uma vez depois de atualizar o bot) |
| `/cliente nivel` | Mostra quanto alguém gastou e quanto falta para o próximo nível |
| `/ticket painel` | Envia o painel de tickets no canal atual |
| `/ticket ranking` | Ranking da staff (padrão: últimos 7 dias), só para você |
| `/youtube painel` | Envia o painel de verificação de inscrito no canal atual |
| `/youtube resetar` | Tira a verificação de alguém (opcionalmente o cargo também) para ele verificar de novo |
| `/honeypot aviso` | Publica o aviso "Não envie mensagens neste canal" no canal-isca (opcional: apaga uma mensagem antiga pelo ID) |
| `/previaanonovo` | Envia a prévia da mensagem de ano novo no canal de testes, sem o @everyone (só o dono do servidor) |
| `/antilink` | Abre o painel privado para ativar ou desativar o bloqueio e escolher os canais, cargos e pessoas liberados |

### Staff e membros

| Comando | Quem usa | O que faz |
|---|---|---|
| `/darp` | Cargo `CARGO_DARP_ID` ou donos | Envia o arquivo de um produto na DM de alguém (entrega manual) |
| `/minhascomissoes` | Qualquer um | Mostra as próprias comissões |

### Dica: cadastrar um produto num comando só

```
/produto adicionar nome:Rádio por Voice Chat valor:49.99 tipo:Arquivo
  arquivo:(anexe o .rbxm) imagem:(anexe a foto)
  emoji:<:walkietalkie:1579642670987608114>
  descricao:Rádio com voice chat real para roleplay no Roblox.
```

A imagem do produto aparece ao lado do nome; a ideal é **quadrada, 512×512**. Sem imagem, aparece a logo da loja.

## Descontos e comissões

**Descontos** (se somam, até `DESCONTO_MAXIMO_PERCENT`, hoje **30%**):

| Desconto | Quem ganha |
|---|---|
| Server Booster (15%) | Quem tem o cargo `CARGO_DESCONTO_ID` |
| Código de staff (5% por padrão) | Quem digita o código de um membro da staff |
| Cupom (o % do cupom) | Quem digita o cupom |

Um cupom de **100%** não passa pelo teto: deixa o produto grátis.

**Regras de cupom** (todas opcionais no `/cupom criar` e no `/cupom editar`):

| Opção | Exemplo | Efeito |
|---|---|---|
| `validade` | `31/12/2026`, `31/12/2026 18:00`, `7d`, `12h`, `30min` | Vale até essa data (horário de Brasília; sem hora, até 23:59). No `/cupom editar`, `-` tira a validade |
| `usos` | `50` | Limite total de usos. Pix em aberto com o cupom já ocupam uma vaga. No `/cupom editar`, `0` tira o limite |
| `por_pessoa` | `3` | Quantas vezes cada cliente pode usar (padrão 1) |
| `valor_minimo` | `20,00` | Só vale em produtos a partir desse valor (`-` tira) |
| `produto` | `4` | Só vale nesse produto (ID do `/produto listar`; `0` volta a valer em todos) |
| `ativo` (só no editar) | `False` | Pausa o cupom sem apagá-lo |

Um Pix gerado com um cupom válido continua valendo mesmo que o cupom expire antes do pagamento.

## Estoque e chaves

- Sem estoque definido, o produto é **ilimitado**. Com `/estoque definir quantidade:10`, cada entrega baixa uma unidade.
- Produto do tipo **Chave**: cada venda entrega uma chave diferente da lista (`/chaves adicionar`), dentro do comprovante na DM. O estoque é o número de chaves.
- Um Pix em aberto **reserva** a unidade; se expirar ou for cancelado, ela volta.
- Produto esgotado continua no menu com a marca **Esgotado**, mas não pode ser comprado.
- Se as chaves acabarem entre o pagamento e a entrega, a entrega falha com aviso à staff: adicione chaves e o cliente clica em **Tentar novamente**.

## Reembolsos

- `/vendas reembolsar venda:123` devolve o valor total pelo Mercado Pago, avisa o cliente por DM (com o motivo, se houver) e:
  - **estorna a comissão** da venda (se já tinha sido paga, é descontada no próximo `/comissao pagar`);
  - **devolve o uso do cupom** ao cliente;
  - **tira o cargo** vendido (dá para desligar com `remover_cargo:False`). Arquivos e chaves já enviados não têm como voltar.
- A cada 15 minutos o bot procura no Mercado Pago:
  - **reembolsos** feitos pelo painel do MP: aplica o mesmo de cima;
  - **contestações** (chargeback) pelo banco do cliente: aplica e **bloqueia o cliente** (`BLOQUEAR_EM_CONTESTACAO`);
  - **disputas abertas**: só avisa a staff, para responder no painel do MP.

## Vendas paralisadas e bloqueios

- Com `/vendas bloquear`, ninguém abre carrinho nem gera Pix novo. Pix já gerados continuam valendo e são entregues.
- Cliente bloqueado (`/cliente bloquear`) não abre carrinho nem gera Pix.

## Cupom de agradecimento

Quem avalia uma compra (qualquer nota) recebe na mesma DM um cupom **pessoal** de `CUPOM_AVALIACAO_PERCENT`% (hoje 10%), de uso único, válido por `CUPOM_AVALIACAO_DIAS` dias. Só a própria pessoa consegue usar. Esses cupons ficam fora do `/cupom listar` e são apagados sozinhos depois de usados ou vencidos.

**Comissão:**

- Só o **dono do código** usado na compra ganha, e só se tiver um cargo de `CARGOS_COMISSAO` (hoje: Staff, **10%**).
- Ela é calculada sobre o **valor pago**, já com os descontos.
- Ter o cargo de Staff sozinho não gera comissão.
- Cupons não geram comissão e resgates grátis também não.
- O bot **só registra** quanto cada um tem a receber (`/comissao ver`, `/minhascomissoes`); o pagamento é feito por fora. Depois de pagar, use `/comissao pagar` para zerar o saldo.
- Venda reembolsada tem a comissão **estornada**.

## Tickets

1. Use `/ticket painel` no canal de suporte. O membro escolhe a categoria no menu e o bot cria `📩・suporte-0001` na `CATEGORIA_TICKETS_ID`, visível só para ele, para os `CARGOS_STAFF_TICKET` e para o bot. Cada membro pode ter **um atendimento aberto** por vez.
2. **Atender**: só a equipe. O cartão passa a mostrar o responsável e o membro é avisado.
3. **Gerenciar**: só a equipe. Menus para dar ou tirar o acesso de alguém ao canal.
4. **Encerrar**: só a equipe, escolhendo o motivo. O transcript (HTML) vai para o `LOG_TICKETS_ID`, o membro recebe na DM a avaliação (nota de 1 a 5 e comentário opcional, como na avaliação de compra), que é postada no `AVALIACOES_TICKET_ID`, e o canal é apagado em `TEMPO_FECHAR_TICKET_SEG` segundos.

Os tickets abertos ficam em `data/tickets.json`, então os botões continuam funcionando depois de reiniciar. Canal apagado na mão sai da lista sozinho.

- **Sistema sob encomenda**: o canal é criado numa categoria própria (`categoriaId` em `MOTIVOS_TICKET`) e vai direto para a equipe, sem IA. O canal se chama `🛠️・sistema-usuario` e o menu de encerrar tem motivos próprios (`categoria` em `MOTIVOS_FECHAMENTO`). Encerrar como **Sistema vendido** publica a venda no `LOG_ENTREGAS_ID`, com a descrição do `/pix` pago (ou "Sistema sob encomenda", se houver nenhuma ou várias). Para cobrar, use `/pix` no ticket: o canal continua aberto depois do pagamento, e a venda entra no relatório e pode ser reembolsada pelo ID do pagamento.
- **Problema com compra**: o cartão mostra as últimas `COMPRAS_NO_TICKET` compras do membro (nº do pedido, produto, valor, data e status: entregue, entrega falhou, reembolsada ou Pix aguardando).
- **Inatividade**: sem nenhuma mensagem por `INATIVIDADE_TICKET_H` horas, o atendimento é encerrado (o membro é marcado `AVISO_INATIVIDADE_TICKET_H` hora antes; qualquer mensagem cancela). Categorias com `semInatividade` em `MOTIVOS_TICKET` ("Sistema sob encomenda") nunca fecham sozinhas. O bot confere a última mensagem do canal a cada 10 min, sem ler o chat.
- **IA no suporte**: veja a seção abaixo.
- **Ranking**: todo `RANKING_DIA_SEMANA` (0 = domingo) às `RANKING_HORA` h de Brasília, o bot posta no `CANAL_STAFF_ID` os atendimentos de cada um nos últimos 7 dias, a nota média e o tempo médio até clicar em Atender.

### IA no suporte

Nas categorias fora de `MOTIVOS_SEM_IA` (por padrão, todas menos "Problema com compra" e "Sistema sob encomenda"), a staff **não** é marcada na abertura. O cartão avisa que o ticket passa por uma IA, e ela responde às mensagens de quem abriu.

- **Conhecimento**: o arquivo `shared/faq-suporte.md` (lido a cada resposta, então dá para editar sem reiniciar) e os produtos à venda, lidos direto do cadastro (`/produto`), com preço, promoção, descrição completa, entrega e estoque. Não repita produtos no FAQ. O que não estiver ali a IA não sabe e passa para a staff.
- **Chama a staff** (marca os `CARGOS_STAFF_TICKET` com um resumo do caso) quando pedem ajuda com instalação ou configuração, quando pedem orçamento ou sistema sob encomenda e quando não consegue resolver: casos concretos de pagamento, entrega, reembolso ou compra, um cargo devido que não chegou, quando é uma denúncia (depois de coletar o relato), quando ela não sabe responder, depois de `IA_TICKET_MAX_RESPOSTAS` respostas ou se a Groq falhar duas vezes.
- **Falar com a equipe**: o botão (ou pedir por mensagem) não marca a staff direto. A IA avalia o que o membro contou: resolve se puder, pergunta se faltar o problema e só então chama. Clicado por alguém da staff, marca na hora.
- **Fecha o ticket**: quando o membro pede ou diz que não precisa de mais nada, a IA se despede e encerra com o motivo (Resolvido por suporte automatizado, Atendimento repetido ou Outro motivo). Um resumo do caso vai no log. Membros continuam sem usar o botão Encerrar.
- **Segurança**: a IA não executa comandos. O bot só lê da resposta dela o texto, se chama a staff e se fecha aquele ticket; nenhuma mensagem do membro consegue dar cargo, cupom ou acesso.
- **A equipe assume**: clicar em **Atender** ou mandar qualquer mensagem no canal tira a IA da conversa, sem marcar ninguém.
- A IA espera `IA_TICKET_ESPERA_SEG` segundos depois da última mensagem (junta mensagens seguidas) e lê as últimas `IA_TICKET_HISTORICO` mensagens do canal, até `IA_TICKET_CONTEXTO` caracteres (as mais antigas saem primeiro).
- Ela divide a fila e o limite da Groq com a verificação do YouTube. No plano gratuito, o modelo padrão aceita só **1.000 tokens de saída por minuto**; cada resposta reserva 300.
- Sem `GROQ_API_KEY`, todos os tickets funcionam como antes (staff marcada na abertura).

## Verificação de inscrito no YouTube

1. Use `/youtube painel`. O membro clica em **Verificar inscrição** e envia o print num formulário (só ele vê as respostas).
2. O bot confere o arquivo (PNG, JPG ou WEBP, até `TAMANHO_MAX_PRINT_MB` MB) e manda à Groq **só o link** da imagem; ela não é baixada para a memória.
3. A IA responde um JSON (`aprovado`, `canal_detectado`, `esta_inscrito`, `suspeita_fraude`, `confianca`, `motivo`). O cargo só sai se `aprovado` e `esta_inscrito` forem verdadeiros, sem suspeita de fraude e com `confianca` ≥ `CONFIANCA_MINIMA`.
4. Aprovado: cargo entregue, registro em `data/youtube.json` e log com o print. Recusado: o membro vê o motivo e pode tentar de novo depois de `COOLDOWN_VERIFICACAO_SEG` segundos.

- **Revisão manual (zona cinza)**: se a IA viu a inscrição, sem suspeita de fraude, mas com confiança entre `CONFIANCA_REVISAO` e `CONFIANCA_MINIMA`, o print vai para o `CANAL_STAFF_ID` com **Aprovar** e **Recusar** (com motivo). O membro recebe o resultado por DM e não envia outro print enquanto espera (a revisão vence em 72 h).
- Quem já tem o cargo não consegue verificar de novo. Quem foi verificado e perdeu o cargo recebe de volta ao clicar, sem nova análise.
- **Limite da Groq** (plano gratuito: ~8 mil tokens por minuto, cerca de 3 prints): o bot faz no máximo `GROQ_POR_MINUTO` análises por minuto, uma por vez, numa fila de até `GROQ_FILA_MAX` pessoas. Se a Groq responder 429, ele pausa pelo tempo do `retry-after` e avisa o membro, sem contar como tentativa.

## Anti-links

A proteção começa **desativada** em cada servidor. Para configurar, use uma conta em `OWNER_IDS`.

1. Abra `/antilink` e escolha até 25 canais onde os membros podem postar links. A liberação inclui os tópicos desses canais e as publicações dos fóruns selecionados.
2. Se quiser, escolha até 25 cargos e pessoas (somados) que podem postar links em qualquer canal, inclusive tickets e carrinhos. O cargo @everyone não é aceito.
3. Clique em **Ativar**. Sem exceções, o filtro vale em todos os canais que o bot consegue ler, inclusive tickets e carrinhos. O canal-isca segue a regra do honeypot.
4. Para alterar as exceções, abra o seletor novamente. **Limpar exceções** remove os canais, cargos e pessoas. Cada alteração é salva automaticamente. **Desativar** preserva as listas.

O bot apaga mensagens novas ou editadas com URLs, convites do Discord e domínios reconhecidos mesmo sem `https://`. A regra vale também para donos e equipe, a menos que estejam nas exceções. Bots, webhooks, mensagens de sistema e DMs ficam de fora. O anti-links não aplica banimentos.

O canal `1463653406127423509` (`LOG_ANTILINK_ID`) recebe as alterações do painel, as exclusões e as falhas ao excluir. O registro identifica o autor, o canal, a mensagem e o primeiro domínio detectado, sem reproduzir o texto da conversa.

## Honeypot (contas hackeadas)

Contas invadidas costumam mandar spam em todos os canais. O `HONEYPOT_CANAL_ID` é um canal-isca onde ninguém deve escrever: quem manda mensagem nele é **banido na hora** e as mensagens dele das últimas `HONEYPOT_APAGAR_SEG` segundos (padrão 24 h, máx. 7 dias) são apagadas no servidor todo.

- O log vai para o `LOG_HONEYPOT_ID`, num cartão com o usuário, a idade da conta, quando entrou no servidor e o texto da mensagem. O botão **Desbanir** (só staff e donos) tira o ban quando o dono recupera a conta.
- **Não são banidos** (a mensagem fica, para a staff deixar um aviso no canal): bots, webhooks, donos (`OWNER_IDS`), o dono do servidor, a staff (`CARGOS_STAFF_TICKET`) e quem tem **Gerenciar mensagens**.
- Se o ban falhar (cargo da pessoa acima do bot, sem permissão), a mensagem é apagada e o log sai em amarelo com o motivo.
- Várias mensagens seguidas da mesma conta geram um ban e um log só.
- `/honeypot aviso` publica no canal-isca o cartão "Não envie mensagens neste canal". A opção `apagar_mensagem` recebe o ID de uma mensagem antiga do canal para apagar no mesmo passo.

## Dados (`data/`)

O bot guarda tudo em arquivos JSON na pasta `data/`, que ele cria sozinho.

| Arquivo | Conteúdo |
|---|---|
| `produtos.json` | Catálogo |
| `arquivos/` | Arquivos e imagens dos produtos |
| `cupons.json` / `codigos_comissao.json` | Cupons e códigos de staff |
| `comissoes.json` | Comissões registradas |
| `pagamentos.json` | Pix e entregas, inclusive os em andamento (os encerrados somem após 30 dias) |
| `vendas.json` | Histórico **permanente** de vendas (relatório e reembolsos). Na primeira vez, é criado com as vendas dos últimos 30 dias do `pagamentos.json` |
| `bloqueados.json` | Clientes bloqueados |
| `antilink.json` | Estado do anti-links e IDs dos canais, cargos e pessoas liberados por servidor |
| `ano_novo.json` | Registro do envio da mensagem de ano novo (evita envio duplicado) |
| `loja.json` | Se as vendas estão paralisadas |
| `tickets.json` | Tickets abertos e o contador do número (os fechados vão para o log, com o transcript) |
| `youtube.json` | Quem já teve a inscrição no YouTube verificada e os prints em revisão |
| `avaliacoes.json` | Notas das compras (base da nota média) |
| `suporte_historico.json` | Atendimentos encerrados dos últimos 90 dias, só números e IDs (ranking da staff) |
| `venda_counter.json` / `entregas_counter.json` | Contadores de carrinhos e de vendas |

- **A pasta `data/` não vai para o git**: cada lugar onde o bot roda tem os próprios dados.
- **Na hospedagem, use um disco persistente**, senão tudo some a cada reinício.
- Faça backup da pasta de vez em quando.
- O bot lê os JSONs ao ligar: edições manuais com ele ligado são sobrescritas.

## Mensagem de ano novo

Envio único no `ANO_NOVO_CANAL_ID`, em 01/01/2027 às 00:00 de Fortaleza (`ANO_NOVO_ENVIO_UTC`). O texto fica em `textos.js` (`anoNovo`).

- O envio fica registrado em `data/ano_novo.json`. Antes de enviar, o bot também procura a mensagem no histórico do canal, então ela não sai duas vezes mesmo sem a pasta `data/`.
- Se o bot ligar atrasado, envia até as 12:00 (`ANO_NOVO_LIMITE_UTC`). Se o envio falhar, tenta de novo a cada 5 minutos até esse prazo.
- O bot precisa de **Ver canal**, **Enviar mensagens**, **Ver histórico de mensagens** e **Mencionar @everyone** no canal oficial. O que faltar aparece no console ao ligar (`[AnoNovo]`).

## Memória (RAM)

A hospedagem tem **100 MB**. Para caber com folga, o bot:

- recebe as mensagens do servidor só por causa da IA do suporte: o que não é de um ticket com a IA ativa é descartado na hora e nenhuma mensagem fica em cache;
- não guarda mensagens, membros, usuários, threads nem presenças em cache, e limpa periodicamente o que sobrar (inclusive os canais de DM dos clientes);
- baixa arquivos de produto direto para o disco, em pedaços, e entrega **um arquivo por vez** (o envio pelo Discord carrega o arquivo inteiro na RAM);
- roda com `--max-old-space-size=64 --max-semi-space-size=2`, que faz o Node liberar memória mais cedo (`START` no `discloud.config` e `npm start`).

**Monitorar:** a cada `MONITOR_RAM_MIN` minutos aparece no console uma linha `[RAM] RSS ... | heap ...`. O comando `/ram` mostra o uso na hora. Acima de `ALERTA_RAM_MB` (90 MB), a staff recebe um aviso no log. O valor que a hospedagem compara com o teto é o **RSS**.

## Estrutura do projeto

```
index.js              Liga o bot: intents, caches, login e desligamento limpo
modules/
  registrar.js        Conecta tudo ao Discord (eventos, retomada ao ligar, tarefas)
  tarefas.js          Tarefas periódicas (verificação de Pix, reembolsos, limpezas, RAM)
  nucleo/             Cliente, HTTP (fetch), logs da staff, datas, fila e monitor de RAM
  dados/              JSONs (armazenamento e histórico de vendas) e arquivos dos produtos
  servicos/           Regras: estoque, cupons, comissões, Mercado Pago, pagamentos,
                      entrega, reembolsos, relatório, emojis, bloqueios, tickets,
                      transcript, Groq, IA do suporte, YouTube, honeypot, anti-links e ano novo
  carrinho/           Estado de cada carrinho, preço e fechamento por inatividade
  interacoes/         Botões, menus e formulários (rotas.js distribui para cada um)
  comandos/           Comandos de barra (/produto, /cupom, /vendas... com subcomandos)
  telas/              Tudo o que o cliente vê (loja, pagamento, DMs, tickets, YouTube)
  ui.js               Peças de interface reutilizáveis (cartões, botões)
  ids.js              IDs dos botões (não mude: o painel já postado usa eles)
shared/
  constants.js      IDs do servidor, valores e tempos
  theme.js          Cores, emojis e marca
  textos.js         Frases do bot
  faq-suporte.md    O que a IA do suporte sabe sobre a loja (edite à vontade)
assets/             Banner e logo
data/               Dados do bot (fora do git)
```

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| Aviso `[Vendas/Emojis]` no console | Envie o emoji a um servidor onde o bot está (ou ao bot no Developer Portal) e atualize o ID em `theme.js` |
| `MP_TOKEN não definido` | Preencha o `MP_TOKEN` no `.env` |
| "Erro ao gerar Pix" no log da staff | Confira o `MP_TOKEN` e se a conta tem chave Pix cadastrada |
| Carrinho não abre | Confira o `CATEGORIA_VENDAS_ID` (o motivo aparece no log da staff) |
| Cargo não é entregue | Suba o cargo do bot acima do cargo vendido |
| Cliente não recebe a DM | Ele precisa ativar **Mensagens diretas** do servidor e clicar em **Tentar novamente** no carrinho |
| Bot responde duas vezes | Há duas cópias ligadas com o mesmo token: deixe só uma |
| Transcript do ticket com mensagens vazias | Ligue a intent **Message Content** no Developer Portal |
| Ticket não abre | Confira o `CATEGORIA_TICKETS_ID` e os `CARGOS_STAFF_TICKET` (o motivo aparece no log de tickets) |
| "A verificação está indisponível" | Preencha a `GROQ_API_KEY` no `.env` |
| "Muitas verificações acontecendo agora" | Limite da Groq (3 por minuto no plano gratuito). O bot pausa sozinho e libera em seguida |
| Aviso "🧠 Uso de memória alto" no log | Use `/ram` para ver o uso; confira se a hospedagem está rodando com o `START` do `discloud.config` |
