// The jest-openapi way: a default export called with an absolute path in the test file.
const path = require('node:path');
const jestOpenAPI = require('openapi-matchers/jest').default;
const { fromFetch } = require('openapi-matchers');
const { startServer } = require('../shared/server.cjs');

jestOpenAPI(path.resolve(__dirname, '../shared/openapi.yaml'));

let api;
beforeAll(async () => {
  api = await startServer();
});
afterAll(() => api.close());

it('gets a pet as documented', async () => {
  expect(await fromFetch(await fetch(`${api.baseUrl}/v1/pets/1`))).toSatisfyApiSpec();
  expect({ id: 1, name: 'Rex' }).toSatisfySchemaInApiSpec('Pet');
});
