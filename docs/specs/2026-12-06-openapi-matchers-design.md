# openapi-matchers 설계 (v0.1)

작성일: 2026-12-06

## 1. 목표

테스트에서 실제 HTTP 응답이 OpenAPI 문서와 맞는지 검증하는 Vitest/Jest 매처 라이브러리.
`jest-openapi`(OpenAPIValidators)의 후계자를 목표로 한다.

### 왜 만드는가

- `jest-openapi`는 2023-03 이후 커밋이 없지만, 월간 다운로드는 1년 사이 14.1만에서 57.6만으로 늘었다(2025-11 → 2026-11, npm API).
- `toSatisfyApiSpec`을 쓰는 코드는 GitHub에 434곳 있고, 표본 저장소의 76%가 2026년에도 활동 중이다.
- 원본 저장소에는 유지보수 요청(#304, #307), OpenAPI 3.1 미지원(#305), 오래된 버그 다수가 열려 있다.
- 원본을 그대로 대체할 수 있으면서 유지되는 도구가 없다.

### 성공 기준

1. `jest-openapi` 사용자는 import 한 줄만 바꾸면 옮겨 올 수 있다.
2. OpenAPI 3.0과 3.1을 모두 지원한다.
3. 원본의 열린 버그 이슈 11개를 재현 테스트로 만들고 모두 통과한다.
4. 엄격 모드와 커버리지 보고처럼 원본 사용자가 요청한 기능을 제공한다.

## 2. 범위

### v0.1에 포함

- Vitest와 Jest 매처: `toSatisfyApiSpec`, `toSatisfySchemaInApiSpec`
- OpenAPI 3.0, 3.1
- 응답 어댑터: supertest, axios, fetch(`fromFetch` 헬퍼), Playwright `APIResponse`(`fromPlaywright` 헬퍼)
- 엄격 모드: 문서에 없는 응답 필드를 실패로 처리
- 커버리지 보고: 테스트되지 않은 (경로, 메서드, 상태 코드)
- 러너 없이 쓰는 함수 `validateResponse()`

### v0.1에서 제외 (이후 버전)

| 기능 | 계획 |
|---|---|
| NestJS 연동 (`@nestjs/swagger` 문서 자동 로딩, 응답 예시 기록) | v0.2 |
| 모든 응답 자동 검증 (원본 #237) | v0.2 |
| 응답 헤더 검증 (원본 #205) | v0.2 |
| 요청 검증 | 미정 |
| URL로 스펙 읽기 | 사용자가 받아서 객체로 넘긴다. 동기 로딩과 맞지 않아 v0.1에서 제외 |
| OpenAPI 2.0 (Swagger 2) | 지원하지 않음 |

## 3. 패키지 구조

패키지 하나에 진입점을 나눈다.

```
openapi-matchers            핵심 엔진 (러너와 무관)
openapi-matchers/vitest     Vitest 매처 등록, setupOpenApi
openapi-matchers/vitest/global   Vitest globalSetup (커버리지 집계)
openapi-matchers/vitest/reporter Vitest reporter (watch 모드에서 실행마다 커버리지 보고)
openapi-matchers/jest       Jest 매처 등록, setupOpenApi, 원본 호환 기본 내보내기
openapi-matchers/jest/global-setup     Jest globalSetup (커버리지 디렉터리 준비)
openapi-matchers/jest/global-teardown  Jest globalTeardown (커버리지 집계)
```

ESM과 CJS를 모두 내보낸다(원본 #265). 빌드는 tsdown이 하고, 진입점마다 `.mjs`/`.cjs`와 형식별 타입 파일(`.d.mts`/`.d.cts`)을 만든다. tsup은 타입 생성에 TypeScript 컴파일러 API가 필요해서 TypeScript 7에서는 쓸 수 없었다.

지원 범위:
- Node.js 22.12 이상
- peer 의존성(모두 선택): `vitest >=5`, `jest >=29`, `expect >=29`. Vitest 3·4는 `Matchers` 타입 매개변수가 달라 한 타입 선언으로 같이 지원할 수 없다.
- Jest `injectGlobals: false`에서는 `setupOpenApi({ spec, expect })`로 `@jest/globals`의 `expect`를 넘긴다.
- 공개 타입 `Spec`에는 Ajv 인스턴스를 노출하지 않는다. 스키마 컴파일은 `spec.compile`로 한다.

## 4. 핵심 엔진 모듈

각 모듈은 하나의 역할만 맡고, 따로 테스트할 수 있어야 한다.

| 모듈 | 입력 → 출력 | 해결하는 원본 이슈 |
|---|---|---|
| ① 스펙 로더 | 경로, 객체 → 해석된 스펙 + 버전 | #216, #305 |
| ② 스키마 변환기 | OpenAPI 스키마 → JSON Schema 2020-12 | #240, #296, #298 |
| ③ 경로 매처 | (메서드, URL) → operation + 경로 템플릿 | #229, #247, #286, #301 |
| ④ 응답 어댑터 | 클라이언트 응답 객체 → 공통 응답 | #251, #300 |
| ⑤ 응답 검증기 | operation + 공통 응답 → 검증 결과 | #226, #257, #275, #277, #288, #299 |
| ⑥ 커버리지 수집기 | 검증 기록 → 보고서 | #260 |

### ① 스펙 로더
- YAML과 JSON 파일, 객체를 받는다. 로딩은 **동기**다. 원본 `jestOpenAPI(path)`가 동기라서 호환하려면 필요하다.
- `$ref`가 가리키는 다른 파일도 읽는다. 모든 `$ref`를 절대 주소로 바꾼 뒤 파일마다 Ajv에 등록한다. 순환 참조는 그대로 둔다(Ajv가 처리한다). 비동기 전용인 `json-schema-ref-parser`는 쓰지 않는다.
- 객체로 받은 스펙에 다른 파일을 가리키는 `$ref`가 있으면, 파일 경로로 넘기라는 오류를 낸다.
- `openapi`가 3.0.x면 3.0으로, 3.1.x나 3.2.x면 2020-12 계열로 처리한다.
- `openapi` 필드로 3.0과 3.1을 구분한다. 2.0이나 알 수 없는 버전은 설정 단계에서 오류를 낸다.

### ② 스키마 변환기
- 3.1 스키마는 JSON Schema 2020-12이므로 거의 그대로 쓴다.
- 3.0 스키마는 2020-12로 바꾼다. `nullable: true`는 `type`에 `"null"`을 더하고, boolean 형식의 `exclusiveMinimum`/`exclusiveMaximum`은 숫자 형식으로 바꾸고, `example`은 무시한다.
- 3.0에서 옮겨 온 3.1 문서에 남은 `nullable`과 boolean `exclusiveMinimum`/`exclusiveMaximum`도 3.0과 같은 뜻으로 바꾼다. JSON Schema 키워드가 아니고, 그대로 두면 Ajv가 대부분의 형태(`type` 없는 `nullable` 등)에서 컴파일 오류를 낸다(OpenAI 스펙). `type`과 함께 쓴 `nullable`은 Ajv도 이미 null을 허용했으므로 결과가 같다.
- 엄격 모드는 스키마를 바꾸지 않고, 검증 뒤에 데이터를 순회하며 문서에 없는 필드를 찾는다.
  `allOf` 멤버의 필드는 모두 문서화된 것으로 보고, `oneOf`/`anyOf`는 값이 맞는 분기의 필드만 문서화된 것으로 본다.
  `unevaluatedProperties: false`를 넣는 방식은 쓰지 않는다. 공유 컴포넌트에 넣으면 그 컴포넌트를 `allOf`로 확장한 모든 스키마가 확장 필드를 거부하기 때문이다.
  `additionalProperties`나 `patternProperties`가 있거나 `properties`가 없는 객체는 자유 형식으로 보고 검사하지 않는다.
- 검증 엔진은 Ajv(2020-12 모드)와 `ajv-formats`를 쓴다. 컴파일한 검증 함수는 스키마별로 캐시한다.
- `pattern`과 `patternProperties`는 3.0에서 u 플래그 없이 컴파일한다. 3.0이 따르는 ECMA-262 5.1 정규식은 `\:` 같은 이스케이프를 허용하지만 u 플래그는 거부한다(DigitalOcean 스펙). 3.1은 Ajv 기본값(u 플래그)을 따른다.

### ③ 경로 매처
- 요청 URL에서 `servers`의 base path를 뗀다. 상대 경로 서버(#247)도 처리한다.
- 후보가 여럿이면 고정 세그먼트가 많은 경로를 우선한다(`/users/me` > `/users/{id}`).
- 고정 세그먼트 수가 같으면 스펙에 먼저 나온 경로를 고른다.
- 경로 파라미터가 아닌 `:` 같은 문자도 그대로 비교한다(#286).
- 경로는 맞는데 메서드가 없으면 "메서드 없음" 오류를 낸다.

### ④ 응답 어댑터
공통 응답 형태:
```ts
interface NormalizedResponse {
  method: string;      // 대문자
  url: string;         // 경로 + 쿼리
  status: number;
  headers: Record<string, string>;  // 소문자 키
  body: unknown;       // JSON이면 파싱한 값, 아니면 문자열 또는 undefined
}
```
- 지원 대상: supertest, axios, `fromFetch()`로 읽은 fetch `Response`, `fromPlaywright()`로 읽은 Playwright `APIResponse`.
- 어댑터는 응답 객체의 모양으로 종류를 판별한다.
- 판별할 수 없으면 지원 목록과 `fromFetch` 사용법을 담은 오류를 낸다.
- `fromFetch(res)`와 `fromPlaywright(res)`는 비동기 함수다. 본문을 읽어 `NormalizedResponse`를 만든다. 두 응답 모두 요청 메서드를 기록하지 않아서 `{ method }` 옵션으로 받고, 없으면 GET으로 본다.

### ⑤ 응답 검증기
1. 상태 코드 정의를 고른다. 정확한 코드(`404`)를 먼저 찾고, 없으면 범위(`4XX`), 그다음 `default` 순서로 찾는다(#226). 모두 없으면 "문서에 없는 상태 코드" 오류를 낸다. 이 검사는 엄격 모드와 상관없이 항상 한다.
2. content-type을 고른다. 정확한 타입을 먼저 찾고, 없으면 `application/*`, 그다음 `*/*` 순서로 찾는다(#288). 응답에 정의된 타입이 하나뿐이면 그것을 쓴다.
3. 정의에 본문이 없으면 통과한다(#299). 다만 엄격 모드에서 응답에 본문이 있으면 실패한다. 정의에 본문이 있는데 응답에 없으면 실패한다.
4. 본문을 Ajv로 검증한다. JSON 본문은 항상 검증한다. 그 밖의 본문은 텍스트이고 스키마가 `format: binary`가 아닌 문자열일 때만 검증한다(#275).
5. 오류를 사람이 읽을 수 있는 형태로 정리한다(6절).

### ⑥ 커버리지 수집기
- 단위는 (경로 템플릿, 메서드, 상태 코드)다. `default`와 `NXX`는 그 키 그대로 하나의 항목으로 센다.
- Vitest와 Jest는 테스트 파일을 여러 워커에서 실행한다. 그래서 전역 setup이 임시 디렉터리를 만들어 환경 변수 `OPENAPI_MATCHERS_COVERAGE_DIR`로 워커에 넘긴다. 각 워커는 문서화된 응답 목록과 자기가 검증한 응답을 그 디렉터리에 JSON으로 쓰고, `globalSetup` 정리 단계(Vitest)나 `globalTeardown`(Jest)이 이를 합쳐 보고한다. teardown은 스펙을 다시 읽지 않는다.
- watch 모드에서는 실행마다 그 실행에서 돈 테스트만 보고한다. 이전 실행의 기록은 바뀌었거나 지워진 테스트의 것일 수 있어 더하지 않는다. Vitest는 전역 setup을 watch 세션에 한 번 돌리고 정리 단계는 종료할 때만 돌리므로, 실행이 끝난 시점은 reporter(`openapi-matchers/vitest/reporter`)만 알 수 있다. reporter가 실행마다 보고하고 워커 파일을 지운다. Jest는 watch 실행마다 globalSetup/globalTeardown을 돌리므로 따로 할 일이 없다. watch 모드에서 `failOnUncovered`는 실패시키지 않고 개수만 알린다.
- 중간에 취소된 Vitest 실행(Ctrl+C, `--bail`)은 보고서를 쓰지 않는다. 프로세스가 신호(`SIGINT`, `SIGTERM`, `SIGHUP`)나 크래시로 끝나도 임시 디렉터리는 지운다. 러너가 처리하는 신호는 러너의 `process.exit`에 맡기고 `exit` 이벤트에서 지우며, 아무도 처리하지 않는 신호는 지운 뒤 같은 신호를 다시 보내 원래처럼 끝나게 한다.
- `coverage`를 켰는데 전역 setup이 없으면 `setupOpenApi`가 바로 실패하고, 추가할 설정을 알려 준다.
- 출력은 콘솔 요약과 `openapi-coverage.json`이다. JSON은 `{ specs: [{ spec, total, covered, uncovered }] }` 형태다. 스펙은 파일 URL(객체 스펙은 문서의 해시)로 구분해 합치고, `spec`에는 표시용 이름만 쓴다. 그래서 다른 폴더의 같은 이름 파일은 따로 보고된다. 각 `output` 파일에는 그 파일을 지정한 워커의 스펙 보고만 쓴다.
- `ignorePaths`에 있는 경로는 검증과 커버리지 모두에서 뺀다. 무시한 응답은 매처를 통과한다. 판정은 두 가지다. (1) 항목이 경로 템플릿(`/pets/{petId}`) 그대로에 맞거나, 요청이 거쳐 온 `servers` 기본 경로를 앞에 붙인 템플릿(`/v1/pets/{petId}`)에 맞으면 그 요청을 템플릿째 무시한다. 문서에 없는 메서드나 상태 코드여도 통과한다. 템플릿 그대로에 맞거나 모든 기본 경로를 붙인 형태에 다 맞으면, 그 템플릿의 문서화된 응답은 테스트가 호출하지 않아도 처음부터 보고서에서 빠진다. 서버가 여럿일 때 한 기본 경로만 무시하면(`/v2/pets`) 다른 기본 경로(`/v1/pets`)는 그대로 검증하고 보고한다. (2) 항목이 요청 경로에 맞으면 그 요청만 무시한다. 요청 경로는 끝의 `/`를 떼고, 기본 경로가 있으면 뗀 경로로도 비교한다(`/health`는 `/health/`, `/v1/health`에도 맞는다). 이때는 실제로 무시된 응답(템플릿, 메서드, 상태 키)만 워커 파일의 `ignored`에 적고, 병합할 때 어느 워커도 검증하지 않은 경우에만 보고서에서 뺀다. 문자열은 끝의 `/`를 뗀 뒤 같을 때, 정규식은 위 형태 중 하나에 맞을 때 맞는다고 본다.
- 러너 프로젝트마다 `ignorePaths`가 다르면, 병합 보고서의 문서화된 응답은 각 워커 목록의 합집합이 된다. 그래서 한 프로젝트에서 뺀 항목이 다른 프로젝트 목록에서 다시 나타날 수 있다.

## 5. 사용법 API

### 원본 호환
```ts
import jestOpenAPI from 'openapi-matchers/jest';

jestOpenAPI(path.resolve('openapi.yaml'));   // 절대 경로 또는 객체

expect(res).toSatisfyApiSpec();
expect(user).toSatisfySchemaInApiSpec('User');
```
- 매처 이름, 인자, 통과/실패 기준은 원본과 같다.
- 실패 메시지 문구는 원본과 같지 않아도 된다.

### 권장 설정
```ts
// vitest.config.ts
test: {
  setupFiles: ['./test/openapi.setup.ts'],
  globalSetup: ['openapi-matchers/vitest/global'],
}

// test/openapi.setup.ts
import { setupOpenApi } from 'openapi-matchers/vitest';

setupOpenApi({
  spec: './openapi.yaml',
  strict: true,
  coverage: true,
});
```
Jest도 `openapi-matchers/jest`에서 같은 `setupOpenApi`를 쓴다. 커버리지를 쓰려면 `globalSetup`에 `openapi-matchers/jest/global-setup`, `globalTeardown`에 `openapi-matchers/jest/global-teardown`을 등록한다.

### 옵션
| 옵션 | 타입 | 기본값 | 의미 |
|---|---|---|---|
| `spec` | `string \| object` | (필수) | 스펙 파일 경로 또는 객체 |
| `strict` | `boolean` | `false` | 문서에 없는 응답 필드를 실패로 처리 |
| `coverage` | `boolean \| { failOnUncovered?: boolean; output?: string }` | `false` | 커버리지 보고. `failOnUncovered`면 미검증 항목이 있을 때 실패. `output` 기본값은 `openapi-coverage.json` |
| `ignorePaths` | `(string \| RegExp)[]` | `[]` | 검증과 커버리지에서 뺄 경로 |

`setupOpenApi`에서 상대 경로는 프로세스 작업 디렉터리 기준으로 해석한다.

### 호출별 옵션
```ts
expect(res).toSatisfyApiSpec({ strict: false });
```

### 러너 없이 쓰기
```ts
import { loadSpec, validateResponse } from 'openapi-matchers';

const spec = loadSpec('./openapi.yaml');
const result = validateResponse(spec, res, { strict: true });
// { ok: boolean; errors: ValidationError[] }

interface ValidationError {
  kind: 'path' | 'method' | 'status' | 'content-type' | 'body';
  instancePath: string;   // 예: "$.name"
  message: string;
  specPointer: string;    // 예: "openapi.yaml#/paths/~1users~1{id}/get/responses/200"
}
```

### TypeScript 타입
Vitest의 `Assertion`과 Jest의 `Matchers` 인터페이스를 확장해 자동완성을 제공한다.

## 6. 오류 메시지

메시지는 영어로 쓴다. 아래 예시는 형식을 보여 주려고 한국어로 적었다.

```
✗ GET /users/1 → 200 응답이 스펙과 다릅니다

  $.name       필수 필드인데 없음
  $.age        number여야 하는데 "20"(string)
  $.password   문서에 없는 필드 (strict)

  스펙 위치: openapi.yaml#/paths/~1users~1{id}/get/responses/200
```

| 상황 | 메시지 내용 |
|---|---|
| 스펙에 없는 경로 | 경로와 함께 가장 비슷한 경로 템플릿 하나 제안 |
| 메서드 없음 | 해당 경로에 문서화된 메서드 목록 |
| 문서에 없는 상태 코드 | 문서화된 상태 코드 목록 |
| 문서에 없는 content-type | 문서화된 content-type 목록 |
| 알 수 없는 응답 객체 | 지원 클라이언트 목록과 `fromFetch` 사용법 |
| 스펙 오류 | 설정 단계에서 실패. 파일 없음, 깨진 `$ref`, 미지원 버전을 구분 |

`oneOf`/`anyOf` 오류 정리:
- `discriminator`가 있으면 해당 분기의 오류만 보여 준다.
- 없으면 오류가 가장 적은 분기를 "가장 가까운 후보"로 보여 준다(#257).

## 7. 테스트 전략

| 층 | 내용 |
|---|---|
| 모듈 단위 | 4절의 모듈 6개를 각각 Vitest로 테스트 |
| 원본 이슈 회귀 | #216, #226, #229, #240, #247, #257, #275, #277, #286, #288, #296을 각각 재현 테스트로 작성 |
| 호환성 | 원본 저장소 테스트 케이스를 옮겨 같은 통과/실패 결과 확인(`test/compat`). OpenAPI 2와 `request-promise` 케이스는 제외. MIT 출처와 라이선스 문구 유지 |
| 실제 연동 | Express + supertest, axios, fetch, Playwright를 Vitest와 Jest 양쪽에서 실행. `@nestjs/swagger` 문서를 쓰는 Nest 예제 포함 |
| 실전 스펙 | 공개 스펙 5개(GitHub 3.0·3.1, Stripe, OpenAI, DigitalOcean 여러 파일)를 커밋과 SHA-256으로 고정해 테스트 때 내려받는다(`npm run test:specs`, `test/real-specs/`). 불러오기, 모든 응답·컴포넌트 스키마 컴파일, 문서의 예시 검증, 틀린 본문 거부를 확인하고 시간과 힙을 보고한다. 스펙 자체의 버그는 `known-issues.ts`에 이유와 함께 적는다 |
| 패키지 | `npm pack`으로 묶은 패키지를 Vitest·Jest 사용자 프로젝트에 설치해 매처, 커버리지, `failOnUncovered`, `injectGlobals: false`, `skipLibCheck: false` 타입 검사를 확인(`npm run test:package`) |
| CI | Node 22·24·26 단위 테스트 × Jest 29·30 패키지 검사 |

README에는 회귀 테스트로 해결한 원본 이슈 목록을 링크와 함께 적는다.

## 8. 라이선스와 출처

- 라이선스는 MIT다.
- 원본(OpenAPIValidators, MIT)에서 옮긴 테스트 케이스나 코드에는 원본 저작권 문구를 남기고, `NOTICE`에 출처를 적는다.
- 매처 이름(`toSatisfyApiSpec`, `toSatisfySchemaInApiSpec`)은 호환을 위해 같은 이름을 쓴다.

원본과 일부러 다르게 둔 점(README에도 적는다):
- OpenAPI 2는 지원하지 않는다.
- 스펙 경로는 상대 경로도 받는다(작업 디렉터리 기준).
- 스펙은 최상위만 검사한다. 3.0은 `paths`가 필요하고, 3.1 이상은 `paths`·`components`·`webhooks` 중 하나가 필요하다. 모르는 최상위 필드(`x-` 제외)는 거부한다. `info`는 요구하지 않는다. 문서 전체를 OpenAPI 스키마로 검증하지는 않고, JSON 중복 키도 받아들인다.
- `request`·`request-promise` 응답 객체는 지원하지 않는다.
