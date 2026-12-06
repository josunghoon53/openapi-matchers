const { expect } = require('@jest/globals');
const { setupOpenApi } = require('openapi-matchers/jest');

setupOpenApi({ spec: '../shared/openapi.yaml', expect });
