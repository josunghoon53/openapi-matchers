import { expect } from 'vitest';

import { toSatisfyApiSpec, toSatisfySchemaInApiSpec } from '../runtime/matchers.js';
import { configure, type OpenApiOptions } from '../runtime/state.js';
import type { ValidateOptions } from '../types.js';

export type { OpenApiOptions };

/** Loads the spec and registers toSatisfyApiSpec and toSatisfySchemaInApiSpec. Call it in a setup file. */
export function setupOpenApi(options: OpenApiOptions): void {
  configure(options, "globalSetup: ['openapi-matchers/vitest/global'] to the Vitest config");
  expect.extend({ toSatisfyApiSpec, toSatisfySchemaInApiSpec });
}

declare module 'vitest' {
  interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> {
    toSatisfyApiSpec(options?: ValidateOptions): R;
    toSatisfySchemaInApiSpec(schemaName: string, options?: ValidateOptions): R;
  }
}
