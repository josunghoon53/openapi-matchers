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
