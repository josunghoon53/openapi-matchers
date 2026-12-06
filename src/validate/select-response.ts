import { mediaTypeOf } from '../media-type.js';
import { derefChain } from '../spec/deref.js';
import type { JsonObject } from '../types.js';

export type ResponseSelection =
  | { kind: 'found'; statusKey: string; definition: JsonObject }
  | { kind: 'status-not-documented'; documented: string[] }
  | { kind: 'unresolved-ref'; statusKey: string; ref: string; reason: 'missing' | 'circular' };

/** Picks the response definition for a status: the exact code, then its range ("4XX"), then "default". */
export function selectResponse(
  operation: JsonObject,
  status: number,
  resolveRef: (ref: string) => unknown,
): ResponseSelection {
  const responses: JsonObject = operation.responses ?? {};
  const keys = Object.keys(responses);
  const range = `${String(status).charAt(0)}XX`;
  const statusKey =
    keys.find((key) => key === String(status)) ??
    keys.find((key) => key.toUpperCase() === range) ??
    keys.find((key) => key === 'default');

  if (statusKey === undefined) {
    return { kind: 'status-not-documented', documented: keys };
  }

  const definition = derefChain(responses[statusKey], resolveRef);

  // A broken $ref is a spec error; treating it as an empty response would let any body pass.
  if (definition.kind !== 'ok') {
    return { kind: 'unresolved-ref', statusKey, ref: definition.ref, reason: definition.kind };
  }

  return { kind: 'found', statusKey, definition: (definition.value ?? {}) as JsonObject };
}

export type ContentSelection =
  | { kind: 'no-content' }
  | { kind: 'found'; mediaType: string; schema: unknown }
  | { kind: 'content-type-not-documented'; received: string | undefined; documented: string[] };

/**
 * Picks the media type for a response's content-type: the exact type, then "type/*", then "*\/*".
 * With no content-type header, a single documented media type is used.
 */
export function selectContent(definition: JsonObject, contentType: string | undefined): ContentSelection {
  const content: JsonObject = definition.content ?? {};
  const documented = Object.keys(content);

  if (documented.length === 0) {
    return { kind: 'no-content' };
  }

  const received = mediaTypeOf(contentType);
  let mediaType: string | undefined;

  if (received === undefined) {
    mediaType = documented.length === 1 ? documented[0] : undefined;
  } else {
    const wildcard = `${received.split('/')[0]}/*`;
    mediaType =
      documented.find((key) => mediaTypeOf(key) === received) ??
      documented.find((key) => mediaTypeOf(key) === wildcard) ??
      documented.find((key) => key === '*/*');
  }

  if (mediaType === undefined) {
    return { kind: 'content-type-not-documented', received, documented };
  }

  return { kind: 'found', mediaType, schema: content[mediaType]?.schema };
}
