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
      Payment: {
        type: 'object',
        properties: { kind: { type: 'string' } },
        if: { properties: { kind: { const: 'card' } } },
        then: { properties: { cardNumber: { type: 'string' } } },
        else: { properties: { iban: { type: 'string' } } },
        dependentSchemas: { kind: { properties: { note: { type: 'string' } } } },
      },
      Pair: {
        type: 'array',
        prefixItems: [{ type: 'object', properties: { a: { type: 'integer' } } }],
        items: { type: 'object', properties: { b: { type: 'integer' } } },
      },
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

  it('counts the then or else schema that applies, and dependentSchemas of present properties', () => {
    expect(undocumented('Payment', { kind: 'card', cardNumber: '1', note: 'x' })).toEqual([]);
    expect(undocumented('Payment', { kind: 'card', iban: 'x' })).toEqual(['/iban']);
    expect(undocumented('Payment', { kind: 'bank', iban: 'x' })).toEqual([]);
    // Without kind, the if schema passes, so then applies; dependentSchemas.kind does not.
    expect(undocumented('Payment', { cardNumber: '1', note: 'x' })).toEqual(['/note']);
  });

  it('checks prefixItems tuples, with items for the rest', () => {
    expect(undocumented('Pair', [{ a: 1 }, { b: 2 }, { b: 3 }])).toEqual([]);
    expect(undocumented('Pair', [{ a: 1, x: 1 }, { b: 2, y: 1 }])).toEqual(['/0/x', '/1/y']);
  });
});
