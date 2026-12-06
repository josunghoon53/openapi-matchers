import { describe, expect, it } from 'vitest';

import { matchOperation } from '../../src/match/match-operation.js';
import { loadSpec } from '../../src/spec/load-spec.js';
import type { OpenApiDocument } from '../../src/types.js';
import { fixture } from '../helpers.js';

const petstore = loadSpec(fixture('petstore-30.yaml')).document;
const templateOf = (document: OpenApiDocument, method: string, url: string) => {
  const result = matchOperation(document, method, url);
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

  it('reports the documented methods when the method is missing', () => {
    expect(matchOperation(petstore, 'PATCH', '/pets/42')).toEqual({
      kind: 'method-not-allowed',
      pathTemplate: '/pets/{petId}',
      allowed: ['GET', 'DELETE'],
    });
  });

  it('suggests the closest path when none matches', () => {
    expect(matchOperation(petstore, 'GET', '/petz/42')).toEqual({ kind: 'path-not-found', pathname: '/petz/42', suggestion: '/pets/{petId}' });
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

  it('picks the template with more literal segments among several parameters (issue #229)', () => {
    const document = { openapi: '3.1.0', paths: { '/a/{x}/{y}': { get: {} }, '/a/{x}/b': { get: {} } } };
    expect(templateOf(document, 'GET', '/a/1/b')).toBe('/a/{x}/b');
  });
});
