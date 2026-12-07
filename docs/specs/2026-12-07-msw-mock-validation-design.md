# MSW 목 응답 검증 설계

테스트에서 MSW(Mock Service Worker)가 돌려준 가짜 응답이 OpenAPI 스펙과 맞는지 검사한다. 목이 실제 API와 어긋나도 테스트가 통과하는 문제를 잡는 기능이다.

## 왜 필요한가

- 프론트엔드 테스트는 Vitest와 MSW를 함께 많이 쓴다. 핸들러는 손으로 쓰거나 orval·kubb·msw-auto-mock으로 생성한 뒤, 테스트마다 `server.use()`로 덮어쓴다.
- 덮어쓴 응답은 아무도 검사하지 않는다. 백엔드가 필드 이름을 바꾸거나 목을 잘못 써도 테스트는 계속 통과하고, 실제 화면에서야 깨진다.
- 이미 있는 도구는 이 문제를 풀지 않는다(2026-12-07 조사).

| 패키지 | 주간 다운로드 | 하는 일 | 목 응답 런타임 검증 |
|---|---|---|---|
| openapi-msw | 약 63만 | OpenAPI 타입으로 `http`를 감싼다 | 안 함. 타입만 맞춘다. `format`, `pattern`, enum 값, `as any`, 타입 재생성 누락은 못 잡는다 |
| orval | 약 488만(MSW는 일부 기능) | faker로 MSW 핸들러를 생성한다 | 안 함 |
| @kubb/plugin-msw | 약 22만 | MSW 핸들러를 생성한다 | 안 함 |
| msw-auto-mock | 약 5.5만 | OpenAPI에서 랜덤 목을 만든다 | 안 함 |
| @msw/source | 약 4만 | OpenAPI·HAR에서 핸들러를 만든다 | 안 함 |
| @pactflow/pact-msw-adapter | 약 2.3만 | MSW 요청·응답을 Pact 계약 파일로 남긴다 | 간접. OpenAPI 대조는 PactFlow(SaaS)에서 하고, 테스트를 바로 실패시키지 않는다 |
| msw-contract-audit | 27 | 핸들러 경로 목록을 스펙과 정적으로 비교한다 | 안 함. 응답 내용은 보지 않는다 |

openapi-msw와는 겨루는 관계가 아니라 함께 쓰는 관계다. 타입은 openapi-msw가, 실제 값은 openapi-matchers가 검사한다.

## 사용법

```ts
// vitest.setup.ts
import { setupOpenApi, validateMswResponses } from 'openapi-matchers/vitest';
import { server } from './mocks/server';

setupOpenApi({ spec: './openapi.yaml' });
validateMswResponses(server);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```

Jest도 `openapi-matchers/jest`에서 같은 이름으로 쓴다.

스펙과 어긋난 목 응답이 나오면 그 응답을 받은 테스트가 실패한다.

```
MSW mock response does not satisfy the API spec

  GET https://api.example.com/pets/1 → 200 (mocked)
    $.name  is required but missing
            at openapi.yaml#/components/schemas/Pet
    $.id    must be integer, received "1" (string)
            at openapi.yaml#/components/schemas/Pet/properties/id

    spec: openapi.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json
```

- 오류 목록은 `toSatisfyApiSpec()`과 같은 형식(`formatErrorList`)으로 보여 준다.
- 한 테스트에서 어긋난 응답이 여럿이면 첫 줄을 `2 MSW mock responses do not satisfy the API spec`으로 바꾸고 응답마다 블록을 나눈다.
- 요청이 다른 테스트에서 시작됐으면 블록에 `requested in: <테스트 이름>` 줄을 더한다(아래 "await하지 않은 요청").

## 동작

### MSW와 연결하는 방식

MSW의 생명주기 이벤트만 쓴다. 핸들러나 MSW 내부는 건드리지 않는다.

- `response:mocked`(인자 `{ request, requestId, response }`)에서 응답을 검사한다. 이 이벤트는 핸들러가 응답한 요청에만 온다. `passthrough()`나 처리되지 않은 요청은 오지 않으므로 검사하지 않는다.
- 응답 본문은 `response.clone()`으로 읽는다. MSW 문서가 이벤트에서 본문을 읽을 때 clone하라고 정한다. 프로토타입에서 clone으로 읽어도 앱의 본문 읽기에 영향이 없었고, 앱이 본문을 읽지 않는 요청도 검사됐다.
- 목 Response의 `url`은 빈 문자열이다. 그래서 응답을 정규화할 때 `request.url`과 `request.method`를 쓴다.
- `request:start`에서 그 요청이 시작된 테스트 이름을 Request 인스턴스별로(WeakMap) 적어 둔다. MSW는 두 이벤트에 같은 Request 인스턴스를 넘긴다(msw 2·3, fetch·http·axios·XHR에서 확인). `response:mocked`는 MSW 안에서 `queueMicrotask`로 늦게 오고 `request:end`보다 뒤에 온다(msw 3.0.9 소스와 프로토타입에서 확인). 그래서 이름은 `request:end`에서 지우지 않고 `response:mocked`에서 꺼낼 때 지운다.

### 실패를 테스트에 전달하는 방식

- 이벤트 리스너에서 throw하면 테스트가 실패하지 않는다. 프로토타입에서 확인한 결과 fetch는 200으로 끝나고, Vitest는 "Unhandled Rejection"으로 실행 전체를 실패시키지만 어느 테스트가 원인인지는 표시하지 않는다.
- 그래서 검사 결과를 모아 두고 `afterEach`에서 판정한다.
  1. 아직 끝나지 않은 검사(본문 읽기는 비동기)를 모두 기다린다.
  2. 모은 위반을 비우고, 하나라도 있으면 `OpenApiMockError`를 던진다. Vitest와 Jest 모두 `afterEach`의 오류를 그 테스트의 실패로 표시한다.
- `afterAll`에서 리스너를 떼고(`events.removeListener`, `removeAllListeners`는 사용자 리스너까지 지우므로 쓰지 않는다) 마지막으로 한 번 더 판정한다. 모든 테스트가 끝난 뒤 도착한 응답도 이렇게 실패로 남는다.

### 검사 규칙

- `toSatisfyApiSpec()`과 같은 `validateResponse()`를 쓴다. 상태 코드, content-type, 본문, 응답 헤더 검사와 `strict`·`checkHeaders`·`ignorePaths` 설정을 `setupOpenApi()`에서 그대로 가져온다.
- **스펙에 없는 경로는 기본으로 건너뛴다.** MSW는 분석 도구, 인증 서버, 다른 API처럼 이 스펙과 상관없는 호스트도 목으로 처리하는 경우가 많다. 오류가 모두 경로 오류(`kind: 'path'`)면 위반으로 보지 않는다. `validateMswResponses(server, { unknownPaths: 'fail' })`로 바꾸면 실패로 본다.
- **스트리밍 응답은 건너뛴다.** `text/event-stream`처럼 끝나지 않는 본문을 clone해서 읽으면 검사가 끝나지 않는다. content-type이 `text/event-stream`이면 본문을 읽지 않고 상태 코드와 헤더만 검사한다.
- **커버리지에 넣지 않는다.** 커버리지 보고서는 "실제 API 응답을 검사한 테스트"를 세기 위한 것이다. 목 응답이 들어가면 실제 API를 검사하지 않았는데도 그 응답이 검사된 것처럼 보인다.

### await하지 않은 요청

컴포넌트의 effect에서 보내고 테스트가 기다리지 않는 요청은 테스트가 끝난 뒤에 시작될 수 있다. 프로토타입에서 이런 요청은 `request:start`부터 테스트가 끝난 뒤에 와서, 위반이 **다음 테스트**의 실패로 잡혔다. 기다리는 시간을 늘려도 달라지지 않았다.

- 위반은 버려지지 않는다. 다음 테스트나 `afterAll`에서 반드시 실패로 나온다.
- 엉뚱한 테스트가 실패로 표시되는 걸 줄이려고, 요청이 시작된 테스트가 지금 테스트와 다르면 메시지에 `requested in: <테스트 이름>`을 붙인다.
- README에 "목 응답을 받는 요청은 테스트 안에서 끝까지 기다리라"는 안내를 넣는다. Testing Library의 `findBy*`나 `waitFor`로 화면 변화를 기다리면 된다.
- `test.concurrent`에서는 어느 테스트의 요청인지 가릴 수 없다. README에 한계로 적는다.

## API

```ts
export interface MswEventSource {
  events: {
    on(type: string, listener: (event: any) => void): unknown;
    removeListener(type: string, listener: (event: any) => void): unknown;
  };
}

export interface ValidateMswOptions {
  /** 스펙에 없는 경로의 목 응답을 어떻게 볼지. 기본 'skip'. */
  unknownPaths?: 'skip' | 'fail';
}

export function validateMswResponses(server: MswEventSource, options?: ValidateMswOptions): void;
```

- `openapi-matchers/vitest`와 `openapi-matchers/jest`에서 내보낸다. 기본 진입점(`openapi-matchers`)은 테스트 러너의 `afterEach`를 모르므로 내보내지 않는다.
- `setupOpenApi()`보다 먼저 부르면 `validateMswResponses needs a spec. Call setupOpenApi() first.`로 실패한다(`getState`와 같은 오류).
- **msw를 의존성에 넣지 않는다.** `server`를 구조적 타입(`MswEventSource`)으로 받는다. `setupServer()`의 반환값과 `setupWorker()`의 반환값 모두 이 모양이고, msw 2.x와 3.x 모두 이벤트 인자가 `{ request, requestId, response }`다. 3.x는 이벤트를 클래스 인스턴스로 바꿨지만 이 세 속성을 구조 분해하는 리스너는 그대로 동작한다(마이그레이션 문서).
- 옵션은 하나만 둔다. `strict`와 `checkHeaders`는 `setupOpenApi()` 설정을 따른다. 목에만 다른 설정을 쓰고 싶다는 요청이 오면 그때 옵션을 더한다.

## 하지 않는 것

- **브라우저(`setupWorker`, Vitest browser mode).** 지금은 `node:fs`, `node:path`, `node:v8` 등을 최상위에서 import해서 브라우저에서 불러올 수 없다. 스펙 객체를 받고 Node 의존을 뺀 별도 진입점이 필요하다. 수요를 보고 다음 단계로 미룬다.
- **핸들러 래퍼(`createSpecHttp()` 등).** 핸들러를 정의한 파일과 줄을 메시지에 보여 줄 수 있지만, 모든 핸들러 정의를 바꿔야 하고 openapi-msw의 `createOpenApiHttp`와 겹친다. 이미 만든 핸들러 배열을 감싸려면 MSW의 `protected` 속성을 건드려야 해서 깨지기 쉽다.
- **`setupOpenApi({ msw: server })` 자동 연결.** `setupOpenApi()`에 `afterEach` 등록이라는 부수효과가 생긴다. `validateMswResponses()`를 먼저 내고 쓰는 사람이 생기면 그 위에 추가한다.
- **요청 검증.** 앱이 보낸 요청 본문·쿼리를 스펙과 대조하는 기능은 따로 설계한다.

## 위험

- `response:mocked`가 `request:end`보다 늦게 오는 순서는 MSW 내부 구현(`queueMicrotask`)에 기대고 있다. 공식으로 보장된 순서가 아니므로 마이너 버전에서 바뀔 수 있다. 이름을 `request:end`에서 지우지 않는 방식이라 순서가 바뀌어도 동작은 같다. 이름만 남는 걸 막으려고 `afterAll`에서 맵을 비운다.
- MSW가 이벤트 인자 모양을 바꾸면 깨진다. msw 2.x와 3.x를 모두 devDependency로 두고 테스트한다(아래).

## 테스트

- 단위 테스트(Vitest, `test/msw/`), msw 3.x 기준
  - 스펙과 맞는 목 응답: 통과
  - 본문 위반(필수 필드 누락, 타입, enum): 그 테스트가 실패하고 메시지가 위 형식과 같다
  - 문서화되지 않은 상태 코드, 필수 응답 헤더 누락
  - 한 테스트에서 위반 여러 개: 블록이 나뉜다
  - 앱이 본문을 읽지 않는 요청도 검사된다
  - 앱 쪽 본문 읽기가 영향을 받지 않는다(clone 확인)
  - 스펙에 없는 호스트: 기본 통과, `unknownPaths: 'fail'`이면 실패
  - `passthrough()`된 요청은 검사하지 않는다
  - `text/event-stream` 응답: 본문을 읽지 않고 끝난다
  - `ignorePaths`, `strict`, `checkHeaders: false`가 적용된다
  - await하지 않은 요청: 다음 테스트 실패에 `requested in:` 줄이 붙는다
  - 마지막 테스트 뒤에 온 위반: `afterAll`에서 실패한다
  - `setupOpenApi()` 없이 부르면 오류
  - 커버리지 보고서에 목 응답이 들어가지 않는다
- msw 2.x 호환 테스트: 같은 케이스 일부를 msw 2.x로 돌린다. 패키지 별칭(`msw2: npm:msw@2`)으로 두 버전을 함께 설치한다.
- Jest 테스트: `test/jest/`에 같은 핵심 케이스(통과, 본문 위반, 스펙에 없는 호스트)를 둔다.
- e2e(`test:package`): 빌드된 패키지를 설치한 프로젝트에서 Vitest와 Jest로 위반이 테스트 실패가 되는지 확인한다.
- 타입 검사: `setupServer()`의 반환값을 타입 캐스트 없이 `validateMswResponses()`에 넘길 수 있는지 확인한다(msw 2.x, 3.x).

## 문서와 버전

- README에 "MSW mocks" 절을 더한다. 사용법, 실패 메시지, 스펙에 없는 경로, await 안내, 한계(브라우저, `test.concurrent`).
- CHANGELOG Added, `llms.txt`, `skills/openapi-matchers/SKILL.md`에 반영한다.
- 기존 동작을 바꾸지 않는 기능 추가라 0.4.0(minor)으로 낸다.

## 구현하며 바뀐 점 (코드 리뷰 반영)

- 검사 중 생긴 오류(본문 읽기 실패 등)는 요청 정보와 함께 `OpenApiMockError`로 감싸 모으고, 같은 afterEach에서 위반과 한 오류로 묶어 던진다. 요청이 다른 테스트에서 시작됐으면 `requested in:`을 붙인다.
- 핸들러가 throw하면 MSW가 만드는 500(`statusText: 'Unhandled Exception'`)은 검사하지 않는다. MSW가 핸들러 오류를 직접 보고한다.
- 목 본문은 2초 안에 끝나야 한다. 넘으면 `body did not finish within 2000 ms`로 실패하고 복사본 읽기를 취소한다. 타이머는 모듈을 불러올 때 잡은 실제 `setTimeout`이라 가짜 타이머의 영향을 받지 않는다.
- afterAll에서 보고할 때는 `requested in:`을 항상 붙인다. Jest는 마지막 테스트 뒤에도 현재 테스트 이름이 남아 있을 수 있다.
- Vitest는 afterEach 콜백에 인자를 넘기므로 보고 함수를 화살표 함수로 감싸 부른다.
- `OpenApiMockError`를 `/vitest`, `/jest` 진입점에서 export한다.
- 실제 Vitest 실행 테스트는 JSON reporter와 `NO_COLOR`로 결과를 읽는다. 터미널 색과 reporter가 환경(CI, AI 에이전트)에 따라 달라지기 때문이다.

## 근거 자료

- 프로토타입: msw 3.0.9 + Vitest 5.1.2, openapi-matchers 0.3.0 로컬 빌드. 설계안 B(`validateMswResponses`)와 C(핸들러 래퍼)를 구현해 비교했다.
- MSW 문서(context7): Life-cycle events API, 2.x → 3.x 마이그레이션.
