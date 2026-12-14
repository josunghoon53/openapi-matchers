import { isJsonMediaType, isTextMediaType } from '../media-type.js';
import type { NormalizedResponse } from '../types.js';

export class UnsupportedResponseError extends Error {
  override name = 'UnsupportedResponseError';
}

type Unknown = Record<string, unknown>;

const isObject = (value: unknown): value is Unknown => value !== null && typeof value === 'object';

/**
 * Turns a supertest, axios or Fastify inject() response, or an already normalized response, into a
 * NormalizedResponse. fetch and Playwright responses have to be read first with fromFetch() or fromPlaywright().
 */
export function normalizeResponse(response: unknown): NormalizedResponse {
  if (isSupertest(response)) return asSentJson(fromSupertest(response));
  if (isAxios(response)) return asSentJson(fromAxios(response));
  if (isInject(response)) return asSentJson(fromInject(response));
  if (isNormalized(response)) return asSentJson(fromNormalized(response));

  if (typeof Response !== 'undefined' && response instanceof Response) {
    throw new UnsupportedResponseError(
      'A fetch Response has to be read first: expect(await fromFetch(response)).toSatisfyApiSpec()',
    );
  }

  if (isObject(response) && typeof response.status === 'function' && typeof response.text === 'function') {
    throw new UnsupportedResponseError(
      "A Playwright response has to be read first: expect(await fromPlaywright(response, { method: 'GET' })).toSatisfyApiSpec()",
    );
  }

  throw new UnsupportedResponseError(
    'Unsupported response object. Pass a supertest, axios or Fastify inject() response, the result of fromFetch() or fromPlaywright(), ' +
      'or an object with { method, url, status, headers, body }.',
  );
}

/**
 * A JSON body that is still the object the handler set, as with a Koa ctx.response or a hand-made
 * response, is checked as it would be sent: JSON.stringify drops undefined properties and turns
 * Dates into strings. A body that cannot be serialized (a BigInt) is checked as it is.
 */
function asSentJson(response: NormalizedResponse): NormalizedResponse {
  const { body } = response;
  if (!isObject(body) || body instanceof Uint8Array || body instanceof ArrayBuffer) return response;
  if (!isJsonMediaType(response.headers['content-type'])) return response;
  try {
    return { ...response, body: JSON.parse(JSON.stringify(body)) as unknown };
  } catch {
    return response;
  }
}

export function lowerCaseHeaders(headers: unknown): Record<string, string> {
  const source = isObject(headers) && typeof headers.toJSON === 'function' ? (headers.toJSON as () => unknown)() : headers;
  const result: Record<string, string> = {};

  if (isObject(source)) {
    for (const [name, value] of Object.entries(source)) {
      if (value === undefined || value === null) continue;
      result[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
    }
  }

  return result;
}

/** An empty string or zero-length Buffer is what clients give for a response without a body. */
function emptyToUndefined(body: unknown): unknown {
  if (body === '' || (body instanceof Uint8Array && body.length === 0)) return undefined;
  return body;
}

/** Parses a text body the way a JSON client would. An empty body becomes undefined. */
export function parseTextBody(text: string, contentType: string | undefined): unknown {
  if (text === '') return undefined;
  if (!isJsonMediaType(contentType)) return text;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

interface SupertestResponse {
  status: number;
  headers: unknown;
  body: unknown;
  text?: string;
  req: { method: string; path: string };
}

function isSupertest(value: unknown): value is SupertestResponse {
  return (
    isObject(value) &&
    typeof value.status === 'number' &&
    isObject(value.req) &&
    typeof value.req.method === 'string' &&
    typeof value.req.path === 'string'
  );
}

function fromSupertest(response: SupertestResponse): NormalizedResponse {
  const headers = lowerCaseHeaders(response.headers);
  let body: unknown;

  if (response.text === '') {
    body = undefined;
  } else if (isJsonMediaType(headers['content-type']) || typeof response.text !== 'string') {
    // JSON is parsed by supertest; binary bodies come as a Buffer with no text.
    body = emptyToUndefined(response.body);
  } else {
    body = response.text;
  }

  return { method: response.req.method.toUpperCase(), url: response.req.path, status: response.status, headers, body };
}

interface AxiosResponse {
  status: number;
  headers: unknown;
  data: unknown;
  config: { method?: string; url?: string; baseURL?: string };
  /** XMLHttpRequest in browsers (has responseText), ClientRequest in Node. */
  request?: unknown;
}

function isAxios(value: unknown): value is AxiosResponse {
  return isObject(value) && typeof value.status === 'number' && isObject(value.config) && 'data' in value;
}

function fromAxios(response: AxiosResponse): NormalizedResponse {
  const headers = lowerCaseHeaders(response.headers);
  const body = axiosText(response, headers['content-type']) ?? response.data;

  return {
    method: (response.config.method ?? 'get').toUpperCase(),
    url: axiosUrl(response.config),
    status: response.status,
    headers,
    body: emptyToUndefined(body),
  };
}

/**
 * axios parses any body that looks like JSON, so a text/plain "123" arrives as the number 123.
 * For a non-JSON content type the text is recovered from the browser's XMLHttpRequest, so it is
 * checked like other clients' text. In Node the original text is gone: JSON.stringify would not give
 * it back ("1.50" was parsed to 1.5), so the parsed value is kept, and a text body that is not a
 * string is not checked.
 */
function axiosText(response: AxiosResponse, contentType: string | undefined): string | undefined {
  const { data } = response;
  if (contentType === undefined || isJsonMediaType(contentType)) return undefined;
  if (data === undefined || typeof data === 'string' || data instanceof Uint8Array || data instanceof ArrayBuffer) return undefined;

  const request = response.request;
  if (isObject(request) && typeof request.responseText === 'string') return request.responseText;
  return undefined;
}

function axiosUrl(config: AxiosResponse['config']): string {
  const url = config.url ?? '';
  if (/^[a-z][a-z\d+.-]*:/i.test(url) || !config.baseURL) return url;
  return `${config.baseURL.replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`;
}

/** A Fastify inject() response (light-my-request). The request's method and URL are on raw.req. */
interface InjectResponse {
  statusCode: number;
  headers: unknown;
  /** The payload decoded as UTF-8. A binary payload does not survive this, so rawPayload is used for it. */
  body: string;
  rawPayload: Uint8Array;
  raw: { req: { method: string; url: string } };
}

function isInject(value: unknown): value is InjectResponse {
  return (
    isObject(value) &&
    typeof value.statusCode === 'number' &&
    value.rawPayload instanceof Uint8Array &&
    typeof value.body === 'string' &&
    isObject(value.raw) &&
    isObject(value.raw.req) &&
    typeof value.raw.req.method === 'string' &&
    typeof value.raw.req.url === 'string'
  );
}

function fromInject(response: InjectResponse): NormalizedResponse {
  const headers = lowerCaseHeaders(response.headers);
  const contentType = headers['content-type'];
  let body: unknown;

  if (response.rawPayload.length === 0) {
    body = undefined;
  } else if (isJsonMediaType(contentType)) {
    body = parseTextBody(response.body, contentType);
  } else if (isTextMediaType(contentType)) {
    body = response.body;
  } else {
    // Binary bodies stay bytes, as supertest gives them, so they are not compared as text.
    body = response.rawPayload;
  }

  return { method: response.raw.req.method.toUpperCase(), url: response.raw.req.url, status: response.statusCode, headers, body };
}

/** Hand-made objects may not follow the conventions (header case, method case), so they are normalized too. */
function fromNormalized(response: NormalizedResponse): NormalizedResponse {
  return {
    method: response.method.toUpperCase(),
    url: response.url,
    status: response.status,
    headers: lowerCaseHeaders(response.headers),
    body: emptyToUndefined(response.body),
  };
}

function isNormalized(value: unknown): value is NormalizedResponse {
  return (
    isObject(value) &&
    typeof value.method === 'string' &&
    typeof value.url === 'string' &&
    typeof value.status === 'number' &&
    isObject(value.headers) &&
    'body' in value
  );
}
