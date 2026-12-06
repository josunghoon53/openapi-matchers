import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  /** Added to each summary line, to say which tests the report is about. */
  scope?: string;
}

/**
 * Merges what the workers wrote, prints a summary, writes the JSON reports and removes the
 * directory. Throws when failOnUncovered is set and a documented response was not tested.
 */
export function finishCoverage(directory: string, log: (message: string) => void = console.log, options: FinishOptions = {}): void {
  const { files } = readCoverageFiles(directory, log);

  removeNow(directory);
  if (process.env[COVERAGE_DIR_ENV] === directory) delete process.env[COVERAGE_DIR_ENV];
  writeReports(files, log, options);
}

/**
 * Reports one run in watch mode, then deletes the worker files it read, so the next run starts
 * empty: a rerun of some files then reports what those files checked, not what earlier runs did.
 * The directory stays for the next run.
 */
export function finishWatchRun(directory: string, log: (message: string) => void, scope?: string): void {
  const { names, files } = readCoverageFiles(directory, log);

  for (const name of names) rmSync(join(directory, name), { force: true });
  writeReports(files, log, { watch: true, ...(scope === undefined ? {} : { scope }) });
}

/**
 * Drops what the workers wrote, without a report, for a run that stopped before all tests ran:
 * a report of the tests that happened to finish would look like a complete one. Removes the
 * directory too, unless `keepDirectory` is set for the next run in watch mode.
 */
export function discardCoverage(
  directory: string,
  reason: string,
  log: (message: string) => void = console.log,
  { keepDirectory = false } = {},
): void {
  if (keepDirectory) {
    for (const name of coverageFileNames(directory)) rmSync(join(directory, name), { force: true });
  } else {
    removeNow(directory);
    if (process.env[COVERAGE_DIR_ENV] === directory) delete process.env[COVERAGE_DIR_ENV];
  }
  log(`OpenAPI coverage: no report, ${reason}`);
}

/** Prints the summaries, writes the JSON reports and applies failOnUncovered. */
function writeReports(files: readonly CoverageFile[], log: (message: string) => void, options: FinishOptions): void {
  if (files.length === 0) return;

  const reports = mergeBySpec(files);
  for (const report of reports.values()) log(formatReport(report, options.scope));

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

/** The finished worker files. Workers write `.json.tmp` first and rename it when done. */
function coverageFileNames(directory: string): string[] {
  return readdirSync(directory).filter((entry) => entry.endsWith('.json'));
}

/** Reads the worker files. One that cannot be parsed is reported and skipped. */
function readCoverageFiles(directory: string, log: (message: string) => void): { names: string[]; files: CoverageFile[] } {
  const names = coverageFileNames(directory);
  const files: CoverageFile[] = [];

  for (const name of names) {
    try {
      files.push(JSON.parse(readFileSync(join(directory, name), 'utf8')) as CoverageFile);
    } catch (error) {
      log(`OpenAPI coverage: skipped the worker file ${name}, it could not be read (${(error as Error).message})`);
    }
  }

  return { names, files };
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

export function formatReport(report: CoverageReport, scope?: string): string {
  const summary = `OpenAPI coverage (${report.spec}): ${report.covered.length}/${report.total} documented responses tested${scope ? ` ${scope}` : ''}`;
  if (report.uncovered.length === 0) return summary;

  const lines = report.uncovered.map((item) => `  ${item.method} ${item.path} ${item.status}`);
  return [summary, 'Not tested:', ...lines].join('\n');
}
