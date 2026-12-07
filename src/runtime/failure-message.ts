import type { NormalizedResponse, ValidationError } from '../types.js';

/** Names a response in a failure message, for example "GET /pets/1 → 200". */
export function describeResponse(response: Pick<NormalizedResponse, 'method' | 'url' | 'status'>): string {
  return `${response.method} ${response.url} → ${response.status}`;
}

/**
 * Lists validation errors under a heading. Header and body errors are aligned in one column, header
 * errors first as validateResponse returns them, each followed by the schema that rejected the value
 * when that is known. The spec locations come last:
 *
 *   expected GET /pets/1 → 200 to satisfy the API spec
 *
 *     header x-next  is required but missing
 *                    at api/openapi.yaml#/paths/~1pets~1{petId}/get/responses/200/headers/X-Next
 *     $.name         is required but missing
 *                    at api/openapi.yaml#/components/schemas/Pet
 *
 *     spec: api/openapi.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json
 *
 * Header errors point to the response definition, which is shown only when nothing else failed.
 */
export function formatErrorList(heading: string, errors: readonly ValidationError[]): string {
  const labelled = errors.filter((error) => error.kind === 'body' || error.kind === 'header');
  const width = Math.max(0, ...labelled.map((error) => label(error).length));
  const lines = errors.flatMap((error) => {
    if (error.kind !== 'body' && error.kind !== 'header') return [`  ${error.message}`];
    const line = `  ${label(error).padEnd(width)}  ${error.message}`;
    return error.schemaPointer === undefined ? [line] : [line, `  ${' '.repeat(width)}  at ${error.schemaPointer}`];
  });
  const others = errors.filter((error) => error.kind !== 'header');
  const pointers = [...new Set((others.length > 0 ? others : errors).map((error) => `  spec: ${error.specPointer}`))];

  return [heading, '', ...lines, '', ...pointers].join('\n');
}

function label(error: ValidationError): string {
  return error.kind === 'header' ? `header ${(error.header ?? '').toLowerCase()}` : error.instancePath;
}

export interface MockViolation {
  response: Pick<NormalizedResponse, 'method' | 'url' | 'status'>;
  errors: readonly ValidationError[];
  /** The test the request started in, when that is not the test being failed. */
  requestedIn?: string;
}

/**
 * Lists the MSW mock responses that do not satisfy the spec, one block per response:
 *
 *   MSW mock response does not satisfy the API spec
 *
 *     GET https://api.example.com/v1/pets/1 → 200 (mocked)
 *     requested in: shows the pet
 *
 *       $.name  is required but missing
 *               at openapi.yaml#/components/schemas/Pet
 *
 *       spec: openapi.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json
 */
export function formatMockViolations(violations: readonly MockViolation[]): string {
  const heading =
    violations.length === 1
      ? 'MSW mock response does not satisfy the API spec'
      : `${violations.length} MSW mock responses do not satisfy the API spec`;
  const blocks = violations.map((violation) => {
    const [title = '', ...rest] = formatErrorList(`${describeResponse(violation.response)} (mocked)`, violation.errors).split('\n');
    const lines = [title, ...(violation.requestedIn === undefined ? [] : [`requested in: ${violation.requestedIn}`]), ...rest];
    return lines.map((line) => (line === '' ? '' : `  ${line}`)).join('\n');
  });

  return [heading, ...blocks].join('\n\n');
}
