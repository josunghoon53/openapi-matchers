import type { Reporter, TestModule, TestRunEndReason, Vitest } from 'vitest/node';

import { COVERAGE_DIR_ENV } from '../coverage/recorder.js';
import { discardCoverage, finishWatchRun } from '../coverage/report.js';
import { markWatchReporter } from './watch.js';

/**
 * Vitest reporter that reports coverage after every run in watch mode. Vitest keeps the global
 * setup for the whole watch session and runs its teardown only on exit, so the end of each run
 * is only visible to a reporter. Single runs (`vitest run`) report in the global teardown, and
 * this reporter does nothing there.
 */
export default class OpenApiCoverageReporter implements Reporter {
  private vitest: Vitest | undefined;

  onInit(vitest: Vitest): void {
    this.vitest = vitest;
    if (vitest.config.watch) markWatchReporter();
  }

  onTestRunEnd(testModules: ReadonlyArray<TestModule>, _errors: unknown, reason: TestRunEndReason): void {
    const vitest = this.vitest;
    // The global setup made the directory; without it coverage is off or the setup is missing.
    const directory = process.env[COVERAGE_DIR_ENV];
    if (!vitest?.config.watch || !directory) return;

    const log = (message: string) => vitest.logger.log(message);
    if (reason === 'interrupted') {
      discardCoverage(directory, 'the run was cancelled before all tests ran', log, { keepDirectory: true });
      return;
    }

    const count = testModules.length;
    finishWatchRun(directory, log, `in this run (${count} test ${count === 1 ? 'file' : 'files'})`);
  }
}
