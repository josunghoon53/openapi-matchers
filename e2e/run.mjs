// Packs the package and runs the consumer projects in e2e/ against it, the way users install it.
// Versions can be changed for CI: JEST_VERSION, VITEST_VERSION, TS_VERSION.
// With the argument `examples`, runs the projects in examples/ instead, with the versions they list.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const suite = process.argv[2] ?? 'package';
if (suite !== 'package' && suite !== 'examples') throw new Error(`Unknown suite ${suite}: use package or examples`);
const jest = process.env.JEST_VERSION ?? '30';
const vitest = process.env.VITEST_VERSION ?? '5';
const typescript = process.env.TS_VERSION ?? '5';
// Under `npm run`, npm_execpath is npm's own script, so npm runs through node without a shell.
// Otherwise fall back to the npm command; on Windows that is npm.cmd, which Node only spawns with a shell.
const npmCli = process.env.npm_execpath?.endsWith('npm-cli.js') ? process.env.npm_execpath : undefined;
const npmCommand = npmCli ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npmPrefix = npmCli ? [npmCli] : [];
const shell = !npmCli && process.platform === 'win32';

const workspace = mkdtempSync(join(tmpdir(), 'openapi-matchers-e2e-'));
let failures = 0;

function npm(cwd, args) {
  execFileSync(npmCommand, [...npmPrefix, ...args], { cwd, stdio: 'inherit', shell });
}

function run(cwd, args, env = {}) {
  const result = spawnSync(npmCommand, [...npmPrefix, 'exec', '--', ...args], { cwd, env: { ...process.env, ...env }, encoding: 'utf8', shell });
  // A spawn error or a kill by signal leaves status null: neither a pass nor the expected failure.
  const status = result.error ? null : result.status;
  return { status, output: `${result.error ? `${result.error.message}\n` : ''}${result.stdout ?? ''}${result.stderr ?? ''}` };
}

function failedOnUncovered(result) {
  return result.status !== null && result.status !== 0 && result.output.includes('(failOnUncovered)');
}

function check(name, ok, output) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) {
    failures += 1;
    console.log(output);
  }
}

function packageChecks(tarball) {
  for (const name of ['shared', 'vitest', 'jest']) cpSync(join(root, 'e2e', name), join(workspace, name), { recursive: true });

  const vitestDir = join(workspace, 'vitest');
  npm(vitestDir, ['install', '--no-audit', '--no-fund', '-D', tarball, `vitest@${vitest}`, `typescript@${typescript}`, '@types/node@22']);

  let result = run(vitestDir, ['vitest', 'run']);
  check('vitest: matchers and coverage', result.status === 0 && result.output.includes('2/10 documented responses tested'), result.output);
  result = run(vitestDir, ['vitest', 'run'], { FAIL_ON_UNCOVERED: '1' });
  check('vitest: failOnUncovered fails the run', failedOnUncovered(result), result.output);
  result = run(vitestDir, ['tsc', '-p', '.']);
  check('vitest: types (skipLibCheck false)', result.status === 0, result.output);

  const jestDir = join(workspace, 'jest');
  npm(jestDir, ['install', '--no-audit', '--no-fund', '-D', tarball, `jest@${jest}`, `@jest/globals@${jest}`, `@types/jest@${jest}`, `typescript@${typescript}`, '@types/node@22']);

  result = run(jestDir, ['jest']);
  check('jest: matchers, jestOpenAPI and coverage', result.status === 0 && result.output.includes('2/10 documented responses tested'), result.output);
  result = run(jestDir, ['jest'], { FAIL_ON_UNCOVERED: '1' });
  check('jest: failOnUncovered fails the run', failedOnUncovered(result), result.output);
  result = run(jestDir, ['jest', '-c', 'jest.no-globals.config.js']);
  check('jest: injectGlobals false', result.status === 0, result.output);
  result = run(jestDir, ['tsc', '-p', '.']);
  check('jest: types for @types/jest and @jest/globals (skipLibCheck false)', result.status === 0, result.output);
  result = run(jestDir, ['tsc', '-p', 'tsconfig.node10.json']);
  check('jest: types with module commonjs (moduleResolution node10)', result.status === 0, result.output);
}

// The commands each example runs. Every example has checks that pass and checks that are meant to
// fail (`.not` and `toThrow`), so a run that passes shows that the matchers really validate.
const exampleCommands = {
  express: [['vitest', 'run'], ['jest'], ['tsc', '-p', '.']],
  nest: [['vitest', 'run'], ['tsc', '-p', '.']],
};

function exampleChecks(tarball) {
  for (const [name, commands] of Object.entries(exampleCommands)) {
    const dir = join(workspace, name);
    cpSync(join(root, 'examples', name), dir, { recursive: true, filter: (source) => !/[\\/](node_modules|package-lock\.json)$/.test(source) });
    // The examples list openapi-matchers like users do; installing the tarball replaces that entry.
    npm(dir, ['install', '--no-audit', '--no-fund', '-D', tarball]);

    for (const command of commands) {
      const result = run(dir, command);
      check(`${name}: ${command.join(' ')}`, result.status === 0, result.output);
    }
  }
}

try {
  // prepack builds dist and prints the build log to stdout, so take the tarball from its own folder.
  const packDir = join(workspace, 'pack');
  mkdirSync(packDir);
  npm(root, ['pack', '--pack-destination', packDir]);
  const tarball = join(packDir, readdirSync(packDir).find((file) => file.endsWith('.tgz')));

  if (suite === 'package') packageChecks(tarball);
  else exampleChecks(tarball);
} finally {
  rmSync(workspace, { recursive: true, force: true });
}

if (failures > 0) {
  console.log(`${failures} package check(s) failed`);
  process.exit(1);
}
