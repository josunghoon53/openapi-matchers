// Runs the fixture project in Vitest's watch mode through the Node API, the way a file change or
// a key press would: one run of every file, a rerun of one file, a rerun of every file, and a
// rerun that is cancelled the way Ctrl+C cancels it. After each run it prints a marker line with
// the JSON report as it is then, so a test can split the output.
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createVitest } from 'vitest/node';

const output = process.env.OM_OUTPUT;
const marker = (name) => {
  const report = existsSync(output) ? readFileSync(output, 'utf8').replace(/\s+/g, '') : 'none';
  console.log(`--- ${name} report=${report}`);
};

const vitest = await createVitest('test', { watch: true });
await vitest.start();
marker('first run');

const all = await vitest.globTestSpecifications();
await vitest.rerunTestSpecifications(all.filter((spec) => spec.moduleId.endsWith('pets.check.ts')));
marker('rerun of pets.check.ts');

await vitest.rerunTestSpecifications(all, true);
marker('rerun of every file');

// slow.check.ts only runs with OM_READY_FILE; workers started from now on see it.
process.env.OM_READY_FILE = join(mkdtempSync(join(tmpdir(), 'om-watch-ready-')), 'ready');
const cancelled = vitest.rerunTestSpecifications(all.filter((spec) => spec.moduleId.endsWith('slow.check.ts')));
while (!existsSync(process.env.OM_READY_FILE)) await new Promise((resolve) => setTimeout(resolve, 20));
await vitest.cancelCurrentRun('keyboard-input');
await cancelled;
marker('cancelled rerun');

await vitest.close();
marker('closed');
process.exit(0);
