import { expect as jestExpect } from 'expect';
import { afterEach, describe, expect, it, vi } from 'vitest';

import jestOpenAPI, { setupOpenApi } from '../../src/jest/index.js';
import type { NormalizedResponse } from '../../src/types.js';
import { fixture } from '../helpers.js';

const petstore = fixture('petstore-30.yaml');
const response = (overrides: Partial<NormalizedResponse> = {}): NormalizedResponse => ({
  method: 'GET',
  url: '/pets/1',
  status: 200,
  headers: { 'content-type': 'application/json' },
  body: { id: 1, name: 'Rex' },
  ...overrides,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('openapi-matchers/jest', () => {
  it('registers the matchers on the Jest expect the jest-openapi way', () => {
    vi.stubGlobal('expect', jestExpect);
    jestOpenAPI(petstore);

    jestExpect(response()).toSatisfyApiSpec();
    jestExpect({ id: 1, name: 'Rex' }).toSatisfySchemaInApiSpec('Pet');
    expect(() => jestExpect(response({ body: { id: 1 } })).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
    expect(() => jestExpect(response()).not.toSatisfyApiSpec()).toThrow('not to satisfy the API spec, but it does');
  });

  it('takes the same options as the Vitest setup', () => {
    vi.stubGlobal('expect', jestExpect);
    setupOpenApi({ spec: petstore, strict: true });

    expect(() => jestExpect(response({ body: { id: 1, name: 'Rex', secret: 1 } })).toSatisfyApiSpec()).toThrow(
      'is not documented in the schema (strict)',
    );
  });

  it('explains how to set up coverage for Jest', () => {
    vi.stubGlobal('expect', jestExpect);

    expect(() => setupOpenApi({ spec: petstore, coverage: true })).toThrow(
      "Add globalSetup: 'openapi-matchers/jest/global-setup' and globalTeardown: 'openapi-matchers/jest/global-teardown' to the Jest config.",
    );
  });

  it('registers on the expect it is given, for injectGlobals: false', () => {
    vi.stubGlobal('expect', undefined);
    setupOpenApi({ spec: petstore, expect: jestExpect });

    jestExpect(response()).toSatisfyApiSpec();
    expect(() => jestExpect(response({ body: { id: 1 } })).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
  });

  it('says so when there is no Jest expect', () => {
    vi.stubGlobal('expect', undefined);

    expect(() => jestOpenAPI(petstore)).toThrow('openapi-matchers/jest needs the global expect of Jest.');
  });
});
