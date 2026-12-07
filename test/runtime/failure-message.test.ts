import { describe, expect, it } from 'vitest';

import { describeResponse, formatErrorList } from '../../src/runtime/failure-message.js';
import type { ValidationError } from '../../src/types.js';

const pointer = 'petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json';

describe('describeResponse', () => {
  it('names the method, url and status', () => {
    expect(describeResponse({ method: 'GET', url: '/pets/1', status: 200 })).toBe('GET /pets/1 → 200');
  });
});

describe('formatErrorList', () => {
  it('aligns body errors by path and lists the spec location once', () => {
    const errors: ValidationError[] = [
      { kind: 'body', instancePath: '$.name', message: 'is required but missing', specPointer: pointer },
      { kind: 'body', instancePath: '$.owner.id', message: 'must be integer, received "x" (string)', specPointer: pointer },
    ];

    expect(formatErrorList('expected GET /pets/1 → 200 to satisfy the API spec', errors)).toBe(
      [
        'expected GET /pets/1 → 200 to satisfy the API spec',
        '',
        '  $.name      is required but missing',
        '  $.owner.id  must be integer, received "x" (string)',
        '',
        `  spec: ${pointer}`,
      ].join('\n'),
    );
  });

  it('prints errors that are not about the body without a path column', () => {
    const errors: ValidationError[] = [
      { kind: 'status', instancePath: '$', message: '500 is not documented for GET /pets. Documented status codes: 200', specPointer: 'spec#/paths/~1pets/get/responses' },
    ];

    expect(formatErrorList('heading', errors)).toBe(
      ['heading', '', '  500 is not documented for GET /pets. Documented status codes: 200', '', '  spec: spec#/paths/~1pets/get/responses'].join('\n'),
    );
  });

  it('puts header errors in the same column as body errors, each followed by where it is checked', () => {
    const response = 'openapi.yaml#/paths/~1pets/get/responses/200';
    const errors: ValidationError[] = [
      { kind: 'header', header: 'X-Next', instancePath: '', message: 'is required but missing', specPointer: response, schemaPointer: `${response}/headers/X-Next` },
      { kind: 'header', header: 'Retry-After', instancePath: '', message: 'must be integer, received "soon" (string)', specPointer: response, schemaPointer: 'openapi.yaml#/components/headers/RetryAfter/schema' },
      { kind: 'body', instancePath: '$.id', message: 'must be integer, received "7" (string)', specPointer: `${response}/content/application~1json`, schemaPointer: 'openapi.yaml#/components/schemas/Pet/properties/id' },
    ];

    expect(formatErrorList('expected GET /pets → 200 to satisfy the API spec', errors)).toBe(
      [
        'expected GET /pets → 200 to satisfy the API spec',
        '',
        '  header x-next       is required but missing',
        `                      at ${response}/headers/X-Next`,
        '  header retry-after  must be integer, received "soon" (string)',
        '                      at openapi.yaml#/components/headers/RetryAfter/schema',
        '  $.id                must be integer, received "7" (string)',
        '                      at openapi.yaml#/components/schemas/Pet/properties/id',
        '',
        `  spec: ${response}/content/application~1json`,
      ].join('\n'),
    );
  });

  it('points the spec line at the response when only headers failed', () => {
    const response = 'openapi.yaml#/paths/~1pets/post/responses/201';
    const errors: ValidationError[] = [
      { kind: 'header', header: 'Location', instancePath: '', message: 'is required but missing', specPointer: response, schemaPointer: `${response}/headers/Location` },
    ];

    expect(formatErrorList('heading', errors)).toBe(
      ['heading', '', '  header location  is required but missing', `                   at ${response}/headers/Location`, '', `  spec: ${response}`].join('\n'),
    );
  });
});
