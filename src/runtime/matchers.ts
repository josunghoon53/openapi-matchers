import { matchOperation } from '../match/match-operation.js';
import { normalizeResponse } from '../response/normalize-response.js';
import type { ValidateOptions } from '../types.js';
import { selectResponse } from '../validate/select-response.js';
import { validateResponse } from '../validate/validate-response.js';
import { validateSchema } from '../validate/validate-schema.js';
import { describeResponse, formatErrorList } from './failure-message.js';
import { isIgnoredRequest, isIgnoredTemplate, isIgnoredTemplateAt } from './ignore-paths.js';
import { getState } from './state.js';

export interface MatcherResult {
  pass: boolean;
  message: () => string;
}

/** expect(response).toSatisfyApiSpec(): the response is documented and its headers and body match. */
export function toSatisfyApiSpec(received: unknown, options: ValidateOptions = {}): MatcherResult {
  const state = getState('toSatisfyApiSpec');
  const response = normalizeResponse(received);
  const subject = describeResponse(response);
  const ignored: MatcherResult = {
    pass: true,
    message: () => `expected ${subject} not to satisfy the API spec, but its path is in ignorePaths`,
  };

  // Decided before validation, so a method or status the spec does not document is skipped too.
  const lookup = matchOperation(state.spec.document, response.method, response.url, state.spec.resolveRef);
  const templateIgnored =
    lookup.kind !== 'path-not-found' &&
    (isIgnoredTemplateAt(state.ignorePaths, lookup.pathTemplate, lookup.base) ||
      isIgnoredTemplate(state.ignorePaths, state.spec.document, lookup.pathTemplate));

  if (templateIgnored) return ignored;

  if (isIgnoredRequest(state.ignorePaths, state.spec.document, response.url)) {
    // Only this request was skipped, so only its documented response leaves the coverage list.
    if (lookup.kind === 'matched') {
      const selection = selectResponse(lookup.operation, response.status, state.spec.resolveRef);
      if (selection.kind === 'found') {
        state.recorder?.ignore({ path: lookup.pathTemplate, method: lookup.method, status: selection.statusKey });
      }
    }
    return ignored;
  }

  const result = validateResponse(state.spec, response, {
    strict: options.strict ?? state.strict,
    checkHeaders: options.checkHeaders ?? state.checkHeaders,
  });
  const { match } = result;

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
