import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { COVERAGE_DIR_ENV } from '../../src/coverage/recorder.js';
import { buildReports } from '../../src/coverage/report.js';
import { SpecError } from '../../src/spec/load-spec.js';
import type { NormalizedResponse } from '../../src/types.js';
import { setupOpenApi } from '../../src/vitest/index.js';
import { fixture } from '../helpers.js';

const petstore = fixture('petstore-30.yaml');
const response = (overrides: Partial<NormalizedResponse> = {}): NormalizedResponse => ({
  method: 'GET',
  url: '/pets/1',
  status: 200,
  headers: { 'content-type': 'application/json' },
  body: { id: 1, name: 'Rex' },
  ...overrides,
});

const twoServers = {
  openapi: '3.1.0',
  info: { title: 'two servers', version: '1' },
  servers: [{ url: 'https://api.example.com/v1' }, { url: 'https://api.example.com/v2' }],
  paths: {
    '/pets': {
      get: { responses: { '200': { description: 'ok', content: { 'application/json': { schema: { type: 'array' } } } } } },
    },
  },
};

afterEach(() => {
  delete process.env[COVERAGE_DIR_ENV];
});

describe('toSatisfyApiSpec (Vitest)', () => {
  it('passes a documented response and fails one that does not match, with the errors in the message', () => {
    setupOpenApi({ spec: petstore });

    expect(response()).toSatisfyApiSpec();
    expect(() => expect(response({ body: { id: 'x' } })).toSatisfyApiSpec()).toThrow(
      [
        'expected GET /pets/1 → 200 to satisfy the API spec',
        '',
        '  $.name  is required but missing',
        '          at test/fixtures/petstore-30.yaml#/components/schemas/Pet',
        '  $.id    must be integer, received "x" (string)',
        '          at test/fixtures/petstore-30.yaml#/components/schemas/Pet/properties/id',
        '',
        '  spec: test/fixtures/petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json',
      ].join('\n'),
    );
  });

  it('works with .not', () => {
    setupOpenApi({ spec: petstore });

    expect(response({ status: 500, body: undefined, headers: {} })).not.toSatisfyApiSpec();
    expect(() => expect(response()).not.toSatisfyApiSpec()).toThrow(
      'expected GET /pets/1 → 200 not to satisfy the API spec, but it does',
    );
  });

  it('uses strict from setupOpenApi and lets a call turn it off', () => {
    setupOpenApi({ spec: petstore, strict: true });
    const extra = response({ body: { id: 1, name: 'Rex', secret: 'x' } });

    expect(() => expect(extra).toSatisfyApiSpec()).toThrow('$.secret  is not documented in the schema (strict)');
    expect(extra).toSatisfyApiSpec({ strict: false });
  });

  it('skips paths in ignorePaths, by request path or by path template', () => {
    setupOpenApi({ spec: petstore, ignorePaths: ['/health', '/pets/{petId}'] });

    expect(response({ url: '/health', body: 'ok' })).toSatisfyApiSpec();
    expect(response({ body: { id: 'x' } })).toSatisfyApiSpec();
    expect(() => expect(response({ url: '/pets', body: {} })).toSatisfyApiSpec()).toThrow('must be array');
  });

  it('skips a request path given as a string also with a trailing slash or the server base path', () => {
    setupOpenApi({ spec: petstore, ignorePaths: ['/health'] });

    expect(response({ url: '/health/', body: 'ok' })).toSatisfyApiSpec();
    expect(response({ url: '/v1/health', body: 'ok' })).toSatisfyApiSpec();
    expect(response({ url: 'https://api.example.com/v1/health', body: 'ok' })).toSatisfyApiSpec();
  });

  it('with several servers, ignoring the path under one base path does not skip the others', () => {
    for (const entry of [/^\/v2\//, '/v2/pets']) {
      setupOpenApi({ spec: twoServers, ignorePaths: [entry] });

      expect(response({ url: '/v2/pets', body: 'not an array' })).toSatisfyApiSpec();
      expect(() => expect(response({ url: '/v1/pets', body: 'not an array' })).toSatisfyApiSpec()).toThrow('must be array');
    }
  });

  it('with several servers, a template entry with a base path skips only requests through that base path', () => {
    const arrayResponse = { '200': { description: 'ok', content: { 'application/json': { schema: { type: 'array' } } } } };
    setupOpenApi({
      spec: { ...twoServers, paths: { '/pets/{id}': { get: { responses: arrayResponse } } } },
      ignorePaths: ['/v2/pets/{id}'],
    });

    expect(response({ url: '/v2/pets/1', body: 'not an array' })).toSatisfyApiSpec();
    expect(() => expect(response({ url: '/v1/pets/1', body: 'not an array' })).toSatisfyApiSpec()).toThrow('must be array');
  });

  it('skips a method the spec does not document when its path template is ignored', () => {
    setupOpenApi({ spec: petstore, ignorePaths: ['/pets/{petId}'] });

    expect(response({ method: 'PATCH' })).toSatisfyApiSpec();
  });

  it('throws the reason when the response object is not supported', () => {
    setupOpenApi({ spec: petstore });

    expect(() => expect({ foo: 1 }).toSatisfyApiSpec()).toThrow('Unsupported response object');
  });
});

const withHeaders = {
  openapi: '3.0.3',
  paths: {
    '/pets': {
      post: {
        responses: {
          '201': {
            description: 'created',
            headers: { Location: { required: true, schema: { type: 'string' } }, 'Retry-After': { schema: { type: 'integer' } } },
            content: { 'application/json': { schema: { type: 'object', properties: { id: { type: 'integer' } } } } },
          },
        },
      },
    },
  },
};
const created = (headers: Record<string, string>, body: unknown = { id: 1 }): NormalizedResponse => ({
  method: 'POST',
  url: '/pets',
  status: 201,
  headers: { 'content-type': 'application/json', ...headers },
  body,
});

describe('response headers (Vitest)', () => {
  it('fails on a header that breaks the spec, listing header errors before body errors', () => {
    setupOpenApi({ spec: withHeaders });

    expect(created({ location: '/pets/1', 'retry-after': '5' })).toSatisfyApiSpec();
    expect(() => expect(created({ 'retry-after': 'soon' }, { id: '7' })).toSatisfyApiSpec()).toThrow(
      [
        'expected POST /pets → 201 to satisfy the API spec',
        '',
        '  header location     is required but missing',
        '                      at spec#/paths/~1pets/post/responses/201/headers/Location',
        '  header retry-after  must be integer, received "soon" (string)',
        '                      at spec#/paths/~1pets/post/responses/201/headers/Retry-After/schema',
        '  $.id                must be integer, received "7" (string)',
        '                      at spec#/paths/~1pets/post/responses/201/content/application~1json/schema/properties/id',
        '',
        '  spec: spec#/paths/~1pets/post/responses/201/content/application~1json',
      ].join('\n'),
    );
  });

  it('turns the header check off in setupOpenApi, or for one check', () => {
    setupOpenApi({ spec: withHeaders });
    expect(() => expect(created({})).toSatisfyApiSpec()).toThrow('header location  is required but missing');
    expect(created({})).toSatisfyApiSpec({ checkHeaders: false });

    setupOpenApi({ spec: withHeaders, checkHeaders: false });
    expect(created({ 'retry-after': 'soon' })).toSatisfyApiSpec();
    expect(() => expect(created({})).toSatisfyApiSpec({ checkHeaders: true })).toThrow('header location  is required but missing');
  });
});

describe('toSatisfySchemaInApiSpec (Vitest)', () => {
  it('checks a value against a schema in components.schemas', () => {
    setupOpenApi({ spec: petstore });

    expect({ id: 1, name: 'Rex' }).toSatisfySchemaInApiSpec('Pet');
    expect({ id: 1 }).not.toSatisfySchemaInApiSpec('Pet');
    expect(() => expect({ id: 1 }).toSatisfySchemaInApiSpec('Pet')).toThrow(
      [
        'expected value to satisfy the Pet schema in the API spec',
        '',
        '  $.name  is required but missing',
        '',
        '  spec: test/fixtures/petstore-30.yaml#/components/schemas/Pet',
      ].join('\n'),
    );
  });

  it('throws a SpecError for a schema that is not in the spec', () => {
    setupOpenApi({ spec: petstore });

    expect(() => expect({}).toSatisfySchemaInApiSpec('Nope')).toThrow(SpecError);
  });
});

describe('coverage (Vitest)', () => {
  it('needs the global setup', () => {
    expect(() => setupOpenApi({ spec: petstore, coverage: true })).toThrow(
      "coverage needs the global setup of openapi-matchers. Add globalSetup: ['openapi-matchers/vitest/global'] to the Vitest config.",
    );
  });

  it('does not keep the previous setup when a new one fails', () => {
    setupOpenApi({ spec: petstore });

    expect(() => setupOpenApi({ spec: petstore, coverage: true })).toThrow('coverage needs the global setup');
    expect(() => expect(response()).toSatisfyApiSpec()).toThrow('toSatisfyApiSpec needs a spec');
  });

  it('records each documented response a test checked, but not ignored paths', () => {
    const directory = mkdtempSync(join(tmpdir(), 'om-matchers-test-'));
    process.env[COVERAGE_DIR_ENV] = directory;
    setupOpenApi({ spec: petstore, coverage: true, ignorePaths: ['/pets/mine'] });

    expect(response()).toSatisfyApiSpec();
    expect(response({ status: 404, body: undefined, headers: {} })).toSatisfyApiSpec();
    expect(response({ url: '/pets/mine', body: [] })).toSatisfyApiSpec();

    const [file] = readdirSync(directory) as [string];
    const written = JSON.parse(readFileSync(join(directory, file), 'utf8'));

    expect(written.covered).toEqual([
      { path: '/pets/{petId}', method: 'GET', status: '200' },
      { path: '/pets/{petId}', method: 'GET', status: '404' },
    ]);
    expect(written.operations).toHaveLength(9);
  });

  it('with several servers, leaves a template out of the list only when it is ignored under every base path', () => {
    const listed = (ignorePaths: Array<string | RegExp>) => {
      const directory = mkdtempSync(join(tmpdir(), 'om-matchers-test-'));
      process.env[COVERAGE_DIR_ENV] = directory;
      setupOpenApi({ spec: twoServers, coverage: true, ignorePaths });
      return readWorkerFile(directory).operations.length;
    };

    expect(listed(['/v2/pets'])).toBe(1);
    expect(listed([/^\/v2\//])).toBe(1);
    expect(listed([/^\/v[12]\/pets$/])).toBe(0);
    expect(listed(['/v1/pets', '/v2/pets'])).toBe(0);
    expect(listed(['/pets'])).toBe(0);
  });

  it('leaves out only the responses a test ignored by a concrete request path', () => {
    const directory = mkdtempSync(join(tmpdir(), 'om-matchers-test-'));
    process.env[COVERAGE_DIR_ENV] = directory;
    setupOpenApi({ spec: petstore, coverage: true, ignorePaths: ['/pets/1'] });

    expect(response({ url: '/pets/2' })).toSatisfyApiSpec();
    expect(response({ body: { bogus: 1 } })).toSatisfyApiSpec();
    expect(response({ status: 404, body: { bogus: 1 } })).toSatisfyApiSpec();

    const [report] = buildReports([readWorkerFile(directory)]);
    const keys = (items: Array<{ method: string; path: string; status: string }> = []) =>
      items.map((item) => `${item.method} ${item.path} ${item.status}`);

    expect(report?.total).toBe(9);
    expect(keys(report?.covered)).toEqual(['GET /pets/{petId} 200']);
    expect(keys(report?.uncovered)).not.toContain('GET /pets/{petId} 404');
    expect(keys(report?.uncovered)).toContain('GET /pets/{petId} default');
    expect(keys(report?.uncovered)).toContain('DELETE /pets/{petId} 204');
  });

  it('leaves a path template out even when no test calls it, if an entry matches it with the server base path', () => {
    const directory = mkdtempSync(join(tmpdir(), 'om-matchers-test-'));
    process.env[COVERAGE_DIR_ENV] = directory;
    setupOpenApi({ spec: petstore, coverage: true, ignorePaths: [/^\/v1\/pets\/mine/, '/v1/pets/{petId}/photo/'] });

    expect(response()).toSatisfyApiSpec();

    const [report] = buildReports([readWorkerFile(directory)]);
    const paths = new Set(report?.uncovered.map((item) => item.path));

    expect(report?.total).toBe(8);
    expect(paths.has('/pets/mine')).toBe(false);
    expect(paths.has('/pets/{petId}/photo')).toBe(false);
  });
});

function readWorkerFile(directory: string) {
  const [file] = readdirSync(directory) as [string];
  return JSON.parse(readFileSync(join(directory, file), 'utf8'));
}
