# openapi-matchers 러너 연동 구현 계획 (Plan 2/3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Plan 1의 핵심 엔진을 테스트 러너에 연결한다. 이 계획이 끝나면 Vitest와 Jest에서 `expect(res).toSatisfyApiSpec()`과 `expect(value).toSatisfySchemaInApiSpec('Pet')`을 쓸 수 있다. `setupOpenApi`의 `strict`·`ignorePaths`·`coverage` 옵션과 jest-openapi 방식의 `jestOpenAPI(path)`도 동작한다.

**Architecture:** 매처 본체는 러너와 무관한 함수 두 개(`src/runtime/matchers.ts`)다. 러너별 진입점(`src/vitest`, `src/jest`)은 스펙을 읽어 상태에 넣고 매처를 그 러너의 `expect.extend`에 등록하는 일만 한다. 커버리지는 테스트 워커마다 자기 파일에 기록하고, 러너의 전역 setup이 만든 임시 디렉터리를 환경 변수로 넘겨받는다. 전역 teardown이 파일들을 합쳐 콘솔 요약과 JSON 보고서를 만든다.

**Tech Stack:** Plan 1과 같다(TypeScript 7, Vitest 5, Ajv 8). Jest 진입점은 Jest 30의 `expect` 패키지로 테스트한다. 이 계획에서는 Jest 러너를 직접 돌리지 않는다(아래 "범위" 참고).

**설계 문서:** `docs/specs/2026-12-06-openapi-matchers-design.md`
**이전 계획:** `docs/plans/2026-12-06-core-engine.md` (Plan 1, master에 병합됨)

**검증 상태:** 이 계획의 코드는 작성 전에 master(`fb9f9d9`) 복사본에서 그대로 실행해 확인했다. 테스트 파일 20개, 테스트 136개가 통과했고 `tsc`도 통과했다(2026-12-06, Node 22.23). 실제 Vitest 프로세스를 띄워 forks·threads 두 풀에서 여러 워커의 커버리지가 합쳐지는 것과, `failOnUncovered`일 때 종료 코드가 1이 되는 것도 확인했다. `@types/jest`(30.0.0)를 설치한 상태에서 전역 `expect`로 매처 타입이 잡히는 것도 따로 확인했다.

## 범위

**이 계획에 포함:** Vitest 매처와 타입, Jest 매처와 타입(`expect` 모듈과 `@types/jest` 전역 둘 다), `setupOpenApi`, `jestOpenAPI` 기본 내보내기, 호출별 `{ strict }`, `ignorePaths`, 커버리지 기록·병합·보고·`failOnUncovered`, 실패 메시지.

**Plan 3으로 넘기는 것:**
- 빌드(tsup, ESM/CJS)와 `package.json`의 `exports`·`peerDependencies`. 그래서 설정 예시의 `openapi-matchers/vitest/global` 같은 패키지 경로는 Plan 3 이후에 실제로 동작한다. 이 계획의 e2e 테스트는 소스 파일 경로를 직접 쓴다.
- 실제 Jest 러너 e2e. Jest가 TypeScript 소스를 읽으려면 변환 설정이 필요하므로, 빌드 결과물로 Plan 3에서 확인한다. 특히 Jest 워커가 `globalSetup`에서 설정한 환경 변수를 받는지는 그때 실제로 확인한다(이 계획에서는 Vitest에서만 실제로 확인했다).
- 원본 이슈 회귀 모음 정리, 원본 테스트 이식, Express·Playwright·Nest 연동 예제, CI, README.

## 설계 문서와 달라진 점

계획을 쓰면서 실제로 돌려 보고 바꾼 결정이다. 설계 문서도 같이 고쳤다.

1. **Jest는 `globalSetup`과 `globalTeardown`을 둘 다 등록한다.** 진입점은 `openapi-matchers/jest/global-setup`과 `openapi-matchers/jest/global-teardown`이다. 워커가 기록할 디렉터리를 전역 setup이 만들어 환경 변수 `OPENAPI_MATCHERS_COVERAGE_DIR`로 넘기기 때문이다. teardown만으로는 워커와 메인 프로세스가 같은 디렉터리를 안전하게 정할 방법이 없다(동시에 도는 다른 실행과 섞이거나 지난 실행의 파일이 남는다).
2. **`coverage: true`인데 전역 setup이 없으면 `setupOpenApi`가 바로 실패한다.** 조용히 보고서가 빠지는 것보다 낫다. 메시지에 러너별로 추가할 설정을 적는다.
3. **각 워커는 문서화된 응답 목록도 함께 기록한다.** 그래서 teardown은 스펙을 다시 읽지 않는다. 객체로 넘긴 스펙도 그대로 동작한다.
4. **`ignorePaths` 규칙을 정했다.** 문자열은 경로 템플릿(`/pets/{petId}`)이나 요청 경로(`/health`)와 정확히 같을 때, 정규식은 둘 중 하나에 맞을 때 무시한다. 무시한 응답은 매처를 통과하고 커버리지에 기록되지 않는다. 문서화된 응답 목록에서도 빠진다.
5. **보고서 JSON은 `{ specs: [{ spec, total, covered, uncovered }] }` 형태다.** 스펙이 하나여도 배열로 둔다.
6. **`.gitignore`의 `coverage`를 `/coverage`로 바꿨다.** 그대로 두면 `src/coverage`와 `test/coverage`까지 무시된다. 보고서 기본 파일 `openapi-coverage.json`도 추가했다.

## 파일 구조

```
src/
  match/match-operation.ts         (수정) HTTP_METHODS를 내보낸다
  runtime/failure-message.ts       실패 메시지 형식
  runtime/ignore-paths.ts          ignorePaths 판정, URL에서 경로 꺼내기
  runtime/state.ts                 setupOpenApi 옵션 → 이 테스트 파일의 매처 상태
  runtime/matchers.ts              toSatisfyApiSpec, toSatisfySchemaInApiSpec (러너와 무관)
  coverage/list-operations.ts      스펙의 문서화된 응답 목록 (경로, 메서드, 응답 키)
  coverage/recorder.ts             워커 쪽 기록기, 환경 변수 이름
  coverage/report.ts               전역 setup/teardown 쪽: 디렉터리 생성, 병합, 출력
  vitest/index.ts                  openapi-matchers/vitest: setupOpenApi + 타입
  vitest/global.ts                 openapi-matchers/vitest/global: globalSetup
  jest/index.ts                    openapi-matchers/jest: setupOpenApi, jestOpenAPI + 타입
  jest/global-setup.ts             openapi-matchers/jest/global-setup
  jest/global-teardown.ts          openapi-matchers/jest/global-teardown
test/
  runtime/failure-message.test.ts, runtime/ignore-paths.test.ts
  coverage/list-operations.test.ts, coverage/report.test.ts
  vitest/matchers.test.ts, vitest/no-setup.test.ts, vitest/coverage-e2e.test.ts
  jest/matchers.test.ts, jest/global.test.ts
  fixtures/vitest-project/         e2e에서 실제 Vitest로 돌리는 작은 프로젝트
```

테스트는 모두 기존처럼 `./node_modules/.bin/vitest run`으로 돌린다. e2e 프로젝트의 테스트 파일은 `*.check.ts`라서 바깥 실행에는 잡히지 않는다.

---

### Task 1: 준비 (.gitignore, expect, HTTP_METHODS)

**Files:**
- Modify: `.gitignore`
- Modify: `package.json` (devDependencies에 `expect`)
- Modify: `src/match/match-operation.ts:4`

- [ ] **Step 1: `.gitignore`를 고친다**

전체 내용을 다음으로 바꾼다.

```
node_modules
dist
/coverage
openapi-coverage.json
```

- [ ] **Step 2: Jest의 `expect` 패키지를 개발 의존성으로 설치한다**

Run: `npm i -D expect@^30.5.2`
Expected: `package.json`의 devDependencies에 `"expect": "^30.5.2"`가 생긴다.

- [ ] **Step 3: 경로 매처의 메서드 목록을 내보낸다**

`src/match/match-operation.ts` 4번째 줄을 바꾼다.

```ts
export const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
```

- [ ] **Step 4: 기존 테스트와 타입 검사를 돌린다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 11개 파일, 102개 테스트 통과. tsc 오류 없음.

- [ ] **Step 5: 커밋**

```bash
git add .gitignore package.json package-lock.json src/match/match-operation.ts
git commit -m 'chore: 러너 연동 준비 (gitignore 정리, expect 추가, HTTP 메서드 목록 내보내기)'
```

---

### Task 2: 실패 메시지 형식

**Files:**
- Create: `src/runtime/failure-message.ts`
- Test: `test/runtime/failure-message.test.ts`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

```ts
import { describe, expect, it } from 'vitest';

import { describeResponse, formatErrorList } from '../../src/runtime/failure-message.js';
import type { ValidationError } from '../../src/types.js';

const pointer = 'petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json';

describe('describeResponse', () => {
  it('names the method, url and status', () => {
    expect(describeResponse({ method: 'GET', url: '/pets/1', status: 200 })).toBe('GET /pets/1 → 200');
  });
});

describe('formatErrorList', () => {
  it('aligns body errors by path and lists the spec location once', () => {
    const errors: ValidationError[] = [
      { kind: 'body', instancePath: '$.name', message: 'is required but missing', specPointer: pointer },
      { kind: 'body', instancePath: '$.owner.id', message: 'must be integer, received "x" (string)', specPointer: pointer },
    ];

    expect(formatErrorList('expected GET /pets/1 → 200 to satisfy the API spec', errors)).toBe(
      [
        'expected GET /pets/1 → 200 to satisfy the API spec',
        '',
        '  $.name      is required but missing',
        '  $.owner.id  must be integer, received "x" (string)',
        '',
        `  spec: ${pointer}`,
      ].join('\n'),
    );
  });

  it('prints errors that are not about the body without a path column', () => {
    const errors: ValidationError[] = [
      { kind: 'status', instancePath: '$', message: '500 is not documented for GET /pets. Documented status codes: 200', specPointer: 'spec#/paths/~1pets/get/responses' },
    ];

    expect(formatErrorList('heading', errors)).toBe(
      ['heading', '', '  500 is not documented for GET /pets. Documented status codes: 200', '', '  spec: spec#/paths/~1pets/get/responses'].join('\n'),
    );
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인한다**

Run: `./node_modules/.bin/vitest run test/runtime/failure-message.test.ts`
Expected: FAIL. `src/runtime/failure-message.js`를 찾을 수 없다는 오류.

- [ ] **Step 3: 구현한다**

```ts
import type { NormalizedResponse, ValidationError } from '../types.js';

/** Names a response in a failure message, for example "GET /pets/1 → 200". */
export function describeResponse(response: Pick<NormalizedResponse, 'method' | 'url' | 'status'>): string {
  return `${response.method} ${response.url} → ${response.status}`;
}

/**
 * Lists validation errors under a heading. Body errors are aligned by their path, and the spec
 * locations come last:
 *
 *   expected GET /pets/1 → 200 to satisfy the API spec
 *
 *     $.name  is required but missing
 *
 *     spec: openapi.yaml#/paths/~1pets~1{petId}/get/responses/200
 */
export function formatErrorList(heading: string, errors: readonly ValidationError[]): string {
  const width = Math.max(0, ...errors.filter((error) => error.kind === 'body').map((error) => error.instancePath.length));
  const lines = errors.map((error) =>
    error.kind === 'body' ? `  ${error.instancePath.padEnd(width)}  ${error.message}` : `  ${error.message}`,
  );
  const pointers = [...new Set(errors.map((error) => `  spec: ${error.specPointer}`))];

  return [heading, '', ...lines, '', ...pointers].join('\n');
}
```

- [ ] **Step 4: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run test/runtime/failure-message.test.ts`
Expected: 3개 테스트 통과.

- [ ] **Step 5: 커밋**

```bash
git add src/runtime/failure-message.ts test/runtime/failure-message.test.ts
git commit -m 'feat: 매처 실패 메시지 형식 추가'
```

---

### Task 3: ignorePaths 판정

**Files:**
- Create: `src/runtime/ignore-paths.ts`
- Test: `test/runtime/ignore-paths.test.ts`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

```ts
import { describe, expect, it } from 'vitest';

import { isIgnored, pathnameOf } from '../../src/runtime/ignore-paths.js';

describe('isIgnored', () => {
  it('matches a string exactly', () => {
    expect(isIgnored(['/health'], '/health')).toBe(true);
    expect(isIgnored(['/health'], '/health/db')).toBe(false);
  });

  it('matches a path template given as a string', () => {
    expect(isIgnored(['/pets/{petId}'], '/pets/{petId}')).toBe(true);
  });

  it('tests a pattern, also when it has the global flag', () => {
    const pattern = /^\/internal\//g;
    expect(isIgnored([pattern], '/internal/a')).toBe(true);
    expect(isIgnored([pattern], '/internal/b')).toBe(true);
    expect(isIgnored([pattern], '/pets')).toBe(false);
  });
});

describe('pathnameOf', () => {
  it('drops the origin and the query', () => {
    expect(pathnameOf('https://api.example.com/v1/pets?limit=1')).toBe('/v1/pets');
    expect(pathnameOf('/pets?limit=1')).toBe('/pets');
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인한다**

Run: `./node_modules/.bin/vitest run test/runtime/ignore-paths.test.ts`
Expected: FAIL. 모듈을 찾을 수 없다는 오류.

- [ ] **Step 3: 구현한다**

`g` 플래그가 있는 정규식은 `test`가 `lastIndex`를 옮기므로, 매번 0으로 되돌린다.

```ts
/** An entry of the ignorePaths option: a path template or request path, or a pattern. */
export type IgnorePath = string | RegExp;

/** Whether a path template (such as "/pets/{petId}") or a request path is ignored. */
export function isIgnored(entries: readonly IgnorePath[], path: string): boolean {
  return entries.some((entry) => {
    if (typeof entry === 'string') return entry === path;
    entry.lastIndex = 0;
    return entry.test(path);
  });
}

/** The path of a request URL, which may be a full URL or only a path and query. */
export function pathnameOf(url: string): string {
  return new URL(url, 'http://localhost').pathname;
}
```

- [ ] **Step 4: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run test/runtime/ignore-paths.test.ts`
Expected: 4개 테스트 통과.

- [ ] **Step 5: 커밋**

```bash
git add src/runtime/ignore-paths.ts test/runtime/ignore-paths.test.ts
git commit -m 'feat: ignorePaths 판정 추가'
```

---

### Task 4: 문서화된 응답 목록

커버리지의 단위는 (경로 템플릿, 메서드, 응답 키)다. 응답 키는 스펙에 적힌 그대로(`200`, `4XX`, `default`) 쓴다. `validateResponse`가 돌려주는 `match.statusKey`도 같은 키다.

**Files:**
- Create: `src/coverage/list-operations.ts`
- Test: `test/coverage/list-operations.test.ts`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

```ts
import { describe, expect, it } from 'vitest';

import { coverageKey, listOperations } from '../../src/coverage/list-operations.js';
import { loadSpec } from '../../src/spec/load-spec.js';
import { fixture } from '../helpers.js';

describe('listOperations', () => {
  it('lists every documented response with its responses key', () => {
    const keys = listOperations(loadSpec(fixture('petstore-30.yaml'))).map(coverageKey);

    expect(keys).toEqual([
      'GET /pets 200',
      'POST /pets 201',
      'POST /pets 4XX',
      'GET /pets/mine 200',
      'GET /pets/{petId} 200',
      'GET /pets/{petId} 404',
      'GET /pets/{petId} default',
      'DELETE /pets/{petId} 204',
      'GET /pets/{petId}/photo 200',
      'GET /pets/{petId}/name 200',
    ]);
  });

  it('follows a path item $ref into another file', () => {
    const keys = listOperations(loadSpec(fixture('split/api.yaml'))).map(coverageKey);
    expect(keys).toEqual(['GET /pets 200', 'GET /owners 200']);
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인한다**

Run: `./node_modules/.bin/vitest run test/coverage/list-operations.test.ts`
Expected: FAIL. 모듈을 찾을 수 없다는 오류.

- [ ] **Step 3: 구현한다**

경로 항목은 다른 파일을 `$ref`로 가리킬 수 있으므로 Plan 1의 `deref`로 따라간다.

```ts
import { HTTP_METHODS } from '../match/match-operation.js';
import { deref } from '../spec/deref.js';
import type { JsonObject, Spec } from '../types.js';

/** One documented response: a path template, a method and a responses key ("200", "4XX", "default"). */
export interface CoverageItem {
  path: string;
  method: string;
  status: string;
}

/** Lists every documented response of every operation, in spec order. */
export function listOperations(spec: Spec): CoverageItem[] {
  const items: CoverageItem[] = [];

  for (const [path, value] of Object.entries(spec.document.paths ?? {})) {
    const pathItem = deref(value, spec.resolveRef) as JsonObject | undefined;
    if (!pathItem) continue;

    for (const method of HTTP_METHODS) {
      const operation = pathItem[method] as JsonObject | undefined;
      if (!operation || typeof operation !== 'object') continue;

      for (const status of Object.keys(operation.responses ?? {})) {
        items.push({ path, method: method.toUpperCase(), status });
      }
    }
  }

  return items;
}

/** A key that is the same for the same documented response. */
export const coverageKey = (item: CoverageItem) => `${item.method} ${item.path} ${item.status}`;
```

- [ ] **Step 4: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run test/coverage/list-operations.test.ts`
Expected: 2개 테스트 통과.

- [ ] **Step 5: 커밋**

```bash
git add src/coverage/list-operations.ts test/coverage/list-operations.test.ts
git commit -m 'feat: 커버리지용 문서화된 응답 목록 추가'
```

---

### Task 5: 커버리지 기록과 보고

워커 쪽 기록기와, 전역 setup/teardown 쪽 병합·출력을 만든다.

- 기록기는 만들어질 때 문서화된 응답 목록을 파일에 쓰고, 새 응답을 검증할 때마다 파일을 다시 쓴다. 파일 이름에 프로세스 ID와 UUID를 넣어 워커끼리 겹치지 않는다.
- `finishCoverage`는 파일을 모두 읽은 뒤 디렉터리를 지우고 보고한다. 아무 워커도 커버리지를 켜지 않았으면 아무것도 하지 않는다.
- `failOnUncovered`면 예외를 던진다. Vitest는 전역 teardown의 예외로 실행을 실패(종료 코드 1)시킨다(Task 7에서 실제로 확인).

**Files:**
- Create: `src/coverage/recorder.ts`
- Create: `src/coverage/report.ts`
- Test: `test/coverage/report.test.ts`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

```ts
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { COVERAGE_DIR_ENV, CoverageRecorder } from '../../src/coverage/recorder.js';
import { buildReports, finishCoverage, formatReport, startCoverage } from '../../src/coverage/report.js';

const getPets = { path: '/pets', method: 'GET', status: '200' };
const postPets = { path: '/pets', method: 'POST', status: '201' };
const operations = [getPets, postPets];

const scratch = () => mkdtempSync(join(tmpdir(), 'om-report-test-'));

afterEach(() => {
  delete process.env[COVERAGE_DIR_ENV];
});

describe('CoverageRecorder', () => {
  it('writes the documented responses at once and adds each tested response one time', () => {
    const directory = scratch();
    const recorder = new CoverageRecorder(directory, { spec: 'api.yaml', operations });
    const [file] = readdirSync(directory) as [string];

    expect(JSON.parse(readFileSync(join(directory, file), 'utf8')).covered).toEqual([]);

    recorder.record(getPets);
    recorder.record(getPets);

    expect(JSON.parse(readFileSync(join(directory, file), 'utf8'))).toEqual({ spec: 'api.yaml', operations, covered: [getPets] });
  });
});

describe('buildReports', () => {
  it('merges the files of several workers', () => {
    const reports = buildReports([
      { spec: 'api.yaml', operations, covered: [getPets] },
      { spec: 'api.yaml', operations, covered: [getPets] },
    ]);

    expect(reports).toEqual([{ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [postPets] }]);
  });
});

describe('formatReport', () => {
  it('prints the count and the responses that were not tested', () => {
    expect(formatReport({ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [postPets] })).toBe(
      ['OpenAPI coverage (api.yaml): 1/2 documented responses tested', 'Not tested:', '  POST /pets 201'].join('\n'),
    );
  });
});

describe('startCoverage and finishCoverage', () => {
  it('passes the directory in the environment, then reports, writes the JSON file and cleans up', () => {
    const directory = startCoverage();
    const output = join(scratch(), 'coverage.json');
    const logs: string[] = [];

    expect(process.env[COVERAGE_DIR_ENV]).toBe(directory);

    new CoverageRecorder(directory, { spec: 'api.yaml', output, operations }).record(getPets);
    finishCoverage(directory, (message) => logs.push(message));

    expect(logs).toEqual([formatReport({ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [postPets] })]);
    expect(JSON.parse(readFileSync(output, 'utf8'))).toEqual({
      specs: [{ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [postPets] }],
    });
    expect(existsSync(directory)).toBe(false);
  });

  it('throws when failOnUncovered is set and a response was not tested', () => {
    const directory = startCoverage();
    const output = join(scratch(), 'coverage.json');

    new CoverageRecorder(directory, { spec: 'api.yaml', output, failOnUncovered: true, operations }).record(getPets);

    expect(() => finishCoverage(directory, () => {})).toThrow(
      'OpenAPI coverage: 1 documented responses were not tested (failOnUncovered)',
    );
  });

  it('does nothing when no worker turned coverage on', () => {
    const directory = startCoverage();
    const logs: string[] = [];

    finishCoverage(directory, (message) => logs.push(message));

    expect(logs).toEqual([]);
    expect(existsSync(directory)).toBe(false);
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인한다**

Run: `./node_modules/.bin/vitest run test/coverage/report.test.ts`
Expected: FAIL. 모듈을 찾을 수 없다는 오류.

- [ ] **Step 3: 기록기를 구현한다**

```ts
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { coverageKey, type CoverageItem } from './list-operations.js';

/** The global setup sets this to the directory where workers write what they tested. */
export const COVERAGE_DIR_ENV = 'OPENAPI_MATCHERS_COVERAGE_DIR';

/** What one test worker writes: the documented responses and the ones its tests checked. */
export interface CoverageFile {
  spec: string;
  output?: string;
  failOnUncovered?: boolean;
  operations: CoverageItem[];
  covered: CoverageItem[];
}

/**
 * Records the responses a worker's tests checked. Test files run in several workers, so each
 * recorder writes its own file, and the global teardown merges them.
 */
export class CoverageRecorder {
  private readonly file: string;
  private readonly covered = new Map<string, CoverageItem>();

  constructor(
    directory: string,
    private readonly base: Omit<CoverageFile, 'covered'>,
  ) {
    this.file = join(directory, `${process.pid}-${randomUUID()}.json`);
    this.write();
  }

  record(item: CoverageItem): void {
    const key = coverageKey(item);
    if (this.covered.has(key)) return;

    this.covered.set(key, item);
    this.write();
  }

  private write(): void {
    const file: CoverageFile = { ...this.base, covered: [...this.covered.values()] };
    writeFileSync(this.file, JSON.stringify(file));
  }
}
```

- [ ] **Step 4: 병합과 출력을 구현한다**

```ts
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { coverageKey, type CoverageItem } from './list-operations.js';
import { COVERAGE_DIR_ENV, type CoverageFile } from './recorder.js';

export interface CoverageReport {
  spec: string;
  total: number;
  covered: CoverageItem[];
  uncovered: CoverageItem[];
}

/** Creates the directory workers write to and passes it to them in an environment variable. */
export function startCoverage(): string {
  const directory = mkdtempSync(join(tmpdir(), 'openapi-matchers-'));
  process.env[COVERAGE_DIR_ENV] = directory;
  return directory;
}

/**
 * Merges what the workers wrote, prints a summary, writes the JSON report and removes the
 * directory. Throws when failOnUncovered is set and a documented response was not tested.
 */
export function finishCoverage(directory: string, log: (message: string) => void = console.log): void {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(join(directory, name), 'utf8')) as CoverageFile);

  rmSync(directory, { recursive: true, force: true });
  if (files.length === 0) return;

  const reports = buildReports(files);
  for (const report of reports) log(formatReport(report));

  const [first] = files as [CoverageFile];
  writeFileSync(resolve(first.output ?? 'openapi-coverage.json'), `${JSON.stringify({ specs: reports }, null, 2)}\n`);

  const missing = reports.reduce((sum, report) => sum + report.uncovered.length, 0);
  if (missing > 0 && files.some((file) => file.failOnUncovered)) {
    throw new Error(`OpenAPI coverage: ${missing} documented responses were not tested (failOnUncovered)`);
  }
}

/** Groups worker files by spec and works out which documented responses no test checked. */
export function buildReports(files: readonly CoverageFile[]): CoverageReport[] {
  const bySpec = new Map<string, { operations: Map<string, CoverageItem>; covered: Set<string> }>();

  for (const file of files) {
    const entry = bySpec.get(file.spec) ?? { operations: new Map(), covered: new Set<string>() };
    for (const item of file.operations) entry.operations.set(coverageKey(item), item);
    for (const item of file.covered) entry.covered.add(coverageKey(item));
    bySpec.set(file.spec, entry);
  }

  return [...bySpec].map(([spec, { operations, covered }]) => {
    const items = [...operations.values()];
    return {
      spec,
      total: items.length,
      covered: items.filter((item) => covered.has(coverageKey(item))),
      uncovered: items.filter((item) => !covered.has(coverageKey(item))),
    };
  });
}

export function formatReport(report: CoverageReport): string {
  const summary = `OpenAPI coverage (${report.spec}): ${report.covered.length}/${report.total} documented responses tested`;
  if (report.uncovered.length === 0) return summary;

  const lines = report.uncovered.map((item) => `  ${item.method} ${item.path} ${item.status}`);
  return [summary, 'Not tested:', ...lines].join('\n');
}
```

- [ ] **Step 5: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run test/coverage`
Expected: 2개 파일, 8개 테스트 통과.

- [ ] **Step 6: 커밋**

```bash
git add src/coverage/recorder.ts src/coverage/report.ts test/coverage/report.test.ts
git commit -m 'feat: 워커별 커버리지 기록과 병합 보고 추가'
```

---

### Task 6: 매처와 Vitest 진입점

`setupOpenApi`는 스펙을 읽어 모듈 상태에 넣고 매처를 등록한다. Vitest는 테스트 파일마다 모듈을 새로 읽으므로(`isolate` 기본값), setup 파일이 파일마다 다시 실행되고 상태도 파일마다 따로다.

매처 동작:
- `toSatisfyApiSpec`: 응답을 정규화한다. 요청 경로가 `ignorePaths`에 있으면 바로 통과한다. 검증 후 맞은 경로 템플릿이 `ignorePaths`에 있어도 통과한다. 상태 코드까지 맞았으면 커버리지에 기록한다. 호출별 `strict`가 setup의 값보다 우선한다.
- 지원하지 않는 응답 객체는 Plan 1의 `UnsupportedResponseError`를 그대로 던진다. 실패 메시지보다 원인이 분명하다.
- `toSatisfySchemaInApiSpec`: 스키마 이름이 문자열이 아니면 `TypeError`, 스펙에 없는 이름이면 Plan 1의 `SpecError`를 던진다.

**Files:**
- Create: `src/runtime/state.ts`
- Create: `src/runtime/matchers.ts`
- Create: `src/vitest/index.ts`
- Test: `test/vitest/matchers.test.ts`
- Test: `test/vitest/no-setup.test.ts`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

`test/vitest/matchers.test.ts`:

```ts
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { COVERAGE_DIR_ENV } from '../../src/coverage/recorder.js';
import { SpecError } from '../../src/spec/load-spec.js';
import type { NormalizedResponse } from '../../src/types.js';
import { setupOpenApi } from '../../src/vitest/index.js';
import { fixture } from '../helpers.js';

const petstore = fixture('petstore-30.yaml');
const response = (overrides: Partial<NormalizedResponse> = {}): NormalizedResponse => ({
  method: 'GET',
  url: '/pets/1',
  status: 200,
  headers: { 'content-type': 'application/json' },
  body: { id: 1, name: 'Rex' },
  ...overrides,
});

afterEach(() => {
  delete process.env[COVERAGE_DIR_ENV];
});

describe('toSatisfyApiSpec (Vitest)', () => {
  it('passes a documented response and fails one that does not match, with the errors in the message', () => {
    setupOpenApi({ spec: petstore });

    expect(response()).toSatisfyApiSpec();
    expect(() => expect(response({ body: { id: 'x' } })).toSatisfyApiSpec()).toThrow(
      [
        'expected GET /pets/1 → 200 to satisfy the API spec',
        '',
        '  $.name  is required but missing',
        '  $.id    must be integer, received "x" (string)',
        '',
        '  spec: petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json',
      ].join('\n'),
    );
  });

  it('works with .not', () => {
    setupOpenApi({ spec: petstore });

    expect(response({ status: 500, body: undefined, headers: {} })).not.toSatisfyApiSpec();
    expect(() => expect(response()).not.toSatisfyApiSpec()).toThrow(
      'expected GET /pets/1 → 200 not to satisfy the API spec, but it does',
    );
  });

  it('uses strict from setupOpenApi and lets a call turn it off', () => {
    setupOpenApi({ spec: petstore, strict: true });
    const extra = response({ body: { id: 1, name: 'Rex', secret: 'x' } });

    expect(() => expect(extra).toSatisfyApiSpec()).toThrow('$.secret  is not documented in the schema (strict)');
    expect(extra).toSatisfyApiSpec({ strict: false });
  });

  it('skips paths in ignorePaths, by request path or by path template', () => {
    setupOpenApi({ spec: petstore, ignorePaths: ['/health', '/pets/{petId}'] });

    expect(response({ url: '/health', body: 'ok' })).toSatisfyApiSpec();
    expect(response({ body: { id: 'x' } })).toSatisfyApiSpec();
    expect(() => expect(response({ url: '/pets', body: {} })).toSatisfyApiSpec()).toThrow('must be array');
  });

  it('throws the reason when the response object is not supported', () => {
    setupOpenApi({ spec: petstore });

    expect(() => expect({ foo: 1 }).toSatisfyApiSpec()).toThrow('Unsupported response object');
  });
});

describe('toSatisfySchemaInApiSpec (Vitest)', () => {
  it('checks a value against a schema in components.schemas', () => {
    setupOpenApi({ spec: petstore });

    expect({ id: 1, name: 'Rex' }).toSatisfySchemaInApiSpec('Pet');
    expect({ id: 1 }).not.toSatisfySchemaInApiSpec('Pet');
    expect(() => expect({ id: 1 }).toSatisfySchemaInApiSpec('Pet')).toThrow(
      [
        'expected value to satisfy the Pet schema in the API spec',
        '',
        '  $.name  is required but missing',
        '',
        '  spec: petstore-30.yaml#/components/schemas/Pet',
      ].join('\n'),
    );
  });

  it('throws a SpecError for a schema that is not in the spec', () => {
    setupOpenApi({ spec: petstore });

    expect(() => expect({}).toSatisfySchemaInApiSpec('Nope')).toThrow(SpecError);
  });
});

describe('coverage (Vitest)', () => {
  it('needs the global setup', () => {
    expect(() => setupOpenApi({ spec: petstore, coverage: true })).toThrow(
      "coverage needs the global setup of openapi-matchers. Add globalSetup: ['openapi-matchers/vitest/global'] to the Vitest config.",
    );
  });

  it('records each documented response a test checked, but not ignored paths', () => {
    const directory = mkdtempSync(join(tmpdir(), 'om-matchers-test-'));
    process.env[COVERAGE_DIR_ENV] = directory;
    setupOpenApi({ spec: petstore, coverage: true, ignorePaths: ['/pets/mine'] });

    expect(response()).toSatisfyApiSpec();
    expect(response({ status: 404, body: undefined, headers: {} })).toSatisfyApiSpec();
    expect(response({ url: '/pets/mine', body: [] })).toSatisfyApiSpec();

    const [file] = readdirSync(directory) as [string];
    const written = JSON.parse(readFileSync(join(directory, file), 'utf8'));

    expect(written.covered).toEqual([
      { path: '/pets/{petId}', method: 'GET', status: '200' },
      { path: '/pets/{petId}', method: 'GET', status: '404' },
    ]);
    expect(written.operations).toHaveLength(9);
  });
});
```

`test/vitest/no-setup.test.ts` (setup 없이 매처를 부르는 경우. 상태가 파일마다 따로라서 별도 파일로 둔다):

```ts
import { describe, expect, it } from 'vitest';

import '../../src/vitest/index.js';
import { toSatisfyApiSpec } from '../../src/runtime/matchers.js';

describe('matchers without setupOpenApi', () => {
  it('explain that setupOpenApi has to be called first', () => {
    expect(() => toSatisfyApiSpec({})).toThrow('toSatisfyApiSpec needs a spec. Call setupOpenApi() in a setup file first.');
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인한다**

Run: `./node_modules/.bin/vitest run test/vitest`
Expected: FAIL. `src/vitest/index.js`와 `src/runtime/matchers.js`를 찾을 수 없다는 오류.

- [ ] **Step 3: 상태를 구현한다**

```ts
import { resolve } from 'node:path';

import { listOperations } from '../coverage/list-operations.js';
import { COVERAGE_DIR_ENV, CoverageRecorder } from '../coverage/recorder.js';
import { loadSpec } from '../spec/load-spec.js';
import type { Spec } from '../types.js';
import { isIgnored, type IgnorePath } from './ignore-paths.js';

export interface OpenApiOptions {
  /** Path of the spec file (relative to the working directory) or the spec as an object. */
  spec: string | object;
  /** Treat response properties that the schema does not document as errors. Default false. */
  strict?: boolean;
  /** Report documented responses that no test checked. Needs the global setup of the runner. */
  coverage?: boolean | { failOnUncovered?: boolean; output?: string };
  /** Paths to skip in validation and coverage: path templates, request paths or patterns. */
  ignorePaths?: IgnorePath[];
}

export interface MatcherState {
  spec: Spec;
  strict: boolean;
  ignorePaths: IgnorePath[];
  recorder?: CoverageRecorder;
}

let state: MatcherState | undefined;

/**
 * Loads the spec and keeps the options for the matchers of this test file.
 * `globalSetupHint` tells the user what to add when coverage is on without the global setup.
 */
export function configure(options: OpenApiOptions, globalSetupHint: string): void {
  const spec = loadSpec(typeof options.spec === 'string' ? resolve(options.spec) : options.spec);
  const ignorePaths = options.ignorePaths ?? [];

  state = {
    spec,
    strict: options.strict ?? false,
    ignorePaths,
    ...(options.coverage ? { recorder: createRecorder(spec, options.coverage, ignorePaths, globalSetupHint) } : {}),
  };
}

export function getState(matcherName: string): MatcherState {
  if (!state) {
    throw new Error(`${matcherName} needs a spec. Call setupOpenApi() in a setup file first.`);
  }
  return state;
}

function createRecorder(
  spec: Spec,
  coverage: true | { failOnUncovered?: boolean; output?: string },
  ignorePaths: IgnorePath[],
  globalSetupHint: string,
): CoverageRecorder {
  const directory = process.env[COVERAGE_DIR_ENV];
  if (!directory) {
    throw new Error(`coverage needs the global setup of openapi-matchers. Add ${globalSetupHint}.`);
  }

  const settings = coverage === true ? {} : coverage;
  const operations = listOperations(spec).filter((item) => !isIgnored(ignorePaths, item.path));

  return new CoverageRecorder(directory, { spec: spec.name, ...settings, operations });
}
```

- [ ] **Step 4: 매처를 구현한다**

```ts
import { normalizeResponse } from '../response/normalize-response.js';
import type { ValidateOptions } from '../types.js';
import { validateResponse } from '../validate/validate-response.js';
import { validateSchema } from '../validate/validate-schema.js';
import { describeResponse, formatErrorList } from './failure-message.js';
import { isIgnored, pathnameOf } from './ignore-paths.js';
import { getState } from './state.js';

export interface MatcherResult {
  pass: boolean;
  message: () => string;
}

/** expect(response).toSatisfyApiSpec(): the response is documented and its body matches. */
export function toSatisfyApiSpec(received: unknown, options: ValidateOptions = {}): MatcherResult {
  const state = getState('toSatisfyApiSpec');
  const response = normalizeResponse(received);
  const subject = describeResponse(response);
  const ignored: MatcherResult = {
    pass: true,
    message: () => `expected ${subject} not to satisfy the API spec, but its path is in ignorePaths`,
  };

  if (isIgnored(state.ignorePaths, pathnameOf(response.url))) return ignored;

  const result = validateResponse(state.spec, response, { strict: options.strict ?? state.strict });
  const { match } = result;

  if (match && isIgnored(state.ignorePaths, match.pathTemplate)) return ignored;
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

- [ ] **Step 5: Vitest 진입점을 구현한다**

`declare module 'vitest'`의 타입 매개변수는 Vitest 5의 `Matchers` 선언과 똑같아야 합쳐진다.

```ts
import { expect } from 'vitest';

import { toSatisfyApiSpec, toSatisfySchemaInApiSpec } from '../runtime/matchers.js';
import { configure, type OpenApiOptions } from '../runtime/state.js';
import type { ValidateOptions } from '../types.js';

export type { OpenApiOptions };

/** Loads the spec and registers toSatisfyApiSpec and toSatisfySchemaInApiSpec. Call it in a setup file. */
export function setupOpenApi(options: OpenApiOptions): void {
  configure(options, "globalSetup: ['openapi-matchers/vitest/global'] to the Vitest config");
  expect.extend({ toSatisfyApiSpec, toSatisfySchemaInApiSpec });
}

declare module 'vitest' {
  interface Matchers<R extends void | Promise<void> = void | Promise<void>, T = unknown> {
    toSatisfyApiSpec(options?: ValidateOptions): R;
    toSatisfySchemaInApiSpec(schemaName: string, options?: ValidateOptions): R;
  }
}
```

- [ ] **Step 6: 통과와 타입을 확인한다**

Run: `./node_modules/.bin/vitest run test/vitest && ./node_modules/.bin/tsc -p .`
Expected: 2개 파일, 10개 테스트 통과. tsc 오류 없음(테스트의 `expect(...).toSatisfyApiSpec()` 호출이 타입 검사를 통과해야 한다).

참고: Ajv는 `required` 오류를 속성 오류보다 먼저 낸다. 그래서 첫 테스트의 메시지에서 `$.name`이 `$.id`보다 앞에 온다.

- [ ] **Step 7: 커밋**

```bash
git add src/runtime/state.ts src/runtime/matchers.ts src/vitest/index.ts test/vitest/matchers.test.ts test/vitest/no-setup.test.ts
git commit -m 'feat: toSatisfyApiSpec·toSatisfySchemaInApiSpec 매처와 Vitest 진입점 추가'
```

---

### Task 7: Vitest 전역 setup과 실제 실행 e2e

실제 Vitest 프로세스를 띄워 작은 프로젝트(`test/fixtures/vitest-project`)를 돌린다. 테스트 파일 두 개가 서로 다른 워커에서 각각 응답 하나씩 검증하고, 보고서에 둘 다 합쳐지는지 본다. forks와 threads 두 풀 모두 확인한다. 바깥 Vitest의 `VITEST*` 환경 변수는 빼고 넘긴다.

**Files:**
- Create: `src/vitest/global.ts`
- Create: `test/fixtures/vitest-project/vitest.config.ts`
- Create: `test/fixtures/vitest-project/setup.ts`
- Create: `test/fixtures/vitest-project/pets.check.ts`
- Create: `test/fixtures/vitest-project/pet.check.ts`
- Test: `test/vitest/coverage-e2e.test.ts`

- [ ] **Step 1: e2e 프로젝트를 만든다**

`test/fixtures/vitest-project/vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config';

// A project that the e2e test runs with a real Vitest, to check coverage across workers.
export default defineConfig({
  test: {
    include: ['*.check.ts'],
    setupFiles: ['./setup.ts'],
    globalSetup: ['../../../src/vitest/global.ts'],
  },
});
```

`test/fixtures/vitest-project/setup.ts`:

```ts
import { setupOpenApi } from '../../../src/vitest/index.js';

setupOpenApi({
  spec: '../petstore-30.yaml',
  coverage: { output: process.env.OM_OUTPUT, failOnUncovered: process.env.OM_FAIL_ON_UNCOVERED === '1' },
});
```

`test/fixtures/vitest-project/pets.check.ts`:

```ts
import { expect, it } from 'vitest';

it('lists pets', () => {
  expect({ method: 'GET', url: '/pets', status: 200, headers: { 'content-type': 'application/json' }, body: [] }).toSatisfyApiSpec();
});
```

`test/fixtures/vitest-project/pet.check.ts` (서버 기본 경로 `/v1`이 붙은 URL도 같은 템플릿으로 기록되는지 본다):

```ts
import { expect, it } from 'vitest';

it('gets a pet', () => {
  expect({ method: 'GET', url: '/v1/pets/1', status: 200, headers: { 'content-type': 'application/json' }, body: { id: 1, name: 'Rex' } }).toSatisfyApiSpec();
});
```

- [ ] **Step 2: 실패하는 e2e 테스트를 쓴다**

```ts
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const project = fileURLToPath(new URL('../fixtures/vitest-project', import.meta.url));
const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));

/** Runs the fixture project with a real Vitest, outside this test run. */
function runProject(pool: 'forks' | 'threads', env: Record<string, string> = {}) {
  const output = join(mkdtempSync(join(tmpdir(), 'om-e2e-')), 'coverage.json');
  const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST')));
  const run = spawnSync(process.execPath, [vitest, 'run', `--pool=${pool}`], {
    cwd: project,
    env: { ...cleanEnv, ...env, OM_OUTPUT: output },
    encoding: 'utf8',
  });

  return { status: run.status, stdout: run.stdout + run.stderr, output };
}

describe('coverage with a real Vitest run', () => {
  it.each(['forks', 'threads'] as const)('merges what the test files in %s checked', (pool) => {
    const run = runProject(pool);
    const report = JSON.parse(readFileSync(run.output, 'utf8'));

    expect(run.status).toBe(0);
    expect(run.stdout).toContain('OpenAPI coverage (petstore-30.yaml): 2/10 documented responses tested');
    expect(report.specs[0].covered).toEqual([
      { path: '/pets', method: 'GET', status: '200' },
      { path: '/pets/{petId}', method: 'GET', status: '200' },
    ]);
  });

  it('fails the run with failOnUncovered', () => {
    const run = runProject('forks', { OM_FAIL_ON_UNCOVERED: '1' });

    expect(run.status).not.toBe(0);
    expect(run.stdout).toContain('8 documented responses were not tested (failOnUncovered)');
  });
});
```

- [ ] **Step 3: 테스트가 실패하는지 확인한다**

Run: `./node_modules/.bin/vitest run test/vitest/coverage-e2e.test.ts`
Expected: FAIL. 안쪽 Vitest가 `../../../src/vitest/global.ts`를 찾지 못해 종료 코드가 0이 아니다.

- [ ] **Step 4: 전역 setup을 구현한다**

Vitest의 `globalSetup`은 기본 내보내기 함수가 정리 함수를 돌려주는 형태를 지원한다. setup은 워커를 만들기 전에 실행되므로, 여기서 설정한 환경 변수를 워커가 받는다.

```ts
import { finishCoverage, startCoverage } from '../coverage/report.js';

/** Vitest globalSetup: collects what every worker tested and reports coverage at the end. */
export default function setup(): () => void {
  const directory = startCoverage();
  return () => finishCoverage(directory);
}
```

- [ ] **Step 5: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run test/vitest/coverage-e2e.test.ts`
Expected: 3개 테스트 통과.

직접 눈으로도 확인한다.

Run: `cd test/fixtures/vitest-project && OM_FAIL_ON_UNCOVERED=1 node ../../../node_modules/vitest/vitest.mjs run; echo exit=$?; cd -`
Expected: `OpenAPI coverage (petstore-30.yaml): 2/10 documented responses tested`와 미검증 8개 목록이 나오고, `error during close`와 함께 `8 documented responses were not tested (failOnUncovered)` 오류가 찍힌 뒤 `exit=1`. 작업 디렉터리에 생긴 `openapi-coverage.json`은 `.gitignore`에 들어 있다. 확인 후 지운다(`rm test/fixtures/vitest-project/openapi-coverage.json`).

- [ ] **Step 6: 커밋**

```bash
git add src/vitest/global.ts test/fixtures/vitest-project test/vitest/coverage-e2e.test.ts
git commit -m 'feat: Vitest 전역 setup으로 워커 커버리지 합치기'
```

---

### Task 8: Jest 진입점

Jest 진입점은 Jest가 넣어 주는 전역 `expect`에 매처를 등록한다. 테스트에서는 Jest 30의 `expect` 패키지를 `vi.stubGlobal`로 전역에 넣어 확인한다.

타입은 두 곳에 선언한다.
- `declare module 'expect'`: `@jest/globals`에서 `expect`를 가져오는 사용자용. 이 선언 위에 `import type {} from 'expect'`가 있어야 TypeScript 7이 모듈을 찾는다(없으면 TS2664 "Invalid module name in augmentation").
- `declare global { namespace jest { ... } }`: `@types/jest` 전역 `expect`를 쓰는 사용자용. jest-openapi 사용자 대부분이 이쪽이다.

**Files:**
- Create: `src/jest/index.ts`
- Create: `src/jest/global-setup.ts`
- Create: `src/jest/global-teardown.ts`
- Test: `test/jest/matchers.test.ts`
- Test: `test/jest/global.test.ts`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

`test/jest/matchers.test.ts`:

```ts
import { expect as jestExpect } from 'expect';
import { afterEach, describe, expect, it, vi } from 'vitest';

import jestOpenAPI, { setupOpenApi } from '../../src/jest/index.js';
import type { NormalizedResponse } from '../../src/types.js';
import { fixture } from '../helpers.js';

const petstore = fixture('petstore-30.yaml');
const response = (overrides: Partial<NormalizedResponse> = {}): NormalizedResponse => ({
  method: 'GET',
  url: '/pets/1',
  status: 200,
  headers: { 'content-type': 'application/json' },
  body: { id: 1, name: 'Rex' },
  ...overrides,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('openapi-matchers/jest', () => {
  it('registers the matchers on the Jest expect the jest-openapi way', () => {
    vi.stubGlobal('expect', jestExpect);
    jestOpenAPI(petstore);

    jestExpect(response()).toSatisfyApiSpec();
    jestExpect({ id: 1, name: 'Rex' }).toSatisfySchemaInApiSpec('Pet');
    expect(() => jestExpect(response({ body: { id: 1 } })).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
    expect(() => jestExpect(response()).not.toSatisfyApiSpec()).toThrow('not to satisfy the API spec, but it does');
  });

  it('takes the same options as the Vitest setup', () => {
    vi.stubGlobal('expect', jestExpect);
    setupOpenApi({ spec: petstore, strict: true });

    expect(() => jestExpect(response({ body: { id: 1, name: 'Rex', secret: 1 } })).toSatisfyApiSpec()).toThrow(
      'is not documented in the schema (strict)',
    );
  });

  it('explains how to set up coverage for Jest', () => {
    vi.stubGlobal('expect', jestExpect);

    expect(() => setupOpenApi({ spec: petstore, coverage: true })).toThrow(
      "Add globalSetup: 'openapi-matchers/jest/global-setup' and globalTeardown: 'openapi-matchers/jest/global-teardown' to the Jest config.",
    );
  });

  it('says so when there is no Jest expect', () => {
    vi.stubGlobal('expect', undefined);

    expect(() => jestOpenAPI(petstore)).toThrow('openapi-matchers/jest needs the global expect of Jest.');
  });
});
```

`test/jest/global.test.ts`:

```ts
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { COVERAGE_DIR_ENV, CoverageRecorder } from '../../src/coverage/recorder.js';
import globalSetup from '../../src/jest/global-setup.js';
import globalTeardown from '../../src/jest/global-teardown.js';

afterEach(() => {
  delete process.env[COVERAGE_DIR_ENV];
  vi.restoreAllMocks();
});

describe('Jest global setup and teardown', () => {
  it('create the coverage directory and report from it', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const output = join(mkdtempSync(join(tmpdir(), 'om-jest-global-')), 'coverage.json');

    globalSetup();
    const directory = process.env[COVERAGE_DIR_ENV] as string;
    new CoverageRecorder(directory, { spec: 'api.yaml', output, operations: [{ path: '/pets', method: 'GET', status: '200' }] });
    globalTeardown();

    expect(JSON.parse(readFileSync(output, 'utf8')).specs[0].uncovered).toHaveLength(1);
    expect(existsSync(directory)).toBe(false);
  });

  it('teardown does nothing without the setup', () => {
    expect(() => globalTeardown()).not.toThrow();
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인한다**

Run: `./node_modules/.bin/vitest run test/jest`
Expected: FAIL. `src/jest/index.js` 등을 찾을 수 없다는 오류.

- [ ] **Step 3: Jest 진입점을 구현한다**

```ts
import type {} from 'expect';
import { toSatisfyApiSpec, toSatisfySchemaInApiSpec } from '../runtime/matchers.js';
import { configure, type OpenApiOptions } from '../runtime/state.js';
import type { ValidateOptions } from '../types.js';

export type { OpenApiOptions };

interface JestExpect {
  extend(matchers: Record<string, (...args: never[]) => unknown>): void;
}

/** Loads the spec and registers toSatisfyApiSpec and toSatisfySchemaInApiSpec. Call it in a setup file. */
export function setupOpenApi(options: OpenApiOptions): void {
  configure(
    options,
    "globalSetup: 'openapi-matchers/jest/global-setup' and globalTeardown: 'openapi-matchers/jest/global-teardown' to the Jest config",
  );
  jestExpect().extend({ toSatisfyApiSpec, toSatisfySchemaInApiSpec });
}

/** The jest-openapi way: jestOpenAPI(path.resolve('openapi.yaml')) or jestOpenAPI(specObject). */
export default function jestOpenAPI(spec: string | object): void {
  setupOpenApi({ spec });
}

function jestExpect(): JestExpect {
  const candidate = (globalThis as { expect?: Partial<JestExpect> }).expect;

  if (typeof candidate?.extend !== 'function') {
    throw new Error('openapi-matchers/jest needs the global expect of Jest. Call it from a test file or a setupFilesAfterEnv file.');
  }
  return candidate as JestExpect;
}

declare module 'expect' {
  interface Matchers<R extends void | Promise<void>, T = unknown> {
    toSatisfyApiSpec(options?: ValidateOptions): R;
    toSatisfySchemaInApiSpec(schemaName: string, options?: ValidateOptions): R;
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace jest {
    interface Matchers<R, T = {}> {
      toSatisfyApiSpec(options?: ValidateOptions): R;
      toSatisfySchemaInApiSpec(schemaName: string, options?: ValidateOptions): R;
    }
  }
}
```

- [ ] **Step 4: 전역 setup과 teardown을 구현한다**

`src/jest/global-setup.ts`:

```ts
import { startCoverage } from '../coverage/report.js';

/** Jest globalSetup: makes the directory where workers record what they tested. */
export default function globalSetup(): void {
  startCoverage();
}
```

`src/jest/global-teardown.ts`:

```ts
import { finishCoverage } from '../coverage/report.js';
import { COVERAGE_DIR_ENV } from '../coverage/recorder.js';

/** Jest globalTeardown: merges what the workers recorded and reports coverage. */
export default function globalTeardown(): void {
  const directory = process.env[COVERAGE_DIR_ENV];
  if (directory) finishCoverage(directory);
}
```

- [ ] **Step 5: 통과와 타입을 확인한다**

Run: `./node_modules/.bin/vitest run test/jest && ./node_modules/.bin/tsc -p .`
Expected: 2개 파일, 6개 테스트 통과. tsc 오류 없음.

- [ ] **Step 6: `@types/jest` 전역 타입을 확인한다 (커밋하지 않는 임시 확인)**

```bash
npm i --no-save @types/jest@30
cat > types-jest-check.ts <<'EOF'
/// <reference types="jest" />
import './src/jest/index.js';

expect({}).toSatisfyApiSpec();
expect({}).toSatisfyApiSpec({ strict: false });
expect({}).not.toSatisfySchemaInApiSpec('Pet');
// @ts-expect-error the schema name is required
expect({}).toSatisfySchemaInApiSpec();
EOF
echo '{ "extends": "./tsconfig.json", "include": ["types-jest-check.ts", "src"] }' > tsconfig.jest-check.json
./node_modules/.bin/tsc -p tsconfig.jest-check.json; echo tsc=$?
rm types-jest-check.ts tsconfig.jest-check.json
npm prune
```

Expected: `tsc=0`. `@ts-expect-error` 줄에서 오류가 나야 0이 나오므로, 매처 타입이 `any`가 아니라 실제로 잡힌다는 뜻이다.

- [ ] **Step 7: 커밋**

```bash
git add src/jest test/jest
git commit -m 'feat: Jest 진입점과 jest-openapi 호환 jestOpenAPI 추가'
```

---

### Task 9: 전체 확인

- [ ] **Step 1: 전체 테스트와 타입 검사**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 20개 파일, 136개 테스트 통과. tsc 오류 없음.

- [ ] **Step 2: 작업 트리 확인**

Run: `git status --short`
Expected: 출력 없음. e2e가 만든 파일(`openapi-coverage.json`, `test/fixtures/vitest-project/node_modules`)은 `.gitignore`에 걸려 보이지 않아야 한다.
