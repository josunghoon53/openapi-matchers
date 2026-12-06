import { describe, expect, it } from 'vitest';

import { getByPointer, toDisplayPath, toPointer } from '../../src/spec/pointer.js';

describe('toPointer', () => {
  it('escapes "/" and "~" in segments', () => {
    expect(toPointer(['paths', '/pets/{petId}', 'get'])).toBe('#/paths/~1pets~1{petId}/get');
    expect(toPointer(['a~b'])).toBe('#/a~0b');
  });
});

describe('getByPointer', () => {
  const document = { paths: { '/pets/{petId}': { get: { ok: true } } }, list: ['x', 'y'] };

  it('reads escaped and percent-encoded segments', () => {
    expect(getByPointer(document, '/paths/~1pets~1{petId}/get')).toEqual({ ok: true });
    expect(getByPointer(document, '/paths/~1pets~1%7BpetId%7D/get')).toEqual({ ok: true });
  });

  it('reads array items and the whole document', () => {
    expect(getByPointer(document, '/list/1')).toBe('y');
    expect(getByPointer(document, '')).toBe(document);
  });

  it('returns undefined for a missing value', () => {
    expect(getByPointer(document, '/paths/nope/get')).toBeUndefined();
  });
});

describe('toDisplayPath', () => {
  it('formats a pointer as a path that people can read', () => {
    expect(toDisplayPath('')).toBe('$');
    expect(toDisplayPath('/owner/tags/0')).toBe('$.owner.tags[0]');
    expect(toDisplayPath('/odd key/a~1b')).toBe('$["odd key"]["a/b"]');
  });
});
