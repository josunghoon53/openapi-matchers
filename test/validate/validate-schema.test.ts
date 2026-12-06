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
      { kind: 'body', instancePath: '$.name', message: 'is required but missing', specPointer: 'petstore-30.yaml#/components/schemas/Pet' },
    ]);
  });

  it('applies strict mode', () => {
    expect(validateSchema(spec, { id: 1, name: 'Rex', extra: 1 }, 'Pet', { strict: true }).ok).toBe(false);
  });

  it('throws for an unknown schema name', () => {
    expect(() => validateSchema(spec, {}, 'Nope')).toThrow('Schema "Nope" is not in components.schemas of petstore-30.yaml. Available schemas: Pet, Error');
  });
});
