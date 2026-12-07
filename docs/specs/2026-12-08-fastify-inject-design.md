# Fastify inject() 응답 지원 설계

Fastify 테스트에서 가장 많이 쓰는 `app.inject()` 응답을 `toSatisfyApiSpec()`에 바로 넘길 수 있게 한다.

```ts
const response = await app.inject({ method: 'GET', url: '/pets/1' });
expect(response).toSatisfyApiSpec();
```

## 왜

- 지원 응답은 supertest, axios, fetch(`fromFetch`), Playwright(`fromPlaywright`)뿐이다. Fastify 사용자가 쓰는 `inject()` 응답을 넘기면 "Unsupported response object" 오류가 난다.
- Fastify는 주간 다운로드 약 2,500만인 주류 프레임워크다. 공식 Testing 가이드도 `inject()`를 기본 방법으로 안내한다.
- 이후 Fastify Ecosystem 문서에 등록하려면 Fastify 연동이 먼저 갖춰져 있어야 한다.

## inject() 응답의 모양 (fastify 5.12.8, light-my-request에서 확인)

| 필드 | 값 |
|---|---|
| `statusCode` | 숫자 |
| `headers` | 이름이 소문자인 객체 |
| `body` | 문자열 (바이너리도 문자열로 디코드되어 깨진다) |
| `rawPayload` | Buffer |
| `raw.req.method`, `raw.req.url` | 요청 메서드와 경로(쿼리 포함). `app.inject().get('/x')` 체인 방식도 같다 |

- 204처럼 본문이 없으면 `body`는 `''`이고 content-type 헤더가 없다.
- 메서드와 경로가 응답에 들어 있고 본문도 이미 읽혀 있으므로, fetch처럼 비동기 헬퍼를 거칠 필요가 없다.

## 접근: 자동 인식

supertest, axios처럼 `normalizeResponse()`가 inject 응답을 알아본다. 새 공개 API는 없다.

검토한 다른 방식:

- `fromInject()` 헬퍼: 명시적이지만 할 일이 없는 한 단계가 생긴다. fetch에 헬퍼가 필요한 이유(비동기 본문, 메서드 미기록)가 inject에는 없다.
- 자동 인식과 헬퍼를 둘 다 제공: 공개 API만 늘어난다.

## 인식 조건 (`isInject`)

다음을 모두 만족하면 inject 응답으로 본다.

- `statusCode`가 숫자
- `rawPayload`가 `Uint8Array`(Buffer)
- `raw`가 객체이고 `raw.req.method`, `raw.req.url`이 문자열

supertest(`status` 숫자 + `req.path`)와 axios(`config` + `data`)는 `statusCode`와 `rawPayload`가 없어서 겹치지 않는다. 판별 순서는 supertest, axios 다음, 직접 만든 객체(`isNormalized`) 앞이다.

## 변환 (`fromInject`, 내부 함수)

| NormalizedResponse | 값 |
|---|---|
| `method` | `raw.req.method`를 대문자로 |
| `url` | `raw.req.url` 그대로 (supertest의 `req.path`처럼 경로와 쿼리) |
| `status` | `statusCode` |
| `headers` | `lowerCaseHeaders(headers)` |
| `body` | 아래 규칙 |

본문 규칙:

1. `rawPayload`가 비어 있으면 `undefined`.
2. content-type이 JSON이면 `parseTextBody(body, contentType)`로 파싱한다. JSON이 아니면 문자열로 남는다(기존 규칙과 같다).
3. content-type이 텍스트(`text/*`, `application/xml`, `*+xml`, `application/x-www-form-urlencoded`)이거나 없으면 `body` 문자열 그대로.
4. 그 밖(이미지, PDF 등)은 `rawPayload` Buffer. 검증기는 `Uint8Array` 본문을 비교하지 않으므로 파일 응답은 본문 검사를 건너뛴다. supertest가 바이너리를 Buffer로 주는 것과 같다.

## 오류 메시지

`normalizeResponse()`의 마지막 안내 문구에 inject 응답을 넣는다.

> Unsupported response object. Pass a supertest, axios or Fastify inject() response, the result of fromFetch() or fromPlaywright(), or an object with { method, url, status, headers, body }.

## 테스트

단위 테스트 (`normalize-response` 테스트에 추가, 실제 inject 응답 모양의 객체 사용):

- JSON 본문을 파싱한다 (`application/json; charset=utf-8`)
- `text/plain` 본문은 문자열로 둔다
- `image/png` 본문은 Buffer로 둔다
- 204 빈 본문은 `undefined`
- 쿼리가 들어간 URL을 그대로 둔다
- 소문자 메서드(`get`)를 대문자로 바꾼다
- supertest, axios 응답을 inject로 잘못 알아보지 않는다

통합 테스트 (fastify를 devDependency로 추가):

- 실제 Fastify 앱의 `inject()` 응답이 스펙을 통과한다
- 스펙에 없는 상태 코드와 스펙과 다른 본문은 실패하고, 실패 메시지에 메서드와 경로 템플릿이 나온다
- 체인 방식 `app.inject().get('/x')` 응답도 인식한다

## examples/fastify

Nest 예제와 같은 구조로 만든다.

- `src/app.ts`: `@fastify/swagger`를 등록한 앱을 만드는 함수
- `test/openapi.setup.ts`: 앱을 띄워 `setupOpenApi({ spec: app.swagger() })`로 넘기고 닫는다
- `test/pets.test.ts`: inject 응답을 검사한다
- Nest 예제처럼 Vitest로 돌리고, `npm run test:examples`에 넣는다. 스펙을 만들려면 앱을 비동기로 띄워야 해서, Jest의 동기 설정 파일과는 맞지 않는다. Jest 사용자는 같은 코드를 `beforeAll`에서 부르면 된다고 README에 적는다.

예제는 Fastify가 스스로 잡지 못하는 경우를 보여 준다. fastify 5.12.8로 확인한 결과, Fastify는 응답 스키마로 직렬화하면서 문서에 없는 필드를 걸러 내고, `required` 필드가 빠지면 500을 낸다. 그래서 본문 모양만 보여 주면 이 도구가 왜 필요한지 드러나지 않는다. 대신 Fastify가 그대로 내보내는 다음 두 경우를 보여 준다.

- 핸들러가 스펙에 없는 상태 코드(409)를 돌려주는 경우: Fastify는 그대로 보낸다.
- 잘못된 요청 본문에 Fastify가 자동으로 내는 400: `@fastify/swagger`는 이 응답을 문서에 넣지 않으므로, 문서화하라고 알려 준다.

## 문서

- README 지원 응답 목록에 Fastify inject를 추가하고, examples 목록에 `examples/fastify`를 넣는다.
- `llms.txt`와 에이전트 스킬의 지원 응답 설명을 갱신한다.
- CHANGELOG에 새 항목을 추가한다. 새 기능이므로 0.5.0으로 한다.

## 범위 밖

- `app.swagger()`를 자동으로 불러오는 Fastify 플러그인: 설정 파일 몇 줄이면 된다.
- light-my-request를 의존성으로 추가: 모양으로 판별하므로 필요 없다.
- Fastify Ecosystem 문서 등록 PR: 이 기능을 배포한 뒤 따로 한다.
