import { defineConfig } from 'vitest/config';

// npm run test:specs: downloads pinned public specs (see manifest.ts) and checks the library against them.
export default defineConfig({
  test: {
    include: ['test/real-specs/**/*.test.ts'],
    globalSetup: ['test/real-specs/global-setup.ts'],
    // Lets the suite run the garbage collector before measuring the heap.
    execArgv: ['--expose-gc'],
    testTimeout: 120_000,
    hookTimeout: 300_000,
  },
});
