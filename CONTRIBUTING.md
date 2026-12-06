# Contributing

Thanks for helping. Bug reports, questions and pull requests are all welcome.

## Reporting a bug

Open an issue with the smallest spec and response that show the problem, the matcher call,
the output you got and the output you expected. A failing test is even better.

## Working on the code

Requires Node.js 22.12 or later.

```sh
npm ci
npm run typecheck
npm test                 # unit tests
npm run lint:package     # publint and Are the Types Wrong? on the built package
npm run test:package     # packs the package and runs it in Vitest and Jest projects (e2e/)
npm run test:examples    # the Express and NestJS examples in examples/
npm run test:specs       # large public specs (downloads about 43 MB once, cached in .cache/)
```

- Add a test that fails without your change.
- Keep pull requests to one change. Describe what was wrong and how you checked the fix.
- The library has three runtime dependencies (`ajv`, `ajv-formats`, `yaml`). Please discuss a new one in an issue first.

## Design

The design and the implementation plans are in [`docs/`](docs). They are written in Korean;
feel free to ask about anything in an issue.
