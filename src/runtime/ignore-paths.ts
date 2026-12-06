import { requestPaths, serverBasePaths, trimTrailingSlash } from '../match/match-operation.js';
import type { OpenApiDocument } from '../types.js';

/** An entry of the ignorePaths option: a path template or request path, or a pattern. */
export type IgnorePath = string | RegExp;

/** Whether a path is one of the entries: a string equal to it or a pattern that matches it. */
export function isIgnored(entries: readonly IgnorePath[], path: string): boolean {
  return entries.some((entry) => (typeof entry === 'string' ? entry === path : test(entry, path)));
}

/**
 * Whether a documented path template (such as "/pets/{petId}") is ignored for every request: the
 * template matches as it is, or with each server base path in front ("/v1/pets/{petId}"). With
 * several servers, an entry for one base path ("/v2/pets") leaves the others in.
 */
export function isIgnoredTemplate(entries: readonly IgnorePath[], document: OpenApiDocument, template: string): boolean {
  const bases = serverBasePaths(document);
  return matchesAny(entries, [template]) || (bases.length > 0 && bases.every((base) => matchesAny(entries, [base + template])));
}

/** Whether a path template is ignored for a request that came through the server base path `base`. */
export function isIgnoredTemplateAt(entries: readonly IgnorePath[], template: string, base: string): boolean {
  return matchesAny(entries, [template, base + template]);
}

/**
 * Whether a request is ignored by its path. A string matches the path without a trailing slash,
 * with or without a server base path ("/health" matches "/health/" and "/v1/health"). A pattern
 * is tested against the path of the request as it is.
 */
export function isIgnoredRequest(entries: readonly IgnorePath[], document: OpenApiDocument, url: string): boolean {
  const pathname = pathnameOf(url);
  const paths = requestPaths(document, url).map(({ path }) => path);

  return entries.some((entry) => (typeof entry === 'string' ? paths.includes(trimTrailingSlash(entry)) : test(entry, pathname)));
}

/** The path of a request URL, which may be a full URL or only a path and query. */
export function pathnameOf(url: string): string {
  return new URL(url, 'http://localhost').pathname;
}

/** Strings are compared without a trailing slash, patterns are tested as they are. */
function matchesAny(entries: readonly IgnorePath[], paths: readonly string[]): boolean {
  const forms = [...new Set(paths.map(trimTrailingSlash))];
  return entries.some((entry) =>
    typeof entry === 'string' ? forms.includes(trimTrailingSlash(entry)) : forms.some((form) => test(entry, form)),
  );
}

function test(pattern: RegExp, path: string): boolean {
  pattern.lastIndex = 0;
  return pattern.test(path);
}
