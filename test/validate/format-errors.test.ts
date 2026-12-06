import { describe, expect, it } from 'vitest';

import { loadSpec } from '../../src/spec/load-spec.js';
import { formatAjvErrors, type FormattedError } from '../../src/validate/format-errors.js';
import { fixture } from '../helpers.js';

const spec = loadSpec({
  openapi: '3.1.0',
  info: { title: 't', version: '1' },
  paths: {},
  components: {
    schemas: {
      Cat: { type: 'object', required: ['kind', 'meow'], properties: { kind: { const: 'Cat' }, meow: { type: 'boolean' } } },
      Dog: { type: 'object', required: ['kind', 'bark'], properties: { kind: { const: 'Dog' }, bark: { type: 'boolean' } } },
      Pet: {
        oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }],
        discriminator: { propertyName: 'kind' },
      },
      LoosePet: { oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }] },
      Either: { oneOf: [{ type: 'string' }, { type: 'string', maxLength: 3 }] },
      Owner: { type: 'object', required: ['a', 'b'], properties: { a: { type: 'string' }, b: { type: 'string' } } },
      OwnerOrText: { anyOf: [{ $ref: '#/components/schemas/Owner' }, { type: 'string' }] },
      MaybeOwner: { anyOf: [{ $ref: '#/components/schemas/Owner' }, { type: 'null' }] },
      IdShape: {
        oneOf: [
          { $id: 'https://example.com/square', type: 'object', required: ['side'], properties: { side: { type: 'number' } } },
          { $id: 'https://example.com/circle', type: 'object', required: ['radius', 'center'], properties: { radius: { type: 'number' } } },
        ],
      },
      NullableLoosePet: { anyOf: [{ $ref: '#/components/schemas/LoosePet' }, { type: 'null' }] },
      TwoChoices: {
        allOf: [
          { oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }] },
          { oneOf: [{ type: 'object', required: ['x'] }, { type: 'object', required: ['y'] }] },
        ],
      },
      PetWithValue: {
        type: 'object',
        properties: { v: { oneOf: [{ type: 'string' }, { type: 'integer' }] } },
        oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }],
      },
      Base: { type: 'object', required: ['id'], properties: { id: { type: 'integer' } } },
      BasedPet: { allOf: [{ $ref: '#/components/schemas/Base' }, { oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }] }] },
      IdPet: {
        type: 'object',
        required: ['id'],
        properties: { id: { type: 'integer' } },
        oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }],
      },
      SharedBasePet: {
        allOf: [
          { $ref: '#/components/schemas/Base' },
          { oneOf: [{ allOf: [{ $ref: '#/components/schemas/Base' }, { $ref: '#/components/schemas/Cat' }] }, { $ref: '#/components/schemas/Dog' }] },
        ],
      },
      OwnerOrMany: {
        oneOf: [
          { anyOf: [{ $ref: '#/components/schemas/Owner' }, { type: 'string' }] },
          { type: 'object', required: ['v', 'w', 'x', 'y', 'z'] },
        ],
      },
      Total: { type: 'object', properties: { total: { type: 'integer' } } },
      Page: {
        allOf: [
          { $ref: '#/components/schemas/Total' },
          { type: 'object', additionalProperties: false, properties: { data: { type: 'array' } } },
        ],
      },
      ClosedPet: { type: 'object', additionalProperties: false, properties: { name: { type: 'string' } } },
      ClosedDog: { allOf: [{ $ref: '#/components/schemas/ClosedPet' }, { type: 'object', properties: { bark: { type: 'boolean' } } }] },
      Kennel: {
        type: 'object',
        properties: { pet: { $ref: '#/components/schemas/ClosedPet' }, dogs: { type: 'array', items: { $ref: '#/components/schemas/ClosedDog' } } },
      },
      PetHolder: {
        allOf: [{ type: 'object', properties: { pet: { $ref: '#/components/schemas/ClosedPet' } } }, { type: 'object', properties: { tag: { type: 'string' } } }],
      },
      DogOrText: {
        allOf: [{ oneOf: [{ $ref: '#/components/schemas/ClosedPet' }, { type: 'string' }] }, { type: 'object', properties: { bark: { type: 'boolean' } } }],
      },
      MaybeDog: { anyOf: [{ type: 'null' }, { $ref: '#/components/schemas/ClosedDog' }, { type: 'string' }] },
      DogsContaining: { type: 'array', contains: { $ref: '#/components/schemas/ClosedDog' } },
      DogsUnevaluated: { type: 'array', unevaluatedItems: { $ref: '#/components/schemas/ClosedDog' } },
      DogMap: { type: 'object', unevaluatedProperties: { $ref: '#/components/schemas/ClosedDog' } },
      Box: {
        type: 'object',
        required: ['size'],
        additionalProperties: false,
        properties: {
          size: { type: 'integer' },
          color: { enum: ['red', 'blue'] },
          id: { type: 'string', format: 'uuid' },
          pet: { $ref: '#/components/schemas/Pet' },
          loose: { $ref: '#/components/schemas/LoosePet' },
        },
      },
    },
  },
});

const HINT =
  'is not allowed by the schema (additionalProperties: false in an allOf member also rejects the properties of the other members; use strict: true, or unevaluatedProperties: false in OpenAPI 3.1, instead)';

/** The path and message of each error; where the schema is has tests of its own. */
const withoutLocations = (errors: FormattedError[]) => errors.map(({ instancePath, message }) => ({ instancePath, message }));

const errorsFor = (schemaName: string, value: unknown, strict = false) => {
  const schema = spec.document.components?.schemas[schemaName];
  const validate = spec.compile(schema);
  validate(value);
  return withoutLocations(formatAjvErrors(spec, validate.errors ?? [], { schema, strict }));
};

describe('formatAjvErrors', () => {
  it('points a missing property at the property itself', () => {
    expect(errorsFor('Box', {})).toEqual([{ instancePath: '/size', message: 'is required but missing' }]);
  });

  it('describes type, enum, format and additional property errors', () => {
    expect(errorsFor('Box', { size: '3', color: 'green', id: 'x', extra: 1 })).toEqual([
      { instancePath: '/extra', message: 'is not allowed by the schema' },
      { instancePath: '/size', message: 'must be integer, received "3" (string)' },
      { instancePath: '/color', message: 'must be one of ["red","blue"], received "green" (string)' },
      { instancePath: '/id', message: 'must match format "uuid", received "x" (string)' },
    ]);
  });

  it('uses the discriminator to show only the named branch', () => {
    expect(errorsFor('Box', { size: 1, pet: { kind: 'Dog', bark: 'yes' } })).toEqual([
      { instancePath: '/pet', message: 'does not match any oneOf schema; closest is Dog' },
      { instancePath: '/pet/bark', message: 'must be boolean, received "yes" (string)' },
    ]);
  });

  it('shows the branch with the fewest errors without a discriminator (issue #257)', () => {
    expect(errorsFor('Box', { size: 1, loose: { kind: 'Dog', bark: 1 } })).toEqual([
      { instancePath: '/loose', message: 'does not match any oneOf schema; closest is Dog' },
      { instancePath: '/loose/bark', message: 'must be boolean, received 1 (number)' },
    ]);
  });

  it('explains a value that matches more than one oneOf branch', () => {
    expect(errorsFor('Either', 'ab')).toEqual([
      { instancePath: '', message: 'matches more than one oneOf schema (oneOf[0], oneOf[1]); it must match exactly one' },
    ]);
  });
  it('keeps errors from keywords next to a failed oneOf', () => {
    expect(errorsFor('IdPet', { kind: 'Cat', meow: 'x' })).toEqual([
      { instancePath: '', message: 'does not match any oneOf schema; closest is Cat' },
      { instancePath: '/meow', message: 'must be boolean, received "x" (string)' },
      { instancePath: '/id', message: 'is required but missing' },
    ]);
    expect(errorsFor('BasedPet', { id: 'abc' })).toContainEqual({ instancePath: '/id', message: 'must be integer, received "abc" (string)' });
  });
  it('does not pick a branch whose type does not fit the value as the closest', () => {
    expect(errorsFor('OwnerOrText', {})).toEqual([
      { instancePath: '', message: 'does not match any anyOf schema; closest is Owner' },
      { instancePath: '/a', message: 'is required but missing' },
      { instancePath: '/b', message: 'is required but missing' },
    ]);
  });

  it('reports the non-null branch directly for a nullable anyOf', () => {
    expect(errorsFor('MaybeOwner', {})).toEqual([
      { instancePath: '/a', message: 'is required but missing' },
      { instancePath: '/b', message: 'is required but missing' },
    ]);
  });
  it('compares oneOf branches that have their own $id', () => {
    expect(errorsFor('IdShape', {})).toEqual([
      { instancePath: '', message: 'does not match any oneOf schema; closest is oneOf[0]' },
      { instancePath: '/side', message: 'is required but missing' },
    ]);
  });
  it('formats a oneOf nested in a nullable anyOf at the same path only once', () => {
    const expected = [
      { instancePath: '', message: 'does not match any oneOf schema; closest is Cat' },
      { instancePath: '/meow', message: 'must be boolean, received "x" (string)' },
    ];
    expect(errorsFor('NullableLoosePet', { kind: 'Cat', meow: 'x' })).toEqual(expected);

    const spec30 = loadSpec({
      openapi: '3.0.3',
      paths: {},
      components: {
        schemas: {
          Cat: { type: 'object', required: ['kind', 'meow'], properties: { kind: { enum: ['Cat'] }, meow: { type: 'boolean' } } },
          Dog: { type: 'object', required: ['kind', 'bark'], properties: { kind: { enum: ['Dog'] }, bark: { type: 'boolean' } } },
          Pet: { nullable: true, oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }] },
        },
      },
    });
    const validate = spec30.compile(spec30.document.components?.schemas.Pet);
    validate({ kind: 'Cat', meow: 'x' });
    expect(withoutLocations(formatAjvErrors(spec30, validate.errors ?? []))).toEqual(expected);
  });

  it('formats two independent oneOfs at the same path', () => {
    expect(errorsFor('TwoChoices', {})).toEqual([
      { instancePath: '', message: 'does not match any oneOf schema; closest is Cat' },
      { instancePath: '/kind', message: 'is required but missing' },
      { instancePath: '/meow', message: 'is required but missing' },
      { instancePath: '', message: 'does not match any oneOf schema; closest is oneOf[0]' },
      { instancePath: '/x', message: 'is required but missing' },
    ]);
  });

  it('formats a oneOf in a property next to a failed oneOf on the object', () => {
    expect(errorsFor('PetWithValue', { v: 1.5 })).toEqual([
      { instancePath: '', message: 'does not match any oneOf schema; closest is Cat' },
      { instancePath: '/kind', message: 'is required but missing' },
      { instancePath: '/meow', message: 'is required but missing' },
      { instancePath: '/v', message: 'does not match any oneOf schema; closest is oneOf[0]' },
      { instancePath: '/v', message: 'must be string, received 1.5 (number)' },
    ]);
  });

  it('explains that additionalProperties: false in an allOf member rejects the other members (issue #296)', () => {
    expect(errorsFor('Page', { total: 1, data: [] })).toEqual([
      {
        instancePath: '/total',
        message:
          'is not allowed by the schema (additionalProperties: false in an allOf member also rejects the properties of the other members; use strict: true, or unevaluatedProperties: false in OpenAPI 3.1, instead)',
      },
    ]);
  });

  it('gives the allOf hint only where the closed schema is reached through an allOf', () => {
    const hint =
      'is not allowed by the schema (additionalProperties: false in an allOf member also rejects the properties of the other members; use strict: true, or unevaluatedProperties: false in OpenAPI 3.1, instead)';

    // ClosedPet is an allOf member of ClosedDog, but here it is used directly.
    expect(errorsFor('ClosedPet', { name: 'a', extra: 1 })).toEqual([{ instancePath: '/extra', message: 'is not allowed by the schema' }]);
    expect(errorsFor('ClosedDog', { name: 'a', bark: true })).toEqual([{ instancePath: '/bark', message: hint }]);
    expect(errorsFor('Kennel', { pet: { extra: 1 }, dogs: [{ bark: true }] })).toEqual([
      { instancePath: '/pet/extra', message: 'is not allowed by the schema' },
      { instancePath: '/dogs/0/bark', message: hint },
    ]);
  });

  it.each([
    ['contains', 'DogsContaining', [{ bark: true }], '/0'],
    ['unevaluatedItems', 'DogsUnevaluated', [{ bark: true }], '/0'],
    ['unevaluatedProperties', 'DogMap', { k: { bark: true } }, '/k'],
  ])('gives the allOf hint for a schema reached through %s', (_, schemaName, value, path) => {
    expect(errorsFor(schemaName, value)).toContainEqual({
      instancePath: `${path}/bark`,
      message:
        'is not allowed by the schema (additionalProperties: false in an allOf member also rejects the properties of the other members; use strict: true, or unevaluatedProperties: false in OpenAPI 3.1, instead)',
    });
  });

  it('gives no allOf hint for a closed schema used as a property inside an allOf member', () => {
    expect(errorsFor('PetHolder', { pet: { name: 'a', extra: 1 } })).toEqual([{ instancePath: '/pet/extra', message: 'is not allowed by the schema' }]);
  });

  it('gives the allOf hint for a closed schema reached through a oneOf or anyOf', () => {
    expect(errorsFor('DogOrText', { bark: true })).toContainEqual({ instancePath: '/bark', message: HINT });
    expect(errorsFor('MaybeDog', { bark: true })).toContainEqual({ instancePath: '/bark', message: HINT });
  });

  it('ends the allOf hint walk in a schema that refers to itself', () => {
    const cyclic = loadSpec({
      openapi: '3.1.0',
      components: {
        schemas: {
          A: { $ref: '#/components/schemas/B' },
          B: { oneOf: [{ $ref: '#/components/schemas/A' }, { allOf: [{ $ref: '#/components/schemas/A' }] }], properties: { x: { $ref: '#/components/schemas/A' } } },
        },
      },
    });
    const error = { keyword: 'additionalProperties', instancePath: '/x/x/x', schemaPath: '#', params: { additionalProperty: 'q' }, parentSchema: {}, data: {} };

    expect(formatAjvErrors(cyclic, [error], { schema: cyclic.document.components?.schemas.A })).toEqual([
      { instancePath: '/x/x/x/q', message: 'is not allowed by the schema' },
    ]);
  });

  it('does not suggest strict: true in strict mode', () => {
    expect(errorsFor('ClosedDog', { name: 'a', bark: true }, true)).toEqual([
      {
        instancePath: '/bark',
        message:
          'is not allowed by the schema (additionalProperties: false in an allOf member also rejects the properties of the other members; strict mode already reports undocumented properties, so leave it out, or use unevaluatedProperties: false in OpenAPI 3.1 instead)',
      },
    ]);
  });

  it('keeps an error next to a oneOf when an unselected branch shares its schema', () => {
    expect(errorsFor('SharedBasePet', { id: 'abc' })).toEqual([
      { instancePath: '/id', message: 'must be integer, received "abc" (string)' },
      { instancePath: '', message: 'does not match any oneOf schema; closest is Dog' },
      { instancePath: '/kind', message: 'is required but missing' },
      { instancePath: '/bark', message: 'is required but missing' },
    ]);
  });

  it('ranks a branch by its own type, not by the type of a nested branch', () => {
    expect(errorsFor('OwnerOrMany', {})).toEqual([
      { instancePath: '', message: 'does not match any oneOf schema; closest is oneOf[0]' },
      { instancePath: '', message: 'does not match any anyOf schema; closest is Owner' },
      { instancePath: '/a', message: 'is required but missing' },
      { instancePath: '/b', message: 'is required but missing' },
    ]);
  });

  it('follows a discriminator mapping that points to a whole file', () => {
    const fileSpec = loadSpec(fixture('discriminator/api.yaml'));
    const validate = fileSpec.compile(fileSpec.document.components?.schemas.Pet);
    validate({ petType: 'cat' });
    expect(withoutLocations(formatAjvErrors(fileSpec, validate.errors ?? []))).toEqual([
      { instancePath: '', message: 'does not match any oneOf schema; closest is cat.yaml' },
      { instancePath: '/name', message: 'is required but missing' },
      { instancePath: '/meow', message: 'is required but missing' },
      { instancePath: '/lives', message: 'is required but missing' },
    ]);
  });

  describe('where the rejecting schema is', () => {
    it('names the schema in components that a $ref led to', () => {
      const schema = { type: 'object', properties: { owner: { $ref: `${spec.rootKey}#/components/schemas/Owner` } } };
      const validate = spec.compile(schema);
      validate({ owner: {} });

      expect(formatAjvErrors(spec, validate.errors ?? [], { schema })).toEqual([
        { instancePath: '/owner/a', message: 'is required but missing', schemaPointer: 'spec#/components/schemas/Owner' },
        { instancePath: '/owner/b', message: 'is required but missing', schemaPointer: 'spec#/components/schemas/Owner' },
      ]);
    });

    it('names a 3.0 nullable schema by its place in the file, not by the anyOf that conversion wrapped it in', () => {
      const spec30 = loadSpec({
        openapi: '3.0.3',
        info: { title: 't', version: '1' },
        paths: {},
        components: {
          schemas: {
            Base: { type: 'object' },
            Pet: { nullable: true, allOf: [{ $ref: '#/components/schemas/Base' }], required: ['name'] },
          },
        },
      });
      const schema = spec30.document.components?.schemas.Pet;
      const validate = spec30.compile(schema);
      validate({});

      expect(formatAjvErrors(spec30, validate.errors ?? [], { schema })).toEqual([
        { instancePath: '/name', message: 'is required but missing', schemaPointer: 'spec#/components/schemas/Pet' },
      ]);
    });

    it('leaves it out for a schema that is not part of the spec', () => {
      const schema = { type: 'object', required: ['name'] };
      const validate = spec.compile(schema);
      validate({});

      expect(formatAjvErrors(spec, validate.errors ?? [], { schema })).toEqual([{ instancePath: '/name', message: 'is required but missing' }]);
    });

    it('names a schema in another file by its path from the working directory', () => {
      const fileSpec = loadSpec(fixture('discriminator/api.yaml'));
      const validate = fileSpec.compile(fileSpec.document.components?.schemas.Pet);
      validate({ petType: 'cat' });

      expect(formatAjvErrors(fileSpec, validate.errors ?? []).map((error) => error.schemaPointer)).toEqual([
        'test/fixtures/discriminator/api.yaml#/components/schemas/Pet',
        'test/fixtures/discriminator/cat.yaml#',
        'test/fixtures/discriminator/cat.yaml#',
        'test/fixtures/discriminator/cat.yaml#',
      ]);
    });
  });
});
