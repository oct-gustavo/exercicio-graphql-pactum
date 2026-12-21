const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { like } = require('pactum-matchers');
const { autenticar, graphql, buscarId } = require('../support/api');

describe('Categorias', () => {
    let token;
    let categoria;
    let id;

    beforeEach(async () => {
        categoria = null;
        id = null;
        token = await autenticar();
        categoria = {
            name: `Categoria QE ${randomUUID()}`,
            photo: 'https://example.com/categoria.png'
        };
    });

    function cadastrarCategoria() {
        return graphql(token)
            .withGraphQLQuery(`
                mutation AddCategory($name: String, $photo: String) {
                    addCategory(name: $name, photo: $photo) {
                        name
                        photo
                    }
                }
            `)
            .withGraphQLVariables(categoria);
    }

    async function listarCategorias() {
        return graphql(token)
            .withGraphQLQuery('query { Categories { name photo } }')
            .returns('data.Categories');
    }

    async function excluirCategoria() {
        await graphql(token)
            .withGraphQLQuery(`
                mutation DeleteCategory($id: ID!) {
                    deleteCategory(id: $id) { __typename }
                }
            `)
            .withGraphQLVariables({ id })
            .expectJson('data.deleteCategory.__typename', 'Category');
    }

    afterEach(async function () {
        // Se o próprio teste já excluiu a categoria, não é preciso removê-la de novo.
        if (!categoria) return;
        id ??= await buscarId('categories', categoria.name, {
            permitirAusente: this.currentTest.state === 'failed'
        });
        if (id) await excluirCategoria();
    });

    it('addCategory - deve cadastrar uma categoria com os dados enviados', async () => {
        await cadastrarCategoria()
            .expectJson('data.addCategory', categoria);
    });

    it('addCategory - deve respeitar o contrato da categoria', async () => {
        await cadastrarCategoria()
            .expectJsonMatch({
                data: {
                    addCategory: {
                        name: like('Calçados'),
                        photo: like('https://example.com/foto.png')
                    }
                }
            });
    });

    it('editCategory - deve alterar o nome e a foto da categoria', async () => {
        await cadastrarCategoria();
        id = await buscarId('categories', categoria.name);
        const alterada = {
            name: `${categoria.name} editada`,
            photo: 'https://example.com/editada.png'
        };

        await graphql(token)
            .withGraphQLQuery(`
                mutation EditCategory($id: ID!, $name: String, $photo: String) {
                    editCategory(id: $id, name: $name, photo: $photo) { __typename }
                }
            `)
            .withGraphQLVariables({ id, ...alterada })
            .expectJson('data.editCategory.__typename', 'Category');

        const categorias = await listarCategorias();
        assert.deepEqual(categorias.find(item => item.name === alterada.name), alterada);
        assert.ok(!categorias.some(item => item.name === categoria.name), 'O nome antigo ainda existe');
    });

    it('deleteCategory - deve remover a categoria da listagem', async () => {
        await cadastrarCategoria();
        id = await buscarId('categories', categoria.name);
        const antes = await listarCategorias();
        assert.ok(antes.some(item => item.name === categoria.name), 'Categoria ausente antes da exclusão');

        await excluirCategoria();

        const depois = await listarCategorias();
        assert.ok(!depois.some(item => item.name === categoria.name), 'A categoria ainda existe');
        categoria = null;
    });
});
