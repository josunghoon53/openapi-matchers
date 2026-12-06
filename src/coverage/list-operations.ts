import { HTTP_METHODS } from '../match/match-operation.js';
import { deref } from '../spec/deref.js';
import type { JsonObject, Spec } from '../types.js';

/** One documented response: a path template, a method and a responses key ("200", "4XX", "default"). */
export interface CoverageItem {
  path: string;
  method: string;
  status: string;
}

/** Lists every documented response of every operation, in spec order. */
export function listOperations(spec: Spec): CoverageItem[] {
  const items: CoverageItem[] = [];

  for (const [path, value] of Object.entries(spec.document.paths ?? {})) {
    const pathItem = deref(value, spec.resolveRef) as JsonObject | undefined;
    if (!pathItem) continue;

    for (const method of HTTP_METHODS) {
      const operation = pathItem[method] as JsonObject | undefined;
      if (!operation || typeof operation !== 'object') continue;

      for (const status of Object.keys(operation.responses ?? {})) {
        items.push({ path, method: method.toUpperCase(), status });
      }
    }
  }

  return items;
}

/** A key that is the same for the same documented response. */
export const coverageKey = (item: CoverageItem) => `${item.method} ${item.path} ${item.status}`;
