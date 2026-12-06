import { fromFetch } from 'openapi-matchers';
import { afterAll, beforeAll, expect, it } from 'vitest';

import server from '../shared/server.cjs';

let api: { baseUrl: string; close: () => Promise<void> };
beforeAll(async () => {
  api = await server.startServer();
});
afterAll(() => api.close());

it('lists pets as documented', async () => {
  expect(await fromFetch(await fetch(`${api.baseUrl}/v1/pets`))).toSatisfyApiSpec();
});

it('reports a pet that breaks the spec', async () => {
  const response = await fromFetch(await fetch(`${api.baseUrl}/v1/pets/2`));
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.id    must be integer, received "two" (string)');
});
