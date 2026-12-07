# MSW 목 응답 검증 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `validateMswResponses(server)`를 추가한다. 테스트에서 MSW 핸들러가 돌려준 응답을 스펙과 대조하고, 스펙과 어긋난 응답을 받은 테스트를 `afterEach`에서 실패시킨다(0.4.0).

**Architecture:** 검사 로직은 러너를 모르는 `src/runtime/msw.ts`의 `watchMswResponses(server, options, hooks)` 하나에 둔다. MSW의 `request:start`·`response:mocked` 이벤트로 응답을 모으고, `hooks.afterEach`에서 판정한다. Vitest·Jest 진입점은 각 러너의 `afterEach`·`afterAll`·현재 테스트 이름만 넘긴다. 무시 경로 판정과 검사는 matcher와 같은 `checkResponse()`를 함께 쓴다.

**Tech Stack:** 기존과 같다(TypeScript, Vitest 5, Jest 29/30, tsdown). devDependencies에 `msw@3`과 `msw2`(`npm:msw@2` 별칭)를 더한다. 라이브러리의 런타임 의존성은 늘지 않는다(msw는 사용자가 설치한다).

**설계 문서:** `docs/specs/2026-12-07-msw-mock-validation-design.md`

**검증 상태:** 이 계획의 코드는 master(`fd9fd5f`, 0.3.0)를 복사한 저장소에서 Task 순서대로 직접 적용하고 실행해 만들었다(2026-12-07, Node 22.23.2, msw 3.0.9·2.15.0, Vitest 5.1.2).
- 최종 상태: 테스트 파일 37개, 테스트 486개 통과(기준선 32개·467개). `tsc -p .` 통과.
- `npm run test:package` 16개 검사 통과(Jest 30). `JEST_VERSION=29`에서도 실패 없음. `npm run lint:package`: publint 문제 없음, attw 모두 🟢.
- MSW 테스트(19개)를 5회 반복해 모두 통과했다. 실행 뒤 임시 폴더에 남은 `om-msw-*` 디렉터리는 없었다.
- 구현을 일부러 망가뜨려 테스트가 잡는지 확인했다: 리스너 해제, `requested in`, `unknownPaths` 건너뛰기, 스트림 처리, 대기 중인 검사 기다리기를 하나씩 빼면 각각 해당 테스트가 실패했다.
- 확인하지 못한 것: Task마다 "테스트를 먼저 쓰고 실패 확인"을 따로 돌리지는 않았다(새 파일을 import하므로 모듈이 없다는 오류로 실패한다). `response.clone()`을 빼도 테스트가 통과했다. MSW가 이벤트에 앱과 다른 Response 객체를 넘기는 것으로 보이며, MSW 문서가 clone을 권하므로 유지한다. 브라우저(`setupWorker`), Windows, GitHub Actions는 돌리지 않았다.

**드라이런에서 알게 된 것** (설계 문서에 반영할 것):
1. msw 3에서 `listen()`의 옵션 이름은 `onUnhandledFrame`이다(`onUnhandledRequest` 아님). 또 `listen()`하지 않은 서버를 `close()`하면 `already disabled` 오류를 던진다.
2. msw 3은 ESM 전용이다. msw 2.12 이상도 ESM 전용 의존성(`until-async`, `rettime`)을 불러서, CommonJS Jest에서는 Node 22와 Node 24.19 모두 `Must use import to load ES Module`로 실패했다. msw 2.10은 추가 설정 없이 동작했다. MSW는 Jest를 공식 지원하지 않는다고 문서에 적고 있다. 그래서 Jest e2e는 `msw@2.10`으로 고정한다.
3. 테스트가 기다리지 않은 요청은, 핸들러가 호출되기 전에 테스트가 끝나면 `afterEach(() => server.resetHandlers())`가 먼저 돌아 기본 핸들러로 처리된다. 늦은 응답 시나리오를 재현하려면 핸들러가 호출된 뒤에 테스트가 끝나야 한다.
4. 실패 메시지 형식은 `formatErrorList()`를 그대로 들여쓴 것이라 설계 문서 예시와 줄 구성이 조금 다르다(아래 Task 2의 기대값이 실제 출력이다).

---

## 파일 구조

| 파일 | 역할 |
|---|---|
| `src/runtime/check-response.ts` (새) | `ignorePaths` 판정 + `validateResponse()`. matcher와 MSW 검사가 함께 쓴다. 커버리지는 기록하지 않는다 |
| `src/runtime/matchers.ts` (수정) | `checkResponse()`를 쓰고, 커버리지 기록만 직접 한다 |
| `src/runtime/failure-message.ts` (수정) | `formatMockViolations()`: MSW 위반 목록 메시지 |
| `src/runtime/msw.ts` (새) | `watchMswResponses()`, `MswEventSource`, `ValidateMswOptions`, `TestHooks`, `OpenApiMockError` |
| `src/vitest/index.ts`, `src/jest/index.ts` (수정) | `validateMswResponses()`: 러너의 훅을 `watchMswResponses()`에 넘긴다 |
| `test/msw/*` (새) | 가짜 러너로 핵심 모듈 검사(msw 3, msw 2), 실제 Vitest 실행 검사 |
| `test/fixtures/msw-project/*` (새) | 실제 Vitest로 돌리는 프로젝트 |
| `test/jest/msw.test.ts` (새) | Jest 진입점 연결 |
| `e2e/vitest/mocks.test.ts`, `e2e/jest/mocks.test.js`, `e2e/jest/msw.test-d.ts` (새), `e2e/run.mjs` (수정) | 묶은 패키지로 확인 |
| `README.md`, `CHANGELOG.md`, `llms.txt`, `skills/openapi-matchers/SKILL.md` | 문서 |

---

### Task 1: 응답 검사를 `checkResponse()`로 분리

동작은 바뀌지 않는 리팩터링이다. 기존 테스트가 그대로 통과해야 한다.

**Files:**
- Create: `src/runtime/check-response.ts`
- Modify: `src/runtime/matchers.ts`

- [ ] **Step 1: 기준선 확인**

Run: `npm test`
Expected: `Test Files  32 passed (32)`, `Tests  467 passed (467)`

- [ ] **Step 2: `src/runtime/check-response.ts` 작성**

```ts
import { matchOperation } from '../match/match-operation.js';
import type { NormalizedResponse, ValidateOptions, ValidationResult } from '../types.js';
import { validateResponse } from '../validate/validate-response.js';
import { isIgnoredRequest, isIgnoredTemplate, isIgnoredTemplateAt } from './ignore-paths.js';
import type { MatcherState } from './state.js';

export type CheckOutcome =
  /** The path template is in ignorePaths. */
  | { kind: 'ignored-template' }
  /** Only this request path is in ignorePaths. */
  | { kind: 'ignored-request'; lookup: ReturnType<typeof matchOperation> }
  | { kind: 'checked'; result: ValidationResult };

/**
 * Validates a response against the spec of the setup, after the ignorePaths of the setup.
 * Options given here win over the setup. Records nothing: coverage is up to the caller.
 */
export function checkResponse(state: MatcherState, response: NormalizedResponse, options: ValidateOptions = {}): CheckOutcome {
  // Decided before validation, so a method or status the spec does not document is skipped too.
  const lookup = matchOperation(state.spec.document, response.method, response.url, state.spec.resolveRef);
  const templateIgnored =
    lookup.kind !== 'path-not-found' &&
    (isIgnoredTemplateAt(state.ignorePaths, lookup.pathTemplate, lookup.base) ||
      isIgnoredTemplate(state.ignorePaths, state.spec.document, lookup.pathTemplate));

  if (templateIgnored) return { kind: 'ignored-template' };
  if (isIgnoredRequest(state.ignorePaths, state.spec.document, response.url)) return { kind: 'ignored-request', lookup };

  const result = validateResponse(state.spec, response, {
    strict: options.strict ?? state.strict,
    checkHeaders: options.checkHeaders ?? state.checkHeaders,
  });
  return { kind: 'checked', result };
}
```

- [ ] **Step 3: `src/runtime/matchers.ts`가 `checkResponse()`를 쓰게 바꾼다**

`matchOperation`, `validateResponse`, `ignore-paths` import를 지우고 `checkResponse`를 import한다. 파일 전체는 다음과 같다.

```ts
import { normalizeResponse } from '../response/normalize-response.js';
import type { ValidateOptions } from '../types.js';
import { selectResponse } from '../validate/select-response.js';
import { validateSchema } from '../validate/validate-schema.js';
import { checkResponse } from './check-response.js';
import { describeResponse, formatErrorList } from './failure-message.js';
import { getState } from './state.js';

export interface MatcherResult {
  pass: boolean;
  message: () => string;
}

/** expect(response).toSatisfyApiSpec(): the response is documented and its headers and body match. */
export function toSatisfyApiSpec(received: unknown, options: ValidateOptions = {}): MatcherResult {
  const state = getState('toSatisfyApiSpec');
  const response = normalizeResponse(received);
  const subject = describeResponse(response);
  const ignored: MatcherResult = {
    pass: true,
    message: () => `expected ${subject} not to satisfy the API spec, but its path is in ignorePaths`,
  };

  const outcome = checkResponse(state, response, options);

  if (outcome.kind === 'ignored-template') return ignored;

  if (outcome.kind === 'ignored-request') {
    // Only this request was skipped, so only its documented response leaves the coverage list.
    const { lookup } = outcome;
    if (lookup.kind === 'matched') {
      const selection = selectResponse(lookup.operation, response.status, state.spec.resolveRef);
      if (selection.kind === 'found') {
        state.recorder?.ignore({ path: lookup.pathTemplate, method: lookup.method, status: selection.statusKey });
      }
    }
    return ignored;
  }

  const { result } = outcome;
  const { match } = result;

  if (match?.statusKey) {
    state.recorder?.record({ path: match.pathTemplate, method: match.method, status: match.statusKey });
  }

  return result.ok
    ? { pass: true, message: () => `expected ${subject} not to satisfy the API spec, but it does` }
    : { pass: false, message: () => formatErrorList(`expected ${subject} to satisfy the API spec`, result.errors) };
}

/** expect(value).toSatisfySchemaInApiSpec('User'): the value matches a schema in components.schemas. */
export function toSatisfySchemaInApiSpec(received: unknown, schemaName: unknown, options: ValidateOptions = {}): MatcherResult {
  const state = getState('toSatisfySchemaInApiSpec');

  if (typeof schemaName !== 'string') {
    throw new TypeError("toSatisfySchemaInApiSpec needs a schema name, for example toSatisfySchemaInApiSpec('User')");
  }

  const result = validateSchema(state.spec, received, schemaName, { strict: options.strict ?? state.strict });

  return result.ok
    ? { pass: true, message: () => `expected value not to satisfy the ${schemaName} schema, but it does` }
    : { pass: false, message: () => formatErrorList(`expected value to satisfy the ${schemaName} schema in the API spec`, result.errors) };
}
```

- [ ] **Step 4: 테스트와 타입 검사**

Run: `npx tsc -p . && npm test`
Expected: 타입 오류 없음, `Tests  467 passed (467)`

- [ ] **Step 5: 커밋**

```bash
git add src/runtime/check-response.ts src/runtime/matchers.ts
git commit -m "응답 검사를 checkResponse로 분리"
```

---

### Task 2: MSW 목 응답 검사 핵심 모듈

**Files:**
- Modify: `package.json` (devDependencies)
- Modify: `src/runtime/failure-message.ts`
- Create: `src/runtime/msw.ts`
- Create: `test/msw/spec.ts`, `test/msw/runner.ts`, `test/msw/watch.test.ts`, `test/msw/no-setup.test.ts`

- [ ] **Step 1: msw 3과 msw 2 별칭 설치**

Run: `npm i -D msw@3.0.9 msw2@npm:msw@2.15.0`
Expected: `package.json` devDependencies에 `"msw": "^3.0.9"`, `"msw2": "npm:msw@^2.15.0"`

- [ ] **Step 2: 테스트용 스펙과 가짜 러너 작성**

`test/msw/spec.ts`:

```ts
/** A spec for the MSW tests: one JSON operation with a required header, and one event stream. */
export const mswSpec = {
  openapi: '3.1.0',
  info: { title: 'msw', version: '1' },
  servers: [{ url: 'https://api.example.com' }],
  paths: {
    '/pets/{id}': {
      get: {
        responses: {
          '200': {
            description: 'One pet',
            headers: { 'X-Request-Id': { required: true, schema: { type: 'string' } } },
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['id', 'name'],
                  properties: {
                    id: { type: 'integer' },
                    name: { type: 'string' },
                    status: { enum: ['available', 'sold'] },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/events': {
      get: { responses: { '200': { description: 'Events', content: { 'text/event-stream': { schema: { type: 'string' } } } } } },
    },
  },
};

export const requestId = { 'X-Request-Id': 'r1' };
```

`test/msw/runner.ts`:

```ts
import type { TestHooks } from '../../src/runtime/msw.js';

/** Stands in for Vitest or Jest: keeps the hooks so that a test can run them and pick the running test. */
export function fakeRunner(firstTest = 'first test') {
  let afterEach: (() => Promise<void>) | undefined;
  let afterAll: (() => Promise<void>) | undefined;
  let current: string | undefined = firstTest;
  const hooks: TestHooks = {
    afterEach: (fn) => (afterEach = fn),
    afterAll: (fn) => (afterAll = fn),
    currentTest: () => current,
  };

  return {
    hooks,
    afterEach: () => afterEach!(),
    afterAll: () => afterAll!(),
    startTest: (name: string | undefined) => (current = name),
  };
}
```

- [ ] **Step 3: 실패하는 테스트 작성**

`test/msw/watch.test.ts`. 실제 msw 3 `setupServer()`에 가짜 러너를 붙여 `afterEach`·`afterAll`을 직접 부른다. 주의할 점:
- msw 3의 옵션은 `onUnhandledFrame`이다.
- `listen()`한 서버만 `close()`한다(msw 3은 두 번 닫으면 오류).
- 늦은 응답 테스트는 핸들러가 호출된 뒤(`await handled`)에 다음 테스트로 넘어간다. MSW는 핸들러를 부르기 전에 `request:start`를 낸다.

```ts
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { http, HttpResponse, passthrough, type JsonBodyType } from 'msw';
import { setupServer } from 'msw/node';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { COVERAGE_DIR_ENV } from '../../src/coverage/recorder.js';
import { OpenApiMockError, watchMswResponses, type ValidateMswOptions } from '../../src/runtime/msw.js';
import { getState } from '../../src/runtime/state.js';
import type { OpenApiOptions } from '../../src/runtime/state.js';
import { setupOpenApi } from '../../src/vitest/index.js';
import { fakeRunner } from './runner.js';
import { mswSpec, requestId } from './spec.js';

const pet = (body: JsonBodyType, init: ResponseInit = { headers: requestId }) =>
  http.get('https://api.example.com/pets/:id', () => HttpResponse.json(body, init));

const servers: Array<{ close(): void }> = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
  vi.unstubAllEnvs();
});

/** Starts MSW with the handlers and watches it with a fake runner. */
function start(handlers: Parameters<typeof setupServer>, options: ValidateMswOptions = {}, setup: Partial<OpenApiOptions> = {}) {
  setupOpenApi({ spec: mswSpec, ...setup });
  const server = setupServer(...handlers);
  server.listen({ onUnhandledFrame: 'bypass' });
  servers.push(server);
  const runner = fakeRunner();
  watchMswResponses(server, options, runner.hooks);
  return runner;
}

describe('watchMswResponses', () => {
  it('passes a mocked response that satisfies the spec', async () => {
    const runner = start([pet({ id: 1, name: 'Rex' })]);

    const body = await (await fetch('https://api.example.com/pets/1')).json();

    expect(body).toEqual({ id: 1, name: 'Rex' });
    await expect(runner.afterEach()).resolves.toBeUndefined();
  });

  it('fails the test whose mocked body does not satisfy the schema', async () => {
    const runner = start([pet({ id: '1', status: 'lost' })]);

    await fetch('https://api.example.com/pets/1');

    const error = await runner.afterEach().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(OpenApiMockError);
    expect((error as Error).message).toBe(
      [
        'MSW mock response does not satisfy the API spec',
        '',
        '  GET https://api.example.com/pets/1 → 200 (mocked)',
        '',
        '    $.name    is required but missing',
        '              at spec#/paths/~1pets~1{id}/get/responses/200/content/application~1json/schema',
        '    $.id      must be integer, received "1" (string)',
        '              at spec#/paths/~1pets~1{id}/get/responses/200/content/application~1json/schema/properties/id',
        '    $.status  must be one of ["available","sold"], received "lost" (string)',
        '              at spec#/paths/~1pets~1{id}/get/responses/200/content/application~1json/schema/properties/status',
        '',
        '    spec: spec#/paths/~1pets~1{id}/get/responses/200/content/application~1json',
      ].join('\n'),
    );
  });

  it('reports an undocumented status and a missing required header', async () => {
    const runner = start([
      http.get('https://api.example.com/pets/:id', ({ params }) =>
        params.id === '1' ? HttpResponse.json({ id: 1, name: 'Rex' }) : new HttpResponse(null, { status: 418 }),
      ),
    ]);

    await fetch('https://api.example.com/pets/1');
    await fetch('https://api.example.com/pets/2');

    const message = await runner.afterEach().then(
      () => '',
      (error: Error) => error.message,
    );
    expect(message).toContain('2 MSW mock responses do not satisfy the API spec');
    expect(message).toContain('GET https://api.example.com/pets/1 → 200 (mocked)');
    expect(message).toContain('header x-request-id  is required but missing');
    expect(message).toContain('GET https://api.example.com/pets/2 → 418 (mocked)');
  });

  it('checks a response whose body the app never reads, and leaves the body to the app', async () => {
    const runner = start([pet({ id: 1 })]);

    await fetch('https://api.example.com/pets/1');
    await expect(runner.afterEach()).rejects.toThrow('$.name  is required but missing');

    const response = await fetch('https://api.example.com/pets/2');
    expect(await response.json()).toEqual({ id: 1 });
    await expect(runner.afterEach()).rejects.toThrow(OpenApiMockError);
  });

  it('skips a host the spec does not document unless unknownPaths is fail', async () => {
    const other = http.get('https://analytics.example.com/collect', () => HttpResponse.json({ anything: true }));

    const skipping = start([other]);
    await fetch('https://analytics.example.com/collect');
    await expect(skipping.afterEach()).resolves.toBeUndefined();
    await skipping.afterAll();

    const failing = start([other], { unknownPaths: 'fail' });
    await fetch('https://analytics.example.com/collect');
    await expect(failing.afterEach()).rejects.toThrow('GET https://analytics.example.com/collect → 200 (mocked)');
  });

  it('does not check a request that passes through to the network', async () => {
    const real: Server = createServer((_, res) => res.end(JSON.stringify({ wrong: true })));
    await new Promise<void>((resolve) => real.listen(0, '127.0.0.1', resolve));
    const { port } = real.address() as AddressInfo;
    try {
      const runner = start([http.get(`http://127.0.0.1:${port}/pets/:id`, () => passthrough())], { unknownPaths: 'fail' });

      expect(await (await fetch(`http://127.0.0.1:${port}/pets/1`)).json()).toEqual({ wrong: true });
      await expect(runner.afterEach()).resolves.toBeUndefined();
    } finally {
      real.close();
    }
  });

  it('checks an event stream without reading its body', async () => {
    const runner = start([
      http.get(
        'https://api.example.com/events',
        // The stream never ends.
        () => new HttpResponse(new ReadableStream({ start: (controller) => controller.enqueue(new TextEncoder().encode('data: 1\n\n')) }), {
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      ),
    ]);

    // The app keeps the stream open, as an EventSource would.
    await fetch('https://api.example.com/events');

    await expect(runner.afterEach()).resolves.toBeUndefined();
  });

  it('waits for a mocked body that is still arriving', async () => {
    const runner = start([
      http.get('https://api.example.com/pets/:id', () => {
        const body = new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{"id":'));
            setTimeout(() => {
              controller.enqueue(new TextEncoder().encode('"slow"}'));
              controller.close();
            }, 50);
          },
        });
        return new HttpResponse(body, { headers: { 'Content-Type': 'application/json', ...requestId } });
      }),
    ]);

    // fetch resolves with the headers, before the body has arrived.
    await fetch('https://api.example.com/pets/1');

    await expect(runner.afterEach()).rejects.toThrow('$.id    must be integer, received "slow" (string)');
  });

  it('follows the ignorePaths, strict and checkHeaders of the setup', async () => {
    let runner = start([pet({ id: '1' })], {}, { ignorePaths: ['/pets/{id}'] });
    await fetch('https://api.example.com/pets/1');
    await expect(runner.afterEach()).resolves.toBeUndefined();
    await runner.afterAll();

    runner = start([pet({ id: 1, name: 'Rex', secret: true })], {}, { strict: true });
    await fetch('https://api.example.com/pets/1');
    await expect(runner.afterEach()).rejects.toThrow('is not documented in the schema (strict)');
    await runner.afterAll();

    runner = start([pet({ id: 1, name: 'Rex' }, {})], {}, { checkHeaders: false });
    await fetch('https://api.example.com/pets/1');
    await expect(runner.afterEach()).resolves.toBeUndefined();
  });

  it('names the test a request started in when its response comes later', async () => {
    let release!: () => void;
    let reached!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    const handled = new Promise<void>((resolve) => (reached = resolve));
    const runner = start([
      http.get('https://api.example.com/pets/:id', async () => {
        reached();
        await released;
        return HttpResponse.json({ id: 'late' }, { headers: requestId });
      }),
    ]);

    runner.startTest('loads the pet');
    const late = fetch('https://api.example.com/pets/9');
    // MSW emits request:start before it calls the handler.
    await handled;
    await expect(runner.afterEach()).resolves.toBeUndefined();

    runner.startTest('next test');
    release();
    await late;
    await expect(runner.afterEach()).rejects.toThrow(
      'GET https://api.example.com/pets/9 → 200 (mocked)\n  requested in: loads the pet\n',
    );
  });

  it('reports a response that comes after the last test in afterAll', async () => {
    const runner = start([pet({ id: 1 })]);

    runner.startTest('last test');
    await expect(runner.afterEach()).resolves.toBeUndefined();
    await fetch('https://api.example.com/pets/1');
    runner.startTest(undefined);

    await expect(runner.afterAll()).rejects.toThrow('requested in: last test');
  });

  it('stops listening after afterAll', async () => {
    const runner = start([pet({ id: 1 })]);
    await runner.afterAll();

    await fetch('https://api.example.com/pets/1');

    await expect(runner.afterEach()).resolves.toBeUndefined();
  });

  it('leaves the coverage report to the real responses', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'om-msw-'));
    vi.stubEnv(COVERAGE_DIR_ENV, directory);
    try {
      const runner = start([pet({ id: 1, name: 'Rex' }, { headers: requestId })], {}, { coverage: true });
      const record = vi.spyOn(getState('test').recorder!, 'record');

      await fetch('https://api.example.com/pets/1');
      await runner.afterEach();

      expect(record).not.toHaveBeenCalled();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
```

`test/msw/no-setup.test.ts` (모듈 상태가 비어 있어야 하므로 파일을 따로 둔다):

```ts
import { setupServer } from 'msw/node';
import { expect, it } from 'vitest';

import { watchMswResponses } from '../../src/runtime/msw.js';
import { fakeRunner } from './runner.js';

it('needs setupOpenApi() first', () => {
  expect(() => watchMswResponses(setupServer(), {}, fakeRunner().hooks)).toThrow(
    'validateMswResponses needs a spec. Call setupOpenApi() in a setup file first.',
  );
});
```

- [ ] **Step 4: 실패 확인**

Run: `npx vitest run test/msw`
Expected: FAIL — `src/runtime/msw.js`를 찾을 수 없다는 오류

- [ ] **Step 5: `src/runtime/failure-message.ts` 끝에 `formatMockViolations()` 추가**

```ts
export interface MockViolation {
  response: Pick<NormalizedResponse, 'method' | 'url' | 'status'>;
  errors: readonly ValidationError[];
  /** The test the request started in, when that is not the test being failed. */
  requestedIn?: string;
}

/**
 * Lists the MSW mock responses that do not satisfy the spec, one block per response:
 *
 *   MSW mock response does not satisfy the API spec
 *
 *     GET https://api.example.com/v1/pets/1 → 200 (mocked)
 *     requested in: shows the pet
 *
 *       $.name  is required but missing
 *               at openapi.yaml#/components/schemas/Pet
 *
 *       spec: openapi.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json
 */
export function formatMockViolations(violations: readonly MockViolation[]): string {
  const heading =
    violations.length === 1
      ? 'MSW mock response does not satisfy the API spec'
      : `${violations.length} MSW mock responses do not satisfy the API spec`;
  const blocks = violations.map((violation) => {
    const [title = '', ...rest] = formatErrorList(`${describeResponse(violation.response)} (mocked)`, violation.errors).split('\n');
    const lines = [title, ...(violation.requestedIn === undefined ? [] : [`requested in: ${violation.requestedIn}`]), ...rest];
    return lines.map((line) => (line === '' ? '' : `  ${line}`)).join('\n');
  });

  return [heading, ...blocks].join('\n\n');
}
```

- [ ] **Step 6: `src/runtime/msw.ts` 작성**

`response.clone()`은 MSW 문서가 이벤트에서 본문을 읽을 때 권하는 방식이라 유지한다(드라이런에서 빼도 테스트는 통과했다).

```ts
import { lowerCaseHeaders } from '../response/normalize-response.js';
import { fromFetch } from '../response/read-response.js';
import type { NormalizedResponse } from '../types.js';
import { checkResponse } from './check-response.js';
import { formatMockViolations, type MockViolation } from './failure-message.js';
import { getState } from './state.js';

/** The part of an MSW setupServer() or setupWorker() result that is used: its life-cycle events. */
export interface MswEventSource {
  events: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    on(type: string, listener: (event: any) => void): unknown;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    removeListener(type: string, listener: (event: any) => void): unknown;
  };
}

export interface ValidateMswOptions {
  /** What to do with a mocked response whose path the spec does not document. Default 'skip'. */
  unknownPaths?: 'skip' | 'fail';
}

/** What the test runner gives: where to report and which test is running. */
export interface TestHooks {
  afterEach(fn: () => Promise<void>): void;
  afterAll(fn: () => Promise<void>): void;
  currentTest(): string | undefined;
}

export class OpenApiMockError extends Error {
  override name = 'OpenApiMockError';
}

interface Collected extends Omit<MockViolation, 'requestedIn'> {
  startedIn: string | undefined;
}

interface RequestEvent {
  request: Request;
  requestId: string;
}

interface MockedEvent extends RequestEvent {
  response: Response;
}

/**
 * Checks every response an MSW handler returns against the spec of setupOpenApi(). The mismatches
 * fail the test in afterEach, since an error thrown in an MSW listener does not reach the test.
 */
export function watchMswResponses(server: MswEventSource, options: ValidateMswOptions, hooks: TestHooks): void {
  getState('validateMswResponses');
  const unknownPaths = options.unknownPaths ?? 'skip';
  const startedIn = new Map<string, string | undefined>();
  const pending = new Set<Promise<void>>();
  const collected: Collected[] = [];
  const crashes: unknown[] = [];

  const onStart = ({ requestId }: RequestEvent) => {
    startedIn.set(requestId, hooks.currentTest());
  };
  // response:mocked comes after request:end in MSW, so the test name is taken here and not at request:end.
  const onMocked = ({ request, requestId, response }: MockedEvent) => {
    const test = startedIn.get(requestId);
    startedIn.delete(requestId);
    const task = check(request, response, test).catch((error: unknown) => {
      crashes.push(error);
    });
    pending.add(task);
    void task.finally(() => pending.delete(task));
  };

  async function check(request: Request, response: Response, test: string | undefined): Promise<void> {
    const state = getState('validateMswResponses');
    const streaming = isEventStream(response.headers.get('content-type'));
    const normalized: NormalizedResponse = streaming
      ? {
          method: request.method.toUpperCase(),
          url: request.url,
          status: response.status,
          headers: lowerCaseHeaders(Object.fromEntries(response.headers.entries())),
          body: undefined,
        }
      : // A mocked Response has an empty url, so the request gives it.
        { ...(await fromFetch(response.clone(), { method: request.method })), url: request.url };

    const outcome = checkResponse(state, normalized);
    if (outcome.kind !== 'checked') return;

    // A stream may never end, so its body is not read and not checked.
    const errors = outcome.result.errors.filter((error) => !streaming || error.kind !== 'body');
    if (errors.length === 0) return;
    if (unknownPaths === 'skip' && errors.every((error) => error.kind === 'path')) return;

    collected.push({ response: normalized, errors, startedIn: test });
  }

  async function report(): Promise<void> {
    while (pending.size > 0) await Promise.all([...pending]);

    const crash = crashes.splice(0)[0];
    if (crash !== undefined) throw crash;

    const found = collected.splice(0);
    if (found.length === 0) return;

    const current = hooks.currentTest();
    throw new OpenApiMockError(
      formatMockViolations(
        found.map(({ startedIn: test, ...violation }) => (test !== undefined && test !== current ? { ...violation, requestedIn: test } : violation)),
      ),
    );
  }

  server.events.on('request:start', onStart);
  server.events.on('response:mocked', onMocked);
  hooks.afterEach(report);
  hooks.afterAll(async () => {
    server.events.removeListener('request:start', onStart);
    server.events.removeListener('response:mocked', onMocked);
    startedIn.clear();
    await report();
  });
}

function isEventStream(contentType: string | null): boolean {
  return (contentType ?? '').split(';')[0]!.trim().toLowerCase() === 'text/event-stream';
}
```

- [ ] **Step 7: 테스트와 타입 검사**

Run: `npx vitest run test/msw && npx tsc -p .`
Expected: `Test Files  2 passed (2)`, `Tests  14 passed (14)`, 타입 오류 없음

- [ ] **Step 8: 커밋**

```bash
git add package.json package-lock.json src/runtime/failure-message.ts src/runtime/msw.ts test/msw
git commit -m "MSW 목 응답 검사 핵심 모듈"
```

---

### Task 3: msw 2.x 호환

**Files:**
- Create: `test/msw/msw2.test.ts`

- [ ] **Step 1: 테스트 작성**

msw 2의 `setupServer()`를 캐스트 없이 `watchMswResponses()`에 넘기므로 `tsc`가 타입 호환도 확인한다.

```ts
// The same checks with MSW 2.x, installed as the msw2 alias. Its setupServer() passes for MswEventSource without a cast.
import { http, HttpResponse, type JsonBodyType } from 'msw2';
import { setupServer } from 'msw2/node';
import { afterEach, describe, expect, it } from 'vitest';

import { watchMswResponses } from '../../src/runtime/msw.js';
import { setupOpenApi } from '../../src/vitest/index.js';
import { fakeRunner } from './runner.js';
import { mswSpec, requestId } from './spec.js';

const server = setupServer();
afterEach(() => server.close());

function start(body: JsonBodyType) {
  setupOpenApi({ spec: mswSpec });
  server.use(http.get('https://api.example.com/pets/:id', () => HttpResponse.json(body, { headers: requestId })));
  server.listen({ onUnhandledRequest: 'bypass' });
  const runner = fakeRunner();
  watchMswResponses(server, {}, runner.hooks);
  return runner;
}

describe('watchMswResponses with MSW 2.x', () => {
  it('passes a mocked response that satisfies the spec', async () => {
    const runner = start({ id: 1, name: 'Rex' });
    await fetch('https://api.example.com/pets/1');
    await expect(runner.afterEach()).resolves.toBeUndefined();
    await runner.afterAll();
  });

  it('fails on a mocked body that does not satisfy the schema', async () => {
    const runner = start({ id: 1 });
    await fetch('https://api.example.com/pets/1');
    await expect(runner.afterEach()).rejects.toThrow('$.name  is required but missing');
    await runner.afterAll();
  });
});
```

- [ ] **Step 2: 테스트와 타입 검사**

Run: `npx vitest run test/msw && npx tsc -p .`
Expected: `Test Files  3 passed (3)`, `Tests  16 passed (16)`, 타입 오류 없음

- [ ] **Step 3: 커밋**

```bash
git add test/msw/msw2.test.ts
git commit -m "MSW 2.x 호환 테스트"
```

---

### Task 4: Vitest·Jest 진입점에 `validateMswResponses()`

**Files:**
- Modify: `src/vitest/index.ts`, `src/jest/index.ts`
- Create: `test/fixtures/msw-project/{vitest.config.ts,server.ts,setup.ts,pets.check.ts}`
- Create: `test/msw/vitest-run.test.ts`, `test/jest/msw.test.ts`

- [ ] **Step 1: 실제 Vitest로 돌릴 fixture 프로젝트 작성**

`test/fixtures/msw-project/vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';

// A project that test/msw/vitest-run.test.ts runs with a real Vitest, to see which tests the mocks fail.
export default defineConfig({
  test: {
    include: ['*.check.ts'],
    setupFiles: ['./setup.ts'],
  },
});
```

`test/fixtures/msw-project/server.ts`:

```ts
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

export const server = setupServer(
  http.get('https://api.example.com/v1/pets/:petId', () => HttpResponse.json({ id: 1, name: 'Rex' })),
);
```

`test/fixtures/msw-project/setup.ts`:

```ts
import { afterAll, afterEach, beforeAll } from 'vitest';

import { setupOpenApi, validateMswResponses } from '../../../src/vitest/index.js';
import { server } from './server.js';

setupOpenApi({ spec: '../petstore-30.yaml' });
validateMswResponses(server);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```

`test/fixtures/msw-project/pets.check.ts` (4개 중 2개가 실패해야 한다):

```ts
import { http, HttpResponse } from 'msw';
import { expect, test } from 'vitest';

import { server } from './server.js';

test('mock that matches the spec', async () => {
  const pet = await (await fetch('https://api.example.com/v1/pets/1')).json();
  expect(pet.name).toBe('Rex');
});

test('mock that drifts from the spec', async () => {
  server.use(http.get('https://api.example.com/v1/pets/:petId', () => HttpResponse.json({ id: '1' })));
  const pet = await (await fetch('https://api.example.com/v1/pets/1')).json();
  // The test itself passes; the mock check fails it.
  expect(pet.id).toBe('1');
});

test('request the test does not wait for', async () => {
  let handled!: () => void;
  const reached = new Promise<void>((resolve) => (handled = resolve));
  server.use(
    http.get('https://api.example.com/v1/pets/:petId', async () => {
      handled();
      await new Promise((resolve) => setTimeout(resolve, 50));
      return HttpResponse.json({ id: 'late' });
    }),
  );
  void fetch('https://api.example.com/v1/pets/9');
  // The test ends once the handler runs, before it responds.
  await reached;
});

test('test that runs while the late response arrives', async () => {
  await new Promise((resolve) => setTimeout(resolve, 100));
});
```

- [ ] **Step 2: 실패하는 테스트 작성**

`test/msw/vitest-run.test.ts`:

```ts
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

const project = fileURLToPath(new URL('../fixtures/msw-project', import.meta.url));
const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));

it('fails the tests that got a mock the spec does not allow, in a real Vitest run', () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST')));
  const run = spawnSync(process.execPath, [vitest, 'run'], { cwd: project, env, encoding: 'utf8' });
  const output = run.stdout + run.stderr;

  expect(run.status).toBe(1);
  expect(output).toContain('Tests  2 failed | 2 passed (4)');
  expect(output).toContain('× mock that drifts from the spec');
  expect(output).toContain('× test that runs while the late response arrives');
  expect(output).toContain('GET https://api.example.com/v1/pets/9 → 200 (mocked)\n  requested in: request the test does not wait for');
});
```

`test/jest/msw.test.ts`:

```ts
import { expect as jestExpect } from 'expect';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterEach, expect, it, vi } from 'vitest';

import { setupOpenApi, validateMswResponses } from '../../src/jest/index.js';
import { mswSpec, requestId } from '../msw/spec.js';

const server = setupServer(http.get('https://api.example.com/pets/:id', () => HttpResponse.json({ id: 1 }, { headers: requestId })));

afterEach(() => {
  vi.unstubAllGlobals();
});

it('hooks into the afterEach and afterAll of Jest', async () => {
  const hooks: Record<string, () => Promise<void>> = {};
  vi.stubGlobal('expect', jestExpect);
  vi.stubGlobal('afterEach', (fn: () => Promise<void>) => (hooks.afterEach = fn));
  vi.stubGlobal('afterAll', (fn: () => Promise<void>) => (hooks.afterAll = fn));
  setupOpenApi({ spec: mswSpec });
  server.listen();
  try {
    validateMswResponses(server);
    await fetch('https://api.example.com/pets/1');

    await expect(hooks.afterEach!()).rejects.toThrow('$.name  is required but missing');
    await expect(hooks.afterAll!()).resolves.toBeUndefined();
  } finally {
    server.close();
  }
});

it('says what it needs without the Jest globals', () => {
  vi.stubGlobal('expect', jestExpect);
  setupOpenApi({ spec: mswSpec });
  vi.stubGlobal('afterEach', undefined);

  expect(() => validateMswResponses(server)).toThrow('validateMswResponses needs the globals of Jest (afterEach, afterAll and expect)');
});
```

- [ ] **Step 3: 실패 확인**

Run: `npx vitest run test/msw/vitest-run.test.ts test/jest/msw.test.ts`
Expected: FAIL — `validateMswResponses`가 export되지 않았다는 오류

- [ ] **Step 4: 진입점 구현**

두 파일의 변경은 다음과 같다. Vitest는 `expect.getState().currentTestName`으로 현재 테스트를 알아낸다(드라이런에서 `afterEach` 안에서도 이름이 남아 있는 것을 확인했다). Jest는 전역 `afterEach`·`afterAll`·`expect`가 필요하다.

```diff
diff --git a/src/jest/index.ts b/src/jest/index.ts
index f626e5b..d049860 100644
--- a/src/jest/index.ts
+++ b/src/jest/index.ts
@@ -1,9 +1,10 @@
 import type {} from 'expect';
 import { toSatisfyApiSpec, toSatisfySchemaInApiSpec } from '../runtime/matchers.js';
+import { type MswEventSource, type TestHooks, type ValidateMswOptions, watchMswResponses } from '../runtime/msw.js';
 import { configure, type OpenApiOptions } from '../runtime/state.js';
 import type { ValidateOptions } from '../types.js';
 
-export type { OpenApiOptions };
+export type { MswEventSource, OpenApiOptions, ValidateMswOptions };
 
 export interface JestExpect {
   extend(matchers: Record<string, (...args: never[]) => unknown>): void;
@@ -28,6 +29,14 @@ export function setupOpenApi(options: JestOpenApiOptions): void {
   (expect ?? globalJestExpect()).extend({ toSatisfyApiSpec, toSatisfySchemaInApiSpec });
 }
 
+/**
+ * Checks every response the MSW handlers return against the spec of setupOpenApi(), and fails the
+ * test that got a response the spec does not allow. Call it in a setupFilesAfterEnv file after setupOpenApi().
+ */
+export function validateMswResponses(server: MswEventSource, options: ValidateMswOptions = {}): void {
+  watchMswResponses(server, options, jestHooks());
+}
+
 /** The jest-openapi way: jestOpenAPI(path.resolve('openapi.yaml')) or jestOpenAPI(specObject). */
 export default function jestOpenAPI(spec: string | object): void {
   setupOpenApi({ spec });
@@ -45,6 +54,25 @@ function globalJestExpect(): JestExpect {
   return candidate as JestExpect;
 }
 
+interface JestGlobals {
+  afterEach?: (fn: () => Promise<void>) => void;
+  afterAll?: (fn: () => Promise<void>) => void;
+  expect?: { getState?: () => { currentTestName?: string } };
+}
+
+function jestHooks(): TestHooks {
+  const { afterEach, afterAll, expect } = globalThis as JestGlobals;
+
+  if (typeof afterEach !== 'function' || typeof afterAll !== 'function' || typeof expect?.getState !== 'function') {
+    throw new Error(
+      'validateMswResponses needs the globals of Jest (afterEach, afterAll and expect). ' +
+        'Call it from a setupFilesAfterEnv file; with injectGlobals: false it is not available.',
+    );
+  }
+  const getState = expect.getState;
+  return { afterEach, afterAll, currentTest: () => getState().currentTestName };
+}
+
 declare module 'expect' {
   interface Matchers<R extends void | Promise<void>, T = unknown> {
     toSatisfyApiSpec(options?: ValidateOptions): R;
diff --git a/src/vitest/index.ts b/src/vitest/index.ts
index f20c7c4..f25f0ed 100644
--- a/src/vitest/index.ts
+++ b/src/vitest/index.ts
@@ -1,10 +1,11 @@
-import { expect } from 'vitest';
+import { afterAll, afterEach, expect } from 'vitest';
 
 import { toSatisfyApiSpec, toSatisfySchemaInApiSpec } from '../runtime/matchers.js';
+import { type MswEventSource, type ValidateMswOptions, watchMswResponses } from '../runtime/msw.js';
 import { configure, type OpenApiOptions } from '../runtime/state.js';
 import type { ValidateOptions } from '../types.js';
 
-export type { OpenApiOptions };
+export type { MswEventSource, OpenApiOptions, ValidateMswOptions };
 
 /** Loads the spec and registers toSatisfyApiSpec and toSatisfySchemaInApiSpec. Call it in a setup file. */
 export function setupOpenApi(options: OpenApiOptions): void {
@@ -12,6 +13,18 @@ export function setupOpenApi(options: OpenApiOptions): void {
   expect.extend({ toSatisfyApiSpec, toSatisfySchemaInApiSpec });
 }
 
+/**
+ * Checks every response the MSW handlers return against the spec of setupOpenApi(), and fails the
+ * test that got a response the spec does not allow. Call it in a setup file after setupOpenApi().
+ */
+export function validateMswResponses(server: MswEventSource, options: ValidateMswOptions = {}): void {
+  watchMswResponses(server, options, {
+    afterEach,
+    afterAll,
+    currentTest: () => expect.getState().currentTestName,
+  });
+}
+
 declare module 'vitest' {
   interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> {
     toSatisfyApiSpec(options?: ValidateOptions): R;
```

- [ ] **Step 5: 전체 테스트와 타입 검사**

Run: `npx tsc -p . && npm test`
Expected: `Test Files  37 passed (37)`, `Tests  486 passed (486)`

fixture 프로젝트만 직접 돌려 메시지를 눈으로 확인할 수도 있다: `cd test/fixtures/msw-project && node ../../../node_modules/vitest/vitest.mjs run`. `× mock that drifts from the spec`와 `× test that runs while the late response arrives`(메시지에 `requested in: request the test does not wait for`)가 실패해야 한다.

- [ ] **Step 6: 커밋**

```bash
git add src/vitest/index.ts src/jest/index.ts test/fixtures/msw-project test/msw/vitest-run.test.ts test/jest/msw.test.ts
git commit -m "Vitest·Jest 진입점에 validateMswResponses"
```

---

### Task 5: 묶은 패키지 e2e

**Files:**
- Create: `e2e/vitest/mocks.test.ts`, `e2e/jest/mocks.test.js`, `e2e/jest/msw.test-d.ts`
- Modify: `e2e/run.mjs`, `e2e/jest/tsconfig.json`

- [ ] **Step 1: 소비자 프로젝트에 MSW 테스트 추가**

기본 실행에서는 스펙에 맞는 목이라 통과한다(기존 검사 기대값 `2/10 documented responses tested`도 그대로여서 목 응답이 커버리지에 들어가지 않는 것도 함께 확인된다). `MSW_DRIFT=1`이면 목이 스펙을 어겨 실패해야 한다.

`e2e/vitest/mocks.test.ts`:

```ts
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { validateMswResponses } from 'openapi-matchers/vitest';

// MSW_DRIFT=1 makes the mock break the spec, and validateMswResponses has to fail the test.
const pet = process.env.MSW_DRIFT === '1' ? { id: 'drift' } : { id: 1, name: 'Rex' };
const server = setupServer(http.get('https://api.example.com/v1/pets/:petId', () => HttpResponse.json(pet)));

validateMswResponses(server);
beforeAll(() => server.listen());
afterAll(() => server.close());

test('a component test gets a mocked pet', async () => {
  const body = await (await fetch('https://api.example.com/v1/pets/1')).json();
  expect(body.id).toBeDefined();
});
```

`e2e/jest/mocks.test.js`:

```js
const { http, HttpResponse } = require('msw');
const { setupServer } = require('msw/node');
const { validateMswResponses } = require('openapi-matchers/jest');

// MSW_DRIFT=1 makes the mock break the spec, and validateMswResponses has to fail the test.
const pet = process.env.MSW_DRIFT === '1' ? { id: 'drift' } : { id: 1, name: 'Rex' };
const server = setupServer(http.get('https://api.example.com/v1/pets/:petId', () => HttpResponse.json(pet)));

validateMswResponses(server);
beforeAll(() => server.listen());
afterAll(() => server.close());

test('a component test gets a mocked pet', async () => {
  const body = await (await fetch('https://api.example.com/v1/pets/1')).json();
  expect(body.id).toBeDefined();
});
```

`e2e/jest/msw.test-d.ts` (타입 검사 전용, `tsconfig.node10.json`에는 넣지 않는다):

```ts
// Type check only: an MSW 2.x server passes for validateMswResponses without a cast.
import { setupServer } from 'msw/node';
import { validateMswResponses } from 'openapi-matchers/jest';

validateMswResponses(setupServer(), { unknownPaths: 'fail' });
// @ts-expect-error unknownPaths is 'skip' or 'fail'
validateMswResponses(setupServer(), { unknownPaths: 'warn' });
```

- [ ] **Step 2: `e2e/run.mjs`와 `e2e/jest/tsconfig.json` 수정**

- Vitest 소비자에 `msw@3`, Jest 소비자에 `msw@2.10`을 설치한다(이유는 위 "드라이런에서 알게 된 것" 2번).
- watch 검사의 테스트 파일 수가 3개에서 4개로 바뀐다.

```diff
diff --git a/e2e/jest/tsconfig.json b/e2e/jest/tsconfig.json
index 448c25a..b6aa1f5 100644
--- a/e2e/jest/tsconfig.json
+++ b/e2e/jest/tsconfig.json
@@ -8,5 +8,5 @@
     "noEmit": true,
     "types": ["node", "jest"]
   },
-  "include": ["types.test-d.ts"]
+  "include": ["types.test-d.ts", "msw.test-d.ts"]
 }
diff --git a/e2e/run.mjs b/e2e/run.mjs
index b36bcac..474a9b1 100644
--- a/e2e/run.mjs
+++ b/e2e/run.mjs
@@ -36,6 +36,10 @@ function run(cwd, args, env = {}) {
   return { status, output: `${result.error ? `${result.error.message}\n` : ''}${result.stdout ?? ''}${result.stderr ?? ''}` };
 }
 
+function mockFailed(result) {
+  return result.status === 1 && result.output.includes('MSW mock response does not satisfy the API spec') && result.output.includes('$.name');
+}
+
 function failedOnUncovered(result) {
   return result.status !== null && result.status !== 0 && result.output.includes('(failOnUncovered)');
 }
@@ -134,17 +138,19 @@ async function packageChecks(tarball) {
   for (const name of ['shared', 'vitest', 'jest']) cpSync(join(root, 'e2e', name), join(workspace, name), { recursive: true });
 
   const vitestDir = join(workspace, 'vitest');
-  npm(vitestDir, ['install', '--no-audit', '--no-fund', '-D', tarball, `vitest@${vitest}`, `typescript@${typescript}`, '@types/node@22']);
+  npm(vitestDir, ['install', '--no-audit', '--no-fund', '-D', tarball, `vitest@${vitest}`, `typescript@${typescript}`, '@types/node@22', 'msw@3']);
 
   let result = run(vitestDir, ['vitest', 'run']);
   check('vitest: matchers and coverage', result.status === 0 && result.output.includes('2/10 documented responses tested'), result.output);
   result = run(vitestDir, ['vitest', 'run'], { FAIL_ON_UNCOVERED: '1' });
   check('vitest: failOnUncovered fails the run', failedOnUncovered(result), result.output);
+  result = run(vitestDir, ['vitest', 'run', 'mocks.test.ts'], { MSW_DRIFT: '1' });
+  check('vitest: a mock that breaks the spec fails its test (msw 3)', mockFailed(result), result.output);
   result = run(vitestDir, ['tsc', '-p', '.']);
   check('vitest: types (skipLibCheck false)', result.status === 0, result.output);
   // A file change reruns that file; the reporter reports each run on its own.
   result = await watch(vitestDir, 'vitest/vitest.mjs', ['watch'], [
-    { until: 'documented responses tested in this run (3 test files)' },
+    { until: 'documented responses tested in this run (4 test files)' },
     { action: () => appendFileSync(join(vitestDir, 'pets.test.ts'), '\n'), until: 'documented responses tested in this run (1 test file)' },
   ], { FAIL_ON_UNCOVERED: '1' });
   check('vitest watch: reports every run, failOnUncovered does not stop watching', result.ok && result.output.includes('failOnUncovered applies to single runs'), result.output);
@@ -157,12 +163,16 @@ async function packageChecks(tarball) {
   }
 
   const jestDir = join(workspace, 'jest');
-  npm(jestDir, ['install', '--no-audit', '--no-fund', '-D', tarball, `jest@${jest}`, `@jest/globals@${jest}`, `@types/jest@${jest}`, `typescript@${typescript}`, '@types/node@22']);
+  // MSW 3 is ESM only, and MSW 2.12+ pulls in ESM-only packages that CommonJS Jest cannot require without
+// extra setup (MSW does not support Jest officially). MSW 2.10 runs as is, which is all this check needs.
+npm(jestDir, ['install', '--no-audit', '--no-fund', '-D', tarball, `jest@${jest}`, `@jest/globals@${jest}`, `@types/jest@${jest}`, `typescript@${typescript}`, '@types/node@22', 'msw@2.10']);
 
   result = run(jestDir, ['jest']);
   check('jest: matchers, jestOpenAPI and coverage', result.status === 0 && result.output.includes('2/10 documented responses tested'), result.output);
   result = run(jestDir, ['jest'], { FAIL_ON_UNCOVERED: '1' });
   check('jest: failOnUncovered fails the run', failedOnUncovered(result), result.output);
+  result = run(jestDir, ['jest', 'mocks.test.js'], { MSW_DRIFT: '1' });
+  check('jest: a mock that breaks the spec fails its test (msw 2)', mockFailed(result), result.output);
   if (process.platform !== 'win32') {
     for (const signal of ['SIGINT', 'SIGTERM']) {
       result = await interrupt(jestDir, 'jest/bin/jest.js', [], signal);
```

- [ ] **Step 3: e2e 실행**

Run: `npm run test:package`
Expected: 16개 검사 모두 `ok`. 새 검사는 `vitest: a mock that breaks the spec fails its test (msw 3)`, `jest: a mock that breaks the spec fails its test (msw 2)`

Run: `JEST_VERSION=29 npm run test:package`
Expected: `FAIL` 없음

Run: `npm run lint:package`
Expected: publint `All good!`, attw 모두 🟢

- [ ] **Step 4: 커밋**

```bash
git add e2e
git commit -m "e2e: MSW 목 검사"
```

---

### Task 6: 문서

**Files:**
- Modify: `README.md`, `CHANGELOG.md`, `llms.txt`, `skills/openapi-matchers/SKILL.md`

- [ ] **Step 1: README**

머리말 목록의 `Coverage` 줄 다음에 추가:

```md
- **[MSW mocks](#msw-mocks)** are checked against the spec, so a mock cannot drift from the API.
```

`## Without a test runner` 바로 앞에 절을 추가:

````md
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
- A request the test does not wait for can get its response after the test ended. The next test
  fails then, and the message names the test the request started in (`requested in: …`); after the
  last test, `afterAll` fails. Wait in the test for what the request changes, for example with
  `findBy…` or `waitFor` of Testing Library.
- With `test.concurrent`, a response cannot be told apart from the other tests' responses.
- The `server` is any `setupServer()` of MSW 2 or 3. MSW 3 is ESM only, and recent MSW 2 releases
  need extra setup in a CommonJS Jest project: MSW does not support Jest officially. In the browser
  (`setupWorker()`, Vitest browser mode) openapi-matchers does not run yet.
````

- [ ] **Step 2: CHANGELOG** (`## [0.3.0]` 앞)

```md
## [Unreleased]

### Added

- `validateMswResponses(server)` in `openapi-matchers/vitest` and `openapi-matchers/jest` checks every
  response an MSW 2 or 3 handler returns against the spec, and fails the test that got one the spec
  does not allow. Paths the spec does not document are skipped unless `unknownPaths: 'fail'`. Mocked
  responses are not counted in coverage.
```

- [ ] **Step 3: llms.txt** (Key facts의 `Options` 줄 앞)

```md
- MSW mocks: `validateMswResponses(server)` after `setupOpenApi()` fails the test whose MSW mock response does not match the spec. Paths the spec does not document are skipped unless `unknownPaths: 'fail'`.
```

- [ ] **Step 4: SKILL.md** (`## Find untested responses` 앞)

```md
## Check MSW mocks

When the front-end tests mock the API with MSW, add `validateMswResponses(server)` after
`setupOpenApi()` in the setup file. A test then fails when a mock returns what the spec does not
allow; the message has the same body paths and `at` lines. Fix the mock to match the spec, unless
the spec is the one that is behind the API. A failure with `requested in: <test>` comes from a
request that test did not wait for: make that test wait for the result, not the one that failed.
```

- [ ] **Step 5: 커밋**

```bash
git add README.md CHANGELOG.md llms.txt skills/openapi-matchers/SKILL.md
git commit -m "문서: MSW 목 검증"
```

---

### Task 7: 최종 확인과 설계 문서 갱신

- [ ] **Step 1: 전체 확인**

Run: `npx tsc -p . && npm test && npm run lint:package && npm run test:package`
Expected: 테스트 486개 통과, publint·attw 문제 없음, e2e 16개 `ok`

- [ ] **Step 2: 반복 실행으로 흔들림 확인**

Run: `for i in 1 2 3 4 5; do npx vitest run test/msw test/jest/msw.test.ts | grep "Tests "; done`
Expected: 매번 `Tests  19 passed (19)`

Run: `node -e 'const fs=require("fs"),os=require("os");console.log(fs.readdirSync(os.tmpdir()).filter(n=>n.startsWith("om-msw-")).length)'`
Expected: `0`

- [ ] **Step 3: 설계 문서 갱신**

`docs/specs/2026-12-07-msw-mock-validation-design.md`에 반영한다.
- 실패 메시지 예시를 README의 실제 출력으로 바꾼다(`requested in:`은 응답 제목 바로 아래 줄).
- API 절에 "msw 3은 ESM 전용이고, CommonJS Jest에서는 msw 2.10 이하가 추가 설정 없이 동작한다"를 더한다.
- 테스트 절의 "Jest 테스트"를 실제 구성(`test/jest/msw.test.ts` 단위 테스트 + e2e Jest, msw 2.10)으로 고친다.

- [ ] **Step 4: 커밋**

```bash
git add docs/specs/2026-12-07-msw-mock-validation-design.md
git commit -m "설계 문서: MSW 드라이런 결과 반영"
```

버전 올리기(0.4.0)와 배포는 이 계획에 넣지 않는다. 배포 준비 커밋(버전, CHANGELOG 날짜)은 따로 한다.

