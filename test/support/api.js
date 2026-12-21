const assert = require('node:assert/strict');
const { existsSync } = require('node:fs');
const { spec, request, settings } = require('pactum');

if (existsSync('.env')) process.loadEnvFile('.env');

request.setBaseUrl('https://lojaebac.ebaconline.art.br');
request.setDefaultTimeout(15000);
// Evita imprimir a senha e o token nos logs de requisições que falharem.
settings.setLogLevel('SILENT');

function graphql(token) {
    const requisicao = spec()
        .post('/graphql')
        .expectStatus(200)
        .expect(({ res }) => {
            // O GraphQL pode retornar erros mesmo com HTTP 200.
            if (res.json.errors?.length) {
                throw new Error(res.json.errors.map(erro => erro.message).join(' | '));
            }
            assert.ok(res.json.data, 'Resposta GraphQL sem dados');
        });

    if (token) requisicao.withHeaders('Authorization', token);
    return requisicao;
}

async function loginGraphQL(credenciais) {
    return graphql()
        .withGraphQLQuery(`
            mutation AuthUser($email: String, $password: String) {
                authUser(email: $email, password: $password) {
                    success
                    token
                }
            }
        `)
        .withGraphQLVariables(credenciais)
        .expectJson('data.authUser.success', true)
        .returns('data.authUser.token');
}

function precisaRenovar(token) {
    // O exp serve apenas para programar a renovação. A API valida o token.
    let exp;
    try {
        const payload = token.split('.')[1];
        exp = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).exp;
    } catch {
        throw new Error('O login GraphQL não retornou um JWT legível');
    }
    assert.ok(Number.isFinite(exp), 'Token GraphQL sem data de expiração válida');
    return exp * 1000 <= Date.now() + 60_000;
}

async function autenticar() {
    const { EBAC_EMAIL, EBAC_PASSWORD } = process.env;
    assert.ok(EBAC_EMAIL && EBAC_PASSWORD, 'Configure EBAC_EMAIL e EBAC_PASSWORD no .env ou nos secrets do GitHub');
    const credenciais = { email: EBAC_EMAIL, password: EBAC_PASSWORD };

    let token = await loginGraphQL(credenciais);
    if (precisaRenovar(token)) {
        // A loja pode reutilizar uma sessão vencida mesmo com success: true.
        await spec()
            .post('/public/authUser')
            .withJson(credenciais)
            .expectStatus(200)
            .expectJson('success', true);

        token = await loginGraphQL(credenciais);
        assert.ok(!precisaRenovar(token), 'O login GraphQL não retornou uma sessão válida após a renovação');
    }
    return token;
}

// Os tipos Category e Product do GraphQL da loja não expõem o ID.
async function buscarId(servico, nome, { permitirAusente = false } = {}) {
    const rota = servico === 'categories' ? '/public/getCategories' : '/public/getProducts';
    const registros = await spec()
        .get(rota)
        .expectStatus(200)
        .expectJson('success', true)
        .returns(servico);

    const encontrados = registros.filter(registro => registro.name === nome);
    if (permitirAusente && encontrados.length === 0) return null;
    assert.equal(encontrados.length, 1, `Esperava um único registro com o nome ${nome}`);
    assert.ok(encontrados[0]._id, `Registro sem ID em ${rota}`);
    return encontrados[0]._id;
}

module.exports = { autenticar, graphql, buscarId };
