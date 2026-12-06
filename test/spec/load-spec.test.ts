import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { loadSpec, SpecError } from '../../src/spec/load-spec.js';
import { fixture } from '../helpers.js';

describe('loadSpec', () => {
  it('reads a YAML file and detects OpenAPI 3.0', () => {
    const spec = loadSpec(fixture('petstore-30.yaml'));

    expect(spec.version).toBe('3.0');
    expect(spec.name).toBe('test/fixtures/petstore-30.yaml');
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
    const validate = spec.compile(spec.document.components?.schemas.Pet);

    expect(validate({ id: 1, name: 'Rex', owner: { name: 'Kim', friend: { name: 'Lee' } } })).toBe(true);
    expect(validate({ id: 1, name: 'Rex', owner: { friend: {} } })).toBe(false);
  });

  // Windows short paths such as C:\Users\RUNNER~1 put a "~" in the file URL, which Node writes as %7E.
  it('compiles schemas when the spec path contains "~"', () => {
    const directory = mkdtempSync(join(tmpdir(), 'om-tilde-'));
    try {
      const folder = join(directory, 'RUN~1');
      cpSync(fixture('petstore-30.yaml'), join(folder, 'petstore-30.yaml'));
      cpSync(fixture('owner.yaml'), join(folder, 'owner.yaml'));
      const spec = loadSpec(join(folder, 'petstore-30.yaml'));
      const validate = spec.compile(spec.document.components?.schemas.Pet);

      expect(validate({ id: 1, name: 'Rex', owner: { name: 'Kim' } })).toBe(true);
      expect(validate({ id: 'one', name: 'Rex' })).toBe(false);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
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

  describe('top-level structure', () => {
    it('rejects a 3.0 document without paths', () => {
      expect(() => loadSpec({ openapi: '3.0.0' })).toThrow(/"paths"/);
      expect(() => loadSpec({ openapi: '3.0.3', paths: [] })).toThrow(SpecError);
    });

    it('accepts a 3.1 document with only components or webhooks, and rejects one with none of them', () => {
      expect(() => loadSpec({ openapi: '3.1.0', components: {} })).not.toThrow();
      expect(() => loadSpec({ openapi: '3.1.0', webhooks: {} })).not.toThrow();
      expect(() => loadSpec({ openapi: '3.1.0', info: { title: 't', version: '1' } })).toThrow(/"paths", "components" or "webhooks"/);
    });

    it('does not require info', () => {
      expect(() => loadSpec({ openapi: '3.0.3', paths: {} })).not.toThrow();
    });

    it('rejects an unknown top-level field, but accepts x- extensions', () => {
      expect(() => loadSpec({ openapi: '3.0.3', paths: {}, invalidField: {} })).toThrow(/"invalidField"/);
      expect(() => loadSpec({ openapi: '3.0.3', paths: {}, 'x-internal': true })).not.toThrow();
    });

    it('checks top-level fields against the document version', () => {
      expect(() => loadSpec({ openapi: '3.0.3', paths: {}, webhooks: {} })).toThrow(/"webhooks"/);
      expect(() => loadSpec({ openapi: '3.1.0', paths: {}, webhooks: {}, jsonSchemaDialect: 'x' })).not.toThrow();
      expect(() => loadSpec({ openapi: '3.1.0', paths: {}, $self: 'https://e.com/api' })).toThrow(/"\$self"/);
      expect(() => loadSpec({ openapi: '3.2.0', paths: {}, $self: 'https://e.com/api' })).not.toThrow();
    });
  });

  describe('$ref in example data', () => {
    it('leaves $ref keys in examples, defaults, enum and const values alone', () => {
      const spec = loadSpec(fixture('example-refs.yaml'));
      const media = (spec.document.paths as any)['/things'].get.responses['200'].content['application/json'];

      expect(media.example).toEqual({ $ref: './does-not-exist.yaml' });
      expect(media.examples.inline.value).toEqual({ $ref: './missing-value.yaml' });
      expect(media.schema.default).toEqual({ $ref: './missing-default.yaml' });
      expect(media.schema.examples).toEqual([{ $ref: './missing-schema-examples.yaml' }]);
      expect(media.schema.const).toEqual({ $ref: './missing-const.yaml' });
      expect(media.schema.enum).toEqual([{ $ref: './missing-enum.yaml' }]);
    });

    it('still rewrites a reference to an Example Object and to a property named like a keyword', () => {
      const spec = loadSpec(fixture('example-refs.yaml'));
      const media = (spec.document.paths as any)['/things'].get.responses['200'].content['application/json'];

      expect(media.examples.shared.$ref).toBe(`${spec.rootKey}#/components/examples/Shared`);
      expect(spec.resolveRef(media.examples.shared.$ref)).toEqual({ value: { $ref: './missing-shared-value.yaml' } });
      expect(media.schema.properties.default.$ref).toBe(`${spec.rootKey}#/components/schemas/Thing`);
    });

    it('accepts an object spec whose example data contains a $ref to a file', () => {
      const source = {
        openapi: '3.0.3',
        paths: {},
        components: { schemas: { A: { type: 'object', example: { $ref: './a.yaml' }, default: { $ref: './b.yaml' } } } },
      };
      expect(() => loadSpec(source)).not.toThrow();
    });
  });

  it('throws a SpecError for a path that is a directory', () => {
    expect(() => loadSpec('./')).toThrow(SpecError);
    expect(() => loadSpec('./')).toThrow(/^Could not read .*EISDIR/);
  });

  describe('schemas with their own $id', () => {
    it('resolves a "#..." reference against the nearest $id, not the file', () => {
      const spec = loadSpec(fixture('schema-id.yaml'));
      const tagged = spec.document.components?.schemas.Tagged;

      expect(tagged.properties.tag.$ref).toBe('https://e.com/tagged#/$defs/Tag');
      expect(spec.compile(tagged)({ tag: 'ab' })).toBe(true);
      expect(spec.compile(tagged)({ tag: 'a' })).toBe(false);
    });

    it('compiles a part of such a schema, and a schema that refers to it', () => {
      const spec = loadSpec(fixture('schema-id.yaml'));
      const schemas = spec.document.components?.schemas;

      expect(spec.compile(schemas.Tagged.properties.tag)('a')).toBe(false);
      expect(spec.resolveRef(schemas.Tagged.properties.tag.$ref)).toEqual({ type: 'string', minLength: 2 });
      expect(spec.compile(schemas.Wrapper)({ tagged: { tag: 'a' } })).toBe(false);
      expect(spec.compile(schemas.Wrapper)({ tagged: { tag: 'ab' } })).toBe(true);
    });

    it('resolves a "#/components/..." reference against the document when the $id schema has no such part', () => {
      const spec = loadSpec(fixture('schema-id/document-refs.yaml'));
      const schemas = spec.document.components?.schemas;

      expect(schemas.Pet.properties.owner.$ref).toBe(`${spec.rootKey}#/components/schemas/Owner`);
      expect(spec.compile(schemas.Pet)({ owner: { name: 'a' }, friend: { nick: 'b' } })).toBe(true);
      expect(spec.compile(schemas.Pet)({ owner: {} })).toBe(false);
      expect(spec.compile(schemas.Pet)({ friend: {} })).toBe(false);
    });

    it('ignores $id in OpenAPI 3.0, whose Schema Object has no $id', () => {
      const spec = loadSpec(fixture('schema-id/document-refs-30.yaml'));
      const pet = spec.document.components?.schemas.Pet;

      expect(pet.properties.owner.$ref).toBe(`${spec.rootKey}#/components/schemas/Owner`);
      expect(spec.compile(pet)({ owner: { name: 'a' } })).toBe(true);
      expect(spec.compile(pet)({ owner: {} })).toBe(false);
    });

    it('resolves a "#..." reference inside a schema with an $id against that schema in 3.1, but against the document in 3.0', () => {
      const source = (openapi: string) => ({
        openapi,
        paths: {},
        components: {
          schemas: { Tagged: { $id: 'https://e.com/tagged', properties: { tag: { $ref: '#/$defs/Tag' } }, $defs: { Tag: { type: 'string' } } } },
        },
      });
      const spec31 = loadSpec(source('3.1.0'));
      const spec30 = loadSpec(source('3.0.3'));

      expect(spec31.compile(spec31.document.components?.schemas.Tagged)({ tag: 'a' })).toBe(true);
      // The document has no $defs.
      expect(() => spec30.compile(spec30.document.components?.schemas.Tagged)).toThrow(/can't resolve reference .*#\/\$defs\/Tag/);
    });

    it('resolves such references in an object spec with a relative $id', () => {
      const spec = loadSpec({
        openapi: '3.1.0',
        components: {
          schemas: {
            Pet: { $id: 'Pet', type: 'object', properties: { owner: { $ref: '#/components/schemas/Owner' } } },
            Owner: { type: 'object', required: ['name'] },
          },
        },
      });
      const pet = spec.document.components?.schemas.Pet;

      expect(spec.compile(pet)({ owner: { name: 'a' } })).toBe(true);
      expect(spec.compile(pet)({ owner: {} })).toBe(false);
    });

    it('loads a file that a schema with an absolute $id refers to with a relative path', () => {
      const spec = loadSpec(fixture('schema-id/file-ref.yaml'));
      const pet = spec.document.components?.schemas.Pet;

      expect(pet.properties.owner.$ref).toMatch(/^file:.*\/schema-id\/owner\.yaml$/);
      expect(spec.compile(pet)({ owner: { name: 'a' } })).toBe(true);
      expect(spec.compile(pet)({ owner: {} })).toBe(false);
    });

    it.each(['3.0.3', '3.1.0'])('compiles an inline schema with an $id and an $anchor under a path (%s)', (openapi) => {
      const schema = {
        $id: 'https://e.com/inline',
        type: 'object',
        required: ['n'],
        properties: { o: { $ref: '#name' } },
        $defs: { N: { $anchor: 'name', type: 'string' } },
      };
      const response = { description: 'ok', content: { 'application/json': { schema } } };
      const spec = loadSpec({ openapi, paths: { '/pets/{id}': { get: { responses: { 200: response } } } } });
      const operation: any = spec.document.paths?.['/pets/{id}']?.get;
      const compiled = spec.compile(operation.responses[200].content['application/json'].schema);

      expect(compiled({ n: 1, o: 'x' })).toBe(true);
      expect(compiled({ o: 'x' })).toBe(false);
      expect(compiled({ n: 1, o: 1 })).toBe(false);
    });

    it('finds an inline schema under a path by its $id from another schema', () => {
      const schema = { $id: 'https://e.com/inline', type: 'object', required: ['n'] };
      const response = { description: 'ok', content: { 'application/json': { schema } } };
      const spec = loadSpec({
        openapi: '3.1.0',
        paths: { '/pets': { get: { responses: { 200: response } } } },
        components: { schemas: { Wrapper: { properties: { inner: { $ref: 'https://e.com/inline' } } } } },
      });

      expect(spec.compile(spec.document.components?.schemas.Wrapper)({ inner: { n: 1 } })).toBe(true);
      expect(spec.compile(spec.document.components?.schemas.Wrapper)({ inner: {} })).toBe(false);
    });

    it.each([
      ['inside', { $id: 'https://e.com/a', properties: { s: { $ref: 'https://json-schema.org/draft/2020-12/schema' } } }],
      ['outside', { properties: { s: { $ref: 'https://json-schema.org/draft/2020-12/schema' } } }],
    ])('leaves a reference to a schema that Ajv knows, such as the meta-schema, to Ajv (%s a schema with an $id)', (_, schema) => {
      const spec = loadSpec({ openapi: '3.1.0', components: { schemas: { A: schema } } });
      const a = spec.document.components?.schemas.A;

      expect(a.properties.s.$ref).toBe('https://json-schema.org/draft/2020-12/schema');
      expect(spec.compile(a)({ s: { type: 'string' } })).toBe(true);
      expect(spec.compile(a)({ s: { type: 1 } })).toBe(false);
    });

    it('still rejects an absolute reference that is neither a known schema nor a local file', () => {
      const source = { openapi: '3.1.0', components: { schemas: { A: { $id: 'https://e.com/a', properties: { s: { $ref: 'https://e.com/other' } } } } } };

      expect(() => loadSpec(source)).toThrow(SpecError);
    });

    it('loads a 3.0 spec in which two schemas have the same $id', () => {
      const spec = loadSpec({
        openapi: '3.0.3',
        paths: {},
        components: {
          schemas: {
            A: { $id: 'X', type: 'object', properties: { b: { $ref: '#/components/schemas/B' } } },
            B: { $id: 'X', type: 'object', required: ['n'] },
          },
        },
      });

      expect(spec.compile(spec.document.components?.schemas.A)({ b: { n: 1 } })).toBe(true);
      expect(spec.compile(spec.document.components?.schemas.A)({ b: {} })).toBe(false);
    });

    it.each([
      ['with', { $id: 'https://e.com/pet' }],
      ['without', {}],
    ])('loads a spec in which a "#..." reference %s an $id points to nothing, and fails only where it is used', (_, id) => {
      const spec = loadSpec({
        openapi: '3.1.0',
        components: {
          schemas: {
            Pet: { ...id, properties: { owner: { $ref: '#/components/schemas/Nope' } } },
            Plain: { type: 'object' },
          },
        },
      });

      expect(spec.compile(spec.document.components?.schemas.Plain)({})).toBe(true);
      expect(() => spec.compile(spec.document.components?.schemas.Pet)).toThrow(/can't resolve reference .*#\/components\/schemas\/Nope/);
    });
  });

  describe('OpenAPI 3.0 keywords left in a 3.1 document', () => {
    // OpenAI's 3.1 spec has `allOf: [{ $ref }, { nullable: true }]` and `{ $ref, nullable: true }`.
    // Ajv already let null through `type: string, nullable: true`, but threw on the other forms.
    const load = (schema: object) => {
      const spec = loadSpec({ openapi: '3.1.0', components: { schemas: { S: schema } } });
      return spec.compile(spec.document.components?.schemas.S);
    };

    it('compiles nullable without a type, and lets null through as in 3.0', () => {
      const validate = load({ nullable: true, allOf: [{ type: 'string' }] });

      expect(validate('a')).toBe(true);
      expect(validate(null)).toBe(true);
      expect(validate(1)).toBe(false);
    });

    it('keeps nullable with a type as it was', () => {
      const validate = load({ type: 'string', nullable: true });

      expect(validate(null)).toBe(true);
      expect(validate(1)).toBe(false);
    });

    it('compiles nullable: false next to type "null"', () => {
      expect(load({ type: 'null', nullable: false })(null)).toBe(true);
    });

    it('compiles a boolean exclusiveMinimum as in 3.0', () => {
      const validate = load({ type: 'number', minimum: 1, exclusiveMinimum: true });

      expect(validate(1)).toBe(false);
      expect(validate(1.5)).toBe(true);
    });
  });

  describe('pattern dialect', () => {
    // DigitalOcean's public API writes this pattern. "\:" is a valid escape in the ECMA-262 5.1
    // dialect that OpenAPI 3.0 names, but not with the "u" flag.
    const pattern = '^[a-zA-Z0-9_\\-\\:]+$';

    it('compiles a 3.0 pattern that is valid in ECMA-262 5.1 but not in unicode mode', () => {
      const spec = loadSpec({
        openapi: '3.0.3',
        paths: {},
        components: { schemas: { Tag: { type: 'string', pattern }, Map: { type: 'object', patternProperties: { [pattern]: { type: 'integer' } } } } },
      });
      const tag = spec.compile(spec.document.components?.schemas.Tag);
      const map = spec.compile(spec.document.components?.schemas.Map);

      expect(tag('env:prod')).toBe(true);
      expect(tag('env prod')).toBe(false);
      expect(map({ 'a:b': 1 })).toBe(true);
      expect(map({ 'a:b': 'one' })).toBe(false);
    });

    it('keeps unicode patterns in 3.1, where the dialect is the one of JSON Schema', () => {
      const spec = loadSpec({ openapi: '3.1.0', components: { schemas: { Letters: { type: 'string', pattern: '^\\p{L}+$' } } } });

      expect(spec.compile(spec.document.components?.schemas.Letters)('héllo')).toBe(true);
      expect(spec.compile(spec.document.components?.schemas.Letters)('h3llo')).toBe(false);
    });
  });

  it('ignores unknown formats quietly and still checks known ones', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const spec = loadSpec({ openapi: '3.1.0', components: { schemas: { A: { type: 'string', format: 'phone' }, B: { type: 'string', format: 'email' } } } });

      expect(spec.compile(spec.document.components?.schemas.A)('anything')).toBe(true);
      expect(spec.compile(spec.document.components?.schemas.B)('not an email')).toBe(false);
      expect(warn).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      log.mockRestore();
    }
  });
});
