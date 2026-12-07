import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import Ajv2020 from 'ajv/dist/2020.js';
import type { ValidateFunction } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

import type { OpenApiDocument, OpenApiVersion, Spec } from '../types.js';
import { convertOpenApi30Schemas, nullableWrappers } from './convert-schema.js';
import { getByPointer } from './pointer.js';
import { defaultCacheDirectory, parseYamlCached } from './yaml-cache.js';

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
  let rootKey: string;
  let name: string;
  let root: unknown;

  if (typeof source === 'string') {
    const path = resolve(source);
    if (!existsSync(path)) throw new SpecError(`OpenAPI file not found: ${path}`);
    rootKey = fileKey(pathToFileURL(path).href);
    name = displayPath(path);
    root = parseFile(path);
  } else {
    rootKey = OBJECT_ROOT_KEY;
    name = 'spec';
    root = structuredClone(source);
  }

  const document = root as OpenApiDocument;
  const version = detectVersion(document, name);
  checkTopLevel(document, name);

  const ajv = new Ajv2020({
    strict: false,
    allErrors: true,
    validateSchema: false,
    verbose: true,
    logger: quietFormatsLogger,
    // OpenAPI 3.0 names the ECMA-262 5.1 pattern dialect, which has no "u" flag and allows escapes
    // such as "\:" that the flag rejects. 3.1 schemas are JSON Schema, checked as Ajv does by default.
    unicodeRegExp: version !== '3.0',
  });
  addFormats(ajv);

  const context: LoadContext = {
    name,
    files: new Map([[rootKey, root]]),
    ids: new Map(),
    idLocations: new Map(),
    // A Schema Object of OpenAPI 3.0 has no `$id`, so only 3.1 and later change the base URI.
    useIds: version !== '3.0',
    // Resolve as Ajv does, so that the URIs written here are the ones Ajv registers.
    resolveUri: (base, ref) => ajv.opts.uriResolver.resolve(base, ref),
    // Before the files are added, Ajv knows only the schemas it comes with, such as the meta-schemas.
    isBuiltIn: (uri) => ajv.refs[uri] !== undefined || ajv.schemas[uri] !== undefined,
    queue: [],
    deferred: [],
  };
  rewriteRefs(root, { file: rootKey, document: root, context });
  loadReferencedFiles(context);

  // 3.1 documents converted from 3.0 often keep `nullable` and boolean `exclusiveMinimum`. They are
  // not JSON Schema, and Ajv throws on most of their forms, so they keep their 3.0 meaning there too.
  for (const file of context.files.values()) convertOpenApi30Schemas(file);

  for (const [key, file] of context.files) ajv.addSchema(file as object, key);
  // Ajv writes the location of an `$id` or anchor as a JSON pointer without escaping keys outside
  // schema keywords, so one under `paths` ("/pets") gets a wrong location and cannot be found by its URI.
  for (const [uri, location] of context.idLocations) {
    if (typeof ajv.refs[uri] === 'string') ajv.refs[uri] = location;
  }

  const idOfSchema = new Map([...context.ids].map(([uri, schema]) => [schema as object, uri]));
  // Built on the first failure only: a passing run never walks the spec.
  let locations: Map<object, string> | undefined;

  return {
    version,
    name,
    rootKey,
    document,
    resolveRef: (ref) => {
      const hash = ref.indexOf('#');
      const file = hash === -1 ? ref : ref.slice(0, hash);
      return getByPointer(context.files.get(file) ?? context.ids.get(file), hash === -1 ? '' : ref.slice(hash + 1));
    },
    compile: (schema) => compileSchema(ajv, schema, idOfSchema.get(schema)),
    locate: (schema) => {
      if (schema === null || typeof schema !== 'object') return undefined;
      locations ??= indexLocations(context.files, rootKey, name);
      return locations.get(schema);
    },
  };
}

/**
 * Where each object of the loaded files is, as "openapi.yaml#/components/schemas/Pet". The objects
 * are the ones Ajv compiled, so an error's parentSchema is found here by identity.
 */
function indexLocations(files: ReadonlyMap<string, unknown>, rootKey: string, rootName: string): Map<object, string> {
  const locations = new Map<object, string>();

  const walk = (node: unknown, at: string): void => {
    if (node === null || typeof node !== 'object' || locations.has(node)) return;
    locations.set(node, at);
    if (nullableWrappers.has(node)) {
      const original = (node as { anyOf: unknown[] }).anyOf[0];
      if (original !== null && typeof original === 'object') locations.set(original, at);
    }
    for (const [key, value] of Object.entries(node)) walk(value, `${at}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`);
  };

  for (const [key, file] of files) {
    const label = key === rootKey ? rootName : key.startsWith('file:') ? displayPath(fileURLToPath(key)) : key;
    walk(file, `${label}#`);
  }
  return locations;
}

// OpenAPI allows any `format` string, so an unknown one is ignored without a warning for each schema.
const quietFormatsLogger = {
  log: console.log,
  warn: (...args: unknown[]) => {
    if (!String(args[0]).startsWith('unknown format')) console.warn(...args);
  },
  error: console.error,
};

/**
 * Ajv registered every schema with an `$id` while adding the files, so those are looked up by the
 * URI their `$id` resolves to. Compiling one again would register the same id twice.
 */
function compileSchema(ajv: Ajv2020, schema: object, uri: string | undefined): ValidateFunction {
  const registered = uri === undefined ? undefined : ajv.getSchema(uri);
  return (registered as ValidateFunction | undefined) ?? ajv.compile(schema);
}

interface LoadContext {
  name: string;
  /** Every loaded file, by its URL. */
  files: Map<string, unknown>;
  /** Schemas with an `$id`, by that id, so that references into them can be resolved too. */
  ids: Map<string, unknown>;
  /** Where each schema with an `$id` or anchor is, by its URI: its file's URL and a JSON pointer as a URI fragment. */
  idLocations: Map<string, string>;
  useIds: boolean;
  resolveUri: (base: string, ref: string) => string;
  isBuiltIn: (uri: string) => boolean;
  /** Files that were referenced but are not loaded yet. */
  queue: string[];
  /** References to other resources, resolved once every `$id` is known. */
  deferred: DeferredRef[];
}

interface DeferredRef {
  object: Record<string, unknown>;
  ref: string;
  /** The `$id` of the enclosing schema, if any. */
  id: string | undefined;
  file: string;
}

function loadReferencedFiles(context: LoadContext): void {
  const load = () => {
    while (context.queue.length > 0) {
      const href = context.queue.shift()!;
      if (context.files.has(href)) continue;

      const path = fileURLToPath(href);
      if (!existsSync(path)) throw new SpecError(`Referenced file not found: ${path}`);

      const document = parseFile(path);
      context.files.set(href, document);
      rewriteRefs(document, { file: href, document, context });
    }
  };

  load();

  // A reference such as `$ref: Owner` or `$ref: https://e.com/owner` points to a schema with that `$id`
  // if there is one, or to a schema that Ajv comes with, such as a meta-schema. Otherwise it is a file:
  // inside a schema with an `$id` too, a relative reference is taken as a file next to the spec.
  for (let i = 0; i < context.deferred.length; i++) {
    const { object, ref, id, file } = context.deferred[i]!;
    const uri = context.resolveUri(id ?? file, ref);
    const resource = uri.split('#')[0]!;

    if (context.ids.has(resource) || context.files.has(resource) || context.isBuiltIn(resource)) {
      object.$ref = uri;
      continue;
    }

    const absolute = absoluteRef(ref, file);
    object.$ref = absolute;
    const target = absolute.split('#')[0]!;
    if (!context.files.has(target)) context.queue.push(target);
    load();
  }
}

function parseFile(path: string): unknown {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    // A directory, or a file that cannot be read.
    throw new SpecError(`Could not read ${path}: ${(error as Error).message}`);
  }

  try {
    return path.endsWith('.json') ? JSON.parse(text) : parseYamlCached(path, text, defaultCacheDirectory());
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
  /** The URL of the file that is being rewritten. */
  file: string;
  /** The whole of that file. */
  document: unknown;
  /** The nearest enclosing schema with an `$id`, if any. */
  id?: { uri: string; resource: object };
  context: LoadContext;
}

/** Makes every `$ref` absolute, so any schema in the spec can be compiled on its own. */
function rewriteRefs(node: unknown, scope: RefScope, isNameMap = false, pointer = ''): void {
  if (Array.isArray(node)) {
    for (const [index, item] of node.entries()) rewriteRefs(item, scope, false, `${pointer}/${index}`);
    return;
  }

  if (node === null || typeof node !== 'object') {
    return;
  }

  const object = node as Record<string, unknown>;
  const { context } = scope;

  if (!isNameMap && typeof object.$id === 'string') {
    if (!context.useIds) {
      // A Schema Object of OpenAPI 3.0 has no `$id`. Left in, Ajv would register it, and two schemas
      // with the same one would fail to load.
      delete object.$id;
    } else if (!object.$id.startsWith('#')) {
      // JSON Schema resolves references against the nearest `$id`, as Ajv does.
      const uri = context.resolveUri(scope.id?.uri ?? scope.file, object.$id).split('#')[0]!;
      context.ids.set(uri, object);
      context.idLocations.set(uri, `${scope.file}#${pointer}`);
      scope = { ...scope, id: { uri, resource: object } };
    }
  }

  // Ajv registers an anchor by its full URI and location too.
  for (const anchor of [object.$anchor, object.$dynamicAnchor]) {
    if (!isNameMap && typeof anchor === 'string') {
      context.idLocations.set(`${scope.id?.uri ?? scope.file}#${anchor}`, `${scope.file}#${pointer}`);
    }
  }

  for (const [key, value] of Object.entries(object)) {
    const child = `${pointer}/${encodeURIComponent(key.replace(/~/g, '~0').replace(/\//g, '~1'))}`;
    if (isNameMap) {
      rewriteRefs(value, scope, false, child);
    } else if (key === '$ref' && typeof value === 'string') {
      rewriteRef(object, value, scope);
    } else if (DATA_KEYS.has(key) || (key === 'examples' && Array.isArray(value))) {
      continue;
    } else {
      rewriteRefs(value, scope, NAME_MAP_KEYS.has(key), child);
    }
  }
}

function rewriteRef(object: Record<string, unknown>, ref: string, scope: RefScope): void {
  const { id, context } = scope;

  if (!ref.startsWith('#')) {
    context.deferred.push({ object, ref, id: id?.uri, file: scope.file });
    return;
  }

  if (id === undefined) {
    object.$ref = scope.file + ref;
    return;
  }

  // A plain-name fragment ("#name") is an `$anchor`, which only Ajv knows.
  const isPointer = ref === '#' || ref.startsWith('#/');
  if (!isPointer || getByPointer(id.resource, ref.slice(1)) !== undefined) {
    object.$ref = id.uri + ref;
    return;
  }

  // Specs often write "#/components/..." inside a schema with an `$id`, meaning this document.
  // A reference that points to nothing in either is left to Ajv, which fails when a schema uses it,
  // as it does for such a reference outside a schema with an `$id`.
  object.$ref = getByPointer(scope.document, ref.slice(1)) !== undefined ? scope.file + ref : id.uri + ref;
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

  return fileKey(absolute.href);
}

/**
 * A file's path as messages show it: relative to the working directory, with "/" on every platform,
 * so that it tells two specs with the same file name apart. A file elsewhere keeps its full path.
 */
export function displayPath(path: string): string {
  const shown = relative(process.cwd(), path);
  return (shown === '' || isAbsolute(shown) ? path : shown).split(sep).join('/');
}

/**
 * Node writes "~" in a file URL as %7E (a Windows short path such as C:\Users\RUNNER~1 has one),
 * but Ajv normalizes it back to "~" when it stores a schema. Use the form Ajv uses, so that
 * a reference finds the file it points to.
 */
function fileKey(href: string): string {
  return href.replace(/%7E/gi, '~');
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
