import { matchOperation } from '../match/match-operation.js';
import type { NormalizedResponse, ValidateOptions, ValidationResult } from '../types.js';
import { validateResponse } from '../validate/validate-response.js';
import { isIgnoredRequest, isIgnoredTemplate, isIgnoredTemplateAt } from './ignore-paths.js';
import type { MatcherState } from './state.js';

export type CheckOutcome =
  /** The path template is in ignorePaths. */
  | { kind: 'ignored-template' }
  /** Only this request path is in ignorePaths. */
  | { kind: 'ignored-request'; lookup: ReturnType<typeof matchOperation> }
  | { kind: 'checked'; result: ValidationResult };

/**
 * Validates a response against the spec of the setup, after the ignorePaths of the setup.
 * Options given here win over the setup. Records nothing: coverage is up to the caller.
 */
export function checkResponse(state: MatcherState, response: NormalizedResponse, options: ValidateOptions = {}): CheckOutcome {
  // Decided before validation, so a method or status the spec does not document is skipped too.
  const lookup = matchOperation(state.spec.document, response.method, response.url, state.spec.resolveRef);
  const templateIgnored =
    lookup.kind !== 'path-not-found' &&
    (isIgnoredTemplateAt(state.ignorePaths, lookup.pathTemplate, lookup.base) ||
      isIgnoredTemplate(state.ignorePaths, state.spec.document, lookup.pathTemplate));

  if (templateIgnored) return { kind: 'ignored-template' };
  if (isIgnoredRequest(state.ignorePaths, state.spec.document, response.url)) return { kind: 'ignored-request', lookup };

  const result = validateResponse(state.spec, response, {
    strict: options.strict ?? state.strict,
    checkHeaders: options.checkHeaders ?? state.checkHeaders,
  });
  return { kind: 'checked', result };
}
