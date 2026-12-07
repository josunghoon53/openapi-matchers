import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

const project = fileURLToPath(new URL('../fixtures/msw-project', import.meta.url));
const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));

interface JsonReport {
  numFailedTests: number;
  numPassedTests: number;
  testResults: Array<{ assertionResults: Array<{ title: string; status: string; failureMessages: string[] }> }>;
}

it('fails the tests that got a mock the spec does not allow, in a real Vitest run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'om-msw-run-'));
  try {
    const file = join(dir, 'report.json');
    const env = {
      ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST') && name !== 'FORCE_COLOR')),
      NO_COLOR: '1',
    };
    const run = spawnSync(process.execPath, [vitest, 'run', '--reporter=json', `--outputFile=${file}`], {
      cwd: project,
      env,
      encoding: 'utf8',
      timeout: 60_000,
    });
    const output = run.stdout + run.stderr;
    if (run.error || run.signal) expect.fail(`the child Vitest did not finish (${run.error?.message ?? run.signal}):\n${output}`);

    const report = JSON.parse(readFileSync(file, 'utf8')) as JsonReport;
    const tests = new Map(report.testResults.flatMap((result) => result.assertionResults).map((test) => [test.title, test]));

    expect(run.status, output).toBe(1);
    expect(report.numFailedTests).toBe(2);
    expect(report.numPassedTests).toBe(2);
    expect(tests.get('mock that matches the spec')?.status).toBe('passed');
    expect(tests.get('request the test does not wait for')?.status).toBe('passed');
    const drift = tests.get('mock that drifts from the spec');
    expect(drift?.status).toBe('failed');
    expect(drift?.failureMessages.join('\n')).toContain('MSW mock response does not satisfy the API spec');
    expect(drift?.failureMessages.join('\n')).not.toContain('requested in');
    const late = tests.get('test that runs while the late response arrives');
    expect(late?.status).toBe('failed');
    expect(late?.failureMessages.join('\n')).toContain('requested in: request the test does not wait for');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
