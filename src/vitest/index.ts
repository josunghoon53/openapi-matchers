import { afterAll, afterEach, expect } from 'vitest';

import { toSatisfyApiSpec, toSatisfySchemaInApiSpec } from '../runtime/matchers.js';
import { type MswEventSource, type ValidateMswOptions, watchMswResponses } from '../runtime/msw.js';
import { configure, type OpenApiOptions } from '../runtime/state.js';
import type { ValidateOptions } from '../types.js';

export { OpenApiMockError } from '../runtime/msw.js';
export type { MswEventSource, OpenApiOptions, ValidateMswOptions };

/** Loads the spec and registers toSatisfyApiSpec and toSatisfySchemaInApiSpec. Call it in a setup file. */
export function setupOpenApi(options: OpenApiOptions): void {
  configure(options, "globalSetup: ['openapi-matchers/vitest/global'] to the Vitest config");
  expect.extend({ toSatisfyApiSpec, toSatisfySchemaInApiSpec });
}

/**
 * Checks every response the MSW handlers return against the spec of setupOpenApi(), and fails the
 * test that got a response the spec does not allow. Call it in a setup file after setupOpenApi().
 */
export function validateMswResponses(server: MswEventSource, options: ValidateMswOptions = {}): void {
  watchMswResponses(server, options, {
    afterEach,
    afterAll,
    currentTest: () => expect.getState().currentTestName,
  });
}

declare module 'vitest' {
  interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> {
    toSatisfyApiSpec(options?: ValidateOptions): R;
    toSatisfySchemaInApiSpec(schemaName: string, options?: ValidateOptions): R;
  }
}
