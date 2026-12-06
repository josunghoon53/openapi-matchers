const escapeSegment = (segment: string) => segment.replace(/~/g, '~0').replace(/\//g, '~1');

const unescapeSegment = (segment: string) => {
  let decoded = segment;

  try {
    decoded = decodeURIComponent(segment);
  } catch {
    // A literal "%" that is not an escape: keep the segment as it is.
  }

  return decoded.replace(/~1/g, '/').replace(/~0/g, '~');
};

/** Builds a JSON pointer fragment such as "#/paths/~1pets/get". */
export function toPointer(segments: string[]): string {
  return `#/${segments.map(escapeSegment).join('/')}`;
}

/** Reads the value at a JSON pointer, given without the leading "#" (for example "/paths/~1pets"). */
export function getByPointer(document: unknown, pointer: string): unknown {
  if (pointer === '' || pointer === '/') {
    return document;
  }

  let current: unknown = document;

  for (const segment of pointer.slice(1).split('/').map(unescapeSegment)) {
    if (current === null || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }

  return current;
}

/** Turns a JSON pointer like "/owner/tags/0" into "$.owner.tags[0]". */
export function toDisplayPath(pointer: string): string {
  if (pointer === '') {
    return '$';
  }

  return pointer
    .slice(1)
    .split('/')
    .map((segment) => segment.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((path, segment) => {
      if (/^\d+$/.test(segment)) return `${path}[${segment}]`;
      if (/^[A-Za-z_$][\w$]*$/.test(segment)) return `${path}.${segment}`;
      return `${path}[${JSON.stringify(segment)}]`;
    }, '$');
}
