import type { TestProject } from 'vitest/node';

import { discardCoverage, finishCoverage, startCoverage } from '../coverage/report.js';

/** Vitest globalSetup: collects what every worker tested and reports coverage at the end. */
export default function setup(project: TestProject): () => void {
  const directory = startCoverage();
  // Ctrl+C in the terminal and --bail cancel the run; the tests that did not run were not checked.
  let cancelled: string | undefined;
  project.vitest.onCancel((reason) => {
    cancelled = reason;
  });

  return () => {
    if (cancelled) discardCoverage(directory, `the run was cancelled before all tests ran (${cancelled})`);
    else finishCoverage(directory);
  };
}
