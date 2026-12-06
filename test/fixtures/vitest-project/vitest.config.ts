import { defineConfig } from 'vitest/config';

// A project that the e2e tests run with a real Vitest, to check coverage across workers and in watch mode.
export default defineConfig({
  test: {
    include: ['*.check.ts'],
    setupFiles: ['./setup.ts'],
    globalSetup: ['../../../src/vitest/global.ts'],
    reporters: process.env.OM_NO_REPORTER ? ['default'] : ['default', '../../../src/vitest/reporter.ts'],
  },
});
