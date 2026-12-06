/** An entry of the ignorePaths option: a path template or request path, or a pattern. */
export type IgnorePath = string | RegExp;

/** Whether a path template (such as "/pets/{petId}") or a request path is ignored. */
export function isIgnored(entries: readonly IgnorePath[], path: string): boolean {
  return entries.some((entry) => {
    if (typeof entry === 'string') return entry === path;
    entry.lastIndex = 0;
    return entry.test(path);
  });
}

/** The path of a request URL, which may be a full URL or only a path and query. */
export function pathnameOf(url: string): string {
  return new URL(url, 'http://localhost').pathname;
}
