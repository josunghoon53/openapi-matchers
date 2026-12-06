import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';

let app: INestApplication;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  await app.init();
});

afterAll(() => app.close());

it('GET /pets satisfies the spec', async () => {
  const response = await request(app.getHttpServer()).get('/pets');

  expect(response.status).toBe(200);
  expect(response).toSatisfyApiSpec();
});

it('GET /pets/1 satisfies the spec: a null tag, a nested owner and a date', async () => {
  const response = await request(app.getHttpServer()).get('/pets/1');

  expect(response).toSatisfyApiSpec();
  expect(response.body).toSatisfySchemaInApiSpec('PetDto');
});

it('POST /pets satisfies the spec', async () => {
  const response = await request(app.getHttpServer()).post('/pets').send({ name: 'Kitty', kind: 'cat' });

  expect(response.status).toBe(201);
  expect(response).toSatisfyApiSpec();
});

it('a 404 from NotFoundException is checked against ErrorDto', async () => {
  const response = await request(app.getHttpServer()).get('/pets/99');

  expect(response.status).toBe(404);
  expect(response).toSatisfyApiSpec();
});

it('catches pet 3, whose kind is not a PetKind', async () => {
  const response = await request(app.getHttpServer()).get('/pets/3');

  expect(response).not.toSatisfyApiSpec();
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.kind  must be one of');
});

it('strict catches the field that PetDto does not document', async () => {
  const response = await request(app.getHttpServer()).get('/pets/3');

  expect(() => expect(response).toSatisfyApiSpec({ strict: true })).toThrow('internalNote');
});
