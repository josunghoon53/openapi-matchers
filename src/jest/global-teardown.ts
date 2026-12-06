import { finishCoverage } from '../coverage/report.js';
import { COVERAGE_DIR_ENV } from '../coverage/recorder.js';

/** The part of Jest's global config that the teardown reads. */
interface GlobalConfig {
  watch?: boolean;
  watchAll?: boolean;
}

/**
 * Jest globalTeardown: merges what the workers recorded and reports coverage. In watch mode Jest
 * runs the global setup and teardown for every run, so each run reports the tests it ran.
 */
export default function globalTeardown(globalConfig: GlobalConfig = {}): void {
  const directory = process.env[COVERAGE_DIR_ENV];
  if (directory) finishCoverage(directory, console.log, { watch: Boolean(globalConfig.watch || globalConfig.watchAll) });
}
