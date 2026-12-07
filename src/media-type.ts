/** "application/json; charset=utf-8" → "application/json". */
export function mediaTypeOf(contentType: string | undefined): string | undefined {
  const mediaType = contentType?.split(';')[0]?.trim().toLowerCase();
  return mediaType === '' ? undefined : mediaType;
}

/** application/json, application/problem+json and the like. */
export function isJsonMediaType(contentType: string | undefined): boolean {
  return /^[\w.+-]+\/(?:[\w.-]+\+)?json$/.test(mediaTypeOf(contentType) ?? '');
}

/**
 * Whether a body of this content type is text that is not JSON: text/*, XML and form data.
 * A response without a content type counts as text too.
 */
export function isTextMediaType(contentType: string | undefined): boolean {
  const mediaType = mediaTypeOf(contentType);
  if (mediaType === undefined) return true;

  return (
    mediaType.startsWith('text/') ||
    /^[\w.+-]+\/(?:[\w.-]+\+)?xml$/.test(mediaType) ||
    mediaType === 'application/x-www-form-urlencoded'
  );
}
