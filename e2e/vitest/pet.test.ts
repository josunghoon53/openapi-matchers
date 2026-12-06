import { fromFetch } from 'openapi-matchers';
import { afterAll, beforeAll, expect, it } from 'vitest';

import server from '../shared/server.cjs';

let api: { baseUrl: string; close: () => Promise<void> };
beforeAll(async () => {
  api = await server.startServer();
});
afterAll(() => api.close());

it('gets a pet as documented', async () => {
  expect(await fromFetch(await fetch(`${api.baseUrl}/v1/pets/1`))).toSatisfyApiSpec();
  expect({ id: 1, name: 'Rex' }).toSatisfySchemaInApiSpec('Pet');
});
