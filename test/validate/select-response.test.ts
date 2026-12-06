import { describe, expect, it } from 'vitest';

import { selectContent, selectResponse } from '../../src/validate/select-response.js';

const noRefs = () => undefined;

describe('selectResponse', () => {
  const operation = { responses: { '200': { description: 'ok' }, '4XX': { description: 'client' }, default: { description: 'other' } } };

  it('prefers the exact status code', () => {
    expect(selectResponse(operation, 200, noRefs)).toMatchObject({ kind: 'found', statusKey: '200' });
  });

  it('falls back to the range, then to default (issue #226)', () => {
    expect(selectResponse(operation, 404, noRefs)).toMatchObject({ kind: 'found', statusKey: '4XX' });
    expect(selectResponse(operation, 500, noRefs)).toMatchObject({ kind: 'found', statusKey: 'default' });
  });

  it('accepts a lower case range', () => {
    expect(selectResponse({ responses: { '5xx': {} } }, 503, noRefs)).toMatchObject({ kind: 'found', statusKey: '5xx' });
  });

  it('lists the documented codes when none fits', () => {
    expect(selectResponse({ responses: { '200': {} } }, 500, noRefs)).toEqual({ kind: 'status-not-documented', documented: ['200'] });
  });

  it('follows a $ref to a shared response', () => {
    const shared = { description: 'shared', content: {} };
    const result = selectResponse({ responses: { '404': { $ref: 'spec#/components/responses/NotFound' } } }, 404, () => shared);
    expect(result).toEqual({ kind: 'found', statusKey: '404', definition: shared });
  });

  it('follows a chain of $refs and reports a cycle or a missing target', () => {
    const shared = { description: 'shared', content: {} };
    const refs: Record<string, unknown> = { a: { $ref: 'b' }, b: shared, loop: { $ref: 'loop' } };
    const resolve = (ref: string) => refs[ref];

    expect(selectResponse({ responses: { '200': { $ref: 'a' } } }, 200, resolve)).toEqual({ kind: 'found', statusKey: '200', definition: shared });
    expect(selectResponse({ responses: { '200': { $ref: 'loop' } } }, 200, resolve)).toEqual({ kind: 'unresolved-ref', statusKey: '200', ref: 'loop', reason: 'circular' });
    expect(selectResponse({ responses: { '200': { $ref: 'none' } } }, 200, resolve)).toEqual({ kind: 'unresolved-ref', statusKey: '200', ref: 'none', reason: 'missing' });
  });
});

describe('selectContent', () => {
  const definition = {
    content: {
      'application/json': { schema: { type: 'object' } },
      'text/*': { schema: { type: 'string' } },
    },
  };

  it('reports a response without content', () => {
    expect(selectContent({ description: 'none' }, 'application/json')).toEqual({ kind: 'no-content' });
  });

  it('matches the media type without parameters', () => {
    expect(selectContent(definition, 'application/json; charset=utf-8')).toMatchObject({ kind: 'found', mediaType: 'application/json' });
  });

  it('falls back to a wildcard (issue #288)', () => {
    expect(selectContent(definition, 'text/html')).toMatchObject({ kind: 'found', mediaType: 'text/*' });
    expect(selectContent({ content: { '*/*': {} } }, 'image/png')).toMatchObject({ kind: 'found', mediaType: '*/*' });
  });

  it('uses the only media type when there is no content-type header', () => {
    expect(selectContent({ content: { 'application/json': {} } }, undefined)).toMatchObject({ kind: 'found', mediaType: 'application/json' });
  });

  it('reports an undocumented content type', () => {
    expect(selectContent(definition, 'image/png')).toEqual({
      kind: 'content-type-not-documented',
      received: 'image/png',
      documented: ['application/json', 'text/*'],
    });
  });
});
