# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [0.1.0] - Unreleased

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

[0.1.0]: https://github.com/josunghoon53/openapi-matchers/releases/tag/v0.1.0
