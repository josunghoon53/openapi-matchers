import { HTTP_METHODS } from '../../src/match/match-operation.js';
import { deref } from '../../src/spec/deref.js';
import type { JsonObject, NormalizedResponse, Spec } from '../../src/types.js';

/** One media type of one documented response. */
export interface DocumentedResponse {
  method: string;
  pathTemplate: string;
  statusKey: string;
  /** Every responses key of the operation, to pick a status code that selects statusKey. */
  statusKeys: string[];
  mediaType: string;
  media: JsonObject;
}

/** "GET /pets/{id} 200 application/json", the key used in the known-bug lists. */
export const responseKey = (r: DocumentedResponse) => `${r.method} ${r.pathTemplate} ${r.statusKey} ${r.mediaType}`;

const isObject = (value: unknown): value is JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value);

export function listResponses(spec: Spec): DocumentedResponse[] {
  const result: DocumentedResponse[] = [];

  for (const [pathTemplate, rawItem] of Object.entries(spec.document.paths ?? {})) {
    const item = deref(rawItem, spec.resolveRef);
    if (!isObject(item)) continue;

    for (const method of HTTP_METHODS) {
      const operation = item[method];
      if (!isObject(operation)) continue;
      const responses: JsonObject = operation.responses ?? {};

      for (const [statusKey, rawResponse] of Object.entries(responses)) {
        const response = deref(rawResponse, spec.resolveRef);
        if (!isObject(response)) continue;

        for (const [mediaType, media] of Object.entries(response.content ?? {})) {
          if (isObject(media)) {
            result.push({ method: method.toUpperCase(), pathTemplate, statusKey, statusKeys: Object.keys(responses), mediaType, media });
          }
        }
      }
    }
  }

  return result;
}

/** The media type's `example` and the `value` of each of its `examples` (`externalValue` is skipped). */
export function examplesOf(spec: Spec, media: JsonObject): Array<{ label: string; value: unknown }> {
  const result: Array<{ label: string; value: unknown }> = [];
  if ('example' in media) result.push({ label: 'example', value: media.example });

  for (const [name, raw] of Object.entries(media.examples ?? {})) {
    const example = deref(raw, spec.resolveRef);
    if (isObject(example) && 'value' in example) result.push({ label: `examples.${name}`, value: example.value });
  }

  return result;
}

/**
 * A response that the matcher should route to this documented response: the path template with
 * every parameter filled in, under the first server's base path, and a status code that selects
 * the responses key ("4XX" → a 4xx code with no key of its own, "default" → a code no other key takes).
 */
export function responseFor(spec: Spec, r: DocumentedResponse, body: unknown): NormalizedResponse {
  return {
    method: r.method,
    url: basePath(spec) + r.pathTemplate.replace(/\{[^}]+\}/g, 'p1'),
    status: statusFor(r.statusKey, r.statusKeys),
    headers: { 'content-type': r.mediaType },
    body,
  };
}

function basePath(spec: Spec): string {
  const server = spec.document.servers?.[0];
  if (!server) return '';
  let url = server.url;
  for (const [name, variable] of Object.entries(server.variables ?? {})) url = url.replaceAll(`{${name}}`, variable.default ?? '');
  return new URL(url, 'http://localhost').pathname.replace(/\/$/, '');
}

function statusFor(key: string, keys: string[]): number {
  if (/^\d{3}$/.test(key)) return Number(key);

  const taken = (status: number) =>
    keys.some((other) => other !== key && (other === String(status) || other.toUpperCase() === `${String(status)[0]}XX`));
  const candidates = /^\dXX$/i.test(key)
    ? Array.from({ length: 100 }, (_, i) => Number(key[0]) * 100 + i)
    : Array.from({ length: 500 }, (_, i) => 599 - i);

  const status = candidates.find((candidate) => !taken(candidate));
  if (status === undefined) throw new Error(`No status code selects ${key} among ${keys.join(', ')}`);
  return status;
}

/**
 * Replaces Operation Objects written as `{ $ref }` with what they point to. OpenAPI does not allow
 * a Reference Object there, but split specs such as DigitalOcean's use one (Redocly resolves it).
 * The library does not follow it, so the suite does this to reach the rest of such a spec.
 */
export function resolveOperationRefs(spec: Spec): number {
  let count = 0;
  for (const rawItem of Object.values(spec.document.paths ?? {})) {
    const item = deref(rawItem, spec.resolveRef);
    if (!isObject(item)) continue;
    for (const method of HTTP_METHODS) {
      if (isObject(item[method]) && typeof item[method].$ref === 'string') {
        item[method] = deref(item[method], spec.resolveRef);
        count++;
      }
    }
  }
  return count;
}
