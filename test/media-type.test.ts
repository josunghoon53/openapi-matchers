import { describe, expect, it } from 'vitest';

import { isTextMediaType } from '../src/media-type.js';

describe('isTextMediaType', () => {
  it.each([
    'text/plain',
    'text/html; charset=utf-8',
    'application/xml',
    'application/atom+xml',
    'application/x-www-form-urlencoded',
    undefined,
  ])('treats %s as text', (contentType) => {
    expect(isTextMediaType(contentType)).toBe(true);
  });

  it.each(['image/png', 'application/pdf', 'application/octet-stream', 'application/json'])('treats %s as not text', (contentType) => {
    expect(isTextMediaType(contentType)).toBe(false);
  });
});
