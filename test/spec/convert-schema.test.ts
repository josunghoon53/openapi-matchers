import { describe, expect, it } from 'vitest';

import { convertOpenApi30Schemas } from '../../src/spec/convert-schema.js';

const convert = <T>(value: T): T => {
  convertOpenApi30Schemas(value);
  return value;
};

describe('convertOpenApi30Schemas', () => {
  it('adds "null" to the type of a nullable schema', () => {
    expect(convert({ type: 'string', nullable: true })).toEqual({ type: ['string', 'null'] });
  });

  it('adds null to the enum of a nullable schema', () => {
    expect(convert({ type: 'string', enum: ['a'], nullable: true })).toEqual({ type: ['string', 'null'], enum: ['a', null] });
  });

  it('wraps a nullable schema without a type in anyOf', () => {
    expect(convert({ $ref: '#/x', nullable: true })).toEqual({ anyOf: [{ $ref: '#/x' }, { type: 'null' }] });
  });

  it('wraps a nullable schema with a type in anyOf when it also uses allOf, oneOf, anyOf or $ref', () => {
    expect(convert({ type: 'object', nullable: true, allOf: [{ $ref: '#/Owner' }] })).toEqual({
      anyOf: [{ type: 'object', allOf: [{ $ref: '#/Owner' }] }, { type: 'null' }],
    });
    expect(convert({ type: 'object', nullable: true, $ref: '#/Owner' })).toEqual({
      anyOf: [{ type: 'object', $ref: '#/Owner' }, { type: 'null' }],
    });
  });

  it('removes nullable: false', () => {
    expect(convert({ type: 'string', nullable: false })).toEqual({ type: 'string' });
  });

  it('turns boolean exclusive limits into numbers', () => {
    expect(convert({ type: 'number', minimum: 5, exclusiveMinimum: true, maximum: 9, exclusiveMaximum: false })).toEqual({
      type: 'number',
      exclusiveMinimum: 5,
      maximum: 9,
    });
  });

  it('converts nested schemas, including a property named like a keyword', () => {
    const schema = convert({ type: 'object', properties: { enum: { type: 'string', nullable: true } } });
    expect(schema.properties.enum).toEqual({ type: ['string', 'null'] });
  });

  it('leaves example data alone', () => {
    expect(convert({ type: 'object', example: { nullable: true } })).toEqual({ type: 'object', example: { nullable: true } });
  });
  it('converts schemas under a "default" response but leaves a schema default value alone', () => {
    const document = convert({
      responses: {
        default: {
          content: {
            'application/json': {
              schema: { type: 'number', minimum: 0, exclusiveMinimum: true, nullable: true, default: { nullable: true } },
            },
          },
        },
      },
    });

    expect(document.responses.default.content['application/json'].schema).toEqual({
      type: ['number', 'null'],
      exclusiveMinimum: 0,
      default: { nullable: true },
    });
  });
});
