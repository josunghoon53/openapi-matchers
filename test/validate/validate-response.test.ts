import { describe, expect, it } from 'vitest';

import { loadSpec } from '../../src/spec/load-spec.js';
import type { NormalizedResponse } from '../../src/types.js';
import { validateResponse } from '../../src/validate/validate-response.js';
import { fixture } from '../helpers.js';

const spec = loadSpec(fixture('petstore-30.yaml'));
const json = { 'content-type': 'application/json' };
const response = (overrides: Partial<NormalizedResponse>): NormalizedResponse => ({
  method: 'GET',
  url: '/pets/1',
  status: 200,
  headers: json,
  body: { id: 1, name: 'Rex' },
  ...overrides,
});

describe('validateResponse', () => {
  it('passes a response that matches the spec and reports the match', () => {
    expect(validateResponse(spec, response({}))).toEqual({
      ok: true,
      errors: [],
      match: { pathTemplate: '/pets/{petId}', method: 'GET', statusKey: '200' },
    });
  });

  it('checks a response schema that refers to a schema in another file (issue #216)', () => {
    expect(validateResponse(spec, response({ body: { id: 1, name: 'Rex', owner: { name: 'Kim' } } })).ok).toBe(true);
    expect(validateResponse(spec, response({ body: { id: 1, name: 'Rex', owner: {} } })).errors).toMatchObject([
      { kind: 'body', instancePath: '$.owner.name', message: 'is required but missing' },
    ]);
  });

  it('accepts null for a nullable 3.0 property (issue #240)', () => {
    expect(validateResponse(spec, response({ body: { id: 1, name: 'Rex', tag: null } })).ok).toBe(true);
  });

  it('accepts null for a nullable 3.0 object that extends a $ref with allOf', () => {
    const spec30 = loadSpec({
      openapi: '3.0.3',
      paths: { '/x': { get: { responses: { '200': { description: 'ok', content: { 'application/json': { schema: {
        type: 'object',
        properties: { owner: { type: 'object', nullable: true, allOf: [{ $ref: '#/components/schemas/Owner' }] } },
      } } } } } } } },
      components: { schemas: { Owner: { type: 'object', properties: { name: { type: 'string' } } } } },
    });

    expect(validateResponse(spec30, response({ url: '/x', body: { owner: null } })).ok).toBe(true);
    expect(validateResponse(spec30, response({ url: '/x', body: { owner: { name: 'Ann' } } })).ok).toBe(true);
  });

  it('reports body errors with a readable path and the spec location', () => {
    const result = validateResponse(spec, response({ body: { id: 'one', owner: { friend: {} } } }));

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual([
      { kind: 'body', instancePath: '$.name', message: 'is required but missing', specPointer: 'test/fixtures/petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json', schemaPointer: 'test/fixtures/petstore-30.yaml#/components/schemas/Pet' },
      { kind: 'body', instancePath: '$.id', message: 'must be integer, received "one" (string)', specPointer: 'test/fixtures/petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json', schemaPointer: 'test/fixtures/petstore-30.yaml#/components/schemas/Pet/properties/id' },
      { kind: 'body', instancePath: '$.owner.name', message: 'is required but missing', specPointer: 'test/fixtures/petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json', schemaPointer: 'test/fixtures/owner.yaml#' },
      { kind: 'body', instancePath: '$.owner.friend.name', message: 'is required but missing', specPointer: 'test/fixtures/petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json', schemaPointer: 'test/fixtures/owner.yaml#' },
    ]);
  });

  it('reports undocumented properties only in strict mode', () => {
    const body = { id: 1, name: 'Rex', password: 'x' };

    expect(validateResponse(spec, response({ body })).ok).toBe(true);
    expect(validateResponse(spec, response({ body }), { strict: true }).errors).toMatchObject([
      { kind: 'body', instancePath: '$.password', message: 'is not documented in the schema (strict)' },
    ]);
  });

  it('reports a path that is not in the spec, with a suggestion', () => {
    expect(validateResponse(spec, response({ url: '/petz/1' })).errors).toEqual([
      { kind: 'path', instancePath: '$', message: 'GET /petz/1 is not in the spec. Did you mean /pets/{petId}?', specPointer: 'test/fixtures/petstore-30.yaml#/paths' },
    ]);
  });

  it('reports a method that is not documented', () => {
    expect(validateResponse(spec, response({ method: 'PUT' })).errors[0]?.message).toBe(
      'PUT is not documented for /pets/{petId}. Documented methods: GET, DELETE',
    );
  });

  it('reports a status code that is not documented', () => {
    const result = validateResponse(spec, response({ method: 'DELETE', status: 500, body: undefined }));

    expect(result.errors[0]?.message).toBe('500 is not documented for DELETE /pets/{petId}. Documented status codes: 204');
    expect(result.match).toEqual({ pathTemplate: '/pets/{petId}', method: 'DELETE' });
  });

  it('uses range and default responses, including a shared $ref response (issue #226)', () => {
    expect(validateResponse(spec, response({ method: 'POST', url: '/pets', status: 422, body: { message: 'bad' } })).match?.statusKey).toBe('4XX');
    expect(validateResponse(spec, response({ status: 503, body: { message: 'down' } })).match?.statusKey).toBe('default');
    expect(validateResponse(spec, response({ method: 'POST', url: '/pets', status: 400, body: {} })).errors[0]?.instancePath).toBe('$.message');
  });

  it('passes a response documented without a body (issue #299)', () => {
    expect(validateResponse(spec, response({ status: 404, headers: {}, body: undefined })).ok).toBe(true);
    expect(validateResponse(spec, response({ method: 'DELETE', status: 204, headers: {}, body: undefined })).ok).toBe(true);
  });

  it('does not flag an empty binary body as a body in strict mode', () => {
    const noContent = loadSpec({ openapi: '3.0.3', paths: { '/file': { get: { responses: { '200': { description: 'ok' } } } } } });
    const supertestLike = { status: 200, headers: { 'content-type': 'application/pdf' }, body: Buffer.alloc(0), req: { method: 'GET', path: '/file' } };

    expect(validateResponse(noContent, supertestLike, { strict: true }).ok).toBe(true);
  });
  it('flags a body on a response documented without one in strict mode', () => {
    expect(validateResponse(spec, response({ status: 404, body: { message: 'x' } }), { strict: true }).errors[0]?.kind).toBe('body');
  });

  it('reports a missing body when one is documented', () => {
    expect(validateResponse(spec, response({ body: undefined })).errors[0]?.message).toBe(
      'the response has no body, but the spec documents one',
    );
  });

  it('reads a hand-made response with a capitalized Content-Type header', () => {
    const twoTypes = loadSpec({ openapi: '3.0.3', paths: { '/x': { get: { responses: { '200': { description: 'ok', content: {
      'application/json': { schema: { type: 'object' } },
      'text/plain': { schema: { type: 'string' } },
    } } } } } } });

    expect(validateResponse(twoTypes, { method: 'GET', url: '/x', status: 200, headers: { 'Content-Type': 'application/json' }, body: {} }).ok).toBe(true);
  });
  it('reports a content type that is not documented', () => {
    expect(validateResponse(spec, response({ headers: { 'content-type': 'text/html' }, body: '<p>' })).errors[0]).toMatchObject({
      kind: 'content-type',
      message: 'content-type text/html is not documented. Documented content types: application/json',
    });
  });

  it('does not compare a binary body with a binary schema (issue #275)', () => {
    const headers = { 'content-type': 'application/octet-stream' };
    expect(validateResponse(spec, response({ url: '/pets/1/photo', headers, body: Buffer.from([1, 2]) })).ok).toBe(true);
    expect(validateResponse(spec, response({ url: '/pets/1/photo', headers, body: '\u0001\u0002' })).ok).toBe(true);
  });

  it('checks a text body against a string schema', () => {
    const headers = { 'content-type': 'text/plain' };
    expect(validateResponse(spec, response({ url: '/pets/1/name', headers, body: 'Rex' })).ok).toBe(true);
    expect(validateResponse(spec, response({ url: '/pets/1/name', headers, body: 'Rexxxxx' })).ok).toBe(false);
  });

  it('checks a text body against a nullable 3.0 string schema', () => {
    const nullable = loadSpec({ openapi: '3.0.3', paths: { '/x': { get: { responses: { '200': { description: 'ok', content: {
      'text/plain': { schema: { type: 'string', nullable: true, enum: ['a', 'b'] } },
    } } } } } } });
    const text = response({ url: '/x', headers: { 'content-type': 'text/plain' } });

    expect(validateResponse(nullable, { ...text, body: 'a' }).ok).toBe(true);
    expect(validateResponse(nullable, { ...text, body: 'zzz' }).ok).toBe(false);
  });
  it('checks string formats in OpenAPI 3.1 (issue #277)', () => {
    const spec31 = loadSpec(fixture('minimal-31.yaml'));
    const ok = response({ url: '/items/1', body: { id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301', note: null } });

    expect(validateResponse(spec31, ok).ok).toBe(true);
    expect(validateResponse(spec31, { ...ok, body: { id: 'not-a-uuid' } }).errors[0]?.message).toBe(
      'must match format "uuid", received "not-a-uuid" (string)',
    );
  });
  it('follows a response $ref that points to another $ref, across files', () => {
    const split = loadSpec(fixture('split/api.yaml'));

    expect(validateResponse(split, response({ url: '/owners', body: { id: 1 } })).ok).toBe(true);
    expect(validateResponse(split, response({ url: '/owners', body: {} })).errors).toMatchObject([
      { kind: 'body', instancePath: '$.id', message: 'is required but missing' },
    ]);
    expect(validateResponse(split, response({ url: '/owners', body: 'str' })).ok).toBe(false);
  });
  it('checks the body of an operation whose path item is in another file', () => {
    const split = loadSpec(fixture('split/api.yaml'));

    expect(validateResponse(split, response({ url: '/pets', body: [] })).ok).toBe(true);
    expect(validateResponse(split, response({ url: '/pets', body: {} })).errors).toMatchObject([
      { kind: 'body', instancePath: '$', message: 'must be array, received {} (object)' },
    ]);
  });
  it('reports a response $ref that cannot be resolved instead of passing', () => {
    const broken = loadSpec({
      openapi: '3.0.3',
      paths: { '/x': { get: { responses: {
        '204': { $ref: '#/components/responses/Missing' },
        '200': { $ref: '#/components/responses/A' },
      } } } },
      components: { responses: { A: { $ref: '#/components/responses/B' }, B: { $ref: '#/components/responses/A' } } },
    });

    expect(validateResponse(broken, response({ url: '/x', status: 204, body: undefined }))).toMatchObject({
      ok: false,
      errors: [{ kind: 'status', message: 'the response $ref spec#/components/responses/Missing cannot be resolved', specPointer: 'spec#/paths/~1x/get/responses/204' }],
    });
    expect(validateResponse(broken, response({ url: '/x', headers: { 'content-type': 'text/plain' }, body: 'x' }))).toMatchObject({
      ok: false,
      errors: [{ kind: 'status', message: 'the response $ref spec#/components/responses/A is circular' }],
    });
  });
  it('reports a path item $ref that is circular or cannot be resolved', () => {
    const broken = loadSpec({
      openapi: '3.0.3',
      paths: { '/loop': { $ref: '#/paths/~1loop' }, '/missing': { $ref: '#/components/pathItems/Missing' } },
    });

    expect(validateResponse(broken, response({ url: '/loop' })).errors).toEqual([
      { kind: 'path', instancePath: '$', message: 'the path item $ref spec#/paths/~1loop is circular', specPointer: 'spec#/paths/~1loop' },
    ]);
    expect(validateResponse(broken, response({ url: '/missing' })).errors).toMatchObject([
      { kind: 'path', message: 'the path item $ref spec#/components/pathItems/Missing cannot be resolved' },
    ]);
  });
});

describe('validateResponse: response headers', () => {
  const pet = { type: 'object', required: ['id'], properties: { id: { type: 'integer' } } };
  const headerSpec = loadSpec({
    openapi: '3.0.3',
    paths: {
      '/pets': {
        get: {
          responses: {
            '200': {
              description: 'ok',
              headers: {
                'X-Next': { required: true, schema: { type: 'string' } },
                'X-Optional': { schema: { type: 'string' } },
                'X-Rate': { schema: { type: 'integer', minimum: 0 } },
                'X-Price': { schema: { type: 'number' } },
                'X-Flag': { schema: { type: 'boolean' } },
                'X-Ids': { schema: { type: 'array', items: { type: 'integer' }, minItems: 2 } },
                'X-Point': { explode: true, schema: { type: 'object', required: ['x'], properties: { x: { type: 'integer' }, y: { type: 'integer' } } } },
                'X-Pair': { schema: { type: 'object', properties: { a: { type: 'integer' } } } },
                'X-Nullable': { schema: { type: 'integer', nullable: true } },
                'Retry-After': { $ref: '#/components/headers/RetryAfter' },
                'Content-Type': { required: true, schema: { type: 'integer' } },
                'X-Content': { required: true, content: { 'application/json': { schema: { type: 'integer' } } } },
              },
              content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } },
            },
          },
        },
        post: {
          responses: {
            '201': { description: 'created', headers: { Location: { required: true, schema: { type: 'string', format: 'uri-reference' } } } },
            '204': { description: 'no content', headers: { 'X-Count': { required: true, schema: { type: 'integer' } } } },
          },
        },
      },
      '/broken': {
        get: {
          responses: {
            '200': {
              description: 'ok',
              headers: { 'X-Missing': { $ref: '#/components/headers/Missing' }, 'X-Loop': { $ref: '#/components/headers/Loop' } },
            },
          },
        },
      },
      '/shared': { get: { responses: { '429': { $ref: '#/components/responses/TooMany' } } } },
    },
    components: {
      schemas: { Pet: pet },
      headers: {
        RetryAfter: { required: false, schema: { type: 'integer' } },
        Loop: { $ref: '#/components/headers/Loop' },
      },
      responses: { TooMany: { description: 'slow down', headers: { 'Retry-After': { required: true, schema: { type: 'integer' } } } } },
    },
  });
  const ok = (headers: Record<string, string>, body: unknown = { id: 1 }) =>
    response({ url: '/pets', headers: { 'content-type': 'application/json', 'x-next': '/pets?page=2', ...headers }, body });
  const at = (path: string) => `spec#/paths/~1pets/get/responses/200${path}`;

  it('reports a required header that is missing, pointing at its definition', () => {
    const result = validateResponse(headerSpec, response({ url: '/pets', body: { id: 1 } }));

    expect(result.errors).toEqual([
      { kind: 'header', header: 'X-Next', instancePath: '', message: 'is required but missing', specPointer: at(''), schemaPointer: at('/headers/X-Next') },
    ]);
  });

  it('passes when an optional header is missing', () => {
    expect(validateResponse(headerSpec, ok({}))).toMatchObject({ ok: true, errors: [] });
  });

  it('checks an integer header and reports a value that is not a number like a body error', () => {
    expect(validateResponse(headerSpec, ok({ 'x-rate': ' 42 ' })).ok).toBe(true);
    expect(validateResponse(headerSpec, ok({ 'x-price': '1.5' })).ok).toBe(true);
    expect(validateResponse(headerSpec, ok({ 'x-rate': 'soon' })).errors).toEqual([
      { kind: 'header', header: 'X-Rate', instancePath: '', message: 'must be integer, received "soon" (string)', specPointer: at(''), schemaPointer: at('/headers/X-Rate/schema') },
    ]);
    expect(validateResponse(headerSpec, ok({ 'x-rate': '1.5' })).errors[0]?.message).toBe('must be integer, received 1.5 (number)');
    expect(validateResponse(headerSpec, ok({ 'x-rate': '-1' })).errors[0]?.message).toBe('must be >= 0, received -1 (number)');
  });

  it('turns only true and false into a boolean', () => {
    expect(validateResponse(headerSpec, ok({ 'x-flag': 'true' })).ok).toBe(true);
    expect(validateResponse(headerSpec, ok({ 'x-flag': 'false' })).ok).toBe(true);
    expect(validateResponse(headerSpec, ok({ 'x-flag': 'yes' })).errors[0]?.message).toBe('must be boolean, received "yes" (string)');
  });

  it('splits an array header on commas and converts each item', () => {
    expect(validateResponse(headerSpec, ok({ 'x-ids': '1, 2,3' })).ok).toBe(true);
    expect(validateResponse(headerSpec, ok({ 'x-ids': '1' })).errors[0]).toMatchObject({ header: 'X-Ids', instancePath: '', message: 'must NOT have fewer than 2 items, received [1] (array)' });
    expect(validateResponse(headerSpec, ok({ 'x-ids': '1, x' })).errors[0]).toMatchObject({ header: 'X-Ids', instancePath: '', message: '$[1] must be integer, received "x" (string)' });
  });

  it('reads an object header as k=v pairs with explode and as k,v pairs without', () => {
    expect(validateResponse(headerSpec, ok({ 'x-point': 'x=1, y=2' })).ok).toBe(true);
    expect(validateResponse(headerSpec, ok({ 'x-point': 'y=2' })).errors[0]).toMatchObject({ header: 'X-Point', message: '$.x is required but missing' });
    expect(validateResponse(headerSpec, ok({ 'x-point': 'x=a' })).errors[0]).toMatchObject({ header: 'X-Point', message: '$.x must be integer, received "a" (string)' });
    expect(validateResponse(headerSpec, ok({ 'x-point': 'x' })).errors[0]).toMatchObject({ header: 'X-Point', message: 'must be object, received "x" (string)' });
    expect(validateResponse(headerSpec, ok({ 'x-pair': 'a,1' })).ok).toBe(true);
    expect(validateResponse(headerSpec, ok({ 'x-pair': 'a,1,b' })).errors[0]).toMatchObject({ header: 'X-Pair', message: 'must be object, received "a,1,b" (string)' });
  });

  it('finds a header whatever the case of its name', () => {
    expect(validateResponse(headerSpec, { method: 'GET', url: '/pets', status: 200, headers: { 'Content-Type': 'application/json', 'X-NEXT': 'x', 'x-RATE': 'no' }, body: { id: 1 } }).errors).toMatchObject([
      { kind: 'header', header: 'X-Rate', message: 'must be integer, received "no" (string)' },
    ]);
  });

  it('ignores a Content-Type header definition and a header defined with content', () => {
    // Content-Type is documented as a required integer and X-Content as required: neither is checked.
    expect(validateResponse(headerSpec, ok({})).ok).toBe(true);
  });

  it('accepts any header the spec does not document, also in strict mode', () => {
    expect(validateResponse(headerSpec, ok({ date: 'Mon', 'x-whatever': '1' }), { strict: true }).ok).toBe(true);
  });

  it('follows a header $ref to components.headers and points at the schema there', () => {
    expect(validateResponse(headerSpec, ok({ 'retry-after': '120' })).ok).toBe(true);
    expect(validateResponse(headerSpec, ok({ 'retry-after': 'soon' })).errors).toEqual([
      { kind: 'header', header: 'Retry-After', instancePath: '', message: 'must be integer, received "soon" (string)', specPointer: at(''), schemaPointer: 'spec#/components/headers/RetryAfter/schema' },
    ]);
  });

  it('reports a header $ref that cannot be resolved or is circular', () => {
    expect(validateResponse(headerSpec, response({ url: '/broken', headers: {}, body: undefined })).errors).toEqual([
      { kind: 'header', header: 'X-Missing', instancePath: '', message: 'the header $ref spec#/components/headers/Missing cannot be resolved', specPointer: 'spec#/paths/~1broken/get/responses/200', schemaPointer: 'spec#/paths/~1broken/get/responses/200/headers/X-Missing' },
      { kind: 'header', header: 'X-Loop', instancePath: '', message: 'the header $ref spec#/components/headers/Loop is circular', specPointer: 'spec#/paths/~1broken/get/responses/200', schemaPointer: 'spec#/paths/~1broken/get/responses/200/headers/X-Loop' },
    ]);
  });

  it('accepts a missing or numeric value for a nullable 3.0 header', () => {
    expect(validateResponse(headerSpec, ok({ 'x-nullable': '7' })).ok).toBe(true);
    expect(validateResponse(headerSpec, ok({ 'x-nullable': 'x' })).errors[0]?.message).toBe('must be integer or null, received "x" (string)');
  });

  it('checks the headers of a response without a body', () => {
    const created = response({ method: 'POST', url: '/pets', status: 201, headers: {}, body: undefined });

    expect(validateResponse(headerSpec, { ...created, headers: { location: '/pets/1' } }).ok).toBe(true);
    expect(validateResponse(headerSpec, created).errors).toEqual([
      { kind: 'header', header: 'Location', instancePath: '', message: 'is required but missing', specPointer: 'spec#/paths/~1pets/post/responses/201', schemaPointer: 'spec#/paths/~1pets/post/responses/201/headers/Location' },
    ]);
    expect(validateResponse(headerSpec, { ...created, status: 204, headers: { 'x-count': 'many' } }).errors).toMatchObject([
      { kind: 'header', header: 'X-Count', message: 'must be integer, received "many" (string)' },
    ]);
  });

  it('checks the headers of a shared $ref response and points at the header there', () => {
    expect(validateResponse(headerSpec, response({ url: '/shared', status: 429, headers: {}, body: undefined })).errors).toEqual([
      { kind: 'header', header: 'Retry-After', instancePath: '', message: 'is required but missing', specPointer: 'spec#/paths/~1shared/get/responses/429', schemaPointer: 'spec#/components/responses/TooMany/headers/Retry-After' },
    ]);
  });

  it('reports header errors before body errors, and keeps checking the body', () => {
    const result = validateResponse(headerSpec, response({ url: '/pets', headers: { 'content-type': 'application/json', 'x-rate': 'soon' }, body: { id: '7' } }));

    expect(result.errors.map((e) => [e.kind, e.header ?? e.instancePath, e.message])).toEqual([
      ['header', 'X-Next', 'is required but missing'],
      ['header', 'X-Rate', 'must be integer, received "soon" (string)'],
      ['body', '$.id', 'must be integer, received "7" (string)'],
    ]);
  });

  it('keeps header errors next to the other failures that end the check early', () => {
    const noBody = validateResponse(headerSpec, response({ url: '/pets', headers: { 'content-type': 'application/json' }, body: undefined }));
    expect(noBody.errors.map((e) => e.kind)).toEqual(['header', 'body']);

    const wrongType = validateResponse(headerSpec, response({ url: '/pets', headers: { 'content-type': 'text/html' }, body: '<p>' }));
    expect(wrongType.errors.map((e) => e.kind)).toEqual(['header', 'content-type']);

    const created = validateResponse(headerSpec, response({ method: 'POST', url: '/pets', status: 201, headers: {}, body: { x: 1 } }), { strict: true });
    expect(created.errors.map((e) => e.kind)).toEqual(['header', 'body']);
  });

  it('skips the header check with checkHeaders: false', () => {
    expect(validateResponse(headerSpec, response({ url: '/pets', headers: { 'content-type': 'application/json', 'x-rate': 'soon' }, body: { id: 1 } }), { checkHeaders: false }).ok).toBe(true);
    expect(validateResponse(headerSpec, response({ method: 'POST', url: '/pets', status: 201, headers: {}, body: undefined }), { checkHeaders: false }).ok).toBe(true);
  });
});
