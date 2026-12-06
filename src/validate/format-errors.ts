import type { ErrorObject } from 'ajv/dist/2020.js';

import type { Spec } from '../types.js';

export interface FormattedError {
  /** JSON pointer into the checked value, "" for the value itself. */
  instancePath: string;
  message: string;
}

type Schema = Record<string, any>;

/**
 * Turns Ajv errors into one line per problem. For a failed oneOf or anyOf, Ajv reports every
 * branch's errors; this shows only the branch the value was most likely meant to be.
 * The spec must be loaded with Ajv's `verbose` option so that errors carry their schema and data.
 */
export function formatAjvErrors(spec: Spec, errors: ErrorObject[], prefix = ''): FormattedError[] {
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
      result.push(...formatCompositionError(spec, error, prefix));
    } else if (branchIndex === -1) {
      result.push(formatError(spec, error, prefix));
    } else {
      branchErrors.splice(branchIndex, 1);
    }
  }

  return dedupe(result);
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


function formatCompositionError(spec: Spec, error: ErrorObject, prefix: string): FormattedError[] {
  const instancePath = prefix + error.instancePath;
  const parent = (error.parentSchema ?? {}) as Schema;
  const branches: unknown[] = Array.isArray(parent[error.keyword]) ? parent[error.keyword] : [];
  const passing = (error.params as { passingSchemas?: number[] | null }).passingSchemas;

  if (error.keyword === 'oneOf' && passing) {
    const names = passing.map((index) => branchName(branches[index], error.keyword, index));
    return [{ instancePath, message: `matches more than one oneOf schema (${names.join(', ')}); it must match exactly one` }];
  }

  if (branches.length === 0) {
    return [{ instancePath, message: `must match a schema in ${error.keyword}` }];
  }

  // `anyOf: [schema, { type: 'null' }]` is how a nullable schema reads (also after 3.0 conversion).
  // A non-null value was meant for the other branch, so its errors are the whole story.
  const nullIndex = branches.findIndex(isNullSchema);
  if (error.keyword === 'anyOf' && branches.length === 2 && nullIndex !== -1 && error.data !== null) {
    const validate = spec.compile(branches[1 - nullIndex] as Schema);
    validate(error.data);
    return formatAjvErrors(spec, validate.errors ?? [], instancePath);
  }

  const index = discriminatorBranch(spec, parent, branches, error.data) ?? closestBranch(spec, branches, error.data);
  const validate = spec.compile(branches[index] as Schema);
  validate(error.data);

  return [
    {
      instancePath,
      message: `does not match any ${error.keyword} schema; closest is ${branchName(branches[index], error.keyword, index)}`,
    },
    ...formatAjvErrors(spec, validate.errors ?? [], instancePath),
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

function formatError(spec: Spec, error: ErrorObject, prefix: string): FormattedError {
  const instancePath = prefix + error.instancePath;
  const params = error.params as Record<string, any>;

  switch (error.keyword) {
    case 'required':
      return { instancePath: `${instancePath}/${escape(params.missingProperty)}`, message: 'is required but missing' };
    case 'additionalProperties':
      return {
        instancePath: `${instancePath}/${escape(params.additionalProperty)}`,
        message: allOfMembers(spec).has(error.parentSchema) ? `is not allowed by the schema (${ALL_OF_HINT})` : 'is not allowed by the schema',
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

const allOfMembersBySpec = new WeakMap<Spec, Set<unknown>>();

/** Every schema in the spec that is an allOf member, directly or through $refs. */
function allOfMembers(spec: Spec): Set<unknown> {
  const cached = allOfMembersBySpec.get(spec);
  if (cached) return cached;

  const members = new Set<unknown>();
  const seen = new Set<unknown>();
  const visit = (node: unknown): void => {
    if (node === null || typeof node !== 'object' || seen.has(node)) return;
    seen.add(node);
    const object = node as Schema;
    // Follow $refs so that members in other files are found too.
    if (typeof object.$ref === 'string') visit(spec.resolveRef(object.$ref));
    for (let member of Array.isArray(object.allOf) ? object.allOf : []) {
      members.add(member);
      for (let depth = 0; depth < 32 && typeof member?.$ref === 'string'; depth++) {
        member = spec.resolveRef(member.$ref);
        members.add(member);
      }
    }
    for (const value of Object.values(object)) visit(value);
  };

  visit(spec.document);
  allOfMembersBySpec.set(spec, members);
  return members;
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
