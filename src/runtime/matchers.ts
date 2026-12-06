import { matchOperation } from '../match/match-operation.js';
import { normalizeResponse } from '../response/normalize-response.js';
import type { ValidateOptions } from '../types.js';
import { validateResponse } from '../validate/validate-response.js';
import { validateSchema } from '../validate/validate-schema.js';
import { describeResponse, formatErrorList } from './failure-message.js';
import { isIgnored, pathnameOf } from './ignore-paths.js';
import { getState } from './state.js';

export interface MatcherResult {
  pass: boolean;
  message: () => string;
}

/** expect(response).toSatisfyApiSpec(): the response is documented and its body matches. */
export function toSatisfyApiSpec(received: unknown, options: ValidateOptions = {}): MatcherResult {
  const state = getState('toSatisfyApiSpec');
  const response = normalizeResponse(received);
  const subject = describeResponse(response);
  const ignored: MatcherResult = {
    pass: true,
    message: () => `expected ${subject} not to satisfy the API spec, but its path is in ignorePaths`,
  };

  if (isIgnored(state.ignorePaths, pathnameOf(response.url))) {
    // The coverage list was made from path templates, so drop the template this request belongs to.
    const lookup = matchOperation(state.spec.document, response.method, response.url, state.spec.resolveRef);
    if (lookup.kind !== 'path-not-found') state.recorder?.ignore(lookup.pathTemplate);
    return ignored;
  }

  const result = validateResponse(state.spec, response, { strict: options.strict ?? state.strict });
  const { match } = result;

  if (match && isIgnored(state.ignorePaths, match.pathTemplate)) return ignored;
  if (match?.statusKey) {
    state.recorder?.record({ path: match.pathTemplate, method: match.method, status: match.statusKey });
  }

  return result.ok
    ? { pass: true, message: () => `expected ${subject} not to satisfy the API spec, but it does` }
    : { pass: false, message: () => formatErrorList(`expected ${subject} to satisfy the API spec`, result.errors) };
}

/** expect(value).toSatisfySchemaInApiSpec('User'): the value matches a schema in components.schemas. */
export function toSatisfySchemaInApiSpec(received: unknown, schemaName: unknown, options: ValidateOptions = {}): MatcherResult {
  const state = getState('toSatisfySchemaInApiSpec');

  if (typeof schemaName !== 'string') {
    throw new TypeError("toSatisfySchemaInApiSpec needs a schema name, for example toSatisfySchemaInApiSpec('User')");
  }

  const result = validateSchema(state.spec, received, schemaName, { strict: options.strict ?? state.strict });

  return result.ok
    ? { pass: true, message: () => `expected value not to satisfy the ${schemaName} schema, but it does` }
    : { pass: false, message: () => formatErrorList(`expected value to satisfy the ${schemaName} schema in the API spec`, result.errors) };
}
