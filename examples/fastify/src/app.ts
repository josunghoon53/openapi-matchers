import swagger from '@fastify/swagger';
import Fastify from 'fastify';

const Pet = {
  type: 'object',
  required: ['id', 'name'],
  properties: { id: { type: 'integer' }, name: { type: 'string' } },
} as const;

const NewPet = {
  type: 'object',
  required: ['name'],
  additionalProperties: false,
  properties: { name: { type: 'string', minLength: 1 } },
} as const;

const ErrorBody = {
  type: 'object',
  required: ['message'],
  properties: { message: { type: 'string' } },
} as const;

/**
 * The API under test. Its route schemas are the spec: @fastify/swagger builds the OpenAPI document
 * from them. Two responses are left out of the schemas on purpose, and the tests catch them:
 * the 409 for a name that is taken, and the 400 Fastify sends for an invalid body.
 */
export async function buildApp() {
  const pets = [{ id: 1, name: 'Rex' }];
  const app = Fastify();
  await app.register(swagger, { openapi: { info: { title: 'Pets', version: '1.0.0' } } });

  app.get<{ Params: { petId: number } }>(
    '/pets/:petId',
    {
      schema: {
        params: { type: 'object', required: ['petId'], properties: { petId: { type: 'integer' } } },
        response: { 200: Pet, 404: ErrorBody },
      },
    },
    async (request, reply) => {
      const pet = pets.find((p) => p.id === request.params.petId);
      if (!pet) return reply.code(404).send({ message: 'Pet not found' });
      return pet;
    },
  );

  app.post<{ Body: { name: string } }>('/pets', { schema: { body: NewPet, response: { 201: Pet } } }, async (request, reply) => {
    const { name } = request.body;
    if (pets.some((p) => p.name === name)) return reply.code(409).send({ message: `${name} is taken` });

    const pet = { id: pets.length + 1, name };
    pets.push(pet);
    return reply.code(201).send(pet);
  });

  await app.ready();
  return app;
}
