import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./test/openapi.setup.ts'],
  },
  // Nest needs decorator metadata, which Vitest's own transform does not emit. SWC does, as in Nest's Vitest recipe.
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
