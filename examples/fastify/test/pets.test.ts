import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
});

afterAll(() => app.close());

it('GET /pets/1 satisfies the spec', async () => {
  // An inject() response is passed as is, like a supertest response.
  const response = await app.inject({ method: 'GET', url: '/pets/1' });

  expect(response.statusCode).toBe(200);
  expect(response).toSatisfyApiSpec();
});

it('a 404 is checked against the documented error', async () => {
  const response = await app.inject({ method: 'GET', url: '/pets/99' });

  expect(response.statusCode).toBe(404);
  expect(response).toSatisfyApiSpec();
});

it('POST /pets satisfies the spec', async () => {
  const response = await app.inject({ method: 'POST', url: '/pets', payload: { name: 'Tom' } });

  expect(response.statusCode).toBe(201);
  expect(response).toSatisfyApiSpec();
});

it('the chained form works too', async () => {
  expect(await app.inject().get('/pets/1')).toSatisfyApiSpec();
});

it('catches the 409 for a taken name, which the route schema does not document', async () => {
  const response = await app.inject({ method: 'POST', url: '/pets', payload: { name: 'Rex' } });

  expect(response.statusCode).toBe(409);
  expect(response).not.toSatisfyApiSpec();
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('409 is not documented for POST /pets');
});

it('catches the 400 Fastify sends for an invalid body: add it to the route schema to document it', async () => {
  const response = await app.inject({ method: 'POST', url: '/pets', payload: {} });

  expect(response.statusCode).toBe(400);
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('400 is not documented for POST /pets');
});
