import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import Ajv2020 from 'ajv/dist/2020.js';
import type { ValidateFunction } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse as parseYaml } from 'yaml';

import type { OpenApiDocument, OpenApiVersion, Spec } from '../types.js';
import { convertOpenApi30Schemas } from './convert-schema.js';
import { getByPointer } from './pointer.js';

/** Ajv key of a spec that was passed as an object. */
const OBJECT_ROOT_KEY = 'openapi-matchers:spec';

export class SpecError extends Error {
  override name = 'SpecError';
}

/**
 * Loads an OpenAPI 3.0 or 3.1 document from a YAML or JSON file, or from an object.
 * Files that it references with `$ref` are loaded too. Loading is synchronous.
 */
export function loadSpec(source: string | object): Spec {
  const files = new Map<string, unknown>();
  // Schemas with an `$id`, by that id, so that references into them can be resolved too.
  const ids = new Map<string, unknown>();
  let rootKey: string;
  let name: string;

  if (typeof source === 'string') {
    const path = resolve(source);
    if (!existsSync(path)) throw new SpecError(`OpenAPI file not found: ${path}`);
    rootKey = pathToFileURL(path).href;
    name = basename(path);
    loadFiles(rootKey, files, ids);
  } else {
    rootKey = OBJECT_ROOT_KEY;
    name = 'spec';
    const document = structuredClone(source);
    files.set(rootKey, document);
    rewriteRefs(document, { base: rootKey, found: () => {}, ids, inId: false });
  }

  const document = files.get(rootKey) as OpenApiDocument;
  const version = detectVersion(document, name);
  checkTopLevel(document, name);

  if (version === '3.0') {
    for (const file of files.values()) convertOpenApi30Schemas(file);
  }

  const ajv = new Ajv2020({ strict: false, allErrors: true, validateSchema: false, verbose: true, logger: quietFormatsLogger });
  addFormats(ajv);
  for (const [key, file] of files) ajv.addSchema(file as object, key);

  return {
    version,
    name,
    rootKey,
    document,
    resolveRef: (ref) => {
      const hash = ref.indexOf('#');
      const file = hash === -1 ? ref : ref.slice(0, hash);
      return getByPointer(files.get(file) ?? ids.get(file), hash === -1 ? '' : ref.slice(hash + 1));
    },
    compile: (schema) => compileSchema(ajv, schema),
  };
}

// OpenAPI allows any `format` string, so an unknown one is ignored without a warning for each schema.
const quietFormatsLogger = {
  log: console.log,
  warn: (...args: unknown[]) => {
    if (!String(args[0]).startsWith('unknown format')) console.warn(...args);
  },
  error: console.error,
};

/** Ajv registered every schema with an `$id` while adding the files, so those are looked up by id. */
function compileSchema(ajv: Ajv2020, schema: object): ValidateFunction {
  const id = (schema as { $id?: unknown }).$id;
  const registered = typeof id === 'string' ? ajv.getSchema(id) : undefined;
  return (registered as ValidateFunction | undefined) ?? ajv.compile(schema);
}

function loadFiles(rootKey: string, files: Map<string, unknown>, ids: Map<string, unknown>): void {
  const queue = [rootKey];

  while (queue.length > 0) {
    const href = queue.shift()!;
    if (files.has(href)) continue;

    const path = fileURLToPath(href);
    if (!existsSync(path)) throw new SpecError(`Referenced file not found: ${path}`);

    const document = parseFile(path);
    files.set(href, document);
    const found = (file: string) => {
      if (!files.has(file)) queue.push(file);
    };
    rewriteRefs(document, { base: href, found, ids, inId: false });
  }
}

function parseFile(path: string): unknown {
  const text = readFileSync(path, 'utf8');

  try {
    return path.endsWith('.json') ? JSON.parse(text) : parseYaml(text);
  } catch (error) {
    throw new SpecError(`Could not parse ${path}: ${(error as Error).message}`);
  }
}

// Keys whose values are data, so a `$ref` in them is not a reference. `value` and `dataValue` are
// the data of an Example Object; `examples` is data only in a schema, where it is an array.
const DATA_KEYS = new Set(['example', 'default', 'enum', 'const', 'value', 'dataValue']);
// Keys whose values map names to schemas or other OpenAPI objects. A name in them is not a keyword,
// so `properties: { default: ... }` is a property named "default", not a default value.
const NAME_MAP_KEYS = new Set([
  'properties',
  'patternProperties',
  'dependentSchemas',
  'schemas',
  '$defs',
  'definitions',
  'paths',
  'webhooks',
  'pathItems',
  'responses',
  'content',
  'headers',
  'links',
  'callbacks',
  'encoding',
  'parameters',
  'requestBodies',
  'securitySchemes',
  'examples',
]);

interface RefScope {
  /** What relative references resolve against: the file, or the `$id` of the enclosing schema. */
  base: string;
  /** Called with the file part of each reference to a file. */
  found: (file: string) => void;
  ids: Map<string, unknown>;
  /** Inside a schema with an `$id`, references are URIs for Ajv to resolve, not files to load. */
  inId: boolean;
}

/** Makes every `$ref` absolute, so any schema in the spec can be compiled on its own. */
function rewriteRefs(node: unknown, scope: RefScope, isNameMap = false): void {
  if (Array.isArray(node)) {
    for (const item of node) rewriteRefs(item, scope);
    return;
  }

  if (node === null || typeof node !== 'object') {
    return;
  }

  const object = node as Record<string, unknown>;

  // JSON Schema resolves references against the nearest `$id`, as Ajv does.
  if (!isNameMap && typeof object.$id === 'string' && !object.$id.startsWith('#')) {
    const id = resolveId(object.$id, scope.base);
    // A relative `$id` in an object spec has no URL to resolve against: leave its references to Ajv.
    if (id === undefined) return;
    scope.ids.set(id, object);
    scope = { ...scope, base: id, inId: true };
  }

  for (const [key, value] of Object.entries(object)) {
    if (isNameMap) {
      rewriteRefs(value, scope);
    } else if (key === '$ref' && typeof value === 'string') {
      if (scope.inId) {
        object[key] = new URL(value, scope.base).href;
      } else {
        const absolute = absoluteRef(value, scope.base);
        object[key] = absolute;
        scope.found(absolute.split('#')[0]!);
      }
    } else if (DATA_KEYS.has(key) || (key === 'examples' && Array.isArray(value))) {
      continue;
    } else {
      rewriteRefs(value, scope, NAME_MAP_KEYS.has(key));
    }
  }
}

function resolveId(id: string, base: string): string | undefined {
  try {
    const url = new URL(id, base);
    url.hash = '';
    return url.href;
  } catch {
    return undefined;
  }
}

function absoluteRef(ref: string, base: string): string {
  if (ref.startsWith('#')) {
    return base + ref;
  }

  if (base === OBJECT_ROOT_KEY) {
    throw new SpecError(`The $ref "${ref}" points to another file. Pass the spec as a file path so that it can be resolved.`);
  }

  const absolute = new URL(ref, base);
  if (absolute.protocol !== 'file:') {
    throw new SpecError(`The $ref "${ref}" is not a local file. Only local files are supported.`);
  }

  return absolute.href;
}

function detectVersion(document: OpenApiDocument | undefined, name: string): OpenApiVersion {
  const version = document?.openapi;

  if (typeof version === 'string' && /^3\.0\./.test(version)) return '3.0';
  if (typeof version === 'string' && /^3\.[12]\./.test(version)) return '3.1';

  if (typeof document?.swagger === 'string') {
    throw new SpecError(`${name} is Swagger ${document.swagger}. openapi-matchers supports OpenAPI 3.0 and 3.1.`);
  }

  throw new SpecError(
    `${name} has no supported "openapi" version (found ${JSON.stringify(version)}). openapi-matchers supports OpenAPI 3.0 and 3.1.`,
  );
}

// Fixed fields of the OpenAPI Object in each version. Anything else at the top level must start with `x-`.
const FIELDS_30 = ['openapi', 'info', 'servers', 'paths', 'components', 'security', 'tags', 'externalDocs'];
const FIELDS_31 = [...FIELDS_30, 'jsonSchemaDialect', 'webhooks'];
const FIELDS_32 = [...FIELDS_31, '$self'];

/**
 * Checks only the top level, so that a spec which is broken there fails at load time
 * instead of with confusing errors later. `info` is not required: minimal specs often leave it out.
 */
function checkTopLevel(document: OpenApiDocument, name: string): void {
  const openapi = document.openapi;
  const fields = /^3\.0\./.test(openapi) ? FIELDS_30 : /^3\.1\./.test(openapi) ? FIELDS_31 : FIELDS_32;

  for (const key of Object.keys(document)) {
    if (!fields.includes(key) && !key.startsWith('x-')) {
      throw new SpecError(`${name} has an unknown top-level field "${key}", which OpenAPI ${openapi} does not allow.`);
    }
  }

  const isObject = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const record = document as Record<string, unknown>;

  if (fields === FIELDS_30) {
    if (!isObject(record.paths)) throw new SpecError(`${name} has no "paths" object, which OpenAPI 3.0 requires.`);
  } else if (!['paths', 'components', 'webhooks'].some((key) => isObject(record[key]))) {
    throw new SpecError(`${name} needs at least one of "paths", "components" or "webhooks".`);
  }
}
