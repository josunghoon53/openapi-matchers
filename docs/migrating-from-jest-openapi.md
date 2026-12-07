# Migrating from jest-openapi

[jest-openapi](https://github.com/openapi-library/OpenAPIValidators) has had no release since January
2022. openapi-matchers keeps its matcher names and arguments, `toSatisfyApiSpec()` and
`toSatisfySchemaInApiSpec(name)`, so most test suites switch by changing one import.

## Jest

1. Replace the package:

   ```sh
   npm uninstall jest-openapi
   npm install --save-dev openapi-matchers
   ```

2. Change the import. The default export takes the same argument as before:

   ```diff
   -import jestOpenAPI from 'jest-openapi';
   +import jestOpenAPI from 'openapi-matchers/jest';

    jestOpenAPI(path.resolve(__dirname, 'openapi.yaml'));
   ```

   With CommonJS, `require('openapi-matchers/jest').default` replaces `require('jest-openapi').default`.

   To change every file at once, replace `'jest-openapi'` with `'openapi-matchers/jest'` in your editor,
   or run:

   ```sh
   # macOS
   grep -rl "'jest-openapi'" test | xargs sed -i '' "s#'jest-openapi'#'openapi-matchers/jest'#g"
   # Linux
   grep -rl "'jest-openapi'" test | xargs sed -i "s#'jest-openapi'#'openapi-matchers/jest'#g"
   ```

   (Use `"jest-openapi"` in the pattern if your imports use double quotes.)

3. Run your tests.

With TypeScript, the matcher types come with the import; see [Jest](../README.md#jest) for a setup
file that tsconfig does not include.

Instead of calling `jestOpenAPI()` in each test file, you can load the spec once in a setup file. The
path may then be relative to the working directory:

```js
// test/openapi.setup.js, listed in setupFilesAfterEnv
const { setupOpenApi } = require('openapi-matchers/jest');

setupOpenApi({ spec: './openapi.yaml' });
```

## Moving to Vitest at the same time

The matchers are the same, so the tests themselves do not change. Load the spec in a setup file and
remove the `jestOpenAPI()` calls from the test files:

```js
// test/openapi.setup.js
import { setupOpenApi } from 'openapi-matchers/vitest';

setupOpenApi({ spec: './openapi.yaml' });
```

```js
// vitest.config.js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true, // only if your tests use test() and expect() without importing them
    setupFiles: ['./test/openapi.setup.js'],
  },
});
```

## What can change after switching

- **Response headers are checked.** A documented `required` header that is missing, or a header value
  that does not match its schema, fails where jest-openapi passed. To keep the jest-openapi behavior,
  use `setupOpenApi({ spec, checkHeaders: false })`. See [Response headers](../README.md#response-headers).
- **Some responses are judged differently**, because [jest-openapi bugs are fixed](../README.md#jest-openapi-issues-this-fixes):
  for example `nullable` in OpenAPI 3.0, `4XX` and `default` responses, and `$ref`s to other files.
  A test that now fails has usually found a real mismatch that jest-openapi missed.
- **Failure messages are worded differently.** Each error names the field and the schema that rejected
  it. Snapshots of jest-openapi messages need to be updated.
- **Not supported:** OpenAPI 2 (Swagger) documents, and responses from `request` and `request-promise`.

The full list of differences is in [Coming from jest-openapi](../README.md#coming-from-jest-openapi).
The jest-openapi test suite runs against this package (`test/compat`), so a case that passed or failed
in jest-openapi does the same here, apart from the differences above.

## What you get

- Vitest as well as Jest, and Playwright's API responses.
- OpenAPI 3.1, and `$ref`s to other files.
- [Coverage](../README.md#coverage): the documented responses that no test checked.
- [MSW mocks](../README.md#msw-mocks) checked against the spec.
