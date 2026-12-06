import { finishCoverage } from '../coverage/report.js';
import { COVERAGE_DIR_ENV } from '../coverage/recorder.js';

/** Jest globalTeardown: merges what the workers recorded and reports coverage. */
export default function globalTeardown(): void {
  const directory = process.env[COVERAGE_DIR_ENV];
  if (directory) finishCoverage(directory);
}
