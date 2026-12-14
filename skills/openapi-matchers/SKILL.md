---
name: openapi-matchers
description: Use when adding or fixing tests that check a JavaScript or TypeScript API's responses against its OpenAPI 3.0 or 3.1 spec (contract tests, keeping the API from drifting from the spec) in Vitest or Jest, with supertest, axios, fetch, Playwright, Fastify or NestJS; when checking MSW mocks against the spec; when finding which documented responses no test covers; when replacing jest-openapi; or when a toSatisfyApiSpec or toSatisfySchemaInApiSpec test fails.
---

# openapi-matchers

`expect(response).toSatisfyApiSpec()` checks a response against the OpenAPI 3.0 or 3.1 spec: the
path and method must be documented, the status code too, the documented headers and the body must
match their schemas.

## Set up

1. Find the spec the API is served from. If there are several files and nothing says which one is
   the source of truth, ask rather than picking by name; a `legacy/` or generated copy may disagree
   with it. (Once tests run, a failure names the file that was loaded; see below.)
2. Install, unless `package.json` already lists it: `npm install --save-dev openapi-matchers`, or
   the same with the project's package manager (`pnpm add -D`, `yarn add -D`, `bun add -d`). It needs
   Node.js 22.12+ and Vitest 5+ or Jest 29+. If the project uses jest-openapi, follow
   "Migrate from jest-openapi" below instead.
3. Add a setup file and register it:

   ```ts
   // test/openapi.setup.ts (Vitest: setupFiles; Jest: setupFilesAfterEnv)
   import { setupOpenApi } from 'openapi-matchers/vitest'; // or 'openapi-matchers/jest'

   setupOpenApi({ spec: './openapi.yaml' }); // relative to the working directory
   ```

   With NestJS, pass the document `SwaggerModule.createDocument` builds: `setupOpenApi({ spec: document })`.
   With Fastify and `@fastify/swagger`, build the app, `await app.ready()`, and pass `app.swagger()`: `setupOpenApi({ spec: app.swagger() })`.

## Write a check

```ts
const response = await request(app).get('/pets/1'); // supertest, axios or Fastify app.inject(): pass as is
expect(response).toSatisfyApiSpec();

expect(await fromFetch(await fetch(url))).toSatisfyApiSpec();                           // fetch
expect(await fromPlaywright(await api.get('/pets'), { method: 'GET' })).toSatisfyApiSpec(); // Playwright
expect(value).toSatisfySchemaInApiSpec('Pet');                                          // components.schemas
```

Check error responses too (404, 422): they are documented responses like any other.
Use `.not.toSatisfyApiSpec()` only to prove that a known-bad response is caught.

## Read a failure

```
expected GET /pets/7 → 200 to satisfy the API spec

  $.id   must be integer, received "7" (string)
         at api/openapi.yaml#/components/schemas/Pet/properties/id

  spec: api/openapi.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json
```

- `$.id` is the place in the response body. `header location` names a response header instead:
  `is required but missing` means a `required: true` header was not sent, and its `at` is the header's
  definition.
- `at` is the schema that rejected the value. Open that file at that pointer (`~1` is `/`).
- `spec:` is where the response is documented. The file path is relative to the directory the test
  runner was started in (usually the project root) and is the file `setupOpenApi` loaded; other
  copies of the spec were not used, so there is no need to ask which one counts.

Then decide which side is wrong, and say which in your answer:

- **The code is wrong** when the spec states the contract clients rely on. This is the usual case:
  trace the value back to where the handler builds it (a wrong field, a string path parameter
  returned as an id, a missing `await`).
- **The spec is wrong** only when the user confirms the behaviour is intended, or the spec is
  generated from the code and out of date. Then regenerate or edit the spec, not the test.
- Never make a test pass by loosening the check: no `.not`, no `ignorePaths`, no `strict: false`,
  no `checkHeaders: false` added only to hide a mismatch.

Other first lines:

- `… is not in the spec. Did you mean …?`: the request path or method is not documented. Fix the URL
  in the test, or document the endpoint.
- `… is not documented for … Documented status codes: …`: the handler returned a status the spec does
  not list. Usually the handler is wrong (an unexpected 500 hides a real error); otherwise document it.
- `is not documented in the schema (strict)`: `strict: true` found a property the schema leaves out.

## Migrate from jest-openapi

Replace the package (`npm uninstall jest-openapi`, `npm install --save-dev openapi-matchers`), change
every `'jest-openapi'` import to `'openapi-matchers/jest'`, and run the tests. The matchers and the
`jestOpenAPI(path)` default export stay the same. A test that fails only after the switch has usually
found a real mismatch: documented response headers are now checked, and some jest-openapi bugs no longer
hide errors. Handle it as in "Read a failure"; set `checkHeaders: false` only if the user wants the
jest-openapi behavior. Steps, including a move to Vitest:
https://github.com/josunghoon53/openapi-matchers/blob/master/docs/migrating-from-jest-openapi.md

## Check MSW mocks

When the front-end tests mock the API with MSW, add `validateMswResponses(server)` after
`setupOpenApi()` in the setup file. A test then fails when a mock returns what the spec does not
allow; the message has the same body paths and `at` lines. Fix the mock to match the spec, unless
the spec is the one that is behind the API. A failure with `requested in: <test>` comes from a
request that test did not wait for: make that test wait for the result, not the one that failed.

## Find untested responses

Enable `coverage: true` and the global setup (`openapi-matchers/vitest/global`, or
`openapi-matchers/jest/global-setup` and `global-teardown`). After a full run, `openapi-coverage.json`
lists the documented responses no test checked under `uncovered`. Each entry has `method`, `path`,
`status`, `specPointer` (the documented response, with its schema) and, when the spec has them,
`operationId` and `summary` (search the code for the operationId to find the handler).

Work through it as a to-do list: write a test that makes the API return that status, check it with
`toSatisfyApiSpec()`, and rerun. Start with 2XX and the 4XX a client can cause (404, 400, 422).
A `default` or 5XX response often cannot be reached without breaking something on purpose; say so
rather than forcing one. Watch mode reports only the files that ran, so read the report from a full run.

More: the package README (`node_modules/openapi-matchers/README.md`).
