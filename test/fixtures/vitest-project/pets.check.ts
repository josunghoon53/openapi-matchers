import { expect, it } from 'vitest';

it('lists pets', () => {
  expect({ method: 'GET', url: '/pets', status: 200, headers: { 'content-type': 'application/json' }, body: [] }).toSatisfyApiSpec();
});
