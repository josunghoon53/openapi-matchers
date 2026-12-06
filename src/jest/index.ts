import type {} from 'expect';
import { toSatisfyApiSpec, toSatisfySchemaInApiSpec } from '../runtime/matchers.js';
import { configure, type OpenApiOptions } from '../runtime/state.js';
import type { ValidateOptions } from '../types.js';

export type { OpenApiOptions };

interface JestExpect {
  extend(matchers: Record<string, (...args: never[]) => unknown>): void;
}

/** Loads the spec and registers toSatisfyApiSpec and toSatisfySchemaInApiSpec. Call it in a setup file. */
export function setupOpenApi(options: OpenApiOptions): void {
  configure(
    options,
    "globalSetup: 'openapi-matchers/jest/global-setup' and globalTeardown: 'openapi-matchers/jest/global-teardown' to the Jest config",
  );
  jestExpect().extend({ toSatisfyApiSpec, toSatisfySchemaInApiSpec });
}

/** The jest-openapi way: jestOpenAPI(path.resolve('openapi.yaml')) or jestOpenAPI(specObject). */
export default function jestOpenAPI(spec: string | object): void {
  setupOpenApi({ spec });
}

function jestExpect(): JestExpect {
  const candidate = (globalThis as { expect?: Partial<JestExpect> }).expect;

  if (typeof candidate?.extend !== 'function') {
    throw new Error('openapi-matchers/jest needs the global expect of Jest. Call it from a test file or a setupFilesAfterEnv file.');
  }
  return candidate as JestExpect;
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
