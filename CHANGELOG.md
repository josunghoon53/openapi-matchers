# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [0.5.3] - 2026-12-14

### Fixed

- A JSON body that is still the object the handler set, such as a Koa `ctx.response` or a hand-made
  `{ method, url, status, headers, body }` response, is checked as it would be sent: properties whose
  value is `undefined` are left out and Dates become strings, as `JSON.stringify` does. Before, a key
  like `limits: undefined` counted as present and failed `additionalProperties: false`. A body that
  cannot be serialized, such as one with a BigInt, is checked as it is.

## [0.5.2] - 2026-12-14

### Changed

- The agent skill applies to contract-test requests in general, not only to projects that already use
  openapi-matchers: its description names Vitest and Jest contract tests, MSW mock checks, coverage of
  documented responses and replacing jest-openapi. Its setup step skips the install when the package
  is already listed and uses the project's package manager.
- The skill can be installed with `npx skills add josunghoon53/openapi-matchers`, linked from the
  installed package with `npx skills sync`, or added in Claude Code as a plugin with
  `/plugin install openapi-matchers --marketplace josunghoon53/openapi-matchers`. The README and
  `llms.txt` say so.
- npm keywords include `chai-openapi-response-validator`, `openapi-3-1` and `agent-skills`. No code
  changes.

## [0.5.1] - 2026-12-08

### Changed

- The README introduction mentions Fastify `app.inject()` support, `examples/fastify` has its own
  README, and the npm keywords include `fastify`, `fastify-swagger`, `nestjs` and `supertest`. No code
  changes.

## [0.5.0] - 2026-12-08

### Added

- Fastify `app.inject()` responses can be passed to `toSatisfyApiSpec()` as is, like supertest
  responses. Text bodies are checked as text and binary bodies are skipped, as with supertest.
- [examples/fastify](examples/fastify): a Fastify app checked against the document `@fastify/swagger`
  builds from its route schemas.

## [0.4.1] - 2026-12-08

### Added

- A [migration guide from jest-openapi](docs/migrating-from-jest-openapi.md): the steps for Jest, moving to
  Vitest at the same time, and what can change after switching. The README, `llms.txt` and the agent
  skill link to it, and the skill describes the migration for coding agents.

## [0.4.0] - 2026-12-07

### Added

- `validateMswResponses(server)` in `openapi-matchers/vitest` and `openapi-matchers/jest` checks every
  response an MSW 2 or 3 handler returns against the spec, and fails the test that got one the spec
  does not allow. Paths the spec does not document are skipped unless `unknownPaths: 'fail'`. Mocked
  responses are not counted in coverage. A handler that throws, and a body that does not finish within
  2 seconds, are reported as such rather than as a mismatch.

## [0.3.0] - 2026-12-07

### Added

- Response headers are checked ([jest-openapi #205](https://github.com/openapi-library/OpenAPIValidators/issues/205)).
  A header the response documents with `required: true` must be present, and a documented header's
  value must match its schema. The value is read as the schema's type first (`style: simple`:
  numbers, `true`/`false`, comma-separated arrays, `k=v` or `k,v` objects). Header names are compared
  without regard to case, `$ref`s to `components.headers` and other files are followed, and headers
  the spec does not document never fail, also with `strict`. A `Content-Type` entry and headers
  described with `content` are not checked.
- A failure message lists header errors (`header x-rate-limit  must be integer, …`) before body
  errors, each with the schema or header definition that rejected it.
- The `checkHeaders` option, in `setupOpenApi()`, `toSatisfyApiSpec()` and `validateResponse()`.
- `ValidationErrorKind` has `'header'`, and `ValidationError` has `header`, the header's name as the
  spec writes it.

### Changed

- Because headers are checked by default, a test whose response lacks a required header, or sends
  one whose value does not match its schema, now fails. To keep the previous behavior, set
  `setupOpenApi({ spec, checkHeaders: false })`, or `toSatisfyApiSpec({ checkHeaders: false })` for
  one check.

## [0.2.1] - 2026-12-07

### Changed

- A YAML spec is parsed once and kept in `node_modules/.cache/openapi-matchers`, so the test files
  after the first read it back instead of parsing it again. With OpenAI's 4.5 MB spec, loading it in
  each test file went from about 830 ms to 130 ms, and a run of 12 test files from 2.8 s to 0.8 s.
  An edited spec is parsed again.

## [0.2.0] - 2026-12-07

### Changed

- Failure messages name the spec file by its path from the working directory (`api/openapi.yaml`)
  instead of its file name only, so two specs with the same file name can be told apart. The same name
  is used in the coverage report and in `ValidationError.specPointer`.

### Added

- Each body error in a failure message is followed by the schema that rejected the value, such as
  `at openapi.yaml#/components/schemas/Pet/properties/id`, also when it was reached through a `$ref`
  or is in another file. `validateResponse()` returns it as `ValidationError.schemaPointer`.
- Each response in the JSON coverage report has `specPointer`, and `operationId` and `summary` when
  the spec has them, so an untested response says where it is documented and which handler serves it.
- An agent skill (`skills/openapi-matchers/SKILL.md`) and `llms.txt`, both in the package.

## [0.1.0] - 2026-12-07

First release.

### Added

- `toSatisfyApiSpec()` and `toSatisfySchemaInApiSpec()` matchers for Vitest (5 or later) and Jest (29 or later),
  with the same names and arguments as jest-openapi.
- OpenAPI 3.0 and 3.1 documents in YAML or JSON, including `$ref`s to other local files and to a schema's `$id`.
- Responses from supertest, axios, `fetch` (`fromFetch`) and Playwright `APIResponse` (`fromPlaywright`).
- `strict` mode: fail on response properties that the schema does not document.
- Coverage report of documented responses that no test checked, with `failOnUncovered`, a JSON report,
  per-run reports in Vitest watch mode (`openapi-matchers/vitest/reporter`) and in Jest watch mode.
- `ignorePaths` to skip paths in checks and in the coverage report.
- `validateResponse()` for use without a test runner.
- Fixes for 13 open jest-openapi issues, each with a regression test (see the README).

[0.5.3]: https://github.com/josunghoon53/openapi-matchers/compare/v0.5.2...v0.5.3
[0.5.2]: https://github.com/josunghoon53/openapi-matchers/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/josunghoon53/openapi-matchers/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/josunghoon53/openapi-matchers/compare/v0.4.1...v0.5.0
[0.4.1]: https://github.com/josunghoon53/openapi-matchers/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/josunghoon53/openapi-matchers/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/josunghoon53/openapi-matchers/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/josunghoon53/openapi-matchers/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/josunghoon53/openapi-matchers/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/josunghoon53/openapi-matchers/releases/tag/v0.1.0
