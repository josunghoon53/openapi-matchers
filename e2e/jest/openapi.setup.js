const { setupOpenApi } = require('openapi-matchers/jest');

setupOpenApi({ spec: '../shared/openapi.yaml', coverage: { failOnUncovered: process.env.FAIL_ON_UNCOVERED === '1' } });
