import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { deserialize, serialize } from 'node:v8';

import { parse as parseYaml } from 'yaml';

// Bump when the cached value changes shape or meaning, so old entries are not used.
const FORMAT = '1';

interface Entry {
  key: string;
  value: unknown;
}

/** `node_modules/.cache/openapi-matchers` in the working directory, or undefined without `node_modules`. */
export function defaultCacheDirectory(): string | undefined {
  const modules = resolve('node_modules');
  return existsSync(modules) ? join(modules, '.cache', 'openapi-matchers') : undefined;
}

/**
 * Parses YAML, keeping the result in `directory` so the next test file (a new process in Vitest)
 * reads it back instead of parsing again: parsing a large spec takes much longer than reading it.
 * The entry is keyed by the text, so an edited file is parsed again. A cache that cannot be read
 * or written is skipped.
 */
export function parseYamlCached(path: string, text: string, directory: string | undefined): unknown {
  if (directory === undefined) return parseYaml(text);

  const key = createHash('sha256').update(`${FORMAT}\0${process.versions.v8}\0${text}`).digest('hex');
  // One entry per file, so editing a spec replaces its entry instead of adding one.
  const file = join(directory, `${createHash('sha256').update(path).digest('hex').slice(0, 32)}.v8`);

  try {
    const entry = deserialize(readFileSync(file)) as Entry;
    if (entry?.key === key) return entry.value;
  } catch {
    // No entry yet, or one that cannot be read.
  }

  const value = parseYaml(text);
  // Workers run at the same time: write elsewhere, then rename, so no one reads half an entry.
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    mkdirSync(directory, { recursive: true });
    writeFileSync(temporary, serialize({ key, value } satisfies Entry));
    renameSync(temporary, file);
  } catch {
    try {
      rmSync(temporary, { force: true });
    } catch {
      // The directory could not be made either, so there is nothing to remove.
    }
  }
  return value;
}
