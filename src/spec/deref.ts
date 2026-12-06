/**
 * Follows `$ref` until it reaches an object without one, as OpenAPI allows for path items,
 * responses and other reusable objects. Returns undefined for a missing target or a cycle.
 */
export function deref(value: unknown, resolveRef: (ref: string) => unknown): unknown {
  const seen = new Set<string>();
  let current = value;

  while (current !== null && typeof current === 'object' && typeof (current as { $ref?: unknown }).$ref === 'string') {
    const ref = (current as { $ref: string }).$ref;
    if (seen.has(ref)) return undefined;
    seen.add(ref);
    current = resolveRef(ref);
  }

  return current;
}
