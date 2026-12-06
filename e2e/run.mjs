// Packs the package and runs the consumer projects in e2e/ against it, the way users install it.
// Versions can be changed for CI: JEST_VERSION, VITEST_VERSION, TS_VERSION.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const jest = process.env.JEST_VERSION ?? '30';
const vitest = process.env.VITEST_VERSION ?? '5';
const typescript = process.env.TS_VERSION ?? '5';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

const workspace = mkdtempSync(join(tmpdir(), 'openapi-matchers-e2e-'));
let failures = 0;

function run(cwd, command, args, env = {}) {
  const result = spawnSync(command, args, { cwd, env: { ...process.env, ...env }, encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function check(name, ok, output) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) {
    failures += 1;
    console.log(output);
  }
}

try {
  // prepack builds dist and prints the build log to stdout, so take the tarball from its own folder.
  const packDir = join(workspace, 'pack');
  mkdirSync(packDir);
  execFileSync(npm, ['pack', '--pack-destination', packDir], { cwd: root, stdio: 'inherit' });
  const tarball = join(packDir, readdirSync(packDir).find((file) => file.endsWith('.tgz')));

  for (const name of ['shared', 'vitest', 'jest']) cpSync(join(root, 'e2e', name), join(workspace, name), { recursive: true });

  const vitestDir = join(workspace, 'vitest');
  execFileSync(npm, ['install', '--no-audit', '--no-fund', '-D', tarball, `vitest@${vitest}`, `typescript@${typescript}`, '@types/node@22'], { cwd: vitestDir, stdio: 'inherit' });

  let result = run(vitestDir, npx, ['vitest', 'run']);
  check('vitest: matchers and coverage', result.status === 0 && result.output.includes('2/10 documented responses tested'), result.output);
  result = run(vitestDir, npx, ['vitest', 'run'], { FAIL_ON_UNCOVERED: '1' });
  check('vitest: failOnUncovered fails the run', result.status !== 0, result.output);
  result = run(vitestDir, npx, ['tsc', '-p', '.']);
  check('vitest: types (skipLibCheck false)', result.status === 0, result.output);

  const jestDir = join(workspace, 'jest');
  execFileSync(npm, ['install', '--no-audit', '--no-fund', '-D', tarball, `jest@${jest}`, `@jest/globals@${jest}`, `@types/jest@${jest}`, `typescript@${typescript}`, '@types/node@22'], { cwd: jestDir, stdio: 'inherit' });

  result = run(jestDir, npx, ['jest']);
  check('jest: matchers, jestOpenAPI and coverage', result.status === 0 && result.output.includes('2/10 documented responses tested'), result.output);
  result = run(jestDir, npx, ['jest'], { FAIL_ON_UNCOVERED: '1' });
  check('jest: failOnUncovered fails the run', result.status !== 0, result.output);
  result = run(jestDir, npx, ['jest', '-c', 'jest.no-globals.config.js']);
  check('jest: injectGlobals false', result.status === 0, result.output);
  result = run(jestDir, npx, ['tsc', '-p', '.']);
  check('jest: types for @types/jest and @jest/globals (skipLibCheck false)', result.status === 0, result.output);
  result = run(jestDir, npx, ['tsc', '-p', 'tsconfig.node10.json']);
  check('jest: types with module commonjs (moduleResolution node10)', result.status === 0, result.output);
} finally {
  rmSync(workspace, { recursive: true, force: true });
}

if (failures > 0) {
  console.log(`${failures} package check(s) failed`);
  process.exit(1);
}
