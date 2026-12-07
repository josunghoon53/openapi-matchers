import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { validateMswResponses } from 'openapi-matchers/vitest';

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
