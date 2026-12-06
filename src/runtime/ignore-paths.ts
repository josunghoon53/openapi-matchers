import { requestPaths, trimTrailingSlash } from '../match/match-operation.js';
import type { OpenApiDocument } from '../types.js';

/** An entry of the ignorePaths option: a path template or request path, or a pattern. */
export type IgnorePath = string | RegExp;

/** Whether a path template (such as "/pets/{petId}") is ignored. */
export function isIgnored(entries: readonly IgnorePath[], path: string): boolean {
  return entries.some((entry) => (typeof entry === 'string' ? entry === path : test(entry, path)));
}

/**
 * Whether a request is ignored by its path. A string matches the path without a trailing slash,
 * with or without a server base path ("/health" matches "/health/" and "/v1/health"). A pattern
 * is tested against the path of the request as it is.
 */
export function isIgnoredRequest(entries: readonly IgnorePath[], document: OpenApiDocument, url: string): boolean {
  const pathname = pathnameOf(url);
  const paths = requestPaths(document, url);

  return entries.some((entry) => (typeof entry === 'string' ? paths.includes(trimTrailingSlash(entry)) : test(entry, pathname)));
}

/** The path of a request URL, which may be a full URL or only a path and query. */
export function pathnameOf(url: string): string {
  return new URL(url, 'http://localhost').pathname;
}

function test(pattern: RegExp, path: string): boolean {
  pattern.lastIndex = 0;
  return pattern.test(path);
}
