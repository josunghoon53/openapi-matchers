module.exports = {
  testEnvironment: 'node',
  maxWorkers: 2,
  setupFilesAfterEnv: ['./openapi.setup.js'],
  globalSetup: 'openapi-matchers/jest/global-setup',
  globalTeardown: 'openapi-matchers/jest/global-teardown',
};
