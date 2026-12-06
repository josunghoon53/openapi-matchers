import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // e2e/ holds consumer projects that run against the packed package (npm run test:package).
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
