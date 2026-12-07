import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadSpec } from '../../src/spec/load-spec.js';
import { validateResponse } from '../../src/validate/validate-response.js';

const spec = loadSpec({
  openapi: '3.1.0',
  info: { title: 'Pets', version: '1.0.0' },
  paths: {
    '/pets/{petId}': {
      get: {
        responses: {
          '200': {
            description: 'A pet',
            content: {
              'application/json': {
                schema: { type: 'object', required: ['id', 'name'], properties: { id: { type: 'integer' }, name: { type: 'string' } } },
              },
            },
          },
        },
      },
    },
  },
});

const app = Fastify();
// No response schema, so Fastify sends what the handler returns: pet 2 has no name.
app.get<{ Params: { petId: string } }>('/pets/:petId', async (request, reply) => {
  if (request.params.petId === '9') return reply.code(409).send({ message: 'locked' });
  return request.params.petId === '2' ? { id: 2 } : { id: 1, name: 'Rex' };
});

beforeAll(() => app.ready());
afterAll(() => app.close());

describe('a Fastify inject() response', () => {
  it('passes when it matches the spec', async () => {
    const result = validateResponse(spec, await app.inject({ method: 'GET', url: '/pets/1' }));
    expect(result).toEqual(expect.objectContaining({ ok: true, errors: [] }));
  });

  it('fails on a body that breaks the schema', async () => {
    const result = validateResponse(spec, await app.inject({ method: 'GET', url: '/pets/2' }));

    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => error.instancePath)).toContain('$.name');
  });

  it('fails on a status code the spec does not document, naming the operation', async () => {
    const result = validateResponse(spec, await app.inject({ method: 'GET', url: '/pets/9' }));

    expect(result.ok).toBe(false);
    expect(result.errors[0]?.message).toContain('409 is not documented for GET /pets/{petId}');
  });

  it('reads the chained form, app.inject().get(url)', async () => {
    const result = validateResponse(spec, await app.inject().get('/pets/1'));
    expect(result.ok).toBe(true);
  });
});
