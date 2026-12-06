# openapi-matchers 배포 준비 구현 계획 (Plan 3/4)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 사용자가 `npm install openapi-matchers`로 받아 Vitest와 Jest에서 바로 쓸 수 있는 상태로 만든다. ESM/CJS 빌드와 타입, `exports`, 묶은 패키지를 실제 Vitest·Jest 프로젝트에 설치해 돌리는 검사, CI, README까지가 범위다.

**Architecture:** tsdown이 진입점 6개를 ESM(`.mjs`)과 CJS(`.cjs`)로 빌드하고, 형식마다 타입 파일(`.d.mts`, `.d.cts`)을 만든다. `package.json`의 `exports`는 진입점마다 `import`/`require` 조건을 둔다. `e2e/`에는 사용자 프로젝트 두 개(Vitest, Jest)가 있고, `e2e/run.mjs`가 `npm pack`으로 묶은 패키지를 임시 디렉터리의 이 프로젝트들에 설치해 테스트·커버리지·타입 검사를 돌린다.

**Tech Stack:** tsdown 0.23, publint 0.3, @arethetypeswrong/cli 0.18. 사용자 프로젝트 검사에는 Vitest 5, Jest 29/30, TypeScript 5를 설치해 쓴다.

**설계 문서:** `docs/specs/2026-12-06-openapi-matchers-design.md`
**이전 계획:** Plan 1 `docs/plans/2026-12-06-core-engine.md`, Plan 2 `docs/plans/2026-12-06-runner-integration.md` (둘 다 master에 병합됨)

**검증 상태:** 이 계획의 코드는 작성 전에 master(`85af9a5`) 복사본에서 그대로 실행해 확인했다(2026-12-06).
- 단위 테스트: 20개 파일, 159개 테스트 통과, `tsc` 통과. Node 22.23과 Node 24.19 둘 다.
- `npm run lint:package`(publint, attw): 문제 없음. node16(CJS·ESM)과 bundler 해석이 모든 진입점에서 통과한다.
- `npm run test:package`: 7개 검사 통과. Jest 30과 Jest 29, Node 22와 24에서 각각 확인했다.
- 계획에 넣지 않고 손으로 확인한 것:
  - Jest 테스트 파일이 실제로 서로 다른 워커 프로세스(pid가 다름)에서 돌고, 커버리지가 합쳐진다.
  - pnpm(12.21)으로 설치한 Jest 사용자 프로젝트에서도 테스트와 `skipLibCheck: false` 타입 검사가 통과한다. 선택 peer인 `expect`를 pnpm이 연결한다.
  - TypeScript 7로 사용자 프로젝트를 타입 검사해도 통과한다.
- CI 워크플로는 로컬에서 돌릴 수 없어서 YAML 구문만 확인했다. 원격 저장소에 올린 뒤 첫 실행에서 확인한다. Node 26도 이때 처음 확인한다.

## 전체 계획 구성 (Plan 4 추가)

처음에는 3개 계획으로 나눴지만, Plan 3에 들어갈 일이 성격이 다른 두 묶음이라 나눴다.
- **Plan 3 (이 문서):** 배포 준비. 빌드, `exports`, 묶은 패키지 검사, CI, README, LICENSE.
- **Plan 4:** 원본 jest-openapi 테스트 이식(호환성, `NOTICE`), 남은 원본 이슈 회귀(#216, #296 등), Express·Playwright·Nest 연동 예제, 공개된 대형 스펙 검증, watch 모드 커버리지, 리뷰에서 미룬 Minor 항목.

## 설계 문서와 달라진 점

계획을 쓰면서 실제로 돌려 보고 바꾼 결정이다. 설계 문서도 같이 고쳤다.

1. **빌드 도구를 tsup에서 tsdown으로 바꿨다.** tsup 9의 타입 생성(rollup-plugin-dts)은 TypeScript 컴파일러 API가 필요한데, TypeScript 7에는 그 API가 없다. 호환 패키지 `@typescript/typescript6`를 설치해도 다른 곳에서 `parseJsonConfigFileContent is not a function`으로 실패했다. tsdown은 TypeScript 7 환경에서 형식별 타입 파일까지 문제없이 만든다.
2. **지원 Node 버전을 22.12 이상으로 정했다.** Node 20은 2026년 4월에 지원이 끝났고, 개발 도구(tsdown, Vitest 5)도 Node 22 이상을 요구한다.
3. **공개 타입 `Spec`에서 `ajv`를 뺐다.** 묶은 패키지를 `moduleResolution: NodeNext`, `skipLibCheck: false`인 사용자 프로젝트에서 타입 검사하니 `Cannot use namespace 'Ajv2020' as a type`으로 실패했다. Ajv의 CJS 기본 내보내기 타입 문제다. 내부에서는 이미 `spec.compile`만 쓰므로 공개 타입에서 빼도 기능은 그대로다. 할 일 "공개 Spec 타입에서 ajv 숨길지 결정"이 이것으로 정리된다.
4. **Jest `setupOpenApi`에 `expect` 옵션을 추가했다.** `injectGlobals: false`인 Jest에는 전역 `expect`가 없어서 매처를 등록할 곳이 없었다(Plan 2 리뷰 지적). `@jest/globals`의 `expect`를 넘기면 된다. 실제 Jest로 확인했다.
5. **peer 의존성 범위를 정했다.** `vitest >=5`, `jest >=29`, `expect >=29`이고 모두 선택(optional)이다. Vitest 3·4는 `Matchers` 타입 매개변수가 Vitest 5와 달라서(`Matchers<T>`와 `Matchers<R, T>`), 한 타입 선언으로 같이 지원할 수 없다. Jest 29와 30은 `expect`의 `Matchers` 선언이 같아서 둘 다 지원한다.
6. **`NOTICE`는 아직 넣지 않는다.** 원본에서 옮긴 코드나 테스트가 아직 없다. Plan 4에서 원본 테스트를 이식할 때 넣는다.

## 파일 구조

```
src/types.ts                       (수정) Spec에서 ajv 제거
src/spec/load-spec.ts              (수정) 반환 객체에서 ajv 제거
src/jest/index.ts                  (수정) setupOpenApi의 expect 옵션
test/spec/load-spec.test.ts        (수정) spec.ajv.compile → spec.compile
test/validate/format-errors.test.ts (수정) 같음
test/jest/matchers.test.ts         (수정) expect 옵션 테스트
tsdown.config.ts                   빌드 설정
vitest.config.ts                   단위 테스트에서 e2e/ 제외
package.json                       exports, files, engines, peer, scripts
e2e/run.mjs                        묶은 패키지로 사용자 프로젝트를 돌리는 검사
e2e/shared/                        공용 스펙(openapi.yaml, owner.yaml)과 작은 API 서버
e2e/vitest/                        Vitest 사용자 프로젝트 (ESM, TypeScript)
e2e/jest/                          Jest 사용자 프로젝트 (CJS, JavaScript + 타입 검사용 .ts)
.github/workflows/ci.yml           CI
LICENSE, README.md
```

---

### Task 1: Jest `injectGlobals: false` 지원

**Files:**
- Modify: `src/jest/index.ts`
- Test: `test/jest/matchers.test.ts`

- [ ] **Step 1: 실패하는 테스트를 쓴다**

`test/jest/matchers.test.ts`에서 `it('says so when there is no Jest expect', () => {` 바로 앞에 다음 테스트를 넣는다.

```ts
  it('registers on the expect it is given, for injectGlobals: false', () => {
    vi.stubGlobal('expect', undefined);
    setupOpenApi({ spec: petstore, expect: jestExpect });

    jestExpect(response()).toSatisfyApiSpec();
    expect(() => jestExpect(response({ body: { id: 1 } })).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
  });

```

- [ ] **Step 2: 테스트가 실패하는지 확인한다**

Run: `./node_modules/.bin/vitest run test/jest/matchers.test.ts`
Expected: FAIL 1개. `openapi-matchers/jest needs the global expect of Jest.` 오류. 아직 `expect` 옵션을 쓰지 않기 때문이다.

- [ ] **Step 3: 구현한다**

`src/jest/index.ts` 전체를 다음으로 바꾼다.

```ts
import type {} from 'expect';
import { toSatisfyApiSpec, toSatisfySchemaInApiSpec } from '../runtime/matchers.js';
import { configure, type OpenApiOptions } from '../runtime/state.js';
import type { ValidateOptions } from '../types.js';

export type { OpenApiOptions };

export interface JestExpect {
  extend(matchers: Record<string, (...args: never[]) => unknown>): void;
}

export interface JestOpenApiOptions extends OpenApiOptions {
  /**
   * The expect to register the matchers on. Defaults to the global expect of Jest. With
   * `injectGlobals: false`, pass the expect from '@jest/globals'.
   */
  expect?: JestExpect;
}

/** Loads the spec and registers toSatisfyApiSpec and toSatisfySchemaInApiSpec. Call it in a setup file. */
export function setupOpenApi(options: JestOpenApiOptions): void {
  const { expect, ...openApiOptions } = options;

  configure(
    openApiOptions,
    "globalSetup: 'openapi-matchers/jest/global-setup' and globalTeardown: 'openapi-matchers/jest/global-teardown' to the Jest config",
  );
  (expect ?? globalJestExpect()).extend({ toSatisfyApiSpec, toSatisfySchemaInApiSpec });
}

/** The jest-openapi way: jestOpenAPI(path.resolve('openapi.yaml')) or jestOpenAPI(specObject). */
export default function jestOpenAPI(spec: string | object): void {
  setupOpenApi({ spec });
}

function globalJestExpect(): JestExpect {
  const candidate = (globalThis as { expect?: Partial<JestExpect> }).expect;

  if (typeof candidate?.extend !== 'function') {
    throw new Error(
      'openapi-matchers/jest needs the global expect of Jest. Call it from a test file or a setupFilesAfterEnv file, ' +
        "or with injectGlobals: false pass it: setupOpenApi({ spec, expect }) with expect from '@jest/globals'.",
    );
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

- [ ] **Step 4: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run test/jest && ./node_modules/.bin/tsc -p .`
Expected: 2개 파일, 7개 테스트 통과. tsc 오류 없음.

- [ ] **Step 5: 커밋**

```bash
git add src/jest/index.ts test/jest/matchers.test.ts
git commit -m 'feat: Jest injectGlobals false에서도 쓰도록 setupOpenApi에 expect 옵션 추가'
```

---

### Task 2: 공개 `Spec` 타입에서 `ajv` 빼기

동작은 바뀌지 않는 정리다. 이 변경이 필요한 이유(사용자 프로젝트의 타입 검사 실패)는 Task 4의 타입 검사가 확인한다.

**Files:**
- Modify: `src/types.ts:1`, `src/types.ts:24`
- Modify: `src/spec/load-spec.ts:60`
- Modify: `test/spec/load-spec.test.ts:34`
- Modify: `test/validate/format-errors.test.ts:66`

- [ ] **Step 1: 타입에서 지운다**

`src/types.ts`에서 다음 두 줄을 지운다.

```ts
import type Ajv2020 from 'ajv/dist/2020.js';
```

```ts
  readonly ajv: Ajv2020;
```

`src/spec/load-spec.ts`에서 `loadSpec`이 돌려주는 객체의 `    ajv,` 줄을 지운다(지역 변수 `ajv`는 `compileSchema`가 계속 쓴다).

- [ ] **Step 2: 테스트의 직접 호출을 바꾼다**

`test/spec/load-spec.test.ts`와 `test/validate/format-errors.test.ts`에서 `spec.ajv.compile(`을 `spec.compile(`로 바꾼다(각 파일에 한 곳).

- [ ] **Step 3: 확인한다**

Run: `grep -rn "\.ajv\b" src test; ./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: grep 출력 없음. 20개 파일, 159개 테스트 통과. tsc 오류 없음.

- [ ] **Step 4: 커밋**

```bash
git add src/types.ts src/spec/load-spec.ts test/spec/load-spec.test.ts test/validate/format-errors.test.ts
git commit -m 'refactor: 공개 Spec 타입에서 ajv 빼기 (사용자 타입 검사 오류 방지)'
```

---

### Task 3: 빌드와 `package.json`

**Files:**
- Create: `tsdown.config.ts`
- Modify: `package.json`, `package-lock.json`

- [ ] **Step 1: 개발 도구를 설치한다**

Run: `npm i -D tsdown@^0.23.8 publint@^0.3.25 @arethetypeswrong/cli@^0.18.5`

- [ ] **Step 2: 빌드 설정을 만든다**

```ts
import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'vitest/index': 'src/vitest/index.ts',
    'vitest/global': 'src/vitest/global.ts',
    'jest/index': 'src/jest/index.ts',
    'jest/global-setup': 'src/jest/global-setup.ts',
    'jest/global-teardown': 'src/jest/global-teardown.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  platform: 'node',
  target: 'node20',
});
```

- [ ] **Step 3: `package.json`을 고친다**

설치한 버전이 들어간 `devDependencies`는 그대로 두고, 나머지를 아래와 같게 맞춘다. 최종 파일은 다음과 같다. `test:package` 스크립트가 쓰는 `e2e/run.mjs`는 Task 4에서 만든다.

```json
{
  "name": "openapi-matchers",
  "version": "0.0.0",
  "description": "Vitest and Jest matchers that check HTTP responses against an OpenAPI 3.0/3.1 document",
  "license": "MIT",
  "type": "module",
  "main": "./dist/index.cjs",
  "module": "./dist/index.mjs",
  "types": "./dist/index.d.cts",
  "exports": {
    ".": {
      "import": {
        "types": "./dist/index.d.mts",
        "default": "./dist/index.mjs"
      },
      "require": {
        "types": "./dist/index.d.cts",
        "default": "./dist/index.cjs"
      }
    },
    "./vitest": {
      "import": {
        "types": "./dist/vitest/index.d.mts",
        "default": "./dist/vitest/index.mjs"
      },
      "require": {
        "types": "./dist/vitest/index.d.cts",
        "default": "./dist/vitest/index.cjs"
      }
    },
    "./vitest/global": {
      "import": {
        "types": "./dist/vitest/global.d.mts",
        "default": "./dist/vitest/global.mjs"
      },
      "require": {
        "types": "./dist/vitest/global.d.cts",
        "default": "./dist/vitest/global.cjs"
      }
    },
    "./jest": {
      "import": {
        "types": "./dist/jest/index.d.mts",
        "default": "./dist/jest/index.mjs"
      },
      "require": {
        "types": "./dist/jest/index.d.cts",
        "default": "./dist/jest/index.cjs"
      }
    },
    "./jest/global-setup": {
      "import": {
        "types": "./dist/jest/global-setup.d.mts",
        "default": "./dist/jest/global-setup.mjs"
      },
      "require": {
        "types": "./dist/jest/global-setup.d.cts",
        "default": "./dist/jest/global-setup.cjs"
      }
    },
    "./jest/global-teardown": {
      "import": {
        "types": "./dist/jest/global-teardown.d.mts",
        "default": "./dist/jest/global-teardown.mjs"
      },
      "require": {
        "types": "./dist/jest/global-teardown.d.cts",
        "default": "./dist/jest/global-teardown.cjs"
      }
    },
    "./package.json": "./package.json"
  },
  "files": [
    "dist"
  ],
  "sideEffects": false,
  "engines": {
    "node": ">=22.12"
  },
  "scripts": {
    "build": "tsdown",
    "test": "vitest run",
    "test:package": "node e2e/run.mjs",
    "typecheck": "tsc -p .",
    "lint:package": "publint && attw --pack . --profile node16",
    "prepublishOnly": "npm run build"
  },
  "dependencies": {
    "ajv": "^8.20.0",
    "ajv-formats": "^3.0.1",
    "yaml": "^2.9.1"
  },
  "peerDependencies": {
    "expect": ">=29",
    "jest": ">=29",
    "vitest": ">=5"
  },
  "peerDependenciesMeta": {
    "vitest": {
      "optional": true
    },
    "jest": {
      "optional": true
    },
    "expect": {
      "optional": true
    }
  },
  "devDependencies": {
    "@arethetypeswrong/cli": "^0.18.5",
    "@types/node": "^22.20.7",
    "@types/supertest": "^7.2.1",
    "axios": "^1.22.0",
    "expect": "^30.5.2",
    "publint": "^0.3.25",
    "supertest": "^7.3.2",
    "tsdown": "^0.23.8",
    "typescript": "^7.0.2",
    "vitest": "^5.1.2"
  }
}
```

- [ ] **Step 4: 빌드하고 결과를 확인한다**

Run: `npm run build && find dist -name '*.mjs' -path '*/*' | sort && ls dist/vitest dist/jest`
Expected: 오류 없이 빌드된다. `dist/index.{mjs,cjs,d.mts,d.cts}`, `dist/vitest/{index,global}.*`, `dist/jest/{index,global-setup,global-teardown}.*`가 형식마다 생기고, 공유 코드는 해시가 붙은 청크 파일로 나온다. `dist/vitest/index.cjs`가 1 kB 안팎이어야 한다(Vitest가 번들에 들어가지 않았다는 뜻. `vitest`가 peer 의존성이라 외부로 남는다).

`dist/jest/index.d.cts`를 열어 `declare module 'expect'`와 `declare global { namespace jest`가 남아 있는지 본다.

- [ ] **Step 5: 패키지 검사를 돌린다**

Run: `npm run lint:package`
Expected: publint가 `All good!`. attw 표에서 모든 진입점이 node16(from CJS)·node16(from ESM)·bundler 모두 🟢. node10 열은 무시된다(`--profile node16`). 종료 코드 0.

- [ ] **Step 6: 단위 테스트가 그대로인지 본다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 20개 파일, 159개 테스트 통과. tsc 오류 없음. `dist/`는 `.gitignore`에 있다.

- [ ] **Step 7: 커밋**

```bash
git add tsdown.config.ts package.json package-lock.json
git commit -m 'build: tsdown으로 ESM·CJS와 타입 빌드, exports와 peer 의존성 정리'
```

---

### Task 4: 묶은 패키지로 사용자 프로젝트 돌리기

`e2e/run.mjs`는 빌드 → `npm pack` → 임시 디렉터리에 `e2e/shared`, `e2e/vitest`, `e2e/jest`를 복사 → 각 프로젝트에 묶은 패키지와 러너를 설치 → 검사 7개를 돌린다. 네트워크(npm 레지스트리)가 필요하고 20초 정도 걸린다. 단위 테스트(`npm test`)와는 따로 돈다.

검사 7개:
1. Vitest: 매처 통과·실패, `fromFetch`, `toSatisfySchemaInApiSpec`, 테스트 파일 두 개의 커버리지 병합(`2/10`)
2. Vitest: `failOnUncovered`면 실행 실패
3. Vitest: `skipLibCheck: false` 타입 검사
4. Jest: 같은 내용 + 원본 방식 `jestOpenAPI(path)`(`compat.test.js`)
5. Jest: `failOnUncovered`면 실행 실패
6. Jest: `injectGlobals: false` + `expect` 옵션
7. Jest: `@types/jest` 전역 `expect`와 `@jest/globals` 둘 다 타입 검사(`skipLibCheck: false`)

**Files:**
- Create: `vitest.config.ts`
- Create: `e2e/run.mjs`
- Create: `e2e/shared/openapi.yaml` (`test/fixtures/petstore-30.yaml` 복사), `e2e/shared/owner.yaml` (`test/fixtures/owner.yaml` 복사), `e2e/shared/server.cjs`
- Create: `e2e/vitest/package.json`, `vitest.config.ts`, `openapi.setup.ts`, `pets.test.ts`, `pet.test.ts`, `tsconfig.json`
- Create: `e2e/jest/package.json`, `jest.config.js`, `openapi.setup.js`, `pets.test.js`, `compat.test.js`, `jest.no-globals.config.js`, `openapi.no-globals.setup.js`, `no-globals.check.js`, `types.test-d.ts`, `tsconfig.json`

- [ ] **Step 1: 단위 테스트에서 `e2e/`를 뺀다**

`e2e/` 안의 `*.test.ts`가 바깥 Vitest 실행에 잡히지 않게 한다. 루트 `vitest.config.ts`:

```ts
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // e2e/ holds consumer projects that run against the packed package (npm run test:package).
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
```

- [ ] **Step 2: 공용 파일을 만든다**

Run: `mkdir -p e2e/shared e2e/vitest e2e/jest && cp test/fixtures/petstore-30.yaml e2e/shared/openapi.yaml && cp test/fixtures/owner.yaml e2e/shared/owner.yaml`

(`petstore-30.yaml`은 `owner.yaml`을 `$ref`로 가리키므로 둘 다 필요하다.)

`e2e/shared/server.cjs`:

```js
// A tiny API used by the consumer projects: two documented routes and one that breaks the spec.
const { createServer } = require('node:http');

function startServer() {
  const server = createServer((request, response) => {
    const send = (status, body) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    if (request.url === '/v1/pets') return send(200, [{ id: 1, name: 'Rex' }]);
    if (request.url === '/v1/pets/1') return send(200, { id: 1, name: 'Rex' });
    if (request.url === '/v1/pets/2') return send(200, { id: 'two' });
    return send(404, {});
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

module.exports = { startServer };
```

- [ ] **Step 3: Vitest 사용자 프로젝트를 만든다**

`e2e/vitest/package.json`:

```json
{ "name": "vitest-consumer", "private": true, "type": "module" }
```

`e2e/vitest/vitest.config.ts` (패키지 경로 `openapi-matchers/vitest/global`을 그대로 쓴다):

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./openapi.setup.ts'],
    globalSetup: ['openapi-matchers/vitest/global'],
  },
});
```

`e2e/vitest/openapi.setup.ts`:

```ts
import { setupOpenApi } from 'openapi-matchers/vitest';

setupOpenApi({ spec: '../shared/openapi.yaml', coverage: { failOnUncovered: process.env.FAIL_ON_UNCOVERED === '1' } });
```

`e2e/vitest/pets.test.ts`:

```ts
import { fromFetch } from 'openapi-matchers';
import { afterAll, beforeAll, expect, it } from 'vitest';

import server from '../shared/server.cjs';

let api: { baseUrl: string; close: () => Promise<void> };
beforeAll(async () => {
  api = await server.startServer();
});
afterAll(() => api.close());

it('lists pets as documented', async () => {
  expect(await fromFetch(await fetch(`${api.baseUrl}/v1/pets`))).toSatisfyApiSpec();
});

it('reports a pet that breaks the spec', async () => {
  const response = await fromFetch(await fetch(`${api.baseUrl}/v1/pets/2`));
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.id    must be integer, received "two" (string)');
});
```

`e2e/vitest/pet.test.ts`:

```ts
import { fromFetch } from 'openapi-matchers';
import { afterAll, beforeAll, expect, it } from 'vitest';

import server from '../shared/server.cjs';

let api: { baseUrl: string; close: () => Promise<void> };
beforeAll(async () => {
  api = await server.startServer();
});
afterAll(() => api.close());

it('gets a pet as documented', async () => {
  expect(await fromFetch(await fetch(`${api.baseUrl}/v1/pets/1`))).toSatisfyApiSpec();
  expect({ id: 1, name: 'Rex' }).toSatisfySchemaInApiSpec('Pet');
});
```

`e2e/vitest/tsconfig.json` (`skipLibCheck: false`로 패키지 타입 파일까지 검사한다):

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "skipLibCheck": false,
    "noEmit": true,
    "allowJs": true,
    "esModuleInterop": true,
    "types": ["node"]
  },
  "include": ["*.ts"]
}
```

- [ ] **Step 4: Jest 사용자 프로젝트를 만든다**

`e2e/jest/package.json`:

```json
{ "name": "jest-consumer", "private": true }
```

`e2e/jest/jest.config.js` (`maxWorkers: 2`로 테스트 파일을 여러 워커에서 돌린다):

```js
module.exports = {
  testEnvironment: 'node',
  maxWorkers: 2,
  setupFilesAfterEnv: ['./openapi.setup.js'],
  globalSetup: 'openapi-matchers/jest/global-setup',
  globalTeardown: 'openapi-matchers/jest/global-teardown',
};
```

`e2e/jest/openapi.setup.js`:

```js
const { setupOpenApi } = require('openapi-matchers/jest');

setupOpenApi({ spec: '../shared/openapi.yaml', coverage: { failOnUncovered: process.env.FAIL_ON_UNCOVERED === '1' } });
```

`e2e/jest/pets.test.js`:

```js
const { fromFetch } = require('openapi-matchers');
const { startServer } = require('../shared/server.cjs');

let api;
beforeAll(async () => {
  api = await startServer();
});
afterAll(() => api.close());

it('lists pets as documented', async () => {
  expect(await fromFetch(await fetch(`${api.baseUrl}/v1/pets`))).toSatisfyApiSpec();
});

it('reports a pet that breaks the spec', async () => {
  const response = await fromFetch(await fetch(`${api.baseUrl}/v1/pets/2`));
  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.id    must be integer, received "two" (string)');
});
```

`e2e/jest/compat.test.js`:

```js
// The jest-openapi way: a default export called with an absolute path in the test file.
const path = require('node:path');
const jestOpenAPI = require('openapi-matchers/jest').default;
const { fromFetch } = require('openapi-matchers');
const { startServer } = require('../shared/server.cjs');

jestOpenAPI(path.resolve(__dirname, '../shared/openapi.yaml'));

let api;
beforeAll(async () => {
  api = await startServer();
});
afterAll(() => api.close());

it('gets a pet as documented', async () => {
  expect(await fromFetch(await fetch(`${api.baseUrl}/v1/pets/1`))).toSatisfyApiSpec();
  expect({ id: 1, name: 'Rex' }).toSatisfySchemaInApiSpec('Pet');
});
```

`e2e/jest/jest.no-globals.config.js`:

```js
// Jest with injectGlobals: false: the matchers are registered on the expect from '@jest/globals'.
module.exports = {
  testEnvironment: 'node',
  injectGlobals: false,
  testMatch: ['**/no-globals.check.js'],
  setupFilesAfterEnv: ['./openapi.no-globals.setup.js'],
};
```

`e2e/jest/openapi.no-globals.setup.js`:

```js
const { expect } = require('@jest/globals');
const { setupOpenApi } = require('openapi-matchers/jest');

setupOpenApi({ spec: '../shared/openapi.yaml', expect });
```

`e2e/jest/no-globals.check.js` (기본 설정의 `testMatch`에 잡히지 않게 `.check.js`다):

```js
const { expect, it } = require('@jest/globals');

it('uses the matchers without Jest globals', () => {
  expect({ method: 'GET', url: '/v1/pets/1', status: 200, headers: { 'content-type': 'application/json' }, body: { id: 1, name: 'Rex' } }).toSatisfyApiSpec();
  expect(typeof globalThis.expect).toBe('undefined');
});
```

`e2e/jest/types.test-d.ts` (타입 검사만 한다. Jest는 실행하지 않는다):

```ts
// Type check only: the matchers on the @types/jest global expect and on @jest/globals.
import { expect as jestGlobalsExpect } from '@jest/globals';
import 'openapi-matchers/jest';

expect({}).toSatisfyApiSpec();
expect({}).not.toSatisfySchemaInApiSpec('Pet', { strict: true });
jestGlobalsExpect({}).toSatisfyApiSpec({ strict: false });
// @ts-expect-error the schema name is required
expect({}).toSatisfySchemaInApiSpec();
```

`e2e/jest/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "skipLibCheck": false,
    "noEmit": true,
    "types": ["node", "jest"]
  },
  "include": ["types.test-d.ts"]
}
```

- [ ] **Step 5: 검사 스크립트를 만든다**

`e2e/run.mjs`:

```js
// Packs the package and runs the consumer projects in e2e/ against it, the way users install it.
// Versions can be changed for CI: JEST_VERSION, VITEST_VERSION, TS_VERSION.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const jest = process.env.JEST_VERSION ?? '30';
const vitest = process.env.VITEST_VERSION ?? '5';
const typescript = process.env.TS_VERSION ?? '5';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

const workspace = mkdtempSync(join(tmpdir(), 'openapi-matchers-e2e-'));
let failures = 0;

function run(cwd, command, args, env = {}) {
  const result = spawnSync(command, args, { cwd, env: { ...process.env, ...env }, encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function check(name, ok, output) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) {
    failures += 1;
    console.log(output);
  }
}

try {
  execFileSync(npm, ['run', 'build'], { cwd: root, stdio: 'inherit' });
  const tarball = join(workspace, execFileSync(npm, ['pack', '--silent', '--pack-destination', workspace], { cwd: root, encoding: 'utf8' }).trim().split('\n').pop());

  for (const name of ['shared', 'vitest', 'jest']) cpSync(join(root, 'e2e', name), join(workspace, name), { recursive: true });

  const vitestDir = join(workspace, 'vitest');
  execFileSync(npm, ['install', '--no-audit', '--no-fund', '-D', tarball, `vitest@${vitest}`, `typescript@${typescript}`, '@types/node@22'], { cwd: vitestDir, stdio: 'inherit' });

  let result = run(vitestDir, npx, ['vitest', 'run']);
  check('vitest: matchers and coverage', result.status === 0 && result.output.includes('2/10 documented responses tested'), result.output);
  result = run(vitestDir, npx, ['vitest', 'run'], { FAIL_ON_UNCOVERED: '1' });
  check('vitest: failOnUncovered fails the run', result.status !== 0, result.output);
  result = run(vitestDir, npx, ['tsc', '-p', '.']);
  check('vitest: types (skipLibCheck false)', result.status === 0, result.output);

  const jestDir = join(workspace, 'jest');
  execFileSync(npm, ['install', '--no-audit', '--no-fund', '-D', tarball, `jest@${jest}`, `@jest/globals@${jest}`, `@types/jest@${jest}`, `typescript@${typescript}`, '@types/node@22'], { cwd: jestDir, stdio: 'inherit' });

  result = run(jestDir, npx, ['jest']);
  check('jest: matchers, jestOpenAPI and coverage', result.status === 0 && result.output.includes('2/10 documented responses tested'), result.output);
  result = run(jestDir, npx, ['jest'], { FAIL_ON_UNCOVERED: '1' });
  check('jest: failOnUncovered fails the run', result.status !== 0, result.output);
  result = run(jestDir, npx, ['jest', '-c', 'jest.no-globals.config.js']);
  check('jest: injectGlobals false', result.status === 0, result.output);
  result = run(jestDir, npx, ['tsc', '-p', '.']);
  check('jest: types for @types/jest and @jest/globals (skipLibCheck false)', result.status === 0, result.output);
} finally {
  rmSync(workspace, { recursive: true, force: true });
}

if (failures > 0) {
  console.log(`${failures} package check(s) failed`);
  process.exit(1);
}
```

- [ ] **Step 6: 돌린다**

Run: `npm run test:package`
Expected: 설치 로그 뒤에 다음 7줄이 나오고 종료 코드 0.

```
ok   vitest: matchers and coverage
ok   vitest: failOnUncovered fails the run
ok   vitest: types (skipLibCheck false)
ok   jest: matchers, jestOpenAPI and coverage
ok   jest: failOnUncovered fails the run
ok   jest: injectGlobals false
ok   jest: types for @types/jest and @jest/globals (skipLibCheck false)
```

Run: `JEST_VERSION=29 npm run test:package`
Expected: 같은 7줄이 모두 `ok`.

참고: Task 2를 하지 않은 상태라면 3번 검사가 `Cannot use namespace 'Ajv2020' as a type`으로 실패한다. Task 1이 없으면 6번 검사가 실패한다.

- [ ] **Step 7: 단위 테스트가 `e2e/`를 잡지 않는지 본다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p . && git status --short`
Expected: 20개 파일, 159개 테스트 통과(파일 수가 늘면 `e2e/`가 잡힌 것이다). tsc 오류 없음. `git status`에는 이 작업의 새 파일만 보인다(임시 디렉터리는 스크립트가 지운다).

- [ ] **Step 8: 커밋**

```bash
git add vitest.config.ts e2e
git commit -m 'test: 묶은 패키지를 Vitest·Jest 사용자 프로젝트에 설치해 검사하는 e2e 추가'
```

---

### Task 5: CI

로컬에서 돌릴 수 없다. 원격 저장소에 올린 뒤 첫 실행에서 확인한다.

**Files:**
- Create: `.github/workflows/ci.yml`

- [ ] **Step 1: 워크플로를 만든다**

```yaml
name: CI

on:
  push:
    branches: [master]
  pull_request:

jobs:
  test:
    name: Unit tests (Node ${{ matrix.node }})
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        node: [22, 24, 26]
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: ${{ matrix.node }}
          cache: npm
      - run: npm ci
      - run: npm run typecheck
      - run: npm test
      - run: npm run lint:package

  package:
    name: Packed package (Node ${{ matrix.node }}, Jest ${{ matrix.jest }})
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        node: [22, 24, 26]
        jest: [29, 30]
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: ${{ matrix.node }}
          cache: npm
      - run: npm ci
      - run: npm run test:package
        env:
          JEST_VERSION: ${{ matrix.jest }}
```

- [ ] **Step 2: YAML 구문을 확인한다**

Run: `node -e "const y=require('yaml');console.log(Object.keys(y.parse(require('fs').readFileSync('.github/workflows/ci.yml','utf8')).jobs))"`
Expected: `[ 'test', 'package' ]`

- [ ] **Step 3: 커밋**

```bash
git add .github/workflows/ci.yml
git commit -m 'ci: Node 22·24·26 단위 테스트와 Jest 29·30 패키지 검사 추가'
```

---

### Task 6: LICENSE와 README

README의 예시와 설명은 이 계획까지 실제로 동작하는 것만 적었다. 실패 메시지 예시는 e2e의 `/v1/pets/2` 응답과 같은 오류다. 원본 이슈 표는 단위 테스트 이름에 `(issue #N)`이 붙은 것만 넣었다.

**Files:**
- Create: `LICENSE`
- Create: `README.md`

- [ ] **Step 1: LICENSE를 만든다**

```
MIT License

Copyright (c) 2026 josunghoon53

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

- [ ] **Step 2: README를 만든다**

````markdown
# openapi-matchers

Vitest and Jest matchers that check HTTP responses against an OpenAPI 3.0 or 3.1 document.

```ts
expect(response).toSatisfyApiSpec();
expect(user).toSatisfySchemaInApiSpec('User');
```

A test fails when the response is not documented in the spec or its body does not match the
documented schema:

```
expected GET /pets/2 → 200 to satisfy the API spec

  $.name  is required but missing
  $.id    must be integer, received "two" (string)

  spec: openapi.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json
```

It is a successor to [jest-openapi](https://github.com/openapi-library/OpenAPIValidators), which is
no longer maintained. The matcher names and arguments are the same, so most test files keep working.

## Install

```sh
npm install --save-dev openapi-matchers
```

Requires Node.js 22.12 or later, and Vitest 5 or Jest 29 or later.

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

With `injectGlobals: false`, pass the `expect` you import from `@jest/globals`:

```js
const { expect } = require('@jest/globals');

setupOpenApi({ spec: './openapi.yaml', expect });
```

### Coming from jest-openapi

Change the import. The default export works the same way:

```js
import jestOpenAPI from 'openapi-matchers/jest';

jestOpenAPI(path.resolve('openapi.yaml'));
```

Failure messages are worded differently from jest-openapi.

## Responses you can check

- supertest responses
- axios responses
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

- any object with `{ method, url, status, headers, body }`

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
| `spec` | (required) | Path of the spec file, relative to the working directory, or the spec as an object. `$ref`s to other files are followed. |
| `strict` | `false` | Fail on response properties that the schema does not document. |
| `coverage` | `false` | Report documented responses that no test checked. `{ failOnUncovered: true }` fails the run when there are any. `{ output }` changes the report file (default `openapi-coverage.json`). |
| `ignorePaths` | `[]` | Paths to skip in checks and in the coverage report. |

`strict` can also be set for one check:

```ts
expect(response).toSatisfyApiSpec({ strict: false });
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
passes or not. Coverage is meant for single runs such as `vitest run`; watch mode is not supported yet.

## Without a test runner

```ts
import { loadSpec, validateResponse } from 'openapi-matchers';

const spec = loadSpec('./openapi.yaml');
const result = validateResponse(spec, response, { strict: true });
// { ok: boolean; errors: ValidationError[]; match?: { pathTemplate, method, statusKey } }
```

`validateSchema(spec, value, 'User')` checks a value against a schema in `components.schemas`.

## jest-openapi issues this fixes

Each has a regression test.

| Issue | |
|---|---|
| [#226](https://github.com/openapi-library/OpenAPIValidators/issues/226) | Range (`4XX`) and `default` responses, including a shared `$ref` response |
| [#229](https://github.com/openapi-library/OpenAPIValidators/issues/229) | A literal path segment wins over a parameter |
| [#240](https://github.com/openapi-library/OpenAPIValidators/issues/240) | `nullable` in OpenAPI 3.0 |
| [#247](https://github.com/openapi-library/OpenAPIValidators/issues/247) | Relative server URLs |
| [#257](https://github.com/openapi-library/OpenAPIValidators/issues/257) | Readable `oneOf` errors: the closest branch is shown |
| [#275](https://github.com/openapi-library/OpenAPIValidators/issues/275) | Binary bodies are not compared byte by byte |
| [#277](https://github.com/openapi-library/OpenAPIValidators/issues/277) | String formats in OpenAPI 3.1 |
| [#286](https://github.com/openapi-library/OpenAPIValidators/issues/286) | `:` in a path is a literal character |
| [#288](https://github.com/openapi-library/OpenAPIValidators/issues/288) | Wildcard content types (`*/*`, `application/*`) |
| [#299](https://github.com/openapi-library/OpenAPIValidators/issues/299) | Responses documented without a body |

## License

MIT
````

- [ ] **Step 3: 이슈 표가 테스트와 맞는지 확인한다**

Run: `grep -rhoE "issue #[0-9]+" test | sort -u | tr '\n' ' '`
Expected: `issue #226 issue #229 issue #240 issue #247 issue #257 issue #275 issue #277 issue #286 issue #288 issue #299` — README 표의 이슈 10개와 같다.

- [ ] **Step 4: 커밋**

```bash
git add LICENSE README.md
git commit -m '문서: README와 MIT LICENSE 추가'
```

---

### Task 7: 전체 확인

- [ ] **Step 1: 모든 검사**

Run: `npm run typecheck && npm test && npm run lint:package && npm run test:package`
Expected: tsc 오류 없음. 20개 파일, 159개 테스트 통과. publint `All good!`, attw 모두 🟢. 패키지 검사 7개 `ok`.

- [ ] **Step 2: 묶이는 파일 확인**

Run: `npm pack --dry-run 2>&1 | grep -E "^npm notice [0-9.]+[kKM]?B" | awk '{print $NF}' | sort`
Expected: `LICENSE`, `README.md`, `package.json`, 그리고 `dist/` 아래 파일만. `src/`, `test/`, `e2e/`, `docs/`는 들어가지 않는다.

- [ ] **Step 3: 작업 트리 확인**

Run: `git status --short`
Expected: 출력 없음.
