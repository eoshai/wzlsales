# WZL Sales: bot de vendas para Discord

Bot de loja para Discord com pagamento por **Pix (Mercado Pago)** e **entrega automática**. O cliente abre um carrinho privado, escolhe o produto, paga pelo QR Code e recebe o arquivo (ou o cargo) na hora, com comprovante na DM.

## Funcionalidades

- **Painel da loja** com banner e os botões **Comprar agora**, **Termos** e **Suporte**.
- **Carrinho privado** por cliente: um canal só dele, que se apaga sozinho no fim da compra ou após 15 min sem uso (com aviso antes).
- **Pix automático**: QR Code, botão **Copiar código** (fácil de usar no celular) e confirmação sem precisar clicar em nada.
- **Entrega automática** de arquivo (ex.: `.rbxm`) ou de cargo, com **comprovante na DM**.
- **Descontos**: cargo Server Booster, cupons e códigos de staff, que se somam até um teto.
- **Comissão** para a staff que indicou a venda (por código).
- **Avaliação** pela DM: nota de 1 a 5 e comentário por formulário, publicada no canal de avaliações.
- **Anúncio público** de cada venda e **log privado** completo para a staff.
- **À prova de reinício**: Pix em andamento e entregas pendentes continuam depois que o bot reinicia, sem cobrar nem entregar duas vezes.
- **Nova tentativa de entrega**: se a DM do cliente estiver fechada, o pagamento fica garantido e ele tenta de novo com um botão.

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
- Um bot no [Discord Developer Portal](https://discord.com/developers/applications) com as intents **Server Members** e **Message Content** ativadas.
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

O `.env` **nunca** vai para o git. Na hospedagem, configure essas variáveis no painel dela.

### Permissões no Discord

- O cargo do bot precisa ficar **acima** do cargo de Cliente e de qualquer cargo vendido como produto.
- Permissões: **Gerenciar Canais**, **Gerenciar Cargos**, **Enviar Mensagens**, **Anexar Arquivos** e **Inserir Links**.
- O bot precisa ver a categoria dos carrinhos e os canais de log, anúncio e avaliações.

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
| `LOG_ENTREGAS_ID` | Anúncio **público** "Venda realizada!" |
| `AVALIACOES_ID` | Canal das avaliações |
| `TERMOS_CANAL_ID` / `SUPORTE_CANAL_ID` | Destino dos botões Termos e Suporte (`null` esconde o botão) |
| `CARGO_CLIENTE_ID` | Cargo dado a quem compra |
| `CARGO_NOTIFICACAO_ID` | Cargo marcado no anúncio de cada venda |
| `CARGO_SUPORTE_ID` | Cargo chamado quando uma entrega falha |
| `CARGO_DESCONTO_ID` / `CARGO_DESCONTO_PERCENT` | Cargo Server Booster e o desconto dele |
| `CARGO_DARP_ID` | Cargo que pode usar o `/darp` |
| `CARGOS_COMISSAO` | Cargo → % de comissão |
| `DESCONTO_CODIGO_COMISSAO` | Desconto padrão de um código de staff |
| `DESCONTO_MAXIMO_PERCENT` | Teto da soma dos descontos |
| `PIX_EXPIRACAO_SEG` / `POLL_INTERVAL_SEG` | Validade do Pix e intervalo da verificação automática |
| `TEMPO_INATIVIDADE_CARRINHO_MIN` / `AVISO_INATIVIDADE_MIN` | Carrinho sem cliques fecha após 15 min; o cliente é avisado 5 min antes |
| `OWNER_IDS` | Donos: os únicos que usam os comandos de admin |

### Visual

- **Cores:** tudo no canal do carrinho é **cinza** (`#c7c7c7`); só o aviso de cancelamento é vermelho.
- **Emojis personalizados** (formato `<:nome:id>`) ficam em `EMOJIS`, no `theme.js`. O bot só consegue usar emojis de servidores onde ele está, ou emojis enviados ao próprio bot no Developer Portal. Ao ligar, ele confere todos: os inacessíveis são trocados por um emoji comum (`RESERVA`) e aparece um aviso `[Vendas/Emojis]` no console.
- **Banner e logo** ficam em `assets/` (`banner.png` 1200×400 e `logo.png` quadrada).

## Comandos

### Admin (só os donos em `OWNER_IDS`)

| Comando | O que faz |
|---|---|
| `/setup_vendas` | Cria o painel da loja no canal atual |
| `/addproduto` | Cadastra um produto: nome, valor, tipo (Arquivo ou Cargo), arquivo ou cargo, emoji, descrição e imagem |
| `/editarproduto` | Edita qualquer campo de um produto. `descricao:-` apaga a descrição; `remover_imagem` tira a imagem |
| `/deletarproduto` | Remove um produto (e o arquivo dele, se ninguém mais usa) |
| `/listarprodutos` | Lista os produtos e mostra quais estão indisponíveis |
| `/cupom` | Cria um cupom (1% a 100%). Cada cliente usa cada cupom uma vez |
| `/deletarcupom` / `/listarcupons` | Remove / lista cupons |
| `/addcodigo` | Cria um código de comissão para um membro da staff |
| `/deletarcodigo` / `/listarcodigos` | Remove / lista códigos de comissão |
| `/vercomissoes` | Mostra as comissões de um membro da staff |

### Staff e membros

| Comando | Quem usa | O que faz |
|---|---|---|
| `/darp` | Cargo `CARGO_DARP_ID` ou donos | Envia o arquivo de um produto na DM de alguém (entrega manual) |
| `/minhascomissoes` | Qualquer um | Mostra as próprias comissões |

### Dica: cadastrar um produto num comando só

```
/addproduto nome:Rádio por Voice Chat valor:49.99 tipo:Arquivo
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

**Comissão:**

- Só o **dono do código** usado na compra ganha, e só se tiver um cargo de `CARGOS_COMISSAO` (hoje: Staff, **10%**).
- Ela é calculada sobre o **valor pago**, já com os descontos.
- Ter o cargo de Staff sozinho não gera comissão.
- Cupons não geram comissão e resgates grátis também não.
- O bot **só registra** quanto cada um tem a receber (`/vercomissoes`, `/minhascomissoes`); o pagamento é feito por fora.

## Dados (`data/`)

O bot guarda tudo em arquivos JSON na pasta `data/`, que ele cria sozinho.

| Arquivo | Conteúdo |
|---|---|
| `produtos.json` | Catálogo |
| `arquivos/` | Arquivos e imagens dos produtos |
| `cupons.json` / `codigos_comissao.json` | Cupons e códigos de staff |
| `comissoes.json` | Comissões registradas |
| `pagamentos.json` | Pix e entregas, inclusive os em andamento (os encerrados somem após 30 dias) |
| `venda_counter.json` / `entregas_counter.json` | Contadores de carrinhos e de vendas |

- **A pasta `data/` não vai para o git**: cada lugar onde o bot roda tem os próprios dados.
- **Na hospedagem, use um disco persistente**, senão tudo some a cada reinício.
- Faça backup da pasta de vez em quando.
- O bot lê os JSONs ao ligar: edições manuais com ele ligado são sobrescritas.

## Estrutura do projeto

```
index.js            Liga o bot e registra os comandos
modules/
  vendas.js         Lógica: dados, Pix, entrega, comandos
  telas.js          Tudo o que o cliente vê (painel, carrinho, Pix, DMs, avisos)
  ui.js             Peças de interface reutilizáveis (cartões, botões)
  ids.js            IDs dos botões (não mude: o painel já postado usa eles)
shared/
  constants.js      IDs do servidor, valores e tempos
  theme.js          Cores, emojis e marca
  textos.js         Frases do bot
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
