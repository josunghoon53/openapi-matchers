import { deref } from '../spec/deref.js';
import type { JsonObject, OpenApiDocument } from '../types.js';

export const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

export type OperationLookup =
  | { kind: 'matched'; pathTemplate: string; base: string; method: string; operation: JsonObject }
  | { kind: 'path-not-found'; pathname: string; suggestion?: string }
  | { kind: 'method-not-allowed'; pathTemplate: string; base: string; allowed: string[] };

/**
 * Finds the operation for a request. When several path templates match, the one with the most
 * literal segments wins (`/pets/mine` over `/pets/{id}`); on a tie, one that documents the
 * request's method (issue #301), then the first one in the spec. A path item that is a `$ref` is
 * followed with `resolveRef`. `base` is the server base path the request came through ("" when it
 * had none).
 */
export function matchOperation(
  document: OpenApiDocument,
  method: string,
  url: string,
  resolveRef: (ref: string) => unknown,
): OperationLookup {
  const pathname = trimTrailingSlash(new URL(url, 'http://localhost').pathname);
  const paths = document.paths ?? {};
  const templates = Object.keys(paths);
  let best: Array<{ template: string; base: string }> = [];
  let bestLiterals = -1;

  for (const { base, path } of requestPaths(document, url)) {
    for (const template of templates) {
      const literals = matchTemplate(template, path);
      if (literals === undefined || literals < bestLiterals) continue;
      if (literals > bestLiterals) {
        best = [];
        bestLiterals = literals;
      }
      best.push({ template, base });
    }
  }

  if (best.length === 0) {
    return { kind: 'path-not-found', pathname, suggestion: closestTemplate(pathname, templates) };
  }

  const candidates = best.map(({ template, base }) => {
    const pathItem = (deref(paths[template], resolveRef) ?? {}) as JsonObject;
    const operation = pathItem[method.toLowerCase()];
    return { template, base, pathItem, operation: operation !== null && typeof operation === 'object' ? (operation as JsonObject) : undefined };
  });
  const found = candidates.find((candidate) => candidate.operation !== undefined);

  if (found === undefined) {
    // Every tied template could have been meant, so the methods of all of them are listed.
    const { template, base } = candidates[0]!;
    const allowed = HTTP_METHODS.filter((name) => candidates.some(({ pathItem }) => pathItem[name])).map((name) => name.toUpperCase());
    return { kind: 'method-not-allowed', pathTemplate: template, base, allowed };
  }

  return { kind: 'matched', pathTemplate: found.template, base: found.base, method: method.toUpperCase(), operation: found.operation! };
}

/**
 * The paths a request URL can have in `paths`: its path without a trailing slash, with each server
 * base path taken off (longest first), and as it is, each with the base it was taken off.
 */
export function requestPaths(document: OpenApiDocument, url: string): Array<{ base: string; path: string }> {
  const pathname = trimTrailingSlash(new URL(url, 'http://localhost').pathname);
  const paths: Array<{ base: string; path: string }> = [];

  for (const base of [...new Set([...serverBasePaths(document), ''])]) {
    const path = stripBase(pathname, base);
    if (path !== undefined) paths.push({ base, path });
  }

  return paths;
}

// A loaded spec's document does not change, so its base paths are worked out once.
const basePathsByDocument = new WeakMap<OpenApiDocument, readonly string[]>();

/** The base paths of `servers` ("" for a server at the root), longest first. */
export function serverBasePaths(document: OpenApiDocument): readonly string[] {
  let cached = basePathsByDocument.get(document);
  if (cached === undefined) {
    cached = computeBasePaths(document);
    basePathsByDocument.set(document, cached);
  }
  return cached;
}

function computeBasePaths(document: OpenApiDocument): string[] {
  const bases = (document.servers ?? []).flatMap((server) =>
    serverUrls(server).map((url) => {
      try {
        return trimTrailingSlash(new URL(url, 'http://localhost').pathname);
      } catch {
        return '';
      }
    }),
  );

  return [...new Set(bases.map((base) => (base === '/' ? '' : base)))].sort((a, b) => b.length - a.length);
}

/** Most server URLs one server may expand to; a spec with large enums should not slow every request. */
const MAX_SERVER_URLS = 64;

/**
 * A server URL with its variables filled in: every combination of each variable's default and enum
 * values, the all-defaults one first. Past MAX_SERVER_URLS combinations the rest are left out.
 */
function serverUrls(server: NonNullable<OpenApiDocument['servers']>[number]): string[] {
  let urls = [server.url];

  for (const name of new Set([...server.url.matchAll(/\{([^}]+)\}/g)].map((match) => match[1]!))) {
    const variable = server.variables?.[name];
    const values = [...new Set([variable?.default ?? '', ...(Array.isArray(variable?.enum) ? variable.enum.map(String) : [])])];
    urls = urls
      .flatMap((url) => values.map((value) => url.replaceAll(`{${name}}`, () => value)))
      .slice(0, MAX_SERVER_URLS);
  }

  return urls;
}

function stripBase(pathname: string, base: string): string | undefined {
  if (base === '') return pathname;
  if (pathname === base) return '/';
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : undefined;
}

/** Returns how many literal segments matched, or undefined when the path does not fit the template. */
function matchTemplate(template: string, path: string): number | undefined {
  const templateSegments = trimTrailingSlash(template).split('/');
  const pathSegments = path.split('/');

  if (templateSegments.length !== pathSegments.length) {
    return undefined;
  }

  let literals = 0;

  for (const [index, segment] of templateSegments.entries()) {
    const actual = pathSegments[index]!;

    if (!segment.includes('{')) {
      if (decodeSegment(segment) !== decodeSegment(actual)) return undefined;
      literals += 1;
    } else if (!segmentPattern(segment).test(actual)) {
      return undefined;
    }
  }

  return literals;
}

/**
 * A request path arrives percent-encoded (`/%EC%B9%B4...`, `/a%20b`) while the spec usually writes
 * the characters themselves, so literal segments are compared decoded. Text that is not valid
 * percent-encoding is compared as it is.
 */
function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function segmentPattern(segment: string): RegExp {
  const parts = segment.split(/\{[^}]+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${parts.join('[^/]+')}$`);
}

export function trimTrailingSlash(path: string): string {
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

function closestTemplate(pathname: string, templates: string[]): string | undefined {
  let closest: string | undefined;
  let closestDistance = Number.POSITIVE_INFINITY;

  for (const template of templates) {
    const distance = levenshtein(pathname, fillParameters(template, pathname));
    if (distance < closestDistance) {
      closest = template;
      closestDistance = distance;
    }
  }

  return closest;
}

/** Puts the request's own segments into a template's parameters, so only real differences count. */
function fillParameters(template: string, pathname: string): string {
  const templateSegments = template.split('/');
  const pathSegments = pathname.split('/');

  if (templateSegments.length !== pathSegments.length) {
    return template;
  }

  return templateSegments
    .map((segment, index) => (segment.includes('{') ? pathSegments[index]! : segment))
    .join('/');
}

function levenshtein(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);

  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost);
    }
    previous = current;
  }

  return previous[b.length]!;
}
