import { describe, expect, it } from 'vitest';

import { loadSpec } from '../../src/spec/load-spec.js';
import { findUndocumentedProperties } from '../../src/validate/find-undocumented.js';

const spec = loadSpec({
  openapi: '3.1.0',
  info: { title: 't', version: '1' },
  paths: {},
  components: {
    schemas: {
      Base: { type: 'object', properties: { id: { type: 'integer' } } },
      Extended: { allOf: [{ $ref: '#/components/schemas/Base' }, { type: 'object', properties: { name: { type: 'string' } } }] },
      User: {
        type: 'object',
        properties: { name: { type: 'string' }, manager: { $ref: '#/components/schemas/User' }, tags: { type: 'array', items: { $ref: '#/components/schemas/Base' } } },
      },
      Shape: {
        oneOf: [
          { type: 'object', required: ['radius'], properties: { radius: { type: 'number' } } },
          { type: 'object', required: ['side'], properties: { side: { type: 'number' } } },
        ],
      },
      IdShape: {
        oneOf: [
          { $id: 'https://example.com/square', type: 'object', required: ['side'], properties: { side: { type: 'number' } } },
          { $id: 'https://example.com/circle', type: 'object', required: ['radius'], properties: { radius: { type: 'number' } } },
        ],
      },
      Settings: { type: 'object', properties: { theme: { type: 'string' } }, additionalProperties: true },
      FreeForm: { type: 'object' },
    },
  },
});

const undocumented = (schemaName: string, value: unknown) =>
  findUndocumentedProperties(spec, spec.document.components?.schemas[schemaName], value);

describe('findUndocumentedProperties', () => {
  it('reports a property the schema does not list', () => {
    expect(undocumented('User', { name: 'a', password: 'x' })).toEqual(['/password']);
  });

  it('reports nested properties through $ref and array items', () => {
    expect(undocumented('User', { manager: { name: 'b', secret: 1 }, tags: [{ id: 1 }, { id: 2, extra: true }] })).toEqual([
      '/manager/secret',
      '/tags/1/extra',
    ]);
  });

  it('counts the properties of every allOf member', () => {
    expect(undocumented('Extended', { id: 1, name: 'a' })).toEqual([]);
    expect(undocumented('Extended', { id: 1, name: 'a', other: 1 })).toEqual(['/other']);
  });

  it('counts only the oneOf branch that the value matches', () => {
    expect(undocumented('Shape', { radius: 1 })).toEqual([]);
    // radius is not a number, so only the "side" branch matches and radius is not documented by it.
    expect(undocumented('Shape', { side: 2, radius: 'big' })).toEqual(['/radius']);
  });

  it('skips objects that allow additional properties or list none', () => {
    expect(undocumented('Settings', { theme: 'dark', anything: 1 })).toEqual([]);
    expect(undocumented('FreeForm', { anything: 1 })).toEqual([]);
  });
  it('checks oneOf branches that have their own $id', () => {
    expect(undocumented('IdShape', { side: 1, extra: 1 })).toEqual(['/extra']);
  });
});
