import type {} from 'expect';
import { toSatisfyApiSpec, toSatisfySchemaInApiSpec } from '../runtime/matchers.js';
import { type MswEventSource, type TestHooks, type ValidateMswOptions, watchMswResponses } from '../runtime/msw.js';
import { configure, type OpenApiOptions } from '../runtime/state.js';
import type { ValidateOptions } from '../types.js';

export { OpenApiMockError } from '../runtime/msw.js';
export type { MswEventSource, OpenApiOptions, ValidateMswOptions };

export interface JestExpect {
  extend(matchers: Record<string, (...args: never[]) => unknown>): void;
}

export interface JestOpenApiOptions extends OpenApiOptions {
  /**
   * The expect to register the matchers on. Defaults to the global expect of Jest. With
   * `injectGlobals: false`, pass the expect from '@jest/globals'.
   */
  expect?: JestExpect;
}

/** Loads the spec and registers toSatisfyApiSpec and toSatisfySchemaInApiSpec. Call it in a setup file. */
export function setupOpenApi(options: JestOpenApiOptions): void {
  const { expect, ...openApiOptions } = options;

  configure(
    openApiOptions,
    "globalSetup: 'openapi-matchers/jest/global-setup' and globalTeardown: 'openapi-matchers/jest/global-teardown' to the Jest config",
  );
  (expect ?? globalJestExpect()).extend({ toSatisfyApiSpec, toSatisfySchemaInApiSpec });
}

/**
 * Checks every response the MSW handlers return against the spec of setupOpenApi(), and fails the
 * test that got a response the spec does not allow. Call it in a setupFilesAfterEnv file after setupOpenApi().
 */
export function validateMswResponses(server: MswEventSource, options: ValidateMswOptions = {}): void {
  watchMswResponses(server, options, jestHooks());
}

/** The jest-openapi way: jestOpenAPI(path.resolve('openapi.yaml')) or jestOpenAPI(specObject). */
export default function jestOpenAPI(spec: string | object): void {
  setupOpenApi({ spec });
}

function globalJestExpect(): JestExpect {
  const candidate = (globalThis as { expect?: Partial<JestExpect> }).expect;

  if (typeof candidate?.extend !== 'function') {
    throw new Error(
      'openapi-matchers/jest needs the global expect of Jest. Call it from a test file or a setupFilesAfterEnv file, ' +
        "or with injectGlobals: false pass it: setupOpenApi({ spec, expect }) with expect from '@jest/globals'.",
    );
  }
  return candidate as JestExpect;
}

interface JestGlobals {
  afterEach?: (fn: () => Promise<void>) => void;
  afterAll?: (fn: () => Promise<void>) => void;
  expect?: { getState?: () => { currentTestName?: string } };
}

function jestHooks(): TestHooks {
  const { afterEach, afterAll, expect } = globalThis as JestGlobals;

  if (typeof afterEach !== 'function' || typeof afterAll !== 'function' || typeof expect?.getState !== 'function') {
    throw new Error(
      'validateMswResponses needs the globals of Jest (afterEach, afterAll and expect). ' +
        'Call it from a setupFilesAfterEnv file; with injectGlobals: false it is not available.',
    );
  }
  const getState = expect.getState;
  return { afterEach, afterAll, currentTest: () => getState().currentTestName };
}

declare module 'expect' {
  interface Matchers<R extends void | Promise<void>, T = unknown> {
    toSatisfyApiSpec(options?: ValidateOptions): R;
    toSatisfySchemaInApiSpec(schemaName: string, options?: ValidateOptions): R;
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace jest {
    interface Matchers<R, T = {}> {
      toSatisfyApiSpec(options?: ValidateOptions): R;
      toSatisfySchemaInApiSpec(schemaName: string, options?: ValidateOptions): R;
    }
  }
}
