# Fastify example

A Fastify app tested with [openapi-matchers](../../README.md). The spec is not a file: it is the
OpenAPI document `@fastify/swagger` builds from the route schemas, so it cannot fall behind the routes.

```ts
// test/openapi.setup.ts (a Vitest setup file)
const app = await buildApp();
setupOpenApi({ spec: app.swagger() });
await app.close();
```

```ts
// test/pets.test.ts
const response = await app.inject({ method: 'GET', url: '/pets/1' });
expect(response).toSatisfyApiSpec();
```

`app.inject()` responses are passed as is, and so is the chained form `app.inject().get('/pets/1')`.

Fastify already checks a body against the route's response schema when it serializes it. What it
does not check is whether the status code is documented, and the tests show two such responses:

- a 409 that the `POST /pets` handler sends for a name that is taken, which the route schema leaves out;
- the 400 Fastify sends on its own for an invalid request body. `@fastify/swagger` does not add it to
  the document, so the test tells you to document it in the route's `response` schema.

## Run it

```sh
npm install
npm test
```

With Jest, build the app and call `setupOpenApi` in a `beforeAll` of the setup file instead, since
Jest setup files cannot wait for the app at the top level.
