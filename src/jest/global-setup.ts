import { startCoverage } from '../coverage/report.js';

/** Jest globalSetup: makes the directory where workers record what they tested. */
export default function globalSetup(): void {
  startCoverage();
}
