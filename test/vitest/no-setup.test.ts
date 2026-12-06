import { describe, expect, it } from 'vitest';

import '../../src/vitest/index.js';
import { toSatisfyApiSpec } from '../../src/runtime/matchers.js';

describe('matchers without setupOpenApi', () => {
  it('explain that setupOpenApi has to be called first', () => {
    expect(() => toSatisfyApiSpec({})).toThrow('toSatisfyApiSpec needs a spec. Call setupOpenApi() in a setup file first.');
  });
});
