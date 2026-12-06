import type { NormalizedResponse, ValidationError } from '../types.js';

/** Names a response in a failure message, for example "GET /pets/1 → 200". */
export function describeResponse(response: Pick<NormalizedResponse, 'method' | 'url' | 'status'>): string {
  return `${response.method} ${response.url} → ${response.status}`;
}

/**
 * Lists validation errors under a heading. Body errors are aligned by their path, each followed by
 * the schema that rejected it when that is known, and the spec locations come last:
 *
 *   expected GET /pets/1 → 200 to satisfy the API spec
 *
 *     $.name  is required but missing
 *             at api/openapi.yaml#/components/schemas/Pet
 *
 *     spec: api/openapi.yaml#/paths/~1pets~1{petId}/get/responses/200
 */
export function formatErrorList(heading: string, errors: readonly ValidationError[]): string {
  const width = Math.max(0, ...errors.filter((error) => error.kind === 'body').map((error) => error.instancePath.length));
  const lines = errors.flatMap((error) => {
    if (error.kind !== 'body') return [`  ${error.message}`];
    const line = `  ${error.instancePath.padEnd(width)}  ${error.message}`;
    return error.schemaPointer === undefined ? [line] : [line, `  ${' '.repeat(width)}  at ${error.schemaPointer}`];
  });
  const pointers = [...new Set(errors.map((error) => `  spec: ${error.specPointer}`))];

  return [heading, '', ...lines, '', ...pointers].join('\n');
}
