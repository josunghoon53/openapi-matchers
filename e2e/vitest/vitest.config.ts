import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./openapi.setup.ts'],
    globalSetup: ['openapi-matchers/vitest/global'],
    reporters: ['default', 'openapi-matchers/vitest/reporter'],
  },
});
