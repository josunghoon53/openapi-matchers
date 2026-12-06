import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const project = fileURLToPath(new URL('../fixtures/vitest-project', import.meta.url));
const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));

/** Runs the fixture project with a real Vitest, outside this test run. */
function runProject(pool: 'forks' | 'threads', env: Record<string, string> = {}) {
  const output = join(mkdtempSync(join(tmpdir(), 'om-e2e-')), 'coverage.json');
  const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST')));
  const run = spawnSync(process.execPath, [vitest, 'run', `--pool=${pool}`], {
    cwd: project,
    env: { ...cleanEnv, ...env, OM_OUTPUT: output },
    encoding: 'utf8',
  });

  return { status: run.status, stdout: run.stdout + run.stderr, output };
}

describe('coverage with a real Vitest run', () => {
  it.each(['forks', 'threads'] as const)('merges what the test files in %s checked', (pool) => {
    const run = runProject(pool);
    const report = JSON.parse(readFileSync(run.output, 'utf8'));

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('OpenAPI coverage (petstore-30.yaml): 2/10 documented responses tested');
    expect(report.specs[0].covered).toEqual([
      { path: '/pets', method: 'GET', status: '200' },
      { path: '/pets/{petId}', method: 'GET', status: '200' },
    ]);
  });

  it('fails the run with failOnUncovered', () => {
    const run = runProject('forks', { OM_FAIL_ON_UNCOVERED: '1' });

    expect(run.status).not.toBe(0);
    expect(run.stdout).toContain('8 documented responses were not tested (failOnUncovered)');
  });
});
