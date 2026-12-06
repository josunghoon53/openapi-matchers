import { describe, expect, it } from 'vitest';

import { loadSpec, SpecError } from '../../src/spec/load-spec.js';
import { fixture } from '../helpers.js';

describe('loadSpec', () => {
  it('reads a YAML file and detects OpenAPI 3.0', () => {
    const spec = loadSpec(fixture('petstore-30.yaml'));

    expect(spec.version).toBe('3.0');
    expect(spec.name).toBe('petstore-30.yaml');
    expect(Object.keys(spec.document.paths ?? {})).toContain('/pets/{petId}');
  });

  it('detects OpenAPI 3.1', () => {
    expect(loadSpec(fixture('minimal-31.yaml')).version).toBe('3.1');
  });

  it('converts 3.0 schemas while loading', () => {
    const spec = loadSpec(fixture('petstore-30.yaml'));
    expect(spec.document.components?.schemas.Pet.properties.tag).toEqual({ type: ['string', 'null'] });
  });

  it('follows a $ref to another file, including one that refers to itself', () => {
    const spec = loadSpec(fixture('petstore-30.yaml'));
    const owner = spec.resolveRef(spec.document.components?.schemas.Pet.properties.owner.$ref) as Record<string, any>;

    expect(owner.required).toEqual(['name']);
    expect(spec.resolveRef(owner.properties.friend.$ref)).toBe(owner);
  });

  it('compiles schemas that use references in other files', () => {
    const spec = loadSpec(fixture('petstore-30.yaml'));
    const validate = spec.ajv.compile(spec.document.components?.schemas.Pet);

    expect(validate({ id: 1, name: 'Rex', owner: { name: 'Kim', friend: { name: 'Lee' } } })).toBe(true);
    expect(validate({ id: 1, name: 'Rex', owner: { friend: {} } })).toBe(false);
  });

  it('accepts an object and leaves it unchanged', () => {
    const source = { openapi: '3.0.3', info: { title: 't', version: '1' }, paths: {}, components: { schemas: { A: { type: 'string', nullable: true } } } };
    const spec = loadSpec(source);

    expect(spec.name).toBe('spec');
    expect(source.components.schemas.A).toEqual({ type: 'string', nullable: true });
  });

  it('rejects Swagger 2.0', () => {
    expect(() => loadSpec({ swagger: '2.0' })).toThrow(/Swagger 2\.0/);
  });

  it('rejects a document without a supported version', () => {
    expect(() => loadSpec({ openapi: '4.0.0' })).toThrow(SpecError);
  });

  it('rejects a missing file', () => {
    expect(() => loadSpec('does-not-exist.yaml')).toThrow(/not found/);
  });

  it('rejects a reference to another file in an object spec', () => {
    expect(() => loadSpec({ openapi: '3.1.0', components: { schemas: { A: { $ref: './a.yaml' } } } })).toThrow(/file path/);
  });
});
