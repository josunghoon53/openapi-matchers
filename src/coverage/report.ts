import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { keepUntilExit, removeNow } from './cleanup.js';
import { coverageKey, type CoverageItem } from './list-operations.js';
import { COVERAGE_DIR_ENV, type CoverageFile } from './recorder.js';

export interface CoverageReport {
  spec: string;
  total: number;
  covered: CoverageItem[];
  uncovered: CoverageItem[];
}

/**
 * Creates the directory workers write to and passes it to them in an environment variable.
 * The directory is removed when the process ends without a report, for example on Ctrl+C.
 */
export function startCoverage(): string {
  const directory = mkdtempSync(join(tmpdir(), 'openapi-matchers-'));
  keepUntilExit(directory);
  process.env[COVERAGE_DIR_ENV] = directory;
  return directory;
}

export interface FinishOptions {
  /**
   * The runner keeps watching after this run. failOnUncovered then only prints the count:
   * throwing would stop Jest's watch mode, and a rerun of a few files would always fail.
   */
  watch?: boolean;
}

/**
 * Merges what the workers wrote, prints a summary, writes the JSON reports and removes the
 * directory. Throws when failOnUncovered is set and a documented response was not tested.
 */
export function finishCoverage(directory: string, log: (message: string) => void = console.log, options: FinishOptions = {}): void {
  const files = readCoverageFiles(directory, log);

  removeNow(directory);
  if (process.env[COVERAGE_DIR_ENV] === directory) delete process.env[COVERAGE_DIR_ENV];
  if (files.length === 0) return;

  const reports = mergeBySpec(files);
  for (const report of reports.values()) log(formatReport(report));

  for (const [output, specIds] of outputsOf(files)) {
    const specs = [...reports].filter(([specId]) => specIds.has(specId)).map(([, report]) => report);
    writeFileSync(output, `${JSON.stringify({ specs }, null, 2)}\n`);
  }

  const missing = [...reports.values()].reduce((sum, report) => sum + report.uncovered.length, 0);
  if (missing > 0 && files.some((file) => file.failOnUncovered)) {
    if (options.watch) {
      log(`OpenAPI coverage: ${missing} documented responses were not tested (failOnUncovered applies to single runs, not to watch mode)`);
      return;
    }
    throw new Error(`OpenAPI coverage: ${missing} documented responses were not tested (failOnUncovered)`);
  }
}

/**
 * Removes the directory without a report, for a run that stopped before all tests ran: a report
 * of the tests that happened to finish would look like a complete one.
 */
export function discardCoverage(directory: string, reason: string, log: (message: string) => void = console.log): void {
  removeNow(directory);
  if (process.env[COVERAGE_DIR_ENV] === directory) delete process.env[COVERAGE_DIR_ENV];
  log(`OpenAPI coverage: no report, ${reason}`);
}

/** Reads the worker files. One that cannot be parsed is reported and skipped. */
function readCoverageFiles(directory: string, log: (message: string) => void): CoverageFile[] {
  const files: CoverageFile[] = [];

  for (const name of readdirSync(directory).filter((entry) => entry.endsWith('.json'))) {
    try {
      files.push(JSON.parse(readFileSync(join(directory, name), 'utf8')) as CoverageFile);
    } catch (error) {
      log(`OpenAPI coverage: skipped the worker file ${name}, it could not be read (${(error as Error).message})`);
    }
  }

  return files;
}

/** Groups worker files by spec and works out which documented responses no test checked. */
export function buildReports(files: readonly CoverageFile[]): CoverageReport[] {
  return [...mergeBySpec(files).values()];
}

interface SpecEntry {
  spec: string;
  operations: Map<string, CoverageItem>;
  covered: Set<string>;
  ignored: Set<string>;
}

/** The reports keyed by specId, in the order the specs first appear. */
function mergeBySpec(files: readonly CoverageFile[]): Map<string, CoverageReport> {
  const bySpec = new Map<string, SpecEntry>();

  for (const file of files) {
    const entry = bySpec.get(file.specId) ?? { spec: file.spec, operations: new Map(), covered: new Set(), ignored: new Set() };
    for (const item of file.operations) entry.operations.set(coverageKey(item), item);
    for (const item of file.covered) entry.covered.add(coverageKey(item));
    for (const item of file.ignored ?? []) entry.ignored.add(coverageKey(item));
    bySpec.set(file.specId, entry);
  }

  const reports = new Map<string, CoverageReport>();

  for (const [specId, { spec, operations, covered, ignored }] of bySpec) {
    // A response skipped by request path in one test still counts when another test checked it.
    const items = [...operations.values()].filter((item) => covered.has(coverageKey(item)) || !ignored.has(coverageKey(item)));
    reports.set(specId, {
      spec,
      total: items.length,
      covered: items.filter((item) => covered.has(coverageKey(item))),
      uncovered: items.filter((item) => !covered.has(coverageKey(item))),
    });
  }

  return reports;
}

/** Each output file, with the specs whose workers asked for it. */
function outputsOf(files: readonly CoverageFile[]): Map<string, Set<string>> {
  const outputs = new Map<string, Set<string>>();

  for (const file of files) {
    const output = resolve(file.output ?? 'openapi-coverage.json');
    outputs.set(output, (outputs.get(output) ?? new Set<string>()).add(file.specId));
  }

  return outputs;
}

export function formatReport(report: CoverageReport): string {
  const summary = `OpenAPI coverage (${report.spec}): ${report.covered.length}/${report.total} documented responses tested`;
  if (report.uncovered.length === 0) return summary;

  const lines = report.uncovered.map((item) => `  ${item.method} ${item.path} ${item.status}`);
  return [summary, 'Not tested:', ...lines].join('\n');
}
