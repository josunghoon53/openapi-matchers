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
});
