import type { TestHooks } from '../../src/runtime/msw.js';

/** Stands in for Vitest or Jest: keeps the hooks so that a test can run them and pick the running test. */
export function fakeRunner(firstTest = 'first test') {
  let afterEach: ((context: object) => Promise<void>) | undefined;
  let afterAll: (() => Promise<void>) | undefined;
  let current: string | undefined = firstTest;
  const hooks: TestHooks = {
    afterEach: (fn) => (afterEach = fn as typeof afterEach),
    afterAll: (fn) => (afterAll = fn),
    currentTest: () => current,
  };

  return {
    hooks,
    // Vitest passes the test context to an afterEach callback.
    afterEach: () => afterEach!({}),
    afterAll: () => afterAll!(),
    startTest: (name: string | undefined) => (current = name),
  };
}
