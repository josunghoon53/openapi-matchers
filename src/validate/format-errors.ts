import type { ErrorObject } from 'ajv/dist/2020.js';

import type { Spec } from '../types.js';

export interface FormattedError {
  /** JSON pointer into the checked value, "" for the value itself. */
  instancePath: string;
  message: string;
  /** Where the schema that rejected the value is in the spec, when it is part of the spec. */
  schemaPointer?: string;
}

type Schema = Record<string, any>;

export interface FormatOptions {
  /** The schema the errors came from, so that a hint can depend on how a schema was reached. */
  schema?: unknown;
  strict?: boolean;
}

/**
 * Turns Ajv errors into one line per problem. For a failed oneOf or anyOf, Ajv reports every
 * branch's errors; this shows only the branch the value was most likely meant to be.
 * The spec must be loaded with Ajv's `verbose` option so that errors carry their schema and data.
 */
export function formatAjvErrors(spec: Spec, errors: ErrorObject[], options: FormatOptions = {}, prefix = ''): FormattedError[] {
  return formatErrors(spec, errors, { ...options, appliesThroughAllOf: allOfWalk(spec, options.schema) }, prefix);
}

interface FormatContext extends FormatOptions {
  /** Whether a schema checks the value at a path as part of an allOf; see allOfWalk. */
  appliesThroughAllOf: (instancePath: string, target: unknown) => boolean;
}

function formatErrors(spec: Spec, errors: ErrorObject[], options: FormatContext, prefix: string): FormattedError[] {
  const compositions = outermostCompositions(spec, errors);
  // Errors that a failed oneOf/anyOf's branches produce are reported with that composition, so they
  // are left out below. Errors from keywords next to the composition are kept. Each branch error
  // leaves out one error only: a sibling can share a schema with a branch (allOf: [Base, oneOf: [Base & Cat, ...]])
  // and then Ajv reports the same error twice, once for each.
  const branchErrors = compositions.flatMap(({ branchErrors: errorsOfComposition }) => errorsOfComposition);
  const result: FormattedError[] = [];

  for (const error of errors) {
    const branchIndex = branchErrors.findIndex((branchError) => isSameError(branchError, error));
    if (compositions.some(({ error: composition }) => composition === error)) {
      result.push(...formatCompositionError(spec, error, options, prefix));
    } else if (branchIndex === -1) {
      result.push(withLocation(spec, error, formatError(spec, error, options, prefix)));
    } else {
      branchErrors.splice(branchIndex, 1);
    }
  }

  return dedupe(result);
}

/**
 * Adds where the rejecting schema is. Ajv's schemaPath cannot tell this, because it starts again at
 * each compiled $ref; the schema object itself (parentSchema, kept by `verbose`) is looked up instead.
 */
function withLocation(spec: Spec, error: ErrorObject, formatted: FormattedError): FormattedError {
  const schemaPointer = spec.locate(error.parentSchema);
  return schemaPointer === undefined ? formatted : { ...formatted, schemaPointer };
}

/**
 * The failed oneOf/anyOf errors that are not part of another one's branches. Nesting is decided by
 * schema, not by path: an anyOf around a oneOf can fail at the same path, and Ajv lists the inner one first.
 */
function outermostCompositions(spec: Spec, errors: ErrorObject[]): Array<{ error: ErrorObject; branchErrors: ErrorObject[] }> {
  const compositions = errors
    .filter((error) => error.keyword === 'oneOf' || error.keyword === 'anyOf')
    .map((error) => ({ error, branchErrors: errorsOfBranches(spec, error) }));

  return compositions.filter(
    ({ error }) => !compositions.some((other) => other.error !== error && other.branchErrors.some((branchError) => isSameError(branchError, error))),
  );
}

/** Validates the composition's value against each branch, with paths relative to the whole value. */
function errorsOfBranches(spec: Spec, composition: ErrorObject): ErrorObject[] {
  const parent = (composition.parentSchema ?? {}) as Schema;
  const branches: unknown[] = Array.isArray(parent[composition.keyword]) ? parent[composition.keyword] : [];

  return branches.flatMap((branch) => {
    const validate = spec.compile(branch as Schema);
    if (validate(composition.data)) return [];
    return (validate.errors ?? []).map((error) => ({ ...error, instancePath: composition.instancePath + error.instancePath }));
  });
}

/** Ajv's verbose errors keep the schema object they came from, so the same check gives the same parentSchema. */
function isSameError(a: ErrorObject, b: ErrorObject): boolean {
  return (
    a.instancePath === b.instancePath &&
    a.keyword === b.keyword &&
    a.parentSchema === b.parentSchema &&
    JSON.stringify(a.params) === JSON.stringify(b.params)
  );
}


function formatCompositionError(spec: Spec, error: ErrorObject, options: FormatContext, prefix: string): FormattedError[] {
  const instancePath = prefix + error.instancePath;
  const parent = (error.parentSchema ?? {}) as Schema;
  const branches: unknown[] = Array.isArray(parent[error.keyword]) ? parent[error.keyword] : [];
  const passing = (error.params as { passingSchemas?: number[] | null }).passingSchemas;

  if (error.keyword === 'oneOf' && passing) {
    const names = passing.map((index) => branchName(branches[index], error.keyword, index));
    return [withLocation(spec, error, { instancePath, message: `matches more than one oneOf schema (${names.join(', ')}); it must match exactly one` })];
  }

  if (branches.length === 0) {
    return [withLocation(spec, error, { instancePath, message: `must match a schema in ${error.keyword}` })];
  }

  // `anyOf: [schema, { type: 'null' }]` is how a nullable schema reads (also after 3.0 conversion).
  // A non-null value was meant for the other branch, so its errors are the whole story.
  const nullIndex = branches.findIndex(isNullSchema);
  if (error.keyword === 'anyOf' && branches.length === 2 && nullIndex !== -1 && error.data !== null) {
    const validate = spec.compile(branches[1 - nullIndex] as Schema);
    validate(error.data);
    return formatErrors(spec, validate.errors ?? [], options, instancePath);
  }

  const index = discriminatorBranch(spec, parent, branches, error.data) ?? closestBranch(spec, branches, error.data);
  const validate = spec.compile(branches[index] as Schema);
  validate(error.data);

  return [
    withLocation(spec, error, {
      instancePath,
      message: `does not match any ${error.keyword} schema; closest is ${branchName(branches[index], error.keyword, index)}`,
    }),
    ...formatErrors(spec, validate.errors ?? [], options, instancePath),
  ];
}

/** With a discriminator, the branch is the one the discriminator value names. */
function discriminatorBranch(spec: Spec, parent: Schema, branches: unknown[], data: unknown): number | undefined {
  const propertyName = parent.discriminator?.propertyName;
  if (typeof propertyName !== 'string' || data === null || typeof data !== 'object') return undefined;

  const value = (data as Record<string, unknown>)[propertyName];
  if (typeof value !== 'string') return undefined;

  const mapped: unknown = parent.discriminator.mapping?.[value];
  // A mapping value is a schema name in components.schemas or a reference such as 'cat.yaml' or
  // '#/components/schemas/Cat'; a name wins when both fit. Without a mapping, the value is a name.
  const isName = typeof mapped !== 'string' || Object.hasOwn(spec.document.components?.schemas ?? {}, mapped);
  // Branch $refs are absolute, so a relative reference is compared as the end of one.
  const suffix = isName ? `#/components/schemas/${typeof mapped === 'string' ? mapped : value}` : mapped.replace(/^(\.\.?\/)+/, '');
  const matches = (ref: string) => (suffix.startsWith('#') ? ref.endsWith(suffix) : ref === suffix || ref.endsWith(`/${suffix}`));
  const index = branches.findIndex((branch) => typeof (branch as Schema)?.$ref === 'string' && matches((branch as Schema).$ref));

  return index === -1 ? undefined : index;
}

/**
 * Without a discriminator, the closest branch is the one with the fewest errors. A branch whose
 * type does not fit the value at all ranks last, however few errors it has.
 */
function closestBranch(spec: Spec, branches: unknown[], data: unknown): number {
  let closest = 0;
  let best: { wrongType: boolean; count: number } | undefined;

  for (const [index, branch] of branches.entries()) {
    const validate = spec.compile(branch as Schema);
    const errors = validate(data) ? [] : (validate.errors ?? []);
    const wrongType = typeRulesOut(spec, branch, data);
    const count = errors.length;
    if (best === undefined || Number(wrongType) < Number(best.wrongType) || (wrongType === best.wrongType && count < best.count)) {
      closest = index;
      best = { wrongType, count };
    }
  }

  return closest;
}

/**
 * Whether the branch's own type, or that of a schema it refers to or extends with allOf, does not fit
 * the value. Types inside nested oneOf/anyOf branches do not count: another nested branch may fit.
 */
function typeRulesOut(spec: Spec, schema: unknown, data: unknown, depth = 0): boolean {
  if (depth > 32 || schema === null || typeof schema !== 'object') return false;

  const object = schema as Schema;
  if (object.type !== undefined && ![object.type].flat().some((type) => fitsType(type, data))) return true;

  const applied = [...(typeof object.$ref === 'string' ? [spec.resolveRef(object.$ref)] : []), ...(Array.isArray(object.allOf) ? object.allOf : [])];
  return applied.some((member) => typeRulesOut(spec, member, data, depth + 1));
}

function fitsType(type: unknown, data: unknown): boolean {
  switch (type) {
    case 'null':
      return data === null;
    case 'array':
      return Array.isArray(data);
    case 'object':
      return data !== null && typeof data === 'object' && !Array.isArray(data);
    case 'integer':
      return Number.isInteger(data);
    default:
      return typeof data === type;
  }
}

function isNullSchema(schema: unknown): boolean {
  return schema !== null && typeof schema === 'object' && Object.keys(schema).length === 1 && (schema as Schema).type === 'null';
}

function branchName(branch: unknown, keyword: string, index: number): string {
  const ref = (branch as Schema | undefined)?.$ref;
  if (typeof ref !== 'string') return `${keyword}[${index}]`;
  // A reference to a whole file is named by the file.
  if (!ref.includes('#')) return decodeURIComponent(ref.slice(ref.lastIndexOf('/') + 1));

  const fragment = ref.slice(ref.indexOf('#') + 1);
  const schemaName = /^\/components\/schemas\/([^/]+)$/.exec(fragment)?.[1];
  return schemaName ? decodeURIComponent(schemaName) : `#${fragment}`;
}

function formatError(spec: Spec, error: ErrorObject, options: FormatContext, prefix: string): FormattedError {
  const instancePath = prefix + error.instancePath;
  const params = error.params as Record<string, any>;

  switch (error.keyword) {
    case 'required':
      return { instancePath: `${instancePath}/${escape(params.missingProperty)}`, message: 'is required but missing' };
    case 'additionalProperties':
      return {
        instancePath: `${instancePath}/${escape(params.additionalProperty)}`,
        message: options.appliesThroughAllOf(instancePath, error.parentSchema)
          ? `is not allowed by the schema (${options.strict ? ALL_OF_HINT_STRICT : ALL_OF_HINT})`
          : 'is not allowed by the schema',
      };
    case 'unevaluatedProperties':
      return { instancePath: `${instancePath}/${escape(params.unevaluatedProperty)}`, message: 'is not allowed by the schema' };
    case 'type':
      return { instancePath, message: `must be ${[params.type].flat().join(' or ')}, received ${describe(error.data)}` };
    case 'enum':
      return { instancePath, message: `must be one of ${JSON.stringify(params.allowedValues)}, received ${describe(error.data)}` };
    case 'const':
      return { instancePath, message: `must be ${JSON.stringify(params.allowedValue)}, received ${describe(error.data)}` };
    case 'format':
      return { instancePath, message: `must match format "${params.format}", received ${describe(error.data)}` };
    default:
      return { instancePath, message: `${error.message ?? `fails ${error.keyword}`}, received ${describe(error.data)}` };
  }
}

// Issue #296: JSON Schema checks each allOf member on its own, so a closed member rejects what the others add.
const ALL_OF_HINT =
  'additionalProperties: false in an allOf member also rejects the properties of the other members; use strict: true, or unevaluatedProperties: false in OpenAPI 3.1, instead';
const ALL_OF_HINT_STRICT =
  'additionalProperties: false in an allOf member also rejects the properties of the other members; strict mode already reports undocumented properties, so leave it out, or use unevaluatedProperties: false in OpenAPI 3.1 instead';

/**
 * Whether `target` checks the value at `instancePath` as part of an allOf: an allOf member, a schema
 * a member refers to, or a branch inside a member. The schema is walked along the path, so a schema
 * that is an allOf member elsewhere but is used directly here does not count. Ajv's schemaPath cannot
 * tell this, because it starts again at each $ref.
 *
 * The schemas that apply at a path are kept, so a path shares the walk with the paths above it: a
 * body with thousands of errors in a recursive schema is walked once, not once per error.
 */
function allOfWalk(spec: Spec, root: unknown): (instancePath: string, target: unknown) => boolean {
  /** The schemas that apply at a path; bit 1 is set if one is reached outside an allOf, bit 2 inside one. */
  type Applied = Map<object, number>;
  const cache = new Map<string, Applied>();
  const refs = new Map<string, unknown>();
  const resolve = (ref: string): unknown => {
    if (!refs.has(ref)) refs.set(ref, spec.resolveRef(ref));
    return refs.get(ref);
  };

  const add = (applied: Applied, schema: unknown, inAllOf: boolean): void => {
    if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) return;
    const bit = inAllOf ? 2 : 1;
    const seen = applied.get(schema) ?? 0;
    if (seen & bit) return;
    applied.set(schema, seen | bit);

    const object = schema as Schema;
    if (typeof object.$ref === 'string') add(applied, resolve(object.$ref), inAllOf);
    for (const member of arrayOf(object.allOf)) add(applied, member, true);
    for (const branch of [...arrayOf(object.oneOf), ...arrayOf(object.anyOf)]) add(applied, branch, inAllOf);
    for (const conditional of [object.if, object.then, object.else]) add(applied, conditional, inAllOf);
    for (const dependent of Object.values(isRecord(object.dependentSchemas) ? object.dependentSchemas : {})) add(applied, dependent, inAllOf);
  };

  // Paths that lead to the same schemas share them, so a step from those schemas is taken once.
  const ids = new Map<object, number>();
  const idOf = (schema: object) => ids.get(schema) ?? (ids.set(schema, ids.size), ids.size - 1);
  const states = new Map<string, Applied>();
  const steps = new Map<Applied, Map<string, Applied>>();

  const intern = (applied: Applied): Applied => {
    const key = [...applied].map(([schema, bits]) => `${idOf(schema)}:${bits}`).sort().join(',');
    const known = states.get(key);
    if (known !== undefined) return known;
    states.set(key, applied);
    return applied;
  };

  const step = (from: Applied, segment: string): Applied => {
    const known = steps.get(from)?.get(segment);
    if (known !== undefined) return known;

    const applied: Applied = new Map();
    // A schema below starts outside any allOf: a closed schema used as a property is not an allOf member.
    for (const schema of from.keys()) {
      for (const next of below(schema as Schema, segment)) add(applied, next, false);
    }

    const result = intern(applied);
    if (!steps.has(from)) steps.set(from, new Map());
    steps.get(from)!.set(segment, result);
    return result;
  };

  const appliedAt = (instancePath: string): Applied => {
    const cached = cache.get(instancePath);
    if (cached !== undefined) return cached;

    let applied: Applied;
    if (instancePath === '') {
      applied = new Map();
      add(applied, root, false);
      applied = intern(applied);
    } else {
      const slash = instancePath.lastIndexOf('/');
      applied = step(appliedAt(instancePath.slice(0, slash)), unescape(instancePath.slice(slash + 1)));
    }

    cache.set(instancePath, applied);
    return applied;
  };

  return (instancePath, target) => {
    if (root === undefined || target === null || typeof target !== 'object') return false;
    return ((appliedAt(instancePath).get(target) ?? 0) & 2) !== 0;
  };
}

/**
 * The schemas of `object` that apply to its value's property or item `segment`. `not` and
 * `propertyNames` are not followed: Ajv drops the errors inside `not`, and `propertyNames` checks
 * names, which are strings, so neither can report an additional property.
 */
function below(object: Schema, segment: string): unknown[] {
  const result: unknown[] = [object.additionalProperties, object.items, object.unevaluatedProperties];
  if (isRecord(object.properties)) result.push(object.properties[segment]);
  for (const [pattern, value] of Object.entries(isRecord(object.patternProperties) ? object.patternProperties : {})) {
    if (matches(pattern, segment)) result.push(value);
  }
  if (/^\d+$/.test(segment)) result.push(arrayOf(object.prefixItems)[Number(segment)], object.contains, object.unevaluatedItems);
  return result;
}

const arrayOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const isRecord = (value: unknown): value is Schema => value !== null && typeof value === 'object' && !Array.isArray(value);
const unescape = (segment: string) => segment.replace(/~1/g, '/').replace(/~0/g, '~');

function matches(pattern: string, value: string): boolean {
  try {
    return new RegExp(pattern, 'u').test(value);
  } catch {
    return false;
  }
}

function describe(value: unknown): string {
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const json = JSON.stringify(value) ?? String(value);
  return `${json.length > 60 ? `${json.slice(0, 57)}...` : json} (${kind})`;
}

const escape = (segment: string) => segment.replace(/~/g, '~0').replace(/\//g, '~1');

function dedupe(errors: FormattedError[]): FormattedError[] {
  const seen = new Set<string>();
  return errors.filter((error) => {
    const key = `${error.instancePath}\n${error.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
