const { fromFetch } = require('openapi-matchers');
const { startServer } = require('../shared/server.cjs');

let api;
beforeAll(async () => {
  api = await startServer();
});
afterAll(() => api.close());

it('lists pets as documented', async () => {
  expect(await fromFetch(await fetch(`${api.baseUrl}/v1/pets`))).toSatisfyApiSpec();
});

it('reports a pet that breaks the spec', async () => {
  const response = await fromFetch(await fetch(`${api.baseUrl}/v1/pets/2`));
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.id    must be integer, received "two" (string)');
});
