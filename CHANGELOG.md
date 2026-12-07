# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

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

[0.2.1]: https://github.com/josunghoon53/openapi-matchers/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/josunghoon53/openapi-matchers/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/josunghoon53/openapi-matchers/releases/tag/v0.1.0
