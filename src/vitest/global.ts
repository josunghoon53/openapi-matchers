import type { TestProject } from 'vitest/node';

import { discardCoverage, finishCoverage, startCoverage } from '../coverage/report.js';
import { removeNow } from '../coverage/cleanup.js';
import { COVERAGE_DIR_ENV } from '../coverage/recorder.js';
import { hasWatchReporter } from './watch.js';

/**
 * Vitest globalSetup: makes the directory where workers record what they tested. A single run
 * reports at the end. In watch mode Vitest runs the teardown only on exit, so the reporter
 * `openapi-matchers/vitest/reporter` reports each run, and the teardown only cleans up.
 */
export default function setup(project: TestProject): () => void {
  const directory = startCoverage();

  if (project.vitest.config.watch) {
    if (!hasWatchReporter()) {
      console.log(
        "OpenAPI coverage: watch mode reports after each run only with the reporter. add 'openapi-matchers/vitest/reporter' to test.reporters, next to 'default'.",
      );
    }
    return () => {
      removeNow(directory);
      if (process.env[COVERAGE_DIR_ENV] === directory) delete process.env[COVERAGE_DIR_ENV];
    };
  }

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
