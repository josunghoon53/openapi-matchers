import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

import { CACHE_DIR, fetchRealSpecs } from './fetch-specs.js';

export default async function setup(): Promise<() => void> {
  const start = performance.now();
  await fetchRealSpecs();
  console.log(`Real specs ready in ${CACHE_DIR} (${Math.round(performance.now() - start)} ms)`);

  const summary = join(CACHE_DIR, 'summary.json');
  rmSync(summary, { force: true });

  // The test file writes its measurements here; a passing test's console output is not shown.
  return () => {
    if (existsSync(summary)) console.table(JSON.parse(readFileSync(summary, 'utf8')));
  };
}
