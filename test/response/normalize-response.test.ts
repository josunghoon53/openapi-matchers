import axios from 'axios';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { normalizeResponse, UnsupportedResponseError } from '../../src/response/normalize-response.js';
import { loadSpec } from '../../src/spec/load-spec.js';
import { validateResponse } from '../../src/validate/validate-response.js';
import { startServer } from '../server.js';

let server: Awaited<ReturnType<typeof startServer>>;

beforeAll(async () => {
  server = await startServer();
});

afterAll(() => server.close());

describe('normalizeResponse with supertest', () => {
  it('reads method, path with query, status, headers and the parsed JSON body', async () => {
    const response = normalizeResponse(await request(server.baseUrl).post('/json?x=1'));

    expect(response).toMatchObject({ method: 'POST', url: '/json?x=1', status: 200, body: { id: 1 } });
    expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
  });

  it('gives undefined for an empty body', async () => {
    expect(normalizeResponse(await request(server.baseUrl).get('/empty')).body).toBeUndefined();
  });

  it('gives the text of a text body', async () => {
    expect(normalizeResponse(await request(server.baseUrl).get('/text')).body).toBe('hello');
  });

  it('gives a Buffer for a binary body', async () => {
    expect(normalizeResponse(await request(server.baseUrl).get('/binary')).body).toBeInstanceOf(Uint8Array);
  });

  it('gives undefined for an empty binary body', () => {
    const empty = { status: 200, headers: { 'content-type': 'application/pdf' }, body: Buffer.alloc(0), req: { method: 'GET', path: '/file' } };
    expect(normalizeResponse(empty).body).toBeUndefined();
  });
});

describe('normalizeResponse with axios', () => {
  it('reads method, URL, status, headers and data', async () => {
    const response = normalizeResponse(await axios.post(`${server.baseUrl}/json?x=1`));

    expect(response).toMatchObject({ method: 'POST', url: `${server.baseUrl}/json?x=1`, status: 200, body: { id: 1 } });
    expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
  });

  it('joins baseURL and a relative URL', async () => {
    const client = axios.create({ baseURL: `${server.baseUrl}/` });
    expect(normalizeResponse(await client.get('json')).url).toBe(`${server.baseUrl}/json`);
  });

  it('gives undefined for an empty body', async () => {
    expect(normalizeResponse(await axios.get(`${server.baseUrl}/empty`)).body).toBeUndefined();
  });

  it('recovers a text body that axios has parsed as JSON only from the original text', () => {
    const textResponse = (data: unknown, request?: unknown) => ({
      status: 200,
      headers: { 'content-type': 'text/plain' },
      data,
      config: { method: 'get', url: '/text' },
      request,
    });

    expect(normalizeResponse(textResponse(123, { responseText: '123' })).body).toBe('123');
    expect(normalizeResponse(textResponse(1.5, { responseText: '1.50' })).body).toBe('1.50');
    // In Node there is no original text, and JSON.stringify would turn "1.50" into "1.5":
    // the parsed value is kept, so the body is not checked against a string schema.
    expect(normalizeResponse(textResponse(123)).body).toBe(123);
    expect(normalizeResponse(textResponse(1.5)).body).toBe(1.5);
    expect(normalizeResponse(textResponse({ a: 1 })).body).toEqual({ a: 1 });
    expect(normalizeResponse(textResponse('abc')).body).toBe('abc');
    expect(normalizeResponse({ ...textResponse(Buffer.from([1])), headers: { 'content-type': 'application/pdf' } }).body).toBeInstanceOf(Uint8Array);
  });
});

describe('a text body that looks like JSON, read with axios in Node', () => {
  const spec = loadSpec({
    openapi: '3.1.0',
    paths: { '/price': { get: { responses: { '200': { description: 'ok', content: { 'text/plain': { schema: { type: 'string', pattern: '^\\d+\\.\\d{2}$' } } } } } } } },
  });

  it('is not checked when axios has parsed it, instead of failing on a changed text', async () => {
    const response = await axios.get(`${server.baseUrl}/price`);

    expect(normalizeResponse(response).body).toBe(1.5);
    expect(validateResponse(spec, response).ok).toBe(true);
  });

  it('is checked when axios keeps the text', async () => {
    const response = await axios.get(`${server.baseUrl}/price`, { responseType: 'text' });

    expect(normalizeResponse(response).body).toBe('1.50');
    expect(validateResponse(spec, response).ok).toBe(true);
  });
});

/** The parts of a Fastify inject() (light-my-request) response that openapi-matchers reads. */
function injectResponse(options: { method?: string; url?: string; statusCode?: number; contentType?: string; payload?: Buffer }) {
  const payload = options.payload ?? Buffer.alloc(0);
  return {
    raw: { req: { method: options.method ?? 'GET', url: options.url ?? '/pets/1' }, res: {} },
    headers: options.contentType === undefined ? {} : { 'content-type': options.contentType },
    statusCode: options.statusCode ?? 200,
    statusMessage: 'OK',
    rawPayload: payload,
    payload: payload.toString(),
    body: payload.toString(),
    json: () => JSON.parse(payload.toString()),
  };
}

describe('normalizeResponse with a Fastify inject() response', () => {
  it('reads method, path with query, status, headers and the parsed JSON body', () => {
    const response = normalizeResponse(
      injectResponse({ method: 'POST', url: '/pets?x=1', statusCode: 201, contentType: 'application/json; charset=utf-8', payload: Buffer.from('{"id":1}') }),
    );

    expect(response).toEqual({
      method: 'POST',
      url: '/pets?x=1',
      status: 201,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: { id: 1 },
    });
  });

  it('upper-cases the method', () => {
    expect(normalizeResponse(injectResponse({ method: 'get' })).method).toBe('GET');
  });

  it('gives the text of a text body', () => {
    const response = injectResponse({ contentType: 'text/plain; charset=utf-8', payload: Buffer.from('hello') });
    expect(normalizeResponse(response).body).toBe('hello');
  });

  it('gives a Buffer for a binary body', () => {
    const response = injectResponse({ contentType: 'image/png', payload: Buffer.from([1, 2, 3]) });
    const body = normalizeResponse(response).body;

    expect(body).toBeInstanceOf(Uint8Array);
    expect([...(body as Uint8Array)]).toEqual([1, 2, 3]);
  });

  it('gives undefined for an empty body', () => {
    expect(normalizeResponse(injectResponse({ statusCode: 204 })).body).toBeUndefined();
  });

  it('keeps a JSON content type body that is not JSON as text', () => {
    const response = injectResponse({ contentType: 'application/json', payload: Buffer.from('not json') });
    expect(normalizeResponse(response).body).toBe('not json');
  });
});

describe('normalizeResponse with other values', () => {
  it('returns a normalized response with the same values', () => {
    const response = { method: 'GET', url: '/pets', status: 200, headers: {}, body: [] };
    expect(normalizeResponse(response)).toEqual(response);
  });

  it('normalizes a hand-made response: header names, method and an empty body', () => {
    const response = { method: 'get', url: '/pets', status: 204, headers: { 'Content-Type': 'text/plain' }, body: '' };
    expect(normalizeResponse(response)).toEqual({ method: 'GET', url: '/pets', status: 204, headers: { 'content-type': 'text/plain' }, body: undefined });
  });

  it('checks an in-memory JSON body as it would be sent: undefined properties dropped, Dates as strings', () => {
    const at = new Date('2026-01-02T03:04:05.000Z');
    const response = {
      method: 'GET',
      url: '/pets',
      status: 200,
      headers: { 'content-type': 'application/json' },
      body: { id: 1, tag: undefined, items: [{ name: 'a', note: undefined }], at },
    };
    expect(normalizeResponse(response).body).toEqual({ id: 1, items: [{ name: 'a' }], at: '2026-01-02T03:04:05.000Z' });
    expect(Object.keys(normalizeResponse(response).body as object)).not.toContain('tag');
  });

  it('reads a Koa ctx.response, whose req has method and path, with the body as it would be sent', () => {
    const koaResponse = {
      req: { method: 'POST', path: '/pets' },
      status: 201,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: { id: 1, tag: undefined },
    };
    expect(normalizeResponse(koaResponse)).toStrictEqual({
      method: 'POST',
      url: '/pets',
      status: 201,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: { id: 1 },
    });
  });

  it('leaves a body that cannot be serialized, and a non-JSON body, as they are', () => {
    const big = { method: 'GET', url: '/', status: 200, headers: { 'content-type': 'application/json' }, body: { n: 1n } };
    expect(normalizeResponse(big).body).toEqual({ n: 1n });
    const text = { method: 'GET', url: '/', status: 200, headers: { 'content-type': 'text/plain' }, body: { a: undefined } };
    expect(Object.keys(normalizeResponse(text).body as object)).toEqual(['a']);
  });

  it('asks for fromFetch when given a fetch Response', async () => {
    const response = await fetch(`${server.baseUrl}/json`);
    expect(() => normalizeResponse(response)).toThrow(/fromFetch/);
  });

  it('asks for fromPlaywright when given a Playwright response', () => {
    const playwrightLike = { status: () => 200, url: () => '/', headers: () => ({}), text: async () => '' };
    expect(() => normalizeResponse(playwrightLike)).toThrow(/fromPlaywright/);
  });

  it('rejects anything else', () => {
    expect(() => normalizeResponse({ foo: 1 })).toThrow(UnsupportedResponseError);
  });

  it('names Fastify inject() responses in the error for an unsupported object', () => {
    expect(() => normalizeResponse({ foo: 1 })).toThrow('Pass a supertest, axios or Fastify inject() response');
  });
});
