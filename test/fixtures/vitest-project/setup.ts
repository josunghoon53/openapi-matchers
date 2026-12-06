import { setupOpenApi } from '../../../src/vitest/index.js';

setupOpenApi({
  spec: '../petstore-30.yaml',
  coverage: { output: process.env.OM_OUTPUT, failOnUncovered: process.env.OM_FAIL_ON_UNCOVERED === '1' },
});
