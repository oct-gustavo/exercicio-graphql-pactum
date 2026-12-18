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

async function autenticar() {
    const { EBAC_EMAIL, EBAC_PASSWORD } = process.env;
    assert.ok(EBAC_EMAIL && EBAC_PASSWORD, 'Preencha EBAC_EMAIL e EBAC_PASSWORD no arquivo .env');

    const token = await graphql()
        .withGraphQLQuery(`
            mutation AuthUser($email: String, $password: String) {
                authUser(email: $email, password: $password) {
                    success
                    token
                }
            }
        `)
        .withGraphQLVariables({ email: EBAC_EMAIL, password: EBAC_PASSWORD })
        .expectJson('data.authUser.success', true)
        .returns('data.authUser.token');

    assert.ok(token, 'A autenticação não retornou um token');
    return token;
}

// Os tipos Category e Product do GraphQL da loja não expõem o ID.
async function buscarId(servico, nome) {
    const rota = servico === 'categories' ? '/public/getCategories' : '/public/getProducts';
    const registros = await spec()
        .get(rota)
        .expectStatus(200)
        .expectJson('success', true)
        .returns(servico);

    const encontrados = registros.filter(registro => registro.name === nome);
    assert.equal(encontrados.length, 1, `Esperava um único registro com o nome ${nome}`);
    assert.ok(encontrados[0]._id, `Registro sem ID em ${rota}`);
    return encontrados[0]._id;
}

module.exports = { autenticar, graphql, buscarId };
