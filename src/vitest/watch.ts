/**
 * The reporter sets this in watch mode, so the global setup knows that each run gets a report.
 * Both run in Vitest's main process, but Vitest loads them as separate modules.
 */
const reporterKey = Symbol.for('openapi-matchers.vitest-watch-reporter');

export function markWatchReporter(): void {
  (globalThis as Record<symbol, unknown>)[reporterKey] = true;
}

export function hasWatchReporter(): boolean {
  return (globalThis as Record<symbol, unknown>)[reporterKey] === true;
}
