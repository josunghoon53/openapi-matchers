import { matchOperation } from '../match/match-operation.js';
import { isJsonMediaType } from '../media-type.js';
import { normalizeResponse } from '../response/normalize-response.js';
import { deref, derefChain } from '../spec/deref.js';
import { toDisplayPath, toPointer } from '../spec/pointer.js';
import type { OperationMatch, Spec, ValidateOptions, ValidationError, ValidationResult } from '../types.js';
import { findUndocumentedProperties } from './find-undocumented.js';
import { formatAjvErrors, type FormattedError } from './format-errors.js';
import { selectContent, selectResponse } from './select-response.js';

/**
 * Checks a response against the spec: the path and method must be documented, the status code
 * must be documented, and the body must match the schema of its content type.
 */
export function validateResponse(spec: Spec, response: unknown, options: ValidateOptions = {}): ValidationResult {
  const res = normalizeResponse(response);
  const lookup = matchOperation(spec.document, res.method, res.url, spec.resolveRef);

  if (lookup.kind === 'path-not-found') {
    const hint = lookup.suggestion ? ` Did you mean ${lookup.suggestion}?` : '';
    return failure([error(spec, 'path', ['paths'], `${res.method} ${lookup.pathname} is not in the spec.${hint}`)]);
  }

  if (lookup.kind === 'method-not-allowed') {
    // A path item whose $ref is broken has no methods; say why instead of listing none.
    const pathItem = derefChain(spec.document.paths?.[lookup.pathTemplate], spec.resolveRef);
    if (pathItem.kind !== 'ok') {
      return failure([error(spec, 'path', ['paths', lookup.pathTemplate], unresolvedMessage(spec, 'path item', pathItem.ref, pathItem.kind))]);
    }

    const allowed = lookup.allowed.join(', ') || 'none';
    return failure([
      error(spec, 'method', ['paths', lookup.pathTemplate], `${res.method} is not documented for ${lookup.pathTemplate}. Documented methods: ${allowed}`),
    ]);
  }

  const operationPath = ['paths', lookup.pathTemplate, lookup.method.toLowerCase()];
  const selection = selectResponse(lookup.operation, res.status, spec.resolveRef);

  if (selection.kind === 'status-not-documented') {
    const documented = selection.documented.join(', ') || 'none';
    return failure(
      [error(spec, 'status', [...operationPath, 'responses'], `${res.status} is not documented for ${lookup.method} ${lookup.pathTemplate}. Documented status codes: ${documented}`)],
      { pathTemplate: lookup.pathTemplate, method: lookup.method },
    );
  }

  const match: OperationMatch = { pathTemplate: lookup.pathTemplate, method: lookup.method, statusKey: selection.statusKey };
  const responsePath = [...operationPath, 'responses', selection.statusKey];

  if (selection.kind === 'unresolved-ref') {
    return failure([error(spec, 'status', responsePath, unresolvedMessage(spec, 'response', selection.ref, selection.reason))], match);
  }

  const content = selectContent(selection.definition, res.headers['content-type']);

  if (content.kind === 'no-content') {
    if (options.strict && res.body !== undefined) {
      return failure([error(spec, 'body', responsePath, 'the response has a body, but the spec documents none (strict)')], match);
    }
    return success(match);
  }

  if (content.kind === 'content-type-not-documented') {
    return failure(
      [error(spec, 'content-type', [...responsePath, 'content'], `content-type ${content.received ?? '(none)'} is not documented. Documented content types: ${content.documented.join(', ')}`)],
      match,
    );
  }

  const schemaPath = [...responsePath, 'content', content.mediaType];

  if (res.body === undefined) {
    return failure([error(spec, 'body', schemaPath, 'the response has no body, but the spec documents one')], match);
  }

  if (content.schema === undefined || !shouldValidateBody(spec, content.mediaType, content.schema, res.body)) {
    return success(match);
  }

  const errors = checkValue(spec, content.schema, res.body, options).map(({ instancePath, message, schemaPointer }) =>
    error(spec, 'body', schemaPath, message, instancePath, schemaPointer),
  );

  return errors.length > 0 ? failure(errors, match) : success(match);
}

/** Validates a value against a schema, adding undocumented properties in strict mode. */
export function checkValue(
  spec: Spec,
  schema: unknown,
  value: unknown,
  options: ValidateOptions,
): FormattedError[] {
  const validate = spec.compile(schema as object);
  const errors = validate(value) ? [] : formatAjvErrors(spec, validate.errors ?? [], { schema, strict: options.strict });

  if (options.strict) {
    for (const instancePath of findUndocumentedProperties(spec, schema, value)) {
      errors.push({ instancePath, message: 'is not documented in the schema (strict)' });
    }
  }

  return errors;
}

/**
 * JSON bodies are always checked. Other bodies are checked only when they are text and the schema
 * is a non-binary string, so file downloads (format: binary) are not compared byte by byte.
 */
function shouldValidateBody(spec: Spec, mediaType: string, schema: unknown, body: unknown): boolean {
  if (body instanceof Uint8Array) return false;
  if (isJsonMediaType(mediaType)) return true;
  if (typeof body !== 'string') return false;

  const resolved = deref(schema, spec.resolveRef) as { type?: unknown; format?: unknown } | undefined;

  // A 3.0 `nullable: true` string becomes type ['string', 'null'] after conversion.
  const isString = resolved?.type === 'string' || (Array.isArray(resolved?.type) && resolved.type.includes('string'));

  return isString && resolved?.format !== 'binary';
}

/** Names a broken `$ref` the way spec pointers are shown: relative to the spec's file name. */
function unresolvedMessage(spec: Spec, what: string, ref: string, reason: 'missing' | 'circular'): string {
  const shown = ref.startsWith(`${spec.rootKey}#`) ? `${spec.name}${ref.slice(spec.rootKey.length)}` : ref;
  return `the ${what} $ref ${shown} ${reason === 'circular' ? 'is circular' : 'cannot be resolved'}`;
}

export function error(
  spec: Spec,
  kind: ValidationError['kind'],
  specPath: string[],
  message: string,
  instancePath = '',
  schemaPointer?: string,
): ValidationError {
  const specPointer = `${spec.name}${toPointer(specPath)}`;
  return {
    kind,
    instancePath: toDisplayPath(instancePath),
    message,
    specPointer,
    // The schema in components.schemas that toSatisfySchemaInApiSpec checks is named once, by specPointer.
    ...(schemaPointer === undefined || schemaPointer === specPointer ? {} : { schemaPointer }),
  };
}

const success = (match: OperationMatch): ValidationResult => ({ ok: true, errors: [], match });

const failure = (errors: ValidationError[], match?: OperationMatch): ValidationResult => ({
  ok: false,
  errors,
  ...(match ? { match } : {}),
});
