import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { REAL_SPECS, type RealSpec } from './manifest.js';

/** Where downloaded specs are kept between runs. CI caches this directory. */
export const CACHE_DIR = process.env.REAL_SPECS_DIR ?? fileURLToPath(new URL('../../.cache/real-specs/', import.meta.url));

export const specDir = (spec: RealSpec) => join(CACHE_DIR, spec.id);

const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

/**
 * Hash of a directory: every file's path (with "/") and SHA-256, sorted by path. It does not depend
 * on how the archive was compressed, only on the files in it.
 */
export function treeHash(dir: string): string {
  const lines: string[] = [];
  const walk = (current: string) => {
    for (const name of readdirSync(current)) {
      const path = join(current, name);
      if (statSync(path).isDirectory()) walk(path);
      else lines.push(`${relative(dir, path).split(sep).join('/')} ${sha256(readFileSync(path))}`);
    }
  };
  walk(dir);
  return sha256(lines.sort().join('\n'));
}

async function download(url: string): Promise<Buffer> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Could not download ${url}: ${(lastError as Error).message}`);
}

const rawUrl = (spec: RealSpec, path: string) => `${spec.repository.replace('https://github.com/', 'https://raw.githubusercontent.com/')}/${spec.commit}/${path}`;

async function fetchFile(spec: RealSpec, file: { path: string; sha256: string }): Promise<void> {
  const target = join(specDir(spec), file.path);
  if (existsSync(target) && sha256(readFileSync(target)) === file.sha256) return;

  const url = rawUrl(spec, file.path);
  const data = await download(url);
  const actual = sha256(data);
  if (actual !== file.sha256) throw new Error(`${url} has SHA-256 ${actual}, but the manifest pins ${file.sha256}`);

  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, data);
}

async function fetchArchive(spec: RealSpec, archive: { dir: string; sha256: string }): Promise<void> {
  const target = join(specDir(spec), archive.dir);
  if (existsSync(target) && treeHash(target) === archive.sha256) return;

  const url = `${spec.repository.replace('https://github.com/', 'https://codeload.github.com/')}/tar.gz/${spec.commit}`;
  const data = await download(url);
  const temp = mkdtempSync(join(CACHE_DIR, `.${spec.id}-`));
  try {
    writeFileSync(join(temp, 'archive.tar.gz'), data);
    mkdirSync(join(temp, 'out'));
    // tar ships with Linux, macOS and Windows 10+; Node has no tar reader.
    execFileSync('tar', ['-xzf', 'archive.tar.gz', '-C', 'out', '--strip-components=1'], { cwd: temp });

    const extracted = join(temp, 'out', archive.dir);
    const actual = treeHash(extracted);
    if (actual !== archive.sha256) throw new Error(`${archive.dir} in ${url} has tree hash ${actual}, but the manifest pins ${archive.sha256}`);

    rmSync(target, { recursive: true, force: true });
    mkdirSync(dirname(target), { recursive: true });
    renameSync(extracted, target);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

/** Downloads every spec that is missing from the cache or does not match its pinned hash. */
export async function fetchRealSpecs(specs: RealSpec[] = REAL_SPECS): Promise<void> {
  mkdirSync(CACHE_DIR, { recursive: true });
  await Promise.all(
    specs.map(async (spec) => {
      for (const file of spec.files ?? []) await fetchFile(spec, file);
      if (spec.archive) await fetchArchive(spec, spec.archive);
    }),
  );
}
