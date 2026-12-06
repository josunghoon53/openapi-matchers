import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const project = fileURLToPath(new URL('../fixtures/vitest-project', import.meta.url));
const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));

/** Runs the fixture project with a real Vitest, outside this test run. */
function runProject(pool: 'forks' | 'threads', env: Record<string, string> = {}, args: string[] = []) {
  const output = join(mkdtempSync(join(tmpdir(), 'om-e2e-')), 'coverage.json');
  const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST')));
  const run = spawnSync(process.execPath, [vitest, 'run', `--pool=${pool}`, ...args], {
    cwd: project,
    env: { ...cleanEnv, ...env, OM_OUTPUT: output },
    encoding: 'utf8',
  });

  return { status: run.status, stdout: run.stdout + run.stderr, output };
}

/** Starts the fixture project, sends a signal once a test is running, and resolves when Vitest exits. */
async function interruptProject(signal: NodeJS.Signals) {
  const scratch = mkdtempSync(join(tmpdir(), 'om-e2e-signal-'));
  const ready = join(scratch, 'ready');
  const output = join(scratch, 'coverage.json');
  // Vitest's own temporary files go elsewhere; the coverage directory is made in TMPDIR.
  const temporary = join(scratch, 'tmp');
  mkdirSync(temporary);
  const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST')));
  const child = spawn(process.execPath, [vitest, 'run'], {
    cwd: project,
    env: { ...cleanEnv, TMPDIR: temporary, OM_READY_FILE: ready, OM_OUTPUT: output },
  });
  let stdout = '';
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stdout += chunk));

  const exited = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)));
  while (!existsSync(ready)) await new Promise((resolve) => setTimeout(resolve, 20));
  child.kill(signal);
  const status = await exited;

  return { status, stdout, output, leftovers: readdirSync(temporary).filter((name) => name.startsWith('openapi-matchers-')) };
}

describe('coverage with a real Vitest run', () => {
  it.each(['forks', 'threads'] as const)('merges what the test files in %s checked', (pool) => {
    const run = runProject(pool);
    const report = JSON.parse(readFileSync(run.output, 'utf8'));

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('OpenAPI coverage (../petstore-30.yaml): 2/10 documented responses tested');
    expect(report.specs[0].covered).toEqual([
      { path: '/pets', method: 'GET', status: '200', specPointer: '../petstore-30.yaml#/paths/~1pets/get/responses/200' },
      { path: '/pets/{petId}', method: 'GET', status: '200', specPointer: '../petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200' },
    ]);
  });

  it('fails the run with failOnUncovered', () => {
    const run = runProject('forks', { OM_FAIL_ON_UNCOVERED: '1' });

    expect(run.status).not.toBe(0);
    expect(run.stdout).toContain('8 documented responses were not tested (failOnUncovered)');
  });

  it('writes no report when the run stops early', () => {
    // --bail cancels the run after the first failure, the same way Ctrl+C in the terminal does.
    const run = runProject('forks', { OM_FAIL_CHECK: '1', OM_FAIL_ON_UNCOVERED: '1' }, ['--bail=1', '--maxWorkers=1']);

    expect(run.status).not.toBe(0);
    expect(run.stdout).toContain('OpenAPI coverage: no report, the run was cancelled before all tests ran (test-failure)');
    expect(run.stdout).not.toContain('documented responses tested');
    expect(run.stdout).not.toContain('(failOnUncovered)');
    expect(existsSync(run.output)).toBe(false);
  });

  it.each(['SIGINT', 'SIGTERM'] as const)('removes the coverage directory when the run gets %s', async (signal) => {
    const run = await interruptProject(signal);

    expect(run.status, run.stdout).not.toBe(0);
    expect(run.leftovers).toEqual([]);
    expect(existsSync(run.output)).toBe(false);
  });
});
