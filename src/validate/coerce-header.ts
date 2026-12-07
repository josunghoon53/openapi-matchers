import { nullableWrappers } from '../spec/convert-schema.js';
import { deref } from '../spec/deref.js';

type Schema = Record<string, any>;

const NUMBER = /^-?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

/**
 * Turns a header's text into the value its schema describes, by the `style: simple` rules of
 * OpenAPI: "5" for an integer, "a, b" for an array, "x=1,y=2" (explode) or "x,1,y,2" for an object.
 * A value that does not fit is left as text, so the schema check reports it like a body error.
 */
export function coerceHeaderValue(value: string, schema: unknown, explode: boolean, resolveRef: (ref: string) => unknown): unknown {
  const resolved = resolveSchema(schema, resolveRef);

  switch (typeOf(resolved)) {
    case 'array': {
      if (value.trim() === '') return [];
      return value.split(',').map((item) => coerceScalar(item.trim(), resolved?.items, resolveRef));
    }
    case 'object':
      return coerceObject(value, resolved!, explode, resolveRef);
    default:
      return coerceScalar(value, resolved, resolveRef);
  }
}

function coerceScalar(value: string, schema: unknown, resolveRef: (ref: string) => unknown): unknown {
  const resolved = resolveSchema(schema, resolveRef);

  switch (typeOf(resolved)) {
    case 'integer':
    case 'number': {
      const trimmed = value.trim();
      return NUMBER.test(trimmed) ? Number(trimmed) : value;
    }
    case 'boolean': {
      const trimmed = value.trim();
      return trimmed === 'true' ? true : trimmed === 'false' ? false : value;
    }
    default:
      return value;
  }
}

function coerceObject(value: string, schema: Schema, explode: boolean, resolveRef: (ref: string) => unknown): unknown {
  const parts = value.split(',').map((part) => part.trim());
  const entries: Array<[string, string]> = [];

  if (explode) {
    for (const part of parts) {
      const equals = part.indexOf('=');
      if (equals === -1) return value;
      entries.push([part.slice(0, equals).trim(), part.slice(equals + 1).trim()]);
    }
  } else {
    if (parts.length % 2 !== 0) return value;
    for (let i = 0; i < parts.length; i += 2) entries.push([parts[i]!, parts[i + 1]!]);
  }

  const properties: Schema = isObject(schema.properties) ? schema.properties : {};
  const additional = isObject(schema.additionalProperties) ? schema.additionalProperties : undefined;

  return Object.fromEntries(
    entries.map(([key, text]) => [key, coerceScalar(text, Object.hasOwn(properties, key) ? properties[key] : additional, resolveRef)]),
  );
}

/**
 * Follows `$ref`, and looks inside the `anyOf: [schema, { type: 'null' }]` that converting a 3.0
 * `nullable` schema with a `$ref` makes, so that a nullable header is converted like the others.
 */
function resolveSchema(schema: unknown, resolveRef: (ref: string) => unknown): Schema | undefined {
  let resolved = deref(schema, resolveRef);

  for (let depth = 0; depth < 8 && isObject(resolved) && nullableWrappers.has(resolved); depth++) {
    resolved = deref((resolved as { anyOf: unknown[] }).anyOf[0], resolveRef);
  }

  return isObject(resolved) ? resolved : undefined;
}

/** The schema's type; for a list such as ['integer', 'null'], the one type that is not null. */
function typeOf(schema: Schema | undefined): string | undefined {
  const type: unknown = schema?.type;
  if (typeof type === 'string') return type;
  if (!Array.isArray(type)) return undefined;

  const types = type.filter((item) => item !== 'null');
  return types.length === 1 && typeof types[0] === 'string' ? types[0] : undefined;
}

const isObject = (value: unknown): value is Schema => value !== null && typeof value === 'object' && !Array.isArray(value);
