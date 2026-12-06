// Jest with injectGlobals: false: the matchers are registered on the expect from '@jest/globals'.
module.exports = {
  testEnvironment: 'node',
  injectGlobals: false,
  testMatch: ['**/no-globals.check.js'],
  setupFilesAfterEnv: ['./openapi.no-globals.setup.js'],
};
