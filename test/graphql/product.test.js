const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { like } = require('pactum-matchers');
const { autenticar, graphql, buscarId } = require('../support/api');

describe('Produtos', () => {
    let token;
    let produto;
    let id;

    beforeEach(async () => {
        produto = null;
        id = null;
        token = await autenticar();
        produto = {
            name: `Produto QE ${randomUUID()}`,
            description: 'Produto de teste da EBAC',
            price: 59.90,
            quantity: 3,
            visible: true
        };
    });

    function cadastrarProduto() {
        return graphql(token)
            .withGraphQLQuery(`
                mutation AddProduct($name: String, $description: String, $price: Float,
                                    $quantity: Float, $visible: Boolean) {
                    addProduct(name: $name, description: $description, price: $price,
                               quantity: $quantity, visible: $visible) {
                        name
                        description
                        price
                        quantity
                        visible
                    }
                }
            `)
            .withGraphQLVariables(produto);
    }

    async function listarProdutos() {
        return graphql(token)
            .withGraphQLQuery('query { Products { name price quantity } }')
            .returns('data.Products');
    }

    async function excluirProduto() {
        await graphql(token)
            .withGraphQLQuery(`
                mutation DeleteProduct($id: ID!) {
                    deleteProduct(id: $id) { __typename }
                }
            `)
            .withGraphQLVariables({ id })
            .expectJson('data.deleteProduct.__typename', 'Product');
    }

    afterEach(async function () {
        if (!produto) return;
        id ??= await buscarId('products', produto.name, {
            permitirAusente: this.currentTest.state === 'failed'
        });
        if (id) await excluirProduto();
    });

    it('addProduct - deve cadastrar um produto com os dados enviados', async () => {
        await cadastrarProduto()
            .expectJson('data.addProduct', produto);
    });

    it('addProduct - deve respeitar o contrato do produto', async () => {
        await cadastrarProduto()
            .expectJsonMatch({
                data: {
                    addProduct: {
                        name: like('Tênis'),
                        description: like('Tênis de corrida'),
                        price: like(99.90),
                        quantity: like(10),
                        visible: like(true)
                    }
                }
            });
    });

    it('editProduct - deve alterar o nome, o preço e a quantidade do produto', async () => {
        await cadastrarProduto();
        id = await buscarId('products', produto.name);
        const alterado = {
            name: `${produto.name} editado`,
            price: 65.90,
            quantity: 2
        };

        await graphql(token)
            .withGraphQLQuery(`
                mutation EditProduct($id: ID!, $name: String, $price: Float, $quantity: Float) {
                    editProduct(id: $id, name: $name, price: $price, quantity: $quantity) {
                        __typename
                    }
                }
            `)
            .withGraphQLVariables({ id, ...alterado })
            .expectJson('data.editProduct.__typename', 'Product');

        const produtos = await listarProdutos();
        assert.deepEqual(produtos.find(item => item.name === alterado.name), alterado);
        assert.ok(!produtos.some(item => item.name === produto.name), 'O nome antigo ainda existe');
    });

    it('deleteProduct - deve remover o produto da listagem', async () => {
        await cadastrarProduto();
        id = await buscarId('products', produto.name);
        const antes = await listarProdutos();
        assert.ok(antes.some(item => item.name === produto.name), 'Produto ausente antes da exclusão');

        await excluirProduto();

        const depois = await listarProdutos();
        assert.ok(!depois.some(item => item.name === produto.name), 'O produto ainda existe');
        produto = null;
    });
});
