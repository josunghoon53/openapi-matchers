import { describe, expect, it } from 'vitest';

import { loadSpec } from '../../src/spec/load-spec.js';
import { validateSchema } from '../../src/validate/validate-schema.js';
import { fixture } from '../helpers.js';

const spec = loadSpec(fixture('petstore-30.yaml'));

describe('validateSchema', () => {
  it('passes a value that matches a component schema', () => {
    expect(validateSchema(spec, { id: 1, name: 'Rex' }, 'Pet')).toEqual({ ok: true, errors: [] });
  });

  it('reports errors with the component location', () => {
    expect(validateSchema(spec, { id: 1 }, 'Pet').errors).toEqual([
      { kind: 'body', instancePath: '$.name', message: 'is required but missing', specPointer: 'test/fixtures/petstore-30.yaml#/components/schemas/Pet' },
    ]);
  });

  it('applies strict mode', () => {
    expect(validateSchema(spec, { id: 1, name: 'Rex', extra: 1 }, 'Pet', { strict: true }).ok).toBe(false);
  });

  it('throws for an unknown schema name', () => {
    expect(() => validateSchema(spec, {}, 'Nope')).toThrow('Schema "Nope" is not in components.schemas of test/fixtures/petstore-30.yaml. Available schemas: Pet, Error');
  });
  it('checks a 3.1 component schema that has its own $id', () => {
    const spec31 = loadSpec({
      openapi: '3.1.0',
      paths: {},
      components: { schemas: { Pet: { $id: 'https://example.com/pet', type: 'object', required: ['id'], properties: { id: { type: 'integer' } } } } },
    });

    expect(validateSchema(spec31, { id: 1 }, 'Pet').ok).toBe(true);
    expect(validateSchema(spec31, { id: 'x' }, 'Pet').errors).toMatchObject([{ instancePath: '$.id', message: 'must be integer, received "x" (string)' }]);
    expect(validateSchema(spec31, { id: 1, extra: 1 }, 'Pet', { strict: true }).errors).toMatchObject([{ instancePath: '$.extra' }]);
  });
});
