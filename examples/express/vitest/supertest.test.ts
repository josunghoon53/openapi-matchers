import request from 'supertest';
import { expect, it } from 'vitest';

import { app } from '../app.js';

it('GET /pets/1 satisfies the spec', async () => {
  const response = await request(app).get('/pets/1');

  expect(response.status).toBe(200);
  expect(response).toSatisfyApiSpec();
  // A value can also be checked against a schema in components.schemas.
  expect(response.body).toSatisfySchemaInApiSpec('Pet');
});

it('a 404 is checked against the documented error', async () => {
  const response = await request(app).get('/pets/99');

  expect(response.status).toBe(404);
  expect(response).toSatisfyApiSpec();
});

it('catches pet 3, which has no name', async () => {
  const response = await request(app).get('/pets/3');

  expect(response).not.toSatisfyApiSpec();
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
});
