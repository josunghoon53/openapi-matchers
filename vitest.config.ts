import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // e2e/ and examples/ hold consumer projects that run against the packed package
    // (npm run test:package and npm run test:examples).
    // test/real-specs/ downloads public specs and runs on its own (npm run test:specs).
    exclude: [...configDefaults.exclude, 'e2e/**', 'examples/**', 'test/real-specs/**'],
  },
});
