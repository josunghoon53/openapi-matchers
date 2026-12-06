const { expect, it } = require('@jest/globals');

it('uses the matchers without Jest globals', () => {
  expect({ method: 'GET', url: '/v1/pets/1', status: 200, headers: { 'content-type': 'application/json' }, body: { id: 1, name: 'Rex' } }).toSatisfyApiSpec();
  expect(typeof globalThis.expect).toBe('undefined');
});
