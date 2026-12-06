import { describe, expect, it } from 'vitest';

import { isIgnored, isIgnoredRequest, isIgnoredTemplate, pathnameOf } from '../../src/runtime/ignore-paths.js';
import type { OpenApiDocument } from '../../src/types.js';

describe('isIgnored', () => {
  it('matches a string exactly', () => {
    expect(isIgnored(['/health'], '/health')).toBe(true);
    expect(isIgnored(['/health'], '/health/db')).toBe(false);
  });

  it('matches a path template given as a string', () => {
    expect(isIgnored(['/pets/{petId}'], '/pets/{petId}')).toBe(true);
  });

  it('tests a pattern, also when it has the global flag', () => {
    const pattern = /^\/internal\//g;
    expect(isIgnored([pattern], '/internal/a')).toBe(true);
    expect(isIgnored([pattern], '/internal/b')).toBe(true);
    expect(isIgnored([pattern], '/pets')).toBe(false);
  });
});

describe('isIgnoredRequest', () => {
  const document: OpenApiDocument = { openapi: '3.1.0', servers: [{ url: 'https://api.example.com/v1' }], paths: {} };

  it('matches a string with or without a trailing slash and the server base path', () => {
    for (const url of ['/health', '/health/', '/health?x=1', '/v1/health', '/v1/health/', 'https://api.example.com/v1/health']) {
      expect(isIgnoredRequest(['/health'], document, url), url).toBe(true);
    }
    expect(isIgnoredRequest(['/health/'], document, '/health')).toBe(true);
    expect(isIgnoredRequest(['/health'], document, '/v2/health')).toBe(false);
    expect(isIgnoredRequest(['/health'], document, '/health/db')).toBe(false);
  });

  it('tests a pattern against the path of the request as it is', () => {
    expect(isIgnoredRequest([/^\/v1\/internal\//], document, 'https://api.example.com/v1/internal/a')).toBe(true);
    expect(isIgnoredRequest([/^\/internal\//], document, '/v1/internal/a')).toBe(false);
  });
});

describe('isIgnoredTemplate', () => {
  const document: OpenApiDocument = { openapi: '3.1.0', servers: [{ url: 'https://api.example.com/v1' }], paths: {} };

  it('matches a path template as it is or with the server base path in front', () => {
    expect(isIgnoredTemplate(['/pets/{petId}'], document, '/pets/{petId}')).toBe(true);
    expect(isIgnoredTemplate(['/v1/internal/'], document, '/internal')).toBe(true);
    expect(isIgnoredTemplate([/^\/v1\/internal/], document, '/internal/jobs')).toBe(true);
    expect(isIgnoredTemplate([/^\/internal/], document, '/internal/jobs')).toBe(true);
  });

  it('does not match a concrete request path against a template', () => {
    expect(isIgnoredTemplate(['/pets/1'], document, '/pets/{petId}')).toBe(false);
    expect(isIgnoredTemplate([/^\/pets\/\d+$/], document, '/pets/{petId}')).toBe(false);
  });
});

describe('pathnameOf', () => {
  it('drops the origin and the query', () => {
    expect(pathnameOf('https://api.example.com/v1/pets?limit=1')).toBe('/v1/pets');
    expect(pathnameOf('/pets?limit=1')).toBe('/pets');
  });
});
