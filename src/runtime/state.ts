import { resolve } from 'node:path';

import { listOperations, specIdentity } from '../coverage/list-operations.js';
import { COVERAGE_DIR_ENV, CoverageRecorder } from '../coverage/recorder.js';
import { loadSpec } from '../spec/load-spec.js';
import type { Spec } from '../types.js';
import { isIgnoredTemplate, type IgnorePath } from './ignore-paths.js';

export interface OpenApiOptions {
  /** Path of the spec file (relative to the working directory) or the spec as an object. */
  spec: string | object;
  /** Treat response properties that the schema does not document as errors. Default false. */
  strict?: boolean;
  /** Check the response headers the spec documents. Default true. */
  checkHeaders?: boolean;
  /** Report documented responses that no test checked. Needs the global setup of the runner. */
  coverage?: boolean | { failOnUncovered?: boolean; output?: string };
  /** Paths to skip in validation and coverage: path templates, request paths or patterns. */
  ignorePaths?: IgnorePath[];
}

export interface MatcherState {
  spec: Spec;
  strict: boolean;
  checkHeaders: boolean;
  ignorePaths: IgnorePath[];
  recorder?: CoverageRecorder;
}

let state: MatcherState | undefined;

/**
 * Loads the spec and keeps the options for the matchers of this test file.
 * `globalSetupHint` tells the user what to add when coverage is on without the global setup.
 */
export function configure(options: OpenApiOptions, globalSetupHint: string): void {
  // A setup that fails must not leave the previous spec in use.
  state = undefined;
  const spec = loadSpec(typeof options.spec === 'string' ? resolve(options.spec) : options.spec);
  const ignorePaths = options.ignorePaths ?? [];

  state = {
    spec,
    strict: options.strict ?? false,
    checkHeaders: options.checkHeaders ?? true,
    ignorePaths,
    ...(options.coverage ? { recorder: createRecorder(spec, options.coverage, ignorePaths, globalSetupHint) } : {}),
  };
}

export function getState(matcherName: string): MatcherState {
  if (!state) {
    throw new Error(`${matcherName} needs a spec. Call setupOpenApi() in a setup file first.`);
  }
  return state;
}

function createRecorder(
  spec: Spec,
  coverage: true | { failOnUncovered?: boolean; output?: string },
  ignorePaths: IgnorePath[],
  globalSetupHint: string,
): CoverageRecorder {
  const directory = process.env[COVERAGE_DIR_ENV];
  if (!directory) {
    throw new Error(`coverage needs the global setup of openapi-matchers. Add ${globalSetupHint}.`);
  }

  const settings = coverage === true ? {} : coverage;
  const operations = listOperations(spec).filter((item) => !isIgnoredTemplate(ignorePaths, spec.document, item.path));

  return new CoverageRecorder(directory, { spec: spec.name, specId: specIdentity(spec), ...settings, operations });
}
