# Fastify inject() 응답 지원 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `expect(await app.inject(...)).toSatisfyApiSpec()`가 그대로 동작하게 하고, `@fastify/swagger` 문서로 검사하는 `examples/fastify`를 추가한다.

**Architecture:** `src/response/normalize-response.ts`의 `normalizeResponse()`가 light-my-request 응답 모양(`statusCode`, `rawPayload`, `raw.req.method/url`)을 알아보고 `NormalizedResponse`로 바꾼다. 본문 종류 판별은 `src/media-type.ts`에 `isTextMediaType()`을 더해 처리한다. 새 공개 API는 없다.

**Tech Stack:** TypeScript, Vitest 5, fastify 5.12 (devDependency), `@fastify/swagger` 9.9 (예제만)

설계: [docs/specs/2026-12-08-fastify-inject-design.md](../specs/2026-12-08-fastify-inject-design.md)

---

## 파일 구조

| 파일 | 변경 | 책임 |
|---|---|---|
| `src/media-type.ts` | 수정 | `isTextMediaType()` 추가: 본문이 텍스트인 content-type인지 |
| `src/response/normalize-response.ts` | 수정 | `isInject()`, `fromInject()` 추가, 판별 순서와 오류 문구 |
| `test/media-type.test.ts` | 생성 | `isTextMediaType()` 단위 테스트 |
| `test/response/normalize-response.test.ts` | 수정 | inject 모양 객체로 단위 테스트 |
| `test/response/fastify-inject.test.ts` | 생성 | 실제 Fastify 앱으로 통합 테스트 |
| `package.json` | 수정 | devDependency `fastify` |
| `examples/fastify/*` | 생성 | 예제 프로젝트 |
| `e2e/run.mjs` | 수정 | `exampleCommands`에 fastify |
| `README.md`, `llms.txt`, `skills/openapi-matchers/SKILL.md`, `CHANGELOG.md` | 수정 | 문서 |

커밋 메시지는 한국어로 쓴다(저장소 관례).

---

### Task 1: isTextMediaType()

**Files:**
- Modify: `src/media-type.ts`
- Create: `test/media-type.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/media-type.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { isTextMediaType } from '../src/media-type.js';

describe('isTextMediaType', () => {
  it.each([
    'text/plain',
    'text/html; charset=utf-8',
    'application/xml',
    'application/atom+xml',
    'application/x-www-form-urlencoded',
    undefined,
  ])('treats %s as text', (contentType) => {
    expect(isTextMediaType(contentType)).toBe(true);
  });

  it.each(['image/png', 'application/pdf', 'application/octet-stream', 'application/json'])('treats %s as not text', (contentType) => {
    expect(isTextMediaType(contentType)).toBe(false);
  });
});
```

`application/json`이 false인 이유: JSON은 호출하는 쪽이 `isJsonMediaType()`으로 먼저 처리한다. 이 함수는 "JSON이 아닌 텍스트"만 판별한다.

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/media-type.test.ts`
Expected: FAIL, `isTextMediaType` is not a function (또는 export 없음)

- [ ] **Step 3: 구현**

`src/media-type.ts` 끝에 추가:

```ts
/**
 * Whether a body of this content type is text that is not JSON: text/*, XML and form data.
 * A response without a content type counts as text too.
 */
export function isTextMediaType(contentType: string | undefined): boolean {
  const mediaType = mediaTypeOf(contentType);
  if (mediaType === undefined) return true;

  return (
    mediaType.startsWith('text/') ||
    /^[\w.+-]+\/(?:[\w.-]+\+)?xml$/.test(mediaType) ||
    mediaType === 'application/x-www-form-urlencoded'
  );
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run test/media-type.test.ts`
Expected: PASS (10 tests)

- [ ] **Step 5: 커밋**

```bash
git add src/media-type.ts test/media-type.test.ts
git commit -m "텍스트 content-type 판별 함수 isTextMediaType 추가"
```

---

### Task 2: inject 응답 인식과 변환

**Files:**
- Modify: `src/response/normalize-response.ts`
- Modify: `test/response/normalize-response.test.ts` (마지막 `describe('normalizeResponse with other values'` 앞에 새 describe 추가)

- [ ] **Step 1: 실패하는 테스트 작성**

`test/response/normalize-response.test.ts`의 `describe('normalizeResponse with other values', ...)` 바로 앞에 추가:

```ts
/** The parts of a Fastify inject() (light-my-request) response that openapi-matchers reads. */
function injectResponse(options: { method?: string; url?: string; statusCode?: number; contentType?: string; payload?: Buffer }) {
  const payload = options.payload ?? Buffer.alloc(0);
  return {
    raw: { req: { method: options.method ?? 'GET', url: options.url ?? '/pets/1' }, res: {} },
    headers: options.contentType === undefined ? {} : { 'content-type': options.contentType },
    statusCode: options.statusCode ?? 200,
    statusMessage: 'OK',
    rawPayload: payload,
    payload: payload.toString(),
    body: payload.toString(),
    json: () => JSON.parse(payload.toString()),
  };
}

describe('normalizeResponse with a Fastify inject() response', () => {
  it('reads method, path with query, status, headers and the parsed JSON body', () => {
    const response = normalizeResponse(
      injectResponse({ method: 'POST', url: '/pets?x=1', statusCode: 201, contentType: 'application/json; charset=utf-8', payload: Buffer.from('{"id":1}') }),
    );

    expect(response).toEqual({
      method: 'POST',
      url: '/pets?x=1',
      status: 201,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: { id: 1 },
    });
  });

  it('upper-cases the method', () => {
    expect(normalizeResponse(injectResponse({ method: 'get' })).method).toBe('GET');
  });

  it('gives the text of a text body', () => {
    const response = injectResponse({ contentType: 'text/plain; charset=utf-8', payload: Buffer.from('hello') });
    expect(normalizeResponse(response).body).toBe('hello');
  });

  it('gives a Buffer for a binary body', () => {
    const response = injectResponse({ contentType: 'image/png', payload: Buffer.from([1, 2, 3]) });
    const body = normalizeResponse(response).body;

    expect(body).toBeInstanceOf(Uint8Array);
    expect([...(body as Uint8Array)]).toEqual([1, 2, 3]);
  });

  it('gives undefined for an empty body', () => {
    expect(normalizeResponse(injectResponse({ statusCode: 204 })).body).toBeUndefined();
  });

  it('keeps a JSON content type body that is not JSON as text', () => {
    const response = injectResponse({ contentType: 'application/json', payload: Buffer.from('not json') });
    expect(normalizeResponse(response).body).toBe('not json');
  });
});
```

`rejects anything else` 테스트 아래(같은 `describe('normalizeResponse with other values'` 안)에 추가:

```ts
  it('names Fastify inject() responses in the error for an unsupported object', () => {
    expect(() => normalizeResponse({ foo: 1 })).toThrow('Pass a supertest, axios or Fastify inject() response');
  });
```

- [ ] **Step 2: 실패 확인**

Run: `npx vitest run test/response/normalize-response.test.ts`
Expected: FAIL. 새 describe의 6개는 `UnsupportedResponseError`, 오류 문구 테스트는 문구 불일치로 실패한다. 기존 테스트는 통과한다.

- [ ] **Step 3: 구현**

`src/response/normalize-response.ts`:

1. import 변경:

```ts
import { isJsonMediaType, isTextMediaType } from '../media-type.js';
```

2. `normalizeResponse()`를 다음으로 바꾼다(주석 포함):

```ts
/**
 * Turns a supertest, axios or Fastify inject() response, or an already normalized response, into a
 * NormalizedResponse. fetch and Playwright responses have to be read first with fromFetch() or fromPlaywright().
 */
export function normalizeResponse(response: unknown): NormalizedResponse {
  if (isSupertest(response)) return fromSupertest(response);
  if (isAxios(response)) return fromAxios(response);
  if (isInject(response)) return fromInject(response);
  if (isNormalized(response)) return fromNormalized(response);

  if (typeof Response !== 'undefined' && response instanceof Response) {
    throw new UnsupportedResponseError(
      'A fetch Response has to be read first: expect(await fromFetch(response)).toSatisfyApiSpec()',
    );
  }

  if (isObject(response) && typeof response.status === 'function' && typeof response.text === 'function') {
    throw new UnsupportedResponseError(
      "A Playwright response has to be read first: expect(await fromPlaywright(response, { method: 'GET' })).toSatisfyApiSpec()",
    );
  }

  throw new UnsupportedResponseError(
    'Unsupported response object. Pass a supertest, axios or Fastify inject() response, the result of fromFetch() or fromPlaywright(), ' +
      'or an object with { method, url, status, headers, body }.',
  );
}
```

3. axios 관련 함수들(`axiosUrl`) 뒤, `fromNormalized` 앞에 추가:

```ts
/** A Fastify inject() response (light-my-request). The request's method and URL are on raw.req. */
interface InjectResponse {
  statusCode: number;
  headers: unknown;
  /** The payload decoded as UTF-8. A binary payload does not survive this, so rawPayload is used for it. */
  body: string;
  rawPayload: Uint8Array;
  raw: { req: { method: string; url: string } };
}

function isInject(value: unknown): value is InjectResponse {
  return (
    isObject(value) &&
    typeof value.statusCode === 'number' &&
    value.rawPayload instanceof Uint8Array &&
    typeof value.body === 'string' &&
    isObject(value.raw) &&
    isObject(value.raw.req) &&
    typeof value.raw.req.method === 'string' &&
    typeof value.raw.req.url === 'string'
  );
}

function fromInject(response: InjectResponse): NormalizedResponse {
  const headers = lowerCaseHeaders(response.headers);
  const contentType = headers['content-type'];
  let body: unknown;

  if (response.rawPayload.length === 0) {
    body = undefined;
  } else if (isJsonMediaType(contentType)) {
    body = parseTextBody(response.body, contentType);
  } else if (isTextMediaType(contentType)) {
    body = response.body;
  } else {
    // Binary bodies stay bytes, as supertest gives them, so they are not compared as text.
    body = response.rawPayload;
  }

  return { method: response.raw.req.method.toUpperCase(), url: response.raw.req.url, status: response.statusCode, headers, body };
}
```

- [ ] **Step 4: 통과 확인**

Run: `npx vitest run test/response/normalize-response.test.ts test/vitest/matchers.test.ts`
Expected: PASS. `matchers.test.ts:120`의 `'Unsupported response object'` 검사도 문구 앞부분이 같아서 통과한다.

- [ ] **Step 5: 타입 검사**

Run: `npm run typecheck`
Expected: 오류 없음

- [ ] **Step 6: 커밋**

```bash
git add src/response/normalize-response.ts test/response/normalize-response.test.ts
git commit -m "Fastify inject() 응답을 그대로 검사할 수 있게 자동 인식"
```

---

### Task 3: 실제 Fastify 앱으로 통합 테스트

**Files:**
- Modify: `package.json` (devDependencies)
- Create: `test/response/fastify-inject.test.ts`

- [ ] **Step 1: fastify 설치**

Run: `npm install --save-dev fastify@^5.12.8`
Expected: `package.json` devDependencies에 `"fastify": "^5.12.8"` 추가, lockfile 갱신

- [ ] **Step 2: 테스트 작성**

`test/response/fastify-inject.test.ts`:

```ts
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
```

- [ ] **Step 3: 실행**

Run: `npx vitest run test/response/fastify-inject.test.ts`
Expected: PASS (4 tests). `$.name` 위치 문자열이 다르면, 실제 `result.errors`를 출력해 확인하고 기존 다른 테스트가 쓰는 형식(`instancePath`)에 맞춘다.

- [ ] **Step 4: Task 2 구현 없이 실패하는지 확인**

Task 2 이전 버전(HEAD~1, Task 1 커밋)의 파일로 잠깐 바꿔 돌리고 되돌린다. `git stash`는 쓰지 않는다.

Run: `git show HEAD~1:src/response/normalize-response.ts > src/response/normalize-response.ts && npx vitest run test/response/fastify-inject.test.ts; git checkout -- src/response/normalize-response.ts`
Expected: 바꾼 상태에서는 4개 모두 `UnsupportedResponseError`로 FAIL. `git checkout` 뒤 `git diff src/response/normalize-response.ts`가 비어 있어야 한다.

- [ ] **Step 5: 전체 테스트**

Run: `npm test`
Expected: 전부 PASS

- [ ] **Step 6: 커밋**

```bash
git add package.json package-lock.json test/response/fastify-inject.test.ts
git commit -m "테스트: 실제 Fastify 앱의 inject() 응답 검사"
```

---

### Task 4: examples/fastify

**Files:**
- Create: `examples/fastify/package.json`
- Create: `examples/fastify/tsconfig.json`
- Create: `examples/fastify/vitest.config.ts`
- Create: `examples/fastify/src/app.ts`
- Create: `examples/fastify/test/openapi.setup.ts`
- Create: `examples/fastify/test/pets.test.ts`
- Modify: `e2e/run.mjs` (`exampleCommands`)

- [ ] **Step 1: 프로젝트 파일**

`examples/fastify/package.json`:

```json
{
  "name": "openapi-matchers-example-fastify",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc -p ."
  },
  "dependencies": {
    "@fastify/swagger": "^9.9.5",
    "fastify": "^5.12.8"
  },
  "devDependencies": {
    "@types/node": "^22.20.7",
    "openapi-matchers": "*",
    "typescript": "^5.9.3",
    "vitest": "^5.1.2"
  }
}
```

`examples/fastify/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": false,
    "types": ["node"]
  },
  "include": ["src", "test", "vitest.config.ts"]
}
```

`examples/fastify/vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./test/openapi.setup.ts'],
  },
});
```

- [ ] **Step 2: 앱**

`examples/fastify/src/app.ts`:

```ts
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
```

- [ ] **Step 3: 설정 파일**

`examples/fastify/test/openapi.setup.ts`:

```ts
import { setupOpenApi } from 'openapi-matchers/vitest';

import { buildApp } from '../src/app.js';

// The spec is the document @fastify/swagger builds from the route schemas, so it never goes stale.
const app = await buildApp();
setupOpenApi({ spec: app.swagger() });
await app.close();
```

- [ ] **Step 4: 테스트**

`examples/fastify/test/pets.test.ts`:

```ts
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
});

afterAll(() => app.close());

it('GET /pets/1 satisfies the spec', async () => {
  // An inject() response is passed as is, like a supertest response.
  const response = await app.inject({ method: 'GET', url: '/pets/1' });

  expect(response.statusCode).toBe(200);
  expect(response).toSatisfyApiSpec();
});

it('a 404 is checked against the documented error', async () => {
  const response = await app.inject({ method: 'GET', url: '/pets/99' });

  expect(response.statusCode).toBe(404);
  expect(response).toSatisfyApiSpec();
});

it('POST /pets satisfies the spec', async () => {
  const response = await app.inject({ method: 'POST', url: '/pets', payload: { name: 'Tom' } });

  expect(response.statusCode).toBe(201);
  expect(response).toSatisfyApiSpec();
});

it('the chained form works too', async () => {
  expect(await app.inject().get('/pets/1')).toSatisfyApiSpec();
});

it('catches the 409 for a taken name, which the route schema does not document', async () => {
  const response = await app.inject({ method: 'POST', url: '/pets', payload: { name: 'Rex' } });

  expect(response.statusCode).toBe(409);
  expect(response).not.toSatisfyApiSpec();
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('409 is not documented for POST /pets');
});

it('catches the 400 Fastify sends for an invalid body: add it to the route schema to document it', async () => {
  const response = await app.inject({ method: 'POST', url: '/pets', payload: {} });

  expect(response.statusCode).toBe(400);
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('400 is not documented for POST /pets');
});
```

- [ ] **Step 5: e2e에 등록**

`e2e/run.mjs`의 `exampleCommands`:

```js
const exampleCommands = {
  express: [['vitest', 'run'], ['jest'], ['tsc', '-p', '.']],
  fastify: [['vitest', 'run'], ['tsc', '-p', '.']],
  nest: [['vitest', 'run'], ['tsc', '-p', '.']],
};
```

- [ ] **Step 6: 예제 실행**

Run: `npm run test:examples`
Expected: `fastify: vitest run`, `fastify: tsc -p .` 둘 다 통과, express와 nest도 그대로 통과.

`setupOpenApi({ spec: app.swagger() })`에서 타입 오류가 나면(`app.swagger()`의 반환 타입이 `object`에 맞지 않는 경우) 오류 전문을 확인한다. `spec: string | object`이므로 맞아야 하며, 맞지 않으면 원인을 계획 작성자에게 보고한다. 캐스팅으로 덮지 않는다.

- [ ] **Step 7: 커밋**

```bash
git add examples/fastify e2e/run.mjs
git commit -m "예제: Fastify 앱을 @fastify/swagger 문서와 inject() 응답으로 검사"
```

---

### Task 5: 문서

**Files:**
- Modify: `README.md`
- Modify: `llms.txt`
- Modify: `skills/openapi-matchers/SKILL.md`
- Modify: `CHANGELOG.md`

- [ ] **Step 1: README "Responses you can check"**

`- supertest responses` 다음 줄에 추가:

```md
- Fastify `app.inject()` responses, passed as is: `expect(await app.inject({ url: '/pets/1' })).toSatisfyApiSpec()`.
  The chained form `app.inject().get('/pets/1')` works too.
```

- [ ] **Step 2: README "Examples"**

`examples/express` 항목과 `examples/nest` 항목 사이에 추가:

```md
- [examples/fastify](examples/fastify): a Fastify app checked with `app.inject()`. The spec is the
  document `@fastify/swagger` builds from the route schemas (`app.swagger()`), passed to
  `setupOpenApi({ spec })` in a Vitest setup file. With Jest, build the app and call `setupOpenApi`
  in a `beforeAll` of the setup file instead, since Jest setup files cannot wait for the app at the top level.
  The tests show two responses Fastify sends that its route schemas do not document: a 409 from a
  handler and the 400 Fastify returns for an invalid body.
```

- [ ] **Step 3: llms.txt**

`Accepted responses:` 줄을 다음으로 바꾼다:

```md
- Accepted responses: supertest, axios, Fastify `app.inject()` (as is), `fromFetch(await fetch(url))`, `fromPlaywright(apiResponse, { method })`, or any `{ method, url, status, headers, body }` object.
```

`examples/nest` 줄 앞에 추가:

```md
- [examples/fastify](https://github.com/josunghoon53/openapi-matchers/tree/master/examples/fastify): Fastify app checked with `app.inject()` against the document `@fastify/swagger` builds
```

- [ ] **Step 4: SKILL.md**

27행 `With NestJS, pass ...` 다음 줄에 추가:

```md
   With Fastify and `@fastify/swagger`, build the app, `await app.ready()`, and pass `app.swagger()`: `setupOpenApi({ spec: app.swagger() })`.
```

32행 주석을 바꾼다:

```ts
const response = await request(app).get('/pets/1'); // supertest, axios or Fastify app.inject(): pass as is
```

- [ ] **Step 5: CHANGELOG**

`## [0.4.1] - 2026-12-08` 위에 추가:

```md
## [Unreleased]

### Added

- Fastify `app.inject()` responses can be passed to `toSatisfyApiSpec()` as is, like supertest
  responses. Text bodies are checked as text and binary bodies are skipped, as with supertest.
- [examples/fastify](examples/fastify): a Fastify app checked against the document `@fastify/swagger`
  builds from its route schemas.
```

- [ ] **Step 6: 확인과 커밋**

Run: `npm test && npm run typecheck`
Expected: PASS

```bash
git add README.md llms.txt skills/openapi-matchers/SKILL.md CHANGELOG.md
git commit -m "문서: Fastify inject() 지원과 examples/fastify"
```

---

## 마무리 확인

- [ ] `npm test`, `npm run typecheck`, `npm run lint:package`, `npm run test:examples` 모두 통과
- [ ] 배포(버전 0.5.0, npm publish)는 이 계획에 포함하지 않는다. 사용자가 따로 결정한다.
