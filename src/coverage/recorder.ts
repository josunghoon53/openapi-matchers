import { randomUUID } from 'node:crypto';
import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { coverageKey, type CoverageItem } from './list-operations.js';

/** The global setup sets this to the directory where workers write what they tested. */
export const COVERAGE_DIR_ENV = 'OPENAPI_MATCHERS_COVERAGE_DIR';

/** What one test worker writes: the documented responses and the ones its tests checked. */
export interface CoverageFile {
  /** Name shown in the report. */
  spec: string;
  /** What the report groups by, from specIdentity. */
  specId: string;
  output?: string;
  failOnUncovered?: boolean;
  operations: CoverageItem[];
  covered: CoverageItem[];
  /** Responses that ignorePaths skipped by request path. The report leaves them out unless a test checked them. */
  ignored?: CoverageItem[];
}

/**
 * Records the responses a worker's tests checked. Test files run in several workers, so each
 * recorder writes its own file, and the global teardown merges them.
 */
export class CoverageRecorder {
  private readonly file: string;
  private readonly covered = new Map<string, CoverageItem>();
  private readonly ignored = new Map<string, CoverageItem>();

  constructor(
    directory: string,
    private readonly base: Omit<CoverageFile, 'covered'>,
  ) {
    this.file = join(directory, `${process.pid}-${randomUUID()}.json`);
    this.write();
  }

  record(item: CoverageItem): void {
    const key = coverageKey(item);
    if (this.covered.has(key)) return;

    this.covered.set(key, item);
    this.write();
  }

  /** Marks a response that a test skipped by its request path, so the report can leave it out. */
  ignore(item: CoverageItem): void {
    const key = coverageKey(item);
    if (this.ignored.has(key)) return;

    this.ignored.set(key, item);
    this.write();
  }

  private write(): void {
    const file: CoverageFile = {
      ...this.base,
      covered: [...this.covered.values()],
      ...(this.ignored.size > 0 ? { ignored: [...this.ignored.values()] } : {}),
    };
    // Write a temporary file and rename it, so the teardown never reads a half-written file.
    const temporary = `${this.file}.tmp`;
    writeFileSync(temporary, JSON.stringify(file));
    renameSync(temporary, this.file);
  }
}
