import type { Spec } from '../types.js';

type Schema = Record<string, any>;

/**
 * Lists the properties in `data` that `schema` does not document, as JSON pointers.
 * Properties count as documented when the schema, any allOf member, or a oneOf/anyOf branch that
 * the value matches lists them. Objects with additionalProperties, patternProperties or no
 * properties at all are free-form and are not checked.
 *
 * This walks the data instead of adding `unevaluatedProperties: false` to schemas, because that
 * keyword on a shared component would reject the extra properties of every allOf that extends it.
 */
export function findUndocumentedProperties(spec: Spec, schema: unknown, data: unknown, at = ''): string[] {
  if (Array.isArray(data)) {
    const itemSchemas = applicableSchemas(spec, schema, data).flatMap((applied) =>
      applied.items !== null && typeof applied.items === 'object' ? [applied.items] : [],
    );
    if (itemSchemas.length === 0) return [];
    return data.flatMap((item, index) => findUndocumentedProperties(spec, { allOf: itemSchemas }, item, `${at}/${index}`));
  }

  if (data === null || typeof data !== 'object') {
    return [];
  }

  const applied = applicableSchemas(spec, schema, data);
  const documented = new Map<string, unknown[]>();

  for (const candidate of applied) {
    if (candidate.properties === null || typeof candidate.properties !== 'object') continue;
    for (const [name, propertySchema] of Object.entries(candidate.properties)) {
      documented.set(name, [...(documented.get(name) ?? []), propertySchema]);
    }
  }

  const freeForm = documented.size === 0 || applied.some(isOpen);
  const undocumented: string[] = [];

  for (const [name, value] of Object.entries(data)) {
    const path = `${at}/${name.replace(/~/g, '~0').replace(/\//g, '~1')}`;
    const propertySchemas = documented.get(name);

    if (propertySchemas) {
      undocumented.push(...findUndocumentedProperties(spec, { allOf: propertySchemas }, value, path));
    } else if (!freeForm) {
      undocumented.push(path);
    }
  }

  return undocumented;
}

/** The schema itself, its allOf members, and the oneOf/anyOf branches the data matches, with $refs followed. */
function applicableSchemas(spec: Spec, schema: unknown, data: unknown, seen = new Set<unknown>()): Schema[] {
  let current = schema;

  while (current !== null && typeof current === 'object' && typeof (current as Schema).$ref === 'string') {
    if (seen.has(current)) return [];
    seen.add(current);
    const target = spec.resolveRef((current as Schema).$ref);
    // A $ref may sit next to other keywords in 3.1; keep those as their own schema.
    const { $ref: _ref, ...rest } = current as Schema;
    current = Object.keys(rest).length === 0 ? target : { allOf: [target, rest] };
  }

  if (current === null || typeof current !== 'object' || seen.has(current)) {
    return [];
  }

  seen.add(current);
  const object = current as Schema;
  const result: Schema[] = [object];

  for (const member of asArray(object.allOf)) {
    result.push(...applicableSchemas(spec, member, data, seen));
  }

  for (const keyword of ['oneOf', 'anyOf'] as const) {
    for (const branch of asArray(object[keyword])) {
      if (spec.ajv.compile(branch as Schema)(data)) {
        result.push(...applicableSchemas(spec, branch, data, seen));
      }
    }
  }

  return result;
}

function isOpen(schema: Schema): boolean {
  const allows = (value: unknown) => value !== undefined && value !== false;
  return allows(schema.additionalProperties) || schema.patternProperties !== undefined || allows(schema.unevaluatedProperties);
}

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
