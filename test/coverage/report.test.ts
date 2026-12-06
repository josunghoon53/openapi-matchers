import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { COVERAGE_DIR_ENV, CoverageRecorder } from '../../src/coverage/recorder.js';
import { buildReports, discardCoverage, finishCoverage, finishWatchRun, formatReport, startCoverage } from '../../src/coverage/report.js';

const getPets = { path: '/pets', method: 'GET', status: '200' };
const postPets = { path: '/pets', method: 'POST', status: '201' };
const operations = [getPets, postPets];

const scratch = () => mkdtempSync(join(tmpdir(), 'om-report-test-'));

afterEach(() => {
  delete process.env[COVERAGE_DIR_ENV];
});

describe('CoverageRecorder', () => {
  it('writes the documented responses at once and adds each tested response one time', () => {
    const directory = scratch();
    const recorder = new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', operations });
    const [file] = readdirSync(directory) as [string];

    expect(JSON.parse(readFileSync(join(directory, file), 'utf8')).covered).toEqual([]);

    recorder.record(getPets);
    recorder.record(getPets);

    expect(readdirSync(directory)).toEqual([file]);

    expect(JSON.parse(readFileSync(join(directory, file), 'utf8'))).toEqual({ spec: 'api.yaml', specId: 'file:///api.yaml', operations, covered: [getPets] });
  });
});

describe('buildReports', () => {
  it('merges the files of several workers', () => {
    const reports = buildReports([
      { spec: 'api.yaml', specId: 'file:///api.yaml', operations, covered: [getPets] },
      { spec: 'api.yaml', specId: 'file:///api.yaml', operations, covered: [getPets] },
    ]);

    expect(reports).toEqual([{ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [postPets] }]);
  });

  it('drops a response that a worker ignored, unless another worker checked it', () => {
    const getPet = { path: '/pets/{petId}', method: 'GET', status: '200' };
    const deletePet = { path: '/pets/{petId}', method: 'DELETE', status: '204' };
    const all = [...operations, getPet, deletePet];
    const reports = buildReports([
      { spec: 'api.yaml', specId: 'file:///api.yaml', operations: all, covered: [getPets], ignored: [postPets] },
      { spec: 'api.yaml', specId: 'file:///api.yaml', operations: all, covered: [], ignored: [getPets, getPet] },
    ]);

    expect(reports).toEqual([{ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [deletePet] }]);
  });
  it('keeps specs apart that have the same file name', () => {
    const reports = buildReports([
      { spec: 'openapi.yaml', specId: 'file:///a/openapi.yaml', operations: [getPets], covered: [] },
      { spec: 'openapi.yaml', specId: 'file:///b/openapi.yaml', operations: [postPets], covered: [] },
    ]);

    expect(reports).toEqual([
      { spec: 'openapi.yaml', total: 1, covered: [], uncovered: [getPets] },
      { spec: 'openapi.yaml', total: 1, covered: [], uncovered: [postPets] },
    ]);
  });
});

describe('formatReport', () => {
  it('prints the count and the responses that were not tested', () => {
    expect(formatReport({ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [postPets] })).toBe(
      ['OpenAPI coverage (api.yaml): 1/2 documented responses tested', 'Not tested:', '  POST /pets 201'].join('\n'),
    );
  });
});

describe('startCoverage and finishCoverage', () => {
  it('passes the directory in the environment, then reports, writes the JSON file and cleans up', () => {
    const directory = startCoverage();
    const output = join(scratch(), 'coverage.json');
    const logs: string[] = [];

    expect(process.env[COVERAGE_DIR_ENV]).toBe(directory);

    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, operations }).record(getPets);
    finishCoverage(directory, (message) => logs.push(message));

    expect(logs).toEqual([formatReport({ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [postPets] })]);
    expect(JSON.parse(readFileSync(output, 'utf8'))).toEqual({
      specs: [{ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [postPets] }],
    });
    expect(existsSync(directory)).toBe(false);
  });

  it('stops watching the process for the directory once it reported', () => {
    const listeners = () => ['exit', 'SIGINT', 'SIGTERM', 'SIGHUP'].map((event) => process.listenerCount(event));
    const before = listeners();

    const directory = startCoverage();
    expect(listeners()).not.toEqual(before);

    finishCoverage(directory, () => {});
    expect(listeners()).toEqual(before);
  });

  it('throws when failOnUncovered is set and a response was not tested', () => {
    const directory = startCoverage();
    const output = join(scratch(), 'coverage.json');

    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, failOnUncovered: true, operations }).record(getPets);

    expect(() => finishCoverage(directory, () => {})).toThrow(
      'OpenAPI coverage: 1 documented responses were not tested (failOnUncovered)',
    );
  });

  it('writes each output file with the specs whose workers asked for it', () => {
    const directory = startCoverage();
    const outputs = scratch();
    const a = join(outputs, 'a.json');
    const b = join(outputs, 'b.json');

    new CoverageRecorder(directory, { spec: 'a.yaml', specId: 'file:///a.yaml', output: a, operations: [getPets] });
    new CoverageRecorder(directory, { spec: 'b.yaml', specId: 'file:///b.yaml', output: b, operations: [postPets] });
    finishCoverage(directory, () => {});

    expect(JSON.parse(readFileSync(a, 'utf8'))).toEqual({ specs: [{ spec: 'a.yaml', total: 1, covered: [], uncovered: [getPets] }] });
    expect(JSON.parse(readFileSync(b, 'utf8'))).toEqual({ specs: [{ spec: 'b.yaml', total: 1, covered: [], uncovered: [postPets] }] });
  });

  it('skips a worker file that is not valid JSON, names it and still reports the others', () => {
    const directory = startCoverage();
    const output = join(scratch(), 'coverage.json');
    const logs: string[] = [];

    writeFileSync(join(directory, 'broken.json'), '{"spec":"api.yaml","operations":[{"pa');
    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, operations }).record(getPets);
    finishCoverage(directory, (message) => logs.push(message));

    expect(logs[0]).toContain('broken.json');
    expect(logs[1]).toBe(formatReport({ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [postPets] }));
    expect(JSON.parse(readFileSync(output, 'utf8')).specs).toHaveLength(1);
    expect(existsSync(directory)).toBe(false);
  });

  it('clears the environment variable when it points to the directory it removed', () => {
    const directory = startCoverage();
    finishCoverage(directory, () => {});
    expect(process.env[COVERAGE_DIR_ENV]).toBeUndefined();

    const other = startCoverage();
    finishCoverage(scratch(), () => {});
    expect(process.env[COVERAGE_DIR_ENV]).toBe(other);
  });

  it('discards a run that stopped early: no report, no JSON file, no directory', () => {
    const directory = startCoverage();
    const output = join(scratch(), 'coverage.json');
    const logs: string[] = [];

    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, failOnUncovered: true, operations }).record(getPets);
    discardCoverage(directory, 'the run was cancelled', (message) => logs.push(message));

    expect(logs).toEqual(['OpenAPI coverage: no report, the run was cancelled']);
    expect(existsSync(output)).toBe(false);
    expect(existsSync(directory)).toBe(false);
    expect(process.env[COVERAGE_DIR_ENV]).toBeUndefined();
  });

  it('does nothing when no worker turned coverage on', () => {
    const directory = startCoverage();
    const logs: string[] = [];

    finishCoverage(directory, (message) => logs.push(message));

    expect(logs).toEqual([]);
    expect(existsSync(directory)).toBe(false);
  });
});

describe('finishWatchRun', () => {
  it('reports the run, then deletes the worker files but keeps the directory for the next run', () => {
    const directory = startCoverage();
    const output = join(scratch(), 'coverage.json');
    const logs: string[] = [];

    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, operations }).record(getPets);
    finishWatchRun(directory, (message) => logs.push(message), 'in this run (1 test file)');

    expect(logs).toEqual([formatReport({ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [postPets] }, 'in this run (1 test file)')]);
    expect(JSON.parse(readFileSync(output, 'utf8')).specs[0].covered).toEqual([getPets]);
    expect(readdirSync(directory)).toEqual([]);
    expect(process.env[COVERAGE_DIR_ENV]).toBe(directory);

    // The next run reports only what its own workers wrote.
    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, operations });
    finishWatchRun(directory, (message) => logs.push(message));
    expect(logs.at(-1)).toContain('0/2 documented responses tested');
    finishCoverage(directory, () => {});
  });

  it('prints the failOnUncovered count instead of throwing', () => {
    const directory = startCoverage();
    const logs: string[] = [];

    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output: join(scratch(), 'c.json'), failOnUncovered: true, operations });

    expect(() => finishWatchRun(directory, (message) => logs.push(message))).not.toThrow();
    expect(logs.at(-1)).toBe('OpenAPI coverage: 2 documented responses were not tested (failOnUncovered applies to single runs, not to watch mode)');
    finishCoverage(directory, () => {});
  });

  it('discardCoverage with keepDirectory drops the run and keeps the directory', () => {
    const directory = startCoverage();
    const output = join(scratch(), 'coverage.json');

    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, operations });
    discardCoverage(directory, 'the run was cancelled', () => {}, { keepDirectory: true });

    expect(readdirSync(directory)).toEqual([]);
    expect(existsSync(output)).toBe(false);
    expect(process.env[COVERAGE_DIR_ENV]).toBe(directory);
    finishCoverage(directory, () => {});
  });
});

describe('formatReport with a scope', () => {
  it('adds the scope to the summary line', () => {
    expect(formatReport({ spec: 'api.yaml', total: 1, covered: [getPets], uncovered: [] }, 'in this run (2 test files)')).toBe(
      'OpenAPI coverage (api.yaml): 1/1 documented responses tested in this run (2 test files)',
    );
  });
});
