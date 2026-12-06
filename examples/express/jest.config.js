module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/jest'],
  setupFilesAfterEnv: ['./jest/openapi.setup.js'],
};
