// Packs the package and runs the consumer projects in e2e/ against it, the way users install it.
// Versions can be changed for CI: JEST_VERSION, VITEST_VERSION, TS_VERSION.
// With the argument `examples`, runs the projects in examples/ instead, with the versions they list.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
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

// On Windows the temp directory can be a short path (C:\Users\RUNNER~1). Vitest uses the long path for the
// project root, so a module loaded through the short one would be a second copy of Vitest with its own expect.
const workspace = realpathSync.native(mkdtempSync(join(tmpdir(), 'openapi-matchers-e2e-')));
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

function mockFailed(result) {
  return result.status === 1 && result.output.includes('MSW mock response does not satisfy the API spec') && result.output.includes('$.name');
}

function failedOnUncovered(result) {
  return result.status !== null && result.status !== 0 && result.output.includes('(failOnUncovered)');
}

/**
 * Starts a runner, sends it a signal once the slow test runs, and lists the coverage directories
 * left in its TMPDIR. Runs the runner's bin directly: through `npm exec` the signal would go to npm.
 */
async function interrupt(cwd, bin, args, signal) {
  const scratch = mkdtempSync(join(workspace, 'signal-'));
  const ready = join(scratch, 'ready');
  const temporary = join(scratch, 'tmp');
  mkdirSync(temporary);
  const env = { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary, OM_READY_FILE: ready };
  const child = spawn(process.execPath, [join(cwd, 'node_modules', bin), ...args], { cwd, env });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const exited = new Promise((resolve) => child.on('exit', (code, signalName) => resolve(code ?? signalName)));

  const deadline = Date.now() + 30_000;
  while (!existsSync(ready) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
  child.kill(signal);
  const status = await exited;
  const leftovers = readdirSync(temporary).filter((name) => name.startsWith('openapi-matchers-'));
  return { ok: existsSync(ready) && status !== 0 && leftovers.length === 0, output: `exit: ${status}, left: ${leftovers.join(', ')}\n${output}` };
}

/**
 * Starts a runner in watch mode, waits for each step's output, then stops it. A step is a key
 * to press (`stdin`) or a function to call, and the text to wait for. The watch prompt reads
 * keys from stdin even when it is not a terminal.
 */
// On Windows the runner cannot be stopped so that it cleans up: there are no signals, child.kill ends
// the process at once, and the watch prompt does not read keys from a pipe there. The leftover check
// runs elsewhere; test/vitest/coverage-watch.test.ts checks the cleanup on Windows through the Vitest API.
const CHECK_LEFTOVERS = process.platform !== 'win32';

async function watch(cwd, bin, args, steps, env = {}) {
  const scratch = mkdtempSync(join(workspace, 'watch-'));
  const temporary = join(scratch, 'tmp');
  mkdirSync(temporary);
  const child = spawn(process.execPath, [join(cwd, 'node_modules', bin), ...args], {
    cwd,
    env: { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary, CI: '', ...env },
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const exited = new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));

  let ok = true;
  for (const { stdin, action, until, count = 1 } of steps) {
    if (stdin) child.stdin.write(stdin);
    action?.();
    const deadline = Date.now() + 20_000;
    while (output.split(until).length - 1 < count && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    if (output.split(until).length - 1 < count) {
      ok = false;
      output += `\n[e2e] timed out waiting for ${count} x "${until}"`;
      break;
    }
  }
  child.kill('SIGTERM');
  const stopping = Date.now();
  let forced = false;
  const timer = setTimeout(() => ((forced = true), child.kill()), 20_000);
  const { code, signal } = await exited;
  clearTimeout(timer);
  const leftovers = readdirSync(temporary).filter((name) => name.startsWith('openapi-matchers-'));
  // What was left, and whether it can be removed once the process is gone, tells a lock from a skipped cleanup.
  const details = leftovers.map((name) => {
    const path = join(temporary, name);
    const files = readdirSync(path, { recursive: true }).join(' ');
    let removal = 'removed';
    try {
      rmSync(path, { recursive: true });
    } catch (error) {
      removal = error.code ?? String(error);
    }
    return `${name} [${files}] removal after exit: ${removal}`;
  });
  const summary = `exit: ${code} ${signal ?? ''}, stopped in ${Date.now() - stopping} ms${forced ? ' (killed after the timeout)' : ''}`;
  return { ok: ok && (!CHECK_LEFTOVERS || leftovers.length === 0), output: `${summary}\nleft: ${details.join('; ')}\n${output}` };
}

function check(name, ok, output) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) {
    failures += 1;
    console.log(output);
  }
}

async function packageChecks(tarball) {
  for (const name of ['shared', 'vitest', 'jest']) cpSync(join(root, 'e2e', name), join(workspace, name), { recursive: true });

  const vitestDir = join(workspace, 'vitest');
  npm(vitestDir, ['install', '--no-audit', '--no-fund', '-D', tarball, `vitest@${vitest}`, `typescript@${typescript}`, '@types/node@22', 'msw@3']);

  let result = run(vitestDir, ['vitest', 'run']);
  check('vitest: matchers and coverage', result.status === 0 && result.output.includes('2/10 documented responses tested'), result.output);
  result = run(vitestDir, ['vitest', 'run'], { FAIL_ON_UNCOVERED: '1' });
  check('vitest: failOnUncovered fails the run', failedOnUncovered(result), result.output);
  result = run(vitestDir, ['vitest', 'run', 'mocks.test.ts'], { MSW_DRIFT: '1' });
  check('vitest: a mock that breaks the spec fails its test (msw 3)', mockFailed(result), result.output);
  result = run(vitestDir, ['tsc', '-p', '.']);
  check('vitest: types (skipLibCheck false)', result.status === 0, result.output);
  // A file change reruns that file; the reporter reports each run on its own.
  result = await watch(vitestDir, 'vitest/vitest.mjs', ['watch'], [
    { until: 'documented responses tested in this run (4 test files)' },
    { action: () => appendFileSync(join(vitestDir, 'pets.test.ts'), '\n'), until: 'documented responses tested in this run (1 test file)' },
  ], { FAIL_ON_UNCOVERED: '1' });
  check('vitest watch: reports every run, failOnUncovered does not stop watching', result.ok && result.output.includes('failOnUncovered applies to single runs'), result.output);
  // Windows has no signals to send; child.kill there ends the process at once.
  if (process.platform !== 'win32') {
    for (const signal of ['SIGINT', 'SIGTERM']) {
      result = await interrupt(vitestDir, 'vitest/vitest.mjs', ['run'], signal);
      check(`vitest: ${signal} removes the coverage directory`, result.ok, result.output);
    }
  }

  const jestDir = join(workspace, 'jest');
  // MSW 3 is ESM only, and MSW 2.12+ pulls in ESM-only packages that CommonJS Jest cannot require without
  // extra setup (MSW does not support Jest officially). MSW 2.10 runs as is, which is all this check needs.
  npm(jestDir, ['install', '--no-audit', '--no-fund', '-D', tarball, `jest@${jest}`, `@jest/globals@${jest}`, `@types/jest@${jest}`, `typescript@${typescript}`, '@types/node@22', 'msw@2.10']);

  result = run(jestDir, ['jest']);
  check('jest: matchers, jestOpenAPI and coverage', result.status === 0 && result.output.includes('2/10 documented responses tested'), result.output);
  result = run(jestDir, ['jest'], { FAIL_ON_UNCOVERED: '1' });
  check('jest: failOnUncovered fails the run', failedOnUncovered(result), result.output);
  result = run(jestDir, ['jest', 'mocks.test.js'], { MSW_DRIFT: '1' });
  check('jest: a mock that breaks the spec fails its test (msw 2)', mockFailed(result), result.output);
  if (process.platform !== 'win32') {
    for (const signal of ['SIGINT', 'SIGTERM']) {
      result = await interrupt(jestDir, 'jest/bin/jest.js', [], signal);
      check(`jest: ${signal} removes the coverage directory`, result.ok, result.output);
    }
  }
  // Jest runs the global setup and teardown for every run in watch mode, so each run reports.
  result = await watch(jestDir, 'jest/bin/jest.js', ['--watchAll'], [
    { until: '2/10 documented responses tested' },
    { stdin: 'a', until: '2/10 documented responses tested', count: 2 },
  ], { FAIL_ON_UNCOVERED: '1' });
  check('jest --watchAll: reports every run, failOnUncovered does not stop watching', result.ok && result.output.includes('failOnUncovered applies to single runs'), result.output);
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
  fastify: [['vitest', 'run'], ['tsc', '-p', '.']],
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

  if (suite === 'package') await packageChecks(tarball);
  else exampleChecks(tarball);
} finally {
  rmSync(workspace, { recursive: true, force: true });
}

if (failures > 0) {
  console.log(`${failures} package check(s) failed`);
  process.exit(1);
}
