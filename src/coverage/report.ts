import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { coverageKey, type CoverageItem } from './list-operations.js';
import { COVERAGE_DIR_ENV, type CoverageFile } from './recorder.js';

export interface CoverageReport {
  spec: string;
  total: number;
  covered: CoverageItem[];
  uncovered: CoverageItem[];
}

/** Creates the directory workers write to and passes it to them in an environment variable. */
export function startCoverage(): string {
  const directory = mkdtempSync(join(tmpdir(), 'openapi-matchers-'));
  process.env[COVERAGE_DIR_ENV] = directory;
  return directory;
}

/**
 * Merges what the workers wrote, prints a summary, writes the JSON report and removes the
 * directory. Throws when failOnUncovered is set and a documented response was not tested.
 */
export function finishCoverage(directory: string, log: (message: string) => void = console.log): void {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(join(directory, name), 'utf8')) as CoverageFile);

  rmSync(directory, { recursive: true, force: true });
  if (files.length === 0) return;

  const reports = buildReports(files);
  for (const report of reports) log(formatReport(report));

  const [first] = files as [CoverageFile];
  writeFileSync(resolve(first.output ?? 'openapi-coverage.json'), `${JSON.stringify({ specs: reports }, null, 2)}\n`);

  const missing = reports.reduce((sum, report) => sum + report.uncovered.length, 0);
  if (missing > 0 && files.some((file) => file.failOnUncovered)) {
    throw new Error(`OpenAPI coverage: ${missing} documented responses were not tested (failOnUncovered)`);
  }
}

/** Groups worker files by spec and works out which documented responses no test checked. */
export function buildReports(files: readonly CoverageFile[]): CoverageReport[] {
  const bySpec = new Map<string, { operations: Map<string, CoverageItem>; covered: Set<string>; ignored: Set<string> }>();

  for (const file of files) {
    const entry = bySpec.get(file.spec) ?? { operations: new Map(), covered: new Set<string>(), ignored: new Set<string>() };
    for (const item of file.operations) entry.operations.set(coverageKey(item), item);
    for (const item of file.covered) entry.covered.add(coverageKey(item));
    for (const path of file.ignored ?? []) entry.ignored.add(path);
    bySpec.set(file.spec, entry);
  }

  return [...bySpec].map(([spec, { operations, covered, ignored }]) => {
    const items = [...operations.values()].filter((item) => !ignored.has(item.path));
    return {
      spec,
      total: items.length,
      covered: items.filter((item) => covered.has(coverageKey(item))),
      uncovered: items.filter((item) => !covered.has(coverageKey(item))),
    };
  });
}

export function formatReport(report: CoverageReport): string {
  const summary = `OpenAPI coverage (${report.spec}): ${report.covered.length}/${report.total} documented responses tested`;
  if (report.uncovered.length === 0) return summary;

  const lines = report.uncovered.map((item) => `  ${item.method} ${item.path} ${item.status}`);
  return [summary, 'Not tested:', ...lines].join('\n');
}
