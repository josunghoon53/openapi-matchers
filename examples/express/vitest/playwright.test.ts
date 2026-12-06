import { fromPlaywright } from 'openapi-matchers';
import { type APIRequestContext, request } from 'playwright-core';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { listen } from '../app.js';

// Playwright's API testing client. It sends plain HTTP requests, so no browser is downloaded.
let server: { url: string; close: () => Promise<void> };
let api: APIRequestContext;
beforeAll(async () => {
  server = await listen();
  api = await request.newContext({ baseURL: server.url });
});
afterAll(async () => {
  await api.dispose();
  await server.close();
});

it('GET /pets satisfies the spec', async () => {
  // An APIResponse does not keep the request method; pass it so the right operation is checked.
  const response = await fromPlaywright(await api.get('/pets'), { method: 'GET' });

  expect(response.status).toBe(200);
  expect(response).toSatisfyApiSpec();
});

it('catches pet 3, which has no name', async () => {
  const response = await fromPlaywright(await api.get('/pets/3'), { method: 'GET' });

  expect(response).not.toSatisfyApiSpec();
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
});
