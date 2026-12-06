import { finishCoverage, startCoverage } from '../coverage/report.js';

/** Vitest globalSetup: collects what every worker tested and reports coverage at the end. */
export default function setup(): () => void {
  const directory = startCoverage();
  return () => finishCoverage(directory);
}
