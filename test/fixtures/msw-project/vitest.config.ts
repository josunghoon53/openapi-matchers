import { defineConfig } from 'vitest/config';

// A project that test/msw/vitest-run.test.ts runs with a real Vitest, to see which tests the mocks fail.
export default defineConfig({
  test: {
    include: ['*.check.ts'],
    setupFiles: ['./setup.ts'],
  },
});
