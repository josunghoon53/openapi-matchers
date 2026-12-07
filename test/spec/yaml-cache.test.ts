import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deserialize, serialize } from 'node:v8';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { parseYamlCached } from '../../src/spec/yaml-cache.js';

describe('parseYamlCached', () => {
  let directory: string;
  const path = '/specs/openapi.yaml';

  beforeEach(() => {
    directory = join(mkdtempSync(join(tmpdir(), 'openapi-matchers-cache-')), 'cache');
  });

  afterEach(() => {
    rmSync(join(directory, '..'), { recursive: true, force: true });
  });

  const entries = () => readdirSync(directory).filter((name) => name.endsWith('.v8'));

  it('parses YAML and keeps the result for the next call', () => {
    expect(parseYamlCached(path, 'a: 1\n', directory)).toEqual({ a: 1 });
    expect(entries()).toHaveLength(1);

    // Replace the stored value: a second call that returns it read the entry instead of parsing.
    const name = entries()[0]!;
    const entry = deserialize(readFileSync(join(directory, name))) as { key: string };
    writeFileSync(join(directory, name), serialize({ key: entry.key, value: { fromCache: true } }));

    expect(parseYamlCached(path, 'a: 1\n', directory)).toEqual({ fromCache: true });
  });

  it('parses again when the text changes, and replaces the entry', () => {
    parseYamlCached(path, 'a: 1\n', directory);
    expect(parseYamlCached(path, 'a: 2\n', directory)).toEqual({ a: 2 });
    expect(entries()).toHaveLength(1);
  });

  it('keeps one entry per file', () => {
    parseYamlCached('/specs/a.yaml', 'a: 1\n', directory);
    parseYamlCached('/specs/b.yaml', 'b: 1\n', directory);
    expect(entries()).toHaveLength(2);
  });

  it('keeps what JSON would lose: shared aliases and non-finite numbers', () => {
    const text = 'base: &b { x: .inf }\ncopy: *b\n';
    parseYamlCached(path, text, directory);
    const value = parseYamlCached(path, text, directory) as { base: { x: number }; copy: unknown };

    expect(value.base.x).toBe(Infinity);
    expect(value.copy).toBe(value.base);
  });

  it('parses an entry that cannot be read again', () => {
    parseYamlCached(path, 'a: 1\n', directory);
    writeFileSync(join(directory, entries()[0]!), 'not a v8 value');
    expect(parseYamlCached(path, 'a: 1\n', directory)).toEqual({ a: 1 });
  });

  it('still parses when the cache cannot be written', () => {
    const file = join(directory, '..', 'a-file');
    writeFileSync(file, '');
    // A directory under a regular file cannot be created.
    expect(parseYamlCached(path, 'a: 1\n', join(file, 'cache'))).toEqual({ a: 1 });
  });

  it('parses without a cache directory', () => {
    expect(parseYamlCached(path, 'a: 1\n', undefined)).toEqual({ a: 1 });
  });

  it('throws the parse error and stores nothing', () => {
    expect(() => parseYamlCached(path, 'a: [1\n', directory)).toThrow();
    expect(readdirSync(join(directory, '..'))).not.toContain('cache');
  });
});
