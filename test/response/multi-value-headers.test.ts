import axios from 'axios';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { fromFetch, fromPlaywright } from '../../src/response/read-response.js';
import { loadSpec } from '../../src/spec/load-spec.js';
import { validateResponse } from '../../src/validate/validate-response.js';
import { startServer } from '../server.js';

let server: Awaited<ReturnType<typeof startServer>>;

beforeAll(async () => {
  server = await startServer();
});

afterAll(() => server.close());

// X-Ids comes as two header lines ("1" and "2"); each client joins them into "1, 2".
const spec = loadSpec({
  openapi: '3.1.0',
  paths: {
    '/multi': {
      get: {
        responses: {
          '200': {
            description: 'ok',
            headers: { 'X-Ids': { required: true, schema: { type: 'array', items: { type: 'integer' }, minItems: 2, maxItems: 2 } } },
            content: { 'application/json': { schema: { type: 'object' } } },
          },
        },
      },
    },
  },
});

describe('a header sent more than once is checked as an array header', () => {
  it('with supertest', async () => {
    expect(validateResponse(spec, await request(server.baseUrl).get('/multi'))).toMatchObject({ ok: true, errors: [] });
  });

  it('with axios', async () => {
    const response = await axios.get(`${server.baseUrl}/multi`);
    expect(validateResponse(spec, response)).toMatchObject({ ok: true, errors: [] });
  });

  it('with fetch', async () => {
    const response = await fromFetch(await fetch(`${server.baseUrl}/multi`));
    expect(response.headers['x-ids']).toBe('1, 2');
    expect(validateResponse(spec, response)).toMatchObject({ ok: true, errors: [] });
  });

  it('with Playwright', async () => {
    // Playwright's headers() joins repeated headers with ", " too.
    const playwrightLike = {
      status: () => 200,
      url: () => '/multi',
      headers: () => ({ 'content-type': 'application/json', 'x-ids': '1, 2' }),
      text: async () => '{}',
    };
    expect(validateResponse(spec, await fromPlaywright(playwrightLike))).toMatchObject({ ok: true, errors: [] });
  });
});
