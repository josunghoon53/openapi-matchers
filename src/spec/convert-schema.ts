// Keys whose values are data, not schemas. Their contents must not be rewritten.
const DATA_KEYS = new Set(['example', 'examples', 'default', 'enum', 'const']);
// Keys whose values map names to schemas or other OpenAPI objects. A name in them is not a keyword,
// so `responses: { default: ... }` is a response named "default", not a default value.
const NAME_MAP_KEYS = new Set([
  'properties',
  'patternProperties',
  'schemas',
  '$defs',
  'definitions',
  'paths',
  'responses',
  'content',
  'headers',
  'links',
  'callbacks',
  'encoding',
  'parameters',
  'requestBodies',
]);

/**
 * Rewrites OpenAPI 3.0 schema keywords into JSON Schema 2020-12, in place:
 * `nullable` and the boolean forms of `exclusiveMinimum` and `exclusiveMaximum`.
 */
export function convertOpenApi30Schemas(node: unknown): void {
  walk(node, false);
}

function walk(node: unknown, isNameMap: boolean): void {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, false);
    return;
  }

  if (node === null || typeof node !== 'object') {
    return;
  }

  const object = node as Record<string, unknown>;

  for (const [key, value] of Object.entries(object)) {
    if (!isNameMap && DATA_KEYS.has(key)) continue;
    walk(value, !isNameMap && NAME_MAP_KEYS.has(key));
  }

  if (!isNameMap) {
    convertSchema(object);
  }
}

function convertSchema(schema: Record<string, unknown>): void {
  convertExclusive(schema, 'exclusiveMinimum', 'minimum');
  convertExclusive(schema, 'exclusiveMaximum', 'maximum');

  if (schema.nullable === true) {
    makeNullable(schema);
  } else if (schema.nullable === false) {
    delete schema.nullable;
  }
}

function convertExclusive(schema: Record<string, unknown>, exclusiveKey: string, limitKey: string): void {
  if (typeof schema[exclusiveKey] !== 'boolean') {
    return;
  }

  if (schema[exclusiveKey] === true && typeof schema[limitKey] === 'number') {
    schema[exclusiveKey] = schema[limitKey];
    delete schema[limitKey];
  } else {
    delete schema[exclusiveKey];
  }
}

const COMPOSITION_KEYS = ['allOf', 'oneOf', 'anyOf', '$ref'];

function makeNullable(schema: Record<string, unknown>): void {
  delete schema.nullable;

  // Adding "null" to the type is not enough when another schema is applied too: a referenced
  // object schema would still reject null. Accept null next to the whole schema instead.
  if (COMPOSITION_KEYS.some((key) => key in schema)) {
    wrapInAnyOfNull(schema);
    return;
  }

  if (Array.isArray(schema.enum) && !schema.enum.includes(null)) {
    schema.enum = [...schema.enum, null];
  }

  if (typeof schema.type === 'string') {
    schema.type = [schema.type, 'null'];
    return;
  }

  if (Array.isArray(schema.type)) {
    if (!schema.type.includes('null')) schema.type = [...schema.type, 'null'];
    return;
  }

  // No type: accept null next to the original schema.
  wrapInAnyOfNull(schema);
}

/**
 * Schemas that conversion wrapped in `anyOf: [original, { type: 'null' }]`. The original's keywords
 * are still at the wrapper's place in the file, so a message shows them there.
 */
export const nullableWrappers = new WeakSet<object>();

function wrapInAnyOfNull(schema: Record<string, unknown>): void {
  const original = { ...schema };
  for (const key of Object.keys(schema)) delete schema[key];
  schema.anyOf = [original, { type: 'null' }];
  nullableWrappers.add(schema);
}
