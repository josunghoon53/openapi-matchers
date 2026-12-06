import axios from 'axios';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { listen } from '../app.js';

let server: { url: string; close: () => Promise<void> };
beforeAll(async () => {
  server = await listen();
});
afterAll(() => server.close());

it('GET /pets satisfies the spec', async () => {
  const response = await axios.get(`${server.url}/pets`);

  expect(response).toSatisfyApiSpec();
});

it('a 404 is checked against the documented error', async () => {
  // axios throws on 4xx and 5xx; validateStatus lets the test check the error response.
  const response = await axios.get(`${server.url}/pets/99`, { validateStatus: () => true });

  expect(response.status).toBe(404);
  expect(response).toSatisfyApiSpec();
});

it('catches pet 3, which has no name', async () => {
  const response = await axios.get(`${server.url}/pets/3`);

  expect(response).not.toSatisfyApiSpec();
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
});
