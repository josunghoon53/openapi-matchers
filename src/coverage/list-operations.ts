import { createHash } from 'node:crypto';

import { HTTP_METHODS } from '../match/match-operation.js';
import { deref } from '../spec/deref.js';
import { toPointer } from '../spec/pointer.js';
import type { JsonObject, Spec } from '../types.js';

/** One documented response: a path template, a method and a responses key ("200", "4XX", "default"). */
export interface CoverageItem {
  path: string;
  method: string;
  status: string;
  /**
   * Added by listOperations, so that an untested response in the JSON report says where it is
   * documented and which handler serves it: "openapi.yaml#/paths/~1pets/get/responses/404".
   */
  specPointer?: string;
  operationId?: string;
  summary?: string;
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

      const about = {
        ...(typeof operation.operationId === 'string' ? { operationId: operation.operationId } : {}),
        ...(typeof operation.summary === 'string' ? { summary: operation.summary } : {}),
      };
      for (const status of Object.keys(operation.responses ?? {})) {
        const specPointer = `${spec.name}${toPointer(['paths', path, method, 'responses', status])}`;
        items.push({ path, method: method.toUpperCase(), status, specPointer, ...about });
      }
    }
  }

  return items;
}

/** A key that is the same for the same documented response. */
export const coverageKey = (item: CoverageItem) => `${item.method} ${item.path} ${item.status}`;

/**
 * Tells specs apart when the report merges worker files: the file URL of a spec file, or a hash
 * of a spec passed as an object. Two files can have the same name, and every object spec is "spec".
 */
export function specIdentity(spec: Spec): string {
  if (spec.rootKey.startsWith('file:')) return spec.rootKey;
  return `sha256:${createHash('sha256').update(canonicalJson(spec.document)).digest('hex')}`;
}

/** JSON with object keys sorted, so the same document gives the same text whatever its key order. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item !== null && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : item,
  );
}
