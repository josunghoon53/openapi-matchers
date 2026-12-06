import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const project = fileURLToPath(new URL('../fixtures/vitest-project', import.meta.url));

/**
 * Runs watch-driver.mjs in the fixture project: a first run, a rerun of pets.check.ts, a rerun of
 * every file, a cancelled rerun, then close. Returns the output of each step, split at the driver's markers.
 */
function runWatch(env: Record<string, string> = {}) {
  const scratch = mkdtempSync(join(tmpdir(), 'om-watch-'));
  const temporary = join(scratch, 'tmp');
  mkdirSync(temporary);
  const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST')));
  const run = spawnSync(process.execPath, ['watch-driver.mjs'], {
    cwd: project,
    env: { ...cleanEnv, ...env, TMPDIR: temporary, OM_OUTPUT: join(scratch, 'coverage.json'), NO_COLOR: '1' },
    encoding: 'utf8',
  });
  const stdout = run.stdout + run.stderr;
  const steps = stdout.split(/^--- .*$/m);
  const reports = [...stdout.matchAll(/^--- .* report=(.*)$/gm)].map(([, json]) => (json === 'none' ? undefined : JSON.parse(json as string)));
  const leftovers = readdirSync(temporary).filter((name) => name.startsWith('openapi-matchers-'));

  return { status: run.status, stdout, steps, reports, leftovers };
}

const getPets = { path: '/pets', method: 'GET', status: '200', specPointer: '../petstore-30.yaml#/paths/~1pets/get/responses/200' };
const getPet = { path: '/pets/{petId}', method: 'GET', status: '200', specPointer: '../petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200' };

// Each test starts Vitest in watch mode several times; on Windows that alone takes about 5 seconds.
describe('coverage in Vitest watch mode', { timeout: 30_000 }, () => {
  it('reports each run on its own, and writes the JSON report for it', () => {
    const run = runWatch();

    expect(run.status, run.stdout).toBe(0);
    expect(run.steps[0]).toContain('OpenAPI coverage (../petstore-30.yaml): 2/10 documented responses tested in this run (4 test files)');
    expect(run.reports[0].specs[0].covered).toEqual([getPets, getPet]);

    // Only pets.check.ts ran again: the report is about that file, not what earlier runs checked.
    expect(run.steps[1]).toContain('OpenAPI coverage (../petstore-30.yaml): 1/10 documented responses tested in this run (1 test file)');
    expect(run.reports[1].specs[0].covered).toEqual([getPets]);

    expect(run.steps[2]).toContain('OpenAPI coverage (../petstore-30.yaml): 2/10 documented responses tested in this run (4 test files)');
    expect(run.reports[2].specs[0].covered).toEqual([getPets, getPet]);

    // A cancelled run leaves the last report as it was.
    expect(run.steps[3]).toContain('OpenAPI coverage: no report, the run was cancelled before all tests ran');
    expect(run.steps[3]).not.toContain('documented responses tested');
    expect(run.reports[3]).toEqual(run.reports[2]);

    // Closing reports nothing more and removes the directory.
    expect(run.steps[4]).not.toContain('OpenAPI coverage');
    expect(run.reports[4]).toEqual(run.reports[2]);
    expect(run.leftovers).toEqual([]);
  });

  it('keeps watching with failOnUncovered and prints the count instead', () => {
    const run = runWatch({ OM_FAIL_ON_UNCOVERED: '1' });
    const note = 'documented responses were not tested (failOnUncovered applies to single runs, not to watch mode)';

    expect(run.status, run.stdout).toBe(0);
    expect(run.steps[0]).toContain(`8 ${note}`);
    expect(run.steps[1]).toContain(`9 ${note}`);
    expect(run.steps[2]).toContain(`8 ${note}`);
    expect(run.stdout).not.toContain('(failOnUncovered)\n');
  });

  it('without the reporter, says how to add it and reports nothing', () => {
    const run = runWatch({ OM_NO_REPORTER: '1' });

    expect(run.status, run.stdout).toBe(0);
    expect(run.stdout.match(/add 'openapi-matchers\/vitest\/reporter'/g)).toHaveLength(1);
    expect(run.stdout).not.toContain('documented responses tested');
    expect(run.reports).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(run.leftovers).toEqual([]);
  });
});
