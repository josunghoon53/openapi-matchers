import { expect, it } from 'vitest';

it('gets a pet', () => {
  expect({ method: 'GET', url: '/v1/pets/1', status: 200, headers: { 'content-type': 'application/json' }, body: { id: 1, name: 'Rex' } }).toSatisfyApiSpec();
});
