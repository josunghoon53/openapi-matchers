import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

const project = fileURLToPath(new URL('../fixtures/msw-project', import.meta.url));
const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));

it('fails the tests that got a mock the spec does not allow, in a real Vitest run', () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST')));
  const run = spawnSync(process.execPath, [vitest, 'run'], { cwd: project, env, encoding: 'utf8' });
  const output = run.stdout + run.stderr;

  expect(run.status).toBe(1);
  expect(output).toContain('Tests  2 failed | 2 passed (4)');
  expect(output).toContain('× mock that drifts from the spec');
  expect(output).toContain('× test that runs while the late response arrives');
  expect(output).toContain('GET https://api.example.com/v1/pets/9 → 200 (mocked)\n  requested in: request the test does not wait for');
});
