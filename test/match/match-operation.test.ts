import { describe, expect, it } from 'vitest';

import { matchOperation, serverBasePaths } from '../../src/match/match-operation.js';
import { loadSpec } from '../../src/spec/load-spec.js';
import type { OpenApiDocument } from '../../src/types.js';
import { fixture } from '../helpers.js';

const petstore = loadSpec(fixture('petstore-30.yaml')).document;
const noRefs = () => undefined;
const templateOf = (document: OpenApiDocument, method: string, url: string) => {
  const result = matchOperation(document, method, url, noRefs);
  return result.kind === 'matched' ? result.pathTemplate : result.kind;
};

describe('matchOperation', () => {
  it('matches a templated path', () => {
    expect(templateOf(petstore, 'GET', '/pets/42')).toBe('/pets/{petId}');
  });

  it('prefers a literal segment over a parameter (issue #229)', () => {
    expect(templateOf(petstore, 'GET', '/pets/mine')).toBe('/pets/mine');
  });

  it('strips the server base path, the query and a trailing slash', () => {
    expect(templateOf(petstore, 'GET', '/v1/pets/42')).toBe('/pets/{petId}');
    expect(templateOf(petstore, 'GET', 'https://api.example.com/v1/pets?limit=1')).toBe('/pets');
    expect(templateOf(petstore, 'GET', '/pets/42/')).toBe('/pets/{petId}');
  });

  it('accepts a relative server URL (issue #247)', () => {
    const document = { openapi: '3.1.0', servers: [{ url: 'api/v2' }], paths: { '/a': { get: {} } } };
    expect(templateOf(document, 'GET', '/api/v2/a')).toBe('/a');
  });

  it('accepts every enum value of a server variable, not only the default', () => {
    const document = {
      openapi: '3.1.0',
      servers: [{ url: '/{region}/{version}', variables: { region: { default: 'eu', enum: ['eu', 'us'] }, version: { default: 'v1', enum: ['v2'] } } }],
      paths: { '/a': { get: {} } },
    };
    expect(templateOf(document, 'GET', '/eu/v1/a')).toBe('/a');
    expect(templateOf(document, 'GET', '/us/v2/a')).toBe('/a');
    expect(templateOf(document, 'GET', '/us/v1/a')).toBe('/a');
    expect(templateOf(document, 'GET', '/fr/v1/a')).toBe('path-not-found');
  });

  it('stops expanding server variable enums past 64 combinations, keeping the defaults', () => {
    const values = Array.from({ length: 10 }, (_, index) => `x${index}`);
    const variable = (name: string) => ({ default: `${name}0`, enum: values });
    const document = {
      openapi: '3.1.0',
      servers: [{ url: '/{a}/{b}', variables: { a: variable('a'), b: variable('b') } }],
      paths: { '/p': { get: {} } },
    };
    expect(serverBasePaths(document)).toHaveLength(64);
    expect(serverBasePaths(document)).toContain('/a0/b0');
  });

  it('works out the server base paths of a document once', () => {
    const document = { openapi: '3.1.0', servers: [{ url: '/v1' }], paths: {} };
    expect(serverBasePaths(document)).toBe(serverBasePaths(document));
  });

  it('reports the documented methods when the method is missing', () => {
    expect(matchOperation(petstore, 'PATCH', '/pets/42', noRefs)).toEqual({
      kind: 'method-not-allowed',
      pathTemplate: '/pets/{petId}',
      base: '',
      allowed: ['GET', 'DELETE'],
    });
  });

  it('suggests the closest path when none matches', () => {
    expect(matchOperation(petstore, 'GET', '/petz/42', noRefs)).toEqual({ kind: 'path-not-found', pathname: '/petz/42', suggestion: '/pets/{petId}' });
  });

  it('matches a parameter inside a segment', () => {
    const document = { openapi: '3.1.0', paths: { '/files/{name}.{ext}': { get: {} } } };
    expect(templateOf(document, 'GET', '/files/report.pdf')).toBe('/files/{name}.{ext}');
  });

  it('treats ":" as a literal character (issue #286)', () => {
    const document = { openapi: '3.1.0', paths: { '/items/{id}': { get: {} }, '/items:batch': { post: {} } } };
    expect(templateOf(document, 'POST', '/items:batch')).toBe('/items:batch');
    expect(templateOf(document, 'POST', '/items:other')).toBe('path-not-found');
  });

  it('matches literal segments with non-ASCII characters or spaces, however the request encodes them', () => {
    const document = { openapi: '3.1.0', paths: { '/카테고리': { get: {} }, '/a b/{id}': { get: {} }, '/c%20d': { get: {} } } };
    expect(templateOf(document, 'GET', '/카테고리')).toBe('/카테고리');
    expect(templateOf(document, 'GET', `/${encodeURIComponent('카테고리')}`)).toBe('/카테고리');
    expect(templateOf(document, 'GET', '/a b/1')).toBe('/a b/{id}');
    expect(templateOf(document, 'GET', '/a%20b/1')).toBe('/a b/{id}');
    expect(templateOf(document, 'GET', '/c d')).toBe('/c%20d');
    expect(templateOf(document, 'GET', '/%E0%A4%A')).toBe('path-not-found');
  });

  it('picks the template with more literal segments among several parameters (issue #229)', () => {
    const document = { openapi: '3.1.0', paths: { '/a/{x}/{y}': { get: {} }, '/a/{x}/b': { get: {} } } };
    expect(templateOf(document, 'GET', '/a/1/b')).toBe('/a/{x}/b');
  });
  it('prefers an equally specific template that documents the method (issue #301)', () => {
    const document = {
      openapi: '3.1.0',
      paths: { '/order/{contractId}/{orderId}': { get: {} }, '/order/{orderId}/{orderItemId}': { delete: {} } },
    };
    expect(templateOf(document, 'DELETE', '/order/1/2')).toBe('/order/{orderId}/{orderItemId}');
    expect(templateOf(document, 'GET', '/order/1/2')).toBe('/order/{contractId}/{orderId}');
    expect(matchOperation(document, 'PUT', '/order/1/2', noRefs)).toEqual({
      kind: 'method-not-allowed',
      pathTemplate: '/order/{contractId}/{orderId}',
      base: '',
      // Either tied template could have been meant, so the methods of both are listed.
      allowed: ['GET', 'DELETE'],
    });
  });

  it('still prefers more literal segments over a template that documents the method (issue #301)', () => {
    const document = { openapi: '3.1.0', paths: { '/a/{x}': { delete: {} }, '/a/b': { get: {} } } };
    expect(matchOperation(document, 'DELETE', '/a/b', noRefs)).toMatchObject({ kind: 'method-not-allowed', pathTemplate: '/a/b', allowed: ['GET'] });
  });

  it('follows a path item $ref to another file', () => {
    const split = loadSpec(fixture('split/api.yaml'));
    expect(matchOperation(split.document, 'GET', '/pets', split.resolveRef)).toMatchObject({
      kind: 'matched',
      pathTemplate: '/pets',
      operation: { responses: { '200': { description: 'All pets' } } },
    });
  });

  it('follows a path item $ref inside the document', () => {
    const spec31 = loadSpec({
      openapi: '3.1.0',
      paths: { '/x': { $ref: '#/components/pathItems/X' } },
      components: { pathItems: { X: { get: { responses: {} } } } },
    });
    expect(matchOperation(spec31.document, 'POST', '/x', spec31.resolveRef)).toEqual({ kind: 'method-not-allowed', pathTemplate: '/x', base: '', allowed: ['GET'] });
  });
});
