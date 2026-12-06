import { defineConfig } from 'vitest/config';

// A project that the e2e test runs with a real Vitest, to check coverage across workers.
export default defineConfig({
  test: {
    include: ['*.check.ts'],
    setupFiles: ['./setup.ts'],
    globalSetup: ['../../../src/vitest/global.ts'],
  },
});
