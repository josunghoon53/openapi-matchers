import { setupOpenApi } from 'openapi-matchers/vitest';

setupOpenApi({ spec: '../shared/openapi.yaml', coverage: { failOnUncovered: process.env.FAIL_ON_UNCOVERED === '1' } });
