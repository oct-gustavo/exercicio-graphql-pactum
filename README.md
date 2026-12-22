# Testes GraphQL da Loja EBAC com PactumJS

O exercício cobre o cadastro, a edição e a exclusão de categorias e produtos. Cada suíte tem três testes funcionais e um teste de contrato. Os testes usam a [API de treinamento da EBAC](https://lojaebac.ebaconline.art.br/graphql) e alteram dados temporários nesse ambiente.

## Executar com Docker

Na raiz do projeto, crie um arquivo `.env` com as credenciais de teste da aula. Se ele já existir, reutilize-o. Use uma variável por linha e substitua os exemplos abaixo.

```dotenv
EBAC_EMAIL=seu-email-de-teste
EBAC_PASSWORD=sua-senha-de-teste
```

Com o Docker em execução, rode os comandos a seguir no PowerShell.

```powershell
docker build -t octogustavo/exercicio-graphql-pactum:1.0.0 .
docker run --rm --env-file .env octogustavo/exercicio-graphql-pactum:1.0.0
```

O [Dockerfile](Dockerfile) usa Node.js 22 e instala as versões do `package-lock.json` com `npm ci`. O [arquivo .dockerignore](.dockerignore) limita os arquivos enviados ao Docker. O `.env` fica no computador e o Docker passa as credenciais ao contêiner apenas na execução.

Ao iniciar, o contêiner executa `npm test`. Os oito testes precisam de acesso à API de treinamento da EBAC. Confira o resultado no terminal. A opção `--rm` remove o contêiner ao final.

Para guardar os relatórios no computador, use estes comandos no lugar do `docker run` acima.

```powershell
New-Item -ItemType Directory -Force reports | Out-Null
docker run --rm --env-file .env --mount "type=bind,source=$($PWD.Path)\reports,target=/home/node/app/reports" octogustavo/exercicio-graphql-pactum:1.0.0
```

Abra `reports/index.html` para ver os resultados. O arquivo `reports/index.json` contém os mesmos dados em JSON.

## Executar com Node.js

Use o Node.js 22 ou superior com npm e acesso à internet. No terminal, abra a pasta que contém o arquivo `package.json`.

1. Instale as versões das dependências registradas no projeto com `npm ci`.
2. Se ainda não tiver um arquivo `.env`, crie-o na raiz do projeto com `New-Item .env -ItemType File` no PowerShell.
3. Preencha `EBAC_EMAIL` e `EBAC_PASSWORD` no `.env` com as credenciais de teste da aula. O Node.js carrega esse arquivo localmente. Também é possível definir as duas variáveis no ambiente.
4. Execute `npm test` para rodar os oito testes.

| Comando | O que executa |
| --- | --- |
| `npm test` | As duas suítes |
| `npm run test:categorias` | Os quatro testes de categorias |
| `npm run test:produtos` | Os quatro testes de produtos |
| `npm test -- --grep contrato` | Apenas os dois testes de contrato |
| `npm test -- --grep editProduct` | Apenas a edição de produto |

O Mochawesome atualiza `reports/index.html` e `reports/index.json` a cada execução. Abra o HTML no navegador para conferir os cenários e a duração de cada teste. Para gerar o relatório completo depois de um teste isolado, rode `npm test` novamente.

## Integração contínua

O [workflow de testes](.github/workflows/testes.yml) roda a cada push na `main` e também aceita execução manual em [Actions](https://github.com/oct-gustavo/exercicio-graphql-pactum/actions/workflows/testes.yml). Ele usa os secrets `EBAC_EMAIL` e `EBAC_PASSWORD` do repositório. Em **Settings → Pages**, a origem da publicação deve ser **GitHub Actions**.

Quando o Mochawesome gera o HTML, o workflow publica o [relatório no GitHub Pages](https://oct-gustavo.github.io/exercicio-graphql-pactum/), inclusive se algum teste falhar. Nesse caso, o job `testes` continua indicando a falha.

## O que cada suíte verifica

| Operação | Verificação funcional | Contrato |
| --- | --- | --- |
| `addCategory` | O nome e a foto correspondem aos valores enviados. | `name` e `photo` são textos. |
| `editCategory` | A listagem mostra o novo nome e a nova foto. O nome anterior sumiu. | — |
| `deleteCategory` | A categoria existe antes da exclusão e desaparece depois. | — |
| `addProduct` | O nome, a descrição, o preço, a quantidade e a visibilidade correspondem aos valores enviados. | `name` e `description` são textos, `price` e `quantity` são números e `visible` é booleano. |
| `editProduct` | A listagem mostra o nome, o preço e a quantidade atualizados. O nome anterior sumiu. | — |
| `deleteProduct` | O produto existe antes da exclusão e desaparece depois. | — |

## Como acompanhar o código

Comece por [category.test.js](test/graphql/category.test.js). O Mocha agrupa os testes em `describe` e executa cada cenário escrito em `it`. O arquivo [product.test.js](test/graphql/product.test.js) segue a mesma sequência com mais campos.

### 1. Autenticar e preparar os dados

Antes de cada teste, o `beforeEach` chama `autenticar()` em [api.js](test/support/api.js). Essa função envia a mutation `authUser`, verifica o sucesso do login e extrai o token com `.returns('data.authUser.token')`. As próximas requisições GraphQL usam esse valor no cabeçalho `Authorization`.

A loja pode responder com `success: true` e devolver um token vencido. Nesse caso, os cadastros podem retornar campos nulos sem salvar os dados. Se o campo `exp` do token indicar que ele já venceu ou vence nos próximos 60 segundos, o código chama `POST /public/authUser` uma vez e repete o login GraphQL. Se o novo token ainda estiver fora do prazo necessário para o teste, a autenticação falha.

O teste gera um nome exclusivo com `randomUUID()`. Assim, é possível rodar a edição isoladamente, mesmo que o teste de cadastro ainda não tenha sido executado.

### 2. Enviar uma mutation e validar o resultado

Uma *mutation* altera dados. Uma *query* consulta dados. Ambas usam `POST /graphql`. O método `.withGraphQLQuery()` recebe a operação e a lista de campos que queremos ler na resposta. O método `.withGraphQLVariables()` fornece os valores das variáveis, como `$name` e `$photo`.

A função `graphql()` concentra as verificações comuns. Ela exige HTTP 200, verifica se a resposta contém dados e faz o teste falhar se o servidor devolver erros GraphQL.

### 3. Distinguir valor e contrato

No cadastro, `.expectJson('data.addProduct', produto)` compara o objeto retornado com os valores enviados. Se o teste enviar o preço 59,90 e receber 65,90, a verificação falha.

No contrato, `.expectJsonMatch()` usa modelos como `price: like(99.90)`. Nesse exemplo, qualquer número atende ao tipo esperado. Se a API devolver o texto `"59.90"`, o contrato falha. As duas verificações se complementam.

### 4. Localizar o ID e conferir a mudança

O esquema GraphQL da loja exige `id: ID!` para editar e excluir. Os tipos `Category` e `Product` não expõem `id` nem `_id`. Por isso, `buscarId()` consulta `GET /public/getCategories` ou `GET /public/getProducts` e só retorna o `_id` quando encontra exatamente um registro com o nome gerado pelo teste. As seis mutations e as duas verificações de contrato usam GraphQL.

Durante a validação, a API devolveu campos como `name` com valor `null` após editar e excluir, mesmo quando salvou a alteração. Essas mutations solicitam `__typename` para conferir o tipo retornado. Em seguida, os testes consultam `Categories` ou `Products` para verificar o efeito da operação nos dados.

### 5. Limpar os dados

Ao final de cada cenário, o `afterEach` remove o registro temporário pelo ID, exceto quando o próprio teste já confirmou a exclusão. Se o teste já falhou e o registro não existe, a limpeza termina sem gerar uma segunda falha. Assim, o Mocha executa os próximos cenários. Registros duplicados e falhas de consulta ou exclusão continuam gerando erro.

## Repositório

A branch local é `main`. O `.gitignore` mantém as credenciais de `.env`, as dependências instaladas e os relatórios gerados fora do Git. Para a entrega na EBAC, informe o link do repositório público e a branch usada.
