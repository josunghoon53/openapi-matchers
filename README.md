# openapi-matchers

[![npm](https://img.shields.io/npm/v/openapi-matchers)](https://www.npmjs.com/package/openapi-matchers)
[![CI](https://github.com/josunghoon53/openapi-matchers/actions/workflows/ci.yml/badge.svg)](https://github.com/josunghoon53/openapi-matchers/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/openapi-matchers)](LICENSE)

Vitest and Jest matchers that check HTTP responses against an OpenAPI 3.0 or 3.1 document.

```ts
expect(response).toSatisfyApiSpec();
expect(user).toSatisfySchemaInApiSpec('User');
```

A test fails when the response is not documented in the spec, or its body or a documented header does
not match the documented schema:

<img src="docs/images/failure-message.png" width="760" alt="A failing Vitest test: GET /pets/2 does not satisfy the API spec. $.name is required but missing, at openapi.yaml#/components/schemas/Pet. $.id must be integer, received &quot;two&quot; (string), at openapi.yaml#/components/schemas/Pet/properties/id. $.tag must be string, received 7 (number), at openapi.yaml#/components/schemas/Pet/properties/tag.">

Each error names the schema that rejected the value, and the spec file is named by its path from the
working directory, so the message alone says which file and which schema to look at.

It is a successor to [jest-openapi](https://github.com/openapi-library/OpenAPIValidators), which is
no longer maintained. The matcher names and arguments are the same, so most test files keep working:
with Jest, usually only the import changes ([migration guide](docs/migrating-from-jest-openapi.md),
including a move to Vitest). On top of that:

- **Vitest** as well as Jest.
- **Fastify `app.inject()`** responses are passed as is, like supertest and axios, and the spec can be the
  document `@fastify/swagger` builds ([example](examples/fastify)).
- **OpenAPI 3.1**, and `$ref`s to other files.
- **Failure messages that point at the field**, and at the closest branch of a `oneOf`.
- **[Response headers](#response-headers)** are checked against the spec too.
- **[Coverage](#coverage)**: the documented responses that no test checked.
- **[MSW mocks](#msw-mocks)** are checked against the spec, so a mock cannot drift from the API.
- **[14 open jest-openapi issues fixed](#jest-openapi-issues-this-fixes)**, each with a regression test.

## Install

```sh
npm install --save-dev openapi-matchers
```

Requires Node.js 22.12 or later, and Vitest 5 or Jest 29 or later.

The types work with TypeScript 5 or later, with `moduleResolution` set to `node16`, `nodenext` or `bundler`,
and also `node10` on TypeScript 5.

If you write tests with a coding agent (Claude Code, Cursor, Codex and others), add the
[agent skill](#for-coding-agents) too:

```sh
npx skills add josunghoon53/openapi-matchers
```

The skill also ships in the npm package, so `npx skills sync` links it from `node_modules` once the
package is installed, and keeps it in step with the installed version.

## Vitest

```ts
// test/openapi.setup.ts
import { setupOpenApi } from 'openapi-matchers/vitest';

setupOpenApi({ spec: './openapi.yaml' });
```

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./test/openapi.setup.ts'],
  },
});
```

## Jest

```js
// test/openapi.setup.js
const { setupOpenApi } = require('openapi-matchers/jest');

setupOpenApi({ spec: './openapi.yaml' });
```

```js
// jest.config.js
module.exports = {
  setupFilesAfterEnv: ['./test/openapi.setup.js'],
};
```

With TypeScript, the matcher types come from importing `openapi-matchers/jest` in a file your tsconfig includes.
If your tsconfig does not include the setup file, add this line once to a `.ts` file it includes:

```ts
import type {} from 'openapi-matchers/jest';
```

With `injectGlobals: false`, pass the `expect` you import from `@jest/globals`:

```js
const { expect } = require('@jest/globals');

setupOpenApi({ spec: './openapi.yaml', expect });
```

### Coming from jest-openapi

The [migration guide](docs/migrating-from-jest-openapi.md) has the steps, including a move to Vitest.
In short, change the import. The default export works the same way:

```js
import jestOpenAPI from 'openapi-matchers/jest';

jestOpenAPI(path.resolve('openapi.yaml'));
```

Failure messages are worded differently from jest-openapi. Other differences:

- OpenAPI 2 (Swagger) is not supported.
- `spec` can be a relative path. It is resolved from the working directory.
- The spec is checked only at the top level: OpenAPI 3.0 needs `paths`, and unknown top-level fields
  are rejected. The rest of the document is not validated against the OpenAPI schema, and a JSON file
  with duplicate keys is accepted (the last value wins).
- Responses from `request` and `request-promise` are not supported.
- [Response headers](#response-headers) the spec documents are checked: a missing `required` header
  or a value that does not match its schema fails, where jest-openapi passes. Turn this off with
  `setupOpenApi({ spec, checkHeaders: false })` to keep the jest-openapi behavior.

The jest-openapi test suite runs against this package in `test/compat`, checking that each case passes
or fails the same way. Two of its cases fail for another reason than in jest-openapi because of the
differences above: a relative path (`./` fails because it is a directory) and a JSON file with duplicate
keys (it fails because it has no `paths`).

## Responses you can check

- supertest responses
- Fastify `app.inject()` responses, passed as is: `expect(await app.inject({ url: '/pets/1' })).toSatisfyApiSpec()`.
  The chained form `app.inject().get('/pets/1')` works too.
- axios responses. axios parses a body that looks like JSON even when it is `text/plain`, so in Node
  the text `"1.50"` arrives as the number `1.5`, and such a body is not checked against a string
  schema. To check text bodies, keep them as text with `responseType: 'text'` or
  `transitional: { forcedJSONParsing: false }`.
- fetch responses, read first with `fromFetch`:

  ```ts
  import { fromFetch } from 'openapi-matchers';

  expect(await fromFetch(await fetch(url))).toSatisfyApiSpec();
  ```

- Playwright `APIResponse`, read first with `fromPlaywright`:

  ```ts
  import { fromPlaywright } from 'openapi-matchers';

  expect(await fromPlaywright(await request.get('/pets'), { method: 'GET' })).toSatisfyApiSpec();
  ```

- any object with `{ method, url, status, headers, body }`. Header names may be in any case. A `body`
  of `''` or an empty Buffer counts as no body, as it does for supertest and axios, so it fails
  against a response that documents a body.

## Response headers

The headers a response documents under `headers` are checked along with the body:

```yaml
responses:
  '201':
    description: Created
    headers:
      Location:
        required: true
        schema: { type: string }
      X-Rate-Limit-Remaining:
        schema: { type: integer }
```

- A header marked `required: true` must be in the response. Other documented headers may be left out.
- Header names are compared without regard to case.
- A header's value is text, so it is first read as the type of its schema, the way OpenAPI's
  `style: simple` describes, and then checked against the schema like a body:

  | Schema type | `"…"` is read as |
  |---|---|
  | `integer`, `number` | a number, when it is one (`" 42 "` → `42`) |
  | `boolean` | `true` or `false` for `"true"` and `"false"` |
  | `array` | the items between commas, each read as the `items` type (`"1, 2"` → `[1, 2]`) |
  | `object` | `"x=1,y=2"` with `explode: true`, `"x,1,y,2"` without |
  | anything else | the text as it is |

  A value that cannot be read as the type stays text, so the check fails with
  `must be integer, received "soon" (string)`.
- A header sent more than once (`X-Ids: 1` and `X-Ids: 2`) arrives as `"1, 2"` from supertest, axios,
  fetch and Playwright, so it is read as an array header.
- Headers the spec does not document, such as `date` or `etag`, never fail, also with `strict`.
- A `Content-Type` entry under `headers` is ignored, as OpenAPI says; the content type is checked
  against `content`.
- `$ref`s to `components.headers` and to other files are followed.
- Header errors are listed before body errors, and a body error does not hide them. Responses without
  a body (`201`, `204`) have their headers checked too.

```
expected POST /pets → 201 to satisfy the API spec

  header location                is required but missing
                                 at openapi.yaml#/paths/~1pets/post/responses/201/headers/Location
  header x-rate-limit-remaining  must be integer, received "soon" (string)
                                 at openapi.yaml#/paths/~1pets/post/responses/201/headers/X-Rate-Limit-Remaining/schema

  spec: openapi.yaml#/paths/~1pets/post/responses/201
```

Headers described with `content` (a media type) instead of `schema` are not checked.

To leave headers out, as before 0.3.0, use `checkHeaders: false` in `setupOpenApi` or in one check
(see [Options](#options)).

## Examples

Small projects to copy from. Each one has checks that pass and checks that catch a response that
breaks the spec (`.not.toSatisfyApiSpec()` and the failure message).

- [examples/express](examples/express): an Express app checked with supertest, axios, fetch
  (`fromFetch`) and Playwright's API client (`fromPlaywright`), under Vitest (`vitest/`) and Jest
  (`jest/`). Playwright uses `request.newContext()` from `playwright-core`, which sends plain HTTP
  requests, so no browser is downloaded.
- [examples/fastify](examples/fastify): a Fastify app checked with `app.inject()`. The spec is the
  document `@fastify/swagger` builds from the route schemas (`app.swagger()`), passed to
  `setupOpenApi({ spec })` in a Vitest setup file. With Jest, build the app and call `setupOpenApi`
  in a `beforeAll` of the setup file instead, since Jest setup files cannot wait for the app at the top level.
  The tests show two responses Fastify sends that its route schemas do not document: a 409 from a
  handler and the 400 Fastify returns for an invalid body.
- [examples/nest](examples/nest): a NestJS app. The spec is the document `@nestjs/swagger` builds from
  the decorators (`SwaggerModule.createDocument`), passed to `setupOpenApi({ spec })` as an object.
  It runs on Vitest with SWC, the setup NestJS 12 recommends. NestJS 12 packages are ESM only, and Jest
  loads them only on Node.js 24.9 or later.

With NestJS, keep in mind:

- An endpoint without a response decorator, such as `@ApiOkResponse({ type: PetDto })`, is documented
  without a body, so its body is not checked. `strict` fails on it.
- Express sends a returned string as `text/html`, while `@ApiOkResponse({ type: String })` documents
  `application/json`, so the check fails. Add `@Header('Content-Type', 'text/plain')` and
  `@ApiProduces('text/plain')`.
- Build the document from an app set up like the real one: a global prefix or versioning changes the paths.

The examples run against the packed package with `npm run test:examples`.

## Options

```ts
setupOpenApi({
  spec: './openapi.yaml',
  strict: true,
  coverage: true,
  ignorePaths: ['/health', /^\/internal\//],
});
```

| Option | Default | |
|---|---|---|
| `spec` | (required) | Path of the spec file, relative to the working directory, or the spec as an object. `$ref`s to other local files are followed, and so are `$ref`s to a schema's `$id` (OpenAPI 3.1) or to a JSON Schema meta-schema. Other remote URLs are not fetched; the spec fails to load. |
| `strict` | `false` | Fail on response properties that the schema does not document. |
| `checkHeaders` | `true` | Check the [response headers](#response-headers) the spec documents. |
| `coverage` | `false` | Report documented responses that no test checked. `{ failOnUncovered: true }` fails the run when there are any. `{ output }` changes the report file (default `openapi-coverage.json`). |
| `ignorePaths` | `[]` | Paths to skip in checks and in the coverage report. |

`strict` and `checkHeaders` can also be set for one check:

```ts
expect(response).toSatisfyApiSpec({ strict: false });
expect(response).toSatisfyApiSpec({ checkHeaders: false });
```

### ignorePaths

An entry can be a string or a regular expression.

- An entry that matches a path template, such as `'/pets/{petId}'`, or the template with a server
  base path, such as `'/v1/pets/{petId}'`, skips every response of that path. Those responses are
  also left out of the coverage report.
- An entry that only matches a request path, such as `'/pets/1'`, skips the requests to that path.
  Only the responses those requests got are left out of the coverage report.
- Strings ignore a trailing slash and the server base path: when a server URL ends in `/v1`,
  `'/health'` also skips `/v1/health/`.

### YAML specs are cached

Vitest runs each test file in a new process, so the setup file loads the spec once per test file.
Parsing a large YAML spec takes much longer than reading it (OpenAI's 4.5 MB spec: about 650 ms), so
the parsed result is kept in `node_modules/.cache/openapi-matchers` and read back by the next test
file. An edited spec is parsed again. Delete that folder to clear the cache. JSON specs are not
cached: they parse quickly.

### OpenAPI 3.0 keywords in a 3.1 document

OpenAPI 3.1 dropped `nullable` and the boolean form of `exclusiveMinimum` and `exclusiveMaximum`,
but specs converted from 3.0 often keep them. openapi-matchers reads them as 3.0 does in every
document, so `nullable: true` still lets `null` through. A strict 3.1 validator ignores `nullable`
and would reject `null` there.

## Coverage

Coverage needs a global setup, because test files run in several workers.

Vitest:

```ts
// vitest.config.ts
test: {
  setupFiles: ['./test/openapi.setup.ts'],
  globalSetup: ['openapi-matchers/vitest/global'],
}
```

Jest:

```js
// jest.config.js
module.exports = {
  setupFilesAfterEnv: ['./test/openapi.setup.js'],
  globalSetup: 'openapi-matchers/jest/global-setup',
  globalTeardown: 'openapi-matchers/jest/global-teardown',
};
```

At the end of the run you get a summary, and a JSON report in `openapi-coverage.json`:

```
OpenAPI coverage (openapi.yaml): 2/10 documented responses tested
Not tested:
  POST /pets 201
  GET /pets/{petId} 404
  ...
```

A response counts as tested once a check reaches its documented status code, whether the check
passes or not.

In the JSON report, each response in `covered` and `uncovered` says where it is documented, and
names the operation when the spec does, so the untested list can be worked through as a to-do list:

```json
{ "path": "/pets/{petId}", "method": "GET", "status": "404",
  "specPointer": "openapi.yaml#/paths/~1pets~1{petId}/get/responses/404",
  "operationId": "getPet", "summary": "Find a pet by id" }
```

If a Vitest run is cancelled before all tests ran (Ctrl+C in the terminal, `--bail`), no report
is written and `failOnUncovered` does not apply; a line says why. A report from an earlier run
stays as it was. Jest does not tell the global teardown that a run stopped early (`--bail`, or a
watch run cut short by a new change), so there the report covers the tests that finished.

When the process is stopped (Ctrl+C, `SIGINT`, `SIGTERM`) or crashes, the temporary directory the
workers write to is removed. `SIGKILL` cannot be caught and leaves it in the system temp directory.

### Watch mode

Each run in watch mode reports only the tests that ran in it. When a change reruns one test file,
the summary and `openapi-coverage.json` cover that file, and the summary says how many test files
ran. Results from earlier runs are not added in: they may come from tests that have since changed
or been deleted, so a total built from them could count responses that no test checks any more.
Vitest's own code coverage also starts over on each rerun by default (`coverage.cleanOnRerun`).
Run every test (`a` in the watch prompt) for the full picture.

`failOnUncovered` applies to single runs only. In watch mode the summary prints the number of
untested responses instead of failing, so the watcher keeps running.

Vitest runs the global setup once for the whole watch session and its teardown only on exit, so
watch mode needs a reporter to see each run end. Add it next to the default reporter:

```ts
// vitest.config.ts
test: {
  setupFiles: ['./test/openapi.setup.ts'],
  globalSetup: ['openapi-matchers/vitest/global'],
  reporters: ['default', 'openapi-matchers/vitest/reporter'],
}
```

Without it, watch mode prints a hint and no coverage. Reporters given on the command line
(`--reporter`) replace the ones in the config, so add it there too. `vitest run` reports from the
global teardown and does not need the reporter.

Jest runs the global setup and teardown for every run in `--watch` and `--watchAll`, so nothing
else is needed.

## MSW mocks

Front-end tests often mock the API with [MSW](https://mswjs.io). Nothing checks those mocks, so a test
keeps passing after the API changes or a mock is written wrong. `validateMswResponses()` checks every
response an MSW handler returns against the spec, and fails the test that got one the spec does not
allow:

```ts
// vitest.setup.ts (Jest: a setupFilesAfterEnv file, importing from 'openapi-matchers/jest')
import { setupOpenApi, validateMswResponses } from 'openapi-matchers/vitest';
import { server } from './mocks/server';

setupOpenApi({ spec: './openapi.yaml' });
validateMswResponses(server);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```

```
MSW mock response does not satisfy the API spec

  GET https://api.example.com/v1/pets/1 → 200 (mocked)

    $.name  is required but missing
            at openapi.yaml#/components/schemas/Pet
    $.id    must be integer, received "1" (string)
            at openapi.yaml#/components/schemas/Pet/properties/id

    spec: openapi.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json
```

- The checks are those of `toSatisfyApiSpec()`, with the `strict`, `checkHeaders` and `ignorePaths` of
  `setupOpenApi()`. Mocked responses are not counted in [coverage](#coverage): they are not the API.
- A mock for a path the spec does not document, such as an analytics or auth host, is skipped. Pass
  `validateMswResponses(server, { unknownPaths: 'fail' })` to fail on it instead.
- Requests that pass through to the network (`passthrough()`) and unhandled requests are not checked.
  For `text/event-stream` responses only the status and headers are checked: the stream may not end.
- A mocked body that does not finish within 2 seconds fails the test with `body did not finish within
  2000 ms`. For a stream, use `text/event-stream` (its body is not read) or put its path in
  `ignorePaths`.
- A handler that throws is not reported as a mock mismatch: MSW answers with a 500 and logs the
  handler error itself.
- A request the test does not wait for can get its response after the test ended. The next test
  fails then, and the message names the test the request started in (`requested in: …`); after the
  last test, `afterAll` fails. A response that arrives after `afterAll` has run is not checked. Wait
  in the test for what the request changes, for example with `findBy…` or `waitFor` of Testing
  Library.
- With `test.concurrent`, a response cannot be told apart from the other tests' responses.
- A failure is thrown as an `OpenApiMockError`, exported from `openapi-matchers/vitest` and
  `openapi-matchers/jest`.
- `server.events.removeAllListeners()` also removes the listeners of `validateMswResponses()`: remove only your own listeners with `removeListener`.
- Call `validateMswResponses()` once, in the setup file. Calling it again (for example in a test file
  too) reports each mismatch twice.
- The `server` is any `setupServer()` of MSW 2 or 3. MSW 3 is ESM only, and recent MSW 2 releases
  need extra setup in a CommonJS Jest project: MSW does not support Jest officially. In the browser
  (`setupWorker()`, Vitest browser mode) openapi-matchers does not run yet.

## Without a test runner

```ts
import { loadSpec, validateResponse } from 'openapi-matchers';

const spec = loadSpec('./openapi.yaml');
const result = validateResponse(spec, response, { strict: true });
// { ok: boolean; errors: ValidationError[]; match?: { pathTemplate, method, statusKey } }
```

`validateResponse` takes `checkHeaders` too. A header error has `kind: 'header'`, the header's name as
the spec writes it in `header`, and an empty `instancePath`.

`validateSchema(spec, value, 'User')` checks a value against a schema in `components.schemas`.

## jest-openapi issues this fixes

Each has a regression test.

| Issue | |
|---|---|
| [#205](https://github.com/openapi-library/OpenAPIValidators/issues/205) | Response headers are checked |
| [#216](https://github.com/openapi-library/OpenAPIValidators/issues/216) | `$ref` to a schema in another file |
| [#226](https://github.com/openapi-library/OpenAPIValidators/issues/226) | Range (`4XX`) and `default` responses, including a shared `$ref` response |
| [#229](https://github.com/openapi-library/OpenAPIValidators/issues/229) | A literal path segment wins over a parameter |
| [#240](https://github.com/openapi-library/OpenAPIValidators/issues/240) | `nullable` in OpenAPI 3.0 |
| [#247](https://github.com/openapi-library/OpenAPIValidators/issues/247) | Relative server URLs |
| [#257](https://github.com/openapi-library/OpenAPIValidators/issues/257) | Readable `oneOf` errors: the closest branch is shown |
| [#275](https://github.com/openapi-library/OpenAPIValidators/issues/275) | Binary bodies are not compared byte by byte |
| [#277](https://github.com/openapi-library/OpenAPIValidators/issues/277) | String formats in OpenAPI 3.1 |
| [#286](https://github.com/openapi-library/OpenAPIValidators/issues/286) | `:` in a path is a literal character |
| [#288](https://github.com/openapi-library/OpenAPIValidators/issues/288) | Wildcard content types (`*/*`, `application/*`) |
| [#296](https://github.com/openapi-library/OpenAPIValidators/issues/296) | The failure message explains why `additionalProperties: false` in an `allOf` member rejects the other members' properties |
| [#299](https://github.com/openapi-library/OpenAPIValidators/issues/299) | Responses documented without a body |
| [#301](https://github.com/openapi-library/OpenAPIValidators/issues/301) | Of two paths that differ only in parameter names, the one that documents the request's method wins |

## For coding agents

The package ships an agent skill and an `llms.txt`:

- [`skills/openapi-matchers/SKILL.md`](skills/openapi-matchers/SKILL.md): how to set up checks, read a
  failure and decide whether the code or the spec is wrong, and turn the coverage report into tests.
  Install it with `npx skills add josunghoon53/openapi-matchers`, which asks which agents to add it
  to. In Claude Code you can also install it as a plugin:
  `/plugin install openapi-matchers --marketplace josunghoon53/openapi-matchers`, or copy it from the
  installed package:
  `mkdir -p .claude/skills && cp -r node_modules/openapi-matchers/skills/openapi-matchers .claude/skills/`
- [`llms.txt`](llms.txt): a short summary with links, for tools that read it.

## License

MIT
