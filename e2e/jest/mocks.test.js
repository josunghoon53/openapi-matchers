const { http, HttpResponse } = require('msw');
const { setupServer } = require('msw/node');
const { validateMswResponses } = require('openapi-matchers/jest');

// MSW_DRIFT=1 makes the mock break the spec, and validateMswResponses has to fail the test.
const pet = process.env.MSW_DRIFT === '1' ? { id: 'drift' } : { id: 1, name: 'Rex' };
const server = setupServer(http.get('https://api.example.com/v1/pets/:petId', () => HttpResponse.json(pet)));

validateMswResponses(server);
beforeAll(() => server.listen());
afterAll(() => server.close());

test('a component test gets a mocked pet', async () => {
  const body = await (await fetch('https://api.example.com/v1/pets/1')).json();
  expect(body.id).toBeDefined();
});
