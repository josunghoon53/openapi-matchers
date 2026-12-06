import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { fromFetch, fromPlaywright } from '../../src/response/read-response.js';
import { startServer } from '../server.js';

let server: Awaited<ReturnType<typeof startServer>>;

beforeAll(async () => {
  server = await startServer();
});

afterAll(() => server.close());

describe('fromFetch', () => {
  it('reads a JSON response', async () => {
    const response = await fromFetch(await fetch(`${server.baseUrl}/json`, { method: 'POST' }), { method: 'post' });

    expect(response).toMatchObject({ method: 'POST', url: `${server.baseUrl}/json`, status: 200, body: { id: 1 } });
    expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
  });

  it('defaults to GET and gives undefined for an empty body', async () => {
    const response = await fromFetch(await fetch(`${server.baseUrl}/empty`));
    expect(response).toMatchObject({ method: 'GET', status: 204, body: undefined });
  });

  it('keeps a text body as text', async () => {
    expect((await fromFetch(await fetch(`${server.baseUrl}/text`))).body).toBe('hello');
  });
});

describe('fromPlaywright', () => {
  it('reads a Playwright APIResponse', async () => {
    const playwrightLike = {
      status: () => 201,
      url: () => 'http://localhost/pets',
      headers: () => ({ 'content-type': 'application/json' }),
      text: async () => '{"id":7}',
    };

    expect(await fromPlaywright(playwrightLike, { method: 'POST' })).toEqual({
      method: 'POST',
      url: 'http://localhost/pets',
      status: 201,
      headers: { 'content-type': 'application/json' },
      body: { id: 7 },
    });
  });
});
