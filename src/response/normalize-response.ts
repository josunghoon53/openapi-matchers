import { isJsonMediaType } from '../media-type.js';
import type { NormalizedResponse } from '../types.js';

export class UnsupportedResponseError extends Error {
  override name = 'UnsupportedResponseError';
}

type Unknown = Record<string, unknown>;

const isObject = (value: unknown): value is Unknown => value !== null && typeof value === 'object';

/**
 * Turns a supertest or axios response, or an already normalized response, into a NormalizedResponse.
 * fetch and Playwright responses have to be read first with fromFetch() or fromPlaywright().
 */
export function normalizeResponse(response: unknown): NormalizedResponse {
  if (isSupertest(response)) return fromSupertest(response);
  if (isAxios(response)) return fromAxios(response);
  if (isNormalized(response)) return fromNormalized(response);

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
    'Unsupported response object. Pass a supertest or axios response, the result of fromFetch() or fromPlaywright(), ' +
      'or an object with { method, url, status, headers, body }.',
  );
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
