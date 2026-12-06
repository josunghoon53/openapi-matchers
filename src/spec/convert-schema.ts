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

function makeNullable(schema: Record<string, unknown>): void {
  delete schema.nullable;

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

  // No type, for example only `$ref` or `allOf`: accept null next to the original schema.
  const original = { ...schema };
  for (const key of Object.keys(schema)) delete schema[key];
  schema.anyOf = [original, { type: 'null' }];
}
