import { fromFetch } from 'openapi-matchers';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { listen } from '../app.js';

let server: { url: string; close: () => Promise<void> };
beforeAll(async () => {
  server = await listen();
});
afterAll(() => server.close());

it('GET /pets satisfies the spec', async () => {
  // fetch does not keep the request method; pass it when it is not GET: fromFetch(res, { method: 'POST' }).
  const response = await fromFetch(await fetch(`${server.url}/pets`));

  expect(response.status).toBe(200);
  expect(response).toSatisfyApiSpec();
});

it('catches pet 3, which has no name', async () => {
  const response = await fromFetch(await fetch(`${server.url}/pets/3`));

  expect(response).not.toSatisfyApiSpec();
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
});
