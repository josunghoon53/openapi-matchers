import type { NormalizedResponse } from '../types.js';
import { lowerCaseHeaders, parseTextBody } from './normalize-response.js';

export interface ReadOptions {
  /** The request method. fetch and Playwright responses do not record it. Defaults to GET. */
  method?: string;
}

/** Reads a fetch Response so that it can be checked: expect(await fromFetch(res)).toSatisfyApiSpec(). */
export async function fromFetch(response: Response, options: ReadOptions = {}): Promise<NormalizedResponse> {
  const headers = lowerCaseHeaders(Object.fromEntries(response.headers.entries()));
  const text = await response.text();

  return {
    method: (options.method ?? 'GET').toUpperCase(),
    url: response.url,
    status: response.status,
    headers,
    body: parseTextBody(text, headers['content-type']),
  };
}

/** The parts of Playwright's APIResponse that are needed here. */
export interface PlaywrightResponse {
  status(): number;
  url(): string;
  headers(): Record<string, string>;
  text(): Promise<string>;
}

/** Reads a Playwright APIResponse so that it can be checked. */
export async function fromPlaywright(response: PlaywrightResponse, options: ReadOptions = {}): Promise<NormalizedResponse> {
  const headers = lowerCaseHeaders(response.headers());
  const text = await response.text();

  return {
    method: (options.method ?? 'GET').toUpperCase(),
    url: response.url(),
    status: response.status(),
    headers,
    body: parseTextBody(text, headers['content-type']),
  };
}
