import type { Spec } from '../types.js';

type Schema = Record<string, any>;

/**
 * Lists the properties in `data` that `schema` does not document, as JSON pointers.
 * Properties count as documented when the schema, any allOf member, a oneOf/anyOf branch that
 * the value matches, the then/else that applies or a dependentSchemas entry of a present property lists them. Objects with additionalProperties, patternProperties or no
 * properties at all are free-form and are not checked.
 *
 * This walks the data instead of adding `unevaluatedProperties: false` to schemas, because that
 * keyword on a shared component would reject the extra properties of every allOf that extends it.
 */
export function findUndocumentedProperties(spec: Spec, schema: unknown, data: unknown, at = ''): string[] {
  if (Array.isArray(data)) {
    const applied = applicableSchemas(spec, schema, data);
    return data.flatMap((item, index) => {
      // A 3.1 tuple lists its first items in prefixItems; items covers the rest.
      const itemSchemas = applied.flatMap((candidate) => {
        const prefix = asArray(candidate.prefixItems);
        const itemSchema = index < prefix.length ? prefix[index] : candidate.items;
        return itemSchema !== null && typeof itemSchema === 'object' ? [itemSchema] : [];
      });
      return itemSchemas.length === 0 ? [] : findUndocumentedProperties(spec, { allOf: itemSchemas }, item, `${at}/${index}`);
    });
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

/**
 * The schema itself, its allOf members, the oneOf/anyOf branches the data matches, the then or else
 * that applies and the dependentSchemas of present properties, with $refs followed.
 */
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
      if (spec.compile(branch as Schema)(data)) {
        result.push(...applicableSchemas(spec, branch, data, seen));
      }
    }
  }

  // if/then/else: the if schema and then apply when the value passes if, else applies otherwise.
  if (object.if !== undefined) {
    const passes = matches(spec, object.if, data);
    for (const applied of passes ? [object.if, object.then] : [object.else]) {
      result.push(...applicableSchemas(spec, applied, data, seen));
    }
  }

  // dependentSchemas apply for the properties the value has.
  if (data !== null && typeof data === 'object' && object.dependentSchemas !== null && typeof object.dependentSchemas === 'object') {
    for (const [name, dependent] of Object.entries(object.dependentSchemas)) {
      if (Object.hasOwn(data, name)) result.push(...applicableSchemas(spec, dependent, data, seen));
    }
  }

  return result;
}

function matches(spec: Spec, schema: unknown, data: unknown): boolean {
  if (typeof schema === 'boolean') return schema;
  return schema !== null && typeof schema === 'object' && spec.compile(schema)(data);
}

function isOpen(schema: Schema): boolean {
  const allows = (value: unknown) => value !== undefined && value !== false;
  return allows(schema.additionalProperties) || schema.patternProperties !== undefined || allows(schema.unevaluatedProperties);
}

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
