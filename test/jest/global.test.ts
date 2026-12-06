import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { COVERAGE_DIR_ENV, CoverageRecorder } from '../../src/coverage/recorder.js';
import globalSetup from '../../src/jest/global-setup.js';
import globalTeardown from '../../src/jest/global-teardown.js';

afterEach(() => {
  delete process.env[COVERAGE_DIR_ENV];
  vi.restoreAllMocks();
});

describe('Jest global setup and teardown', () => {
  it('create the coverage directory and report from it', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const output = join(mkdtempSync(join(tmpdir(), 'om-jest-global-')), 'coverage.json');

    globalSetup();
    const directory = process.env[COVERAGE_DIR_ENV] as string;
    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, operations: [{ path: '/pets', method: 'GET', status: '200' }] });
    globalTeardown();

    expect(JSON.parse(readFileSync(output, 'utf8')).specs[0].uncovered).toHaveLength(1);
    expect(existsSync(directory)).toBe(false);
  });

  it('teardown does nothing without the setup', () => {
    expect(() => globalTeardown()).not.toThrow();
  });
});
