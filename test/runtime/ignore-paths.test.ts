import { describe, expect, it } from 'vitest';

import { isIgnored, pathnameOf } from '../../src/runtime/ignore-paths.js';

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

describe('pathnameOf', () => {
  it('drops the origin and the query', () => {
    expect(pathnameOf('https://api.example.com/v1/pets?limit=1')).toBe('/v1/pets');
    expect(pathnameOf('/pets?limit=1')).toBe('/pets');
  });
});
