export type DerefResult =
  | { kind: 'ok'; value: unknown }
  | { kind: 'missing' | 'circular'; ref: string };

/**
 * Follows `$ref` until it reaches an object without one, as OpenAPI allows for path items,
 * responses and other reusable objects. Returns undefined for a missing target or a cycle.
 */
export function deref(value: unknown, resolveRef: (ref: string) => unknown): unknown {
  const result = derefChain(value, resolveRef);
  return result.kind === 'ok' ? result.value : undefined;
}

/** Like deref, but says which `$ref` could not be followed, so callers can report it. */
export function derefChain(value: unknown, resolveRef: (ref: string) => unknown): DerefResult {
  const seen = new Set<string>();
  let current = value;

  while (current !== null && typeof current === 'object' && typeof (current as { $ref?: unknown }).$ref === 'string') {
    const ref = (current as { $ref: string }).$ref;
    if (seen.has(ref)) return { kind: 'circular', ref };
    seen.add(ref);
    current = resolveRef(ref);
    if (current === undefined) return { kind: 'missing', ref };
  }

  return { kind: 'ok', value: current };
}
