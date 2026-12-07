# 응답 헤더 검증 설계

jest-openapi #205("Validation of HTTP response header", 2020년부터 열림)의 요청을 openapi-matchers에서 해결한다.

## 지금 상태

- `toSatisfyApiSpec()`은 경로, 메서드, 상태 코드, content-type, 본문만 검사한다.
- 응답 객체의 `headers`에 문서화된 헤더는 보지 않는다. 필수 헤더가 빠져도, 타입이 달라도 통과한다.
- 헤더 이름은 응답을 읽을 때 이미 소문자로 정규화된다(`lowerCaseHeaders`). 값이 배열이면 `", "`로 이어 붙인다.

## 실제 스펙에서 헤더가 쓰이는 모습

| 스펙 | 응답 수 | 헤더를 정의한 응답 | 헤더 정의 | `required: true` | 타입 |
|---|---|---|---|---|---|
| GitHub | 3,855 | 263 | 267 | 0 | string 261, integer 6 |
| Stripe | 1,224 | 0 | 0 | 0 | - |
| OpenAI | 1,969 | 205 | 207 | 0 | integer 202, string 3, number 2 |

- 큰 공개 스펙은 `required`를 쓰지 않는다. 실제로 걸리는 건 "있는 헤더의 값이 타입과 맞는가"다(OpenAI `Retry-After: integer` 201곳).
- 사용자가 직접 쓰는 스펙에서는 `201`의 `Location`, 페이지네이션 헤더처럼 `required: true`가 흔하다.
- 세 스펙 모두 `content` 방식 헤더와 `style` 지정은 없다.

## 검사 규칙

응답에 문서화된 `headers`의 각 항목에 대해:

1. **`Content-Type`은 건너뛴다.** OpenAPI 명세가 응답 헤더 정의의 `Content-Type`을 무시하라고 정한다(content-type은 이미 따로 검사한다). GitHub 스펙에 실제로 1곳 있다.
2. **이름은 대소문자를 구분하지 않는다.** 정의의 이름을 소문자로 바꿔 응답 헤더에서 찾는다.
3. **없을 때:** `required: true`면 실패, 아니면 통과.
4. **있을 때:** 문자열 값을 스키마 타입에 맞게 바꾼 뒤(아래) 스키마로 검사한다. 본문과 같은 Ajv 컴파일(`spec.compile`)을 쓰므로 `$ref`, 3.0 `nullable`, format 검사가 그대로 적용된다.
5. **`$ref`:** 헤더 정의 자체가 `#/components/headers/...`를 가리키면 따라간다. 풀리지 않는 `$ref`는 본문과 같은 방식의 오류로 알린다.
6. **`content` 방식 헤더**(스키마 대신 미디어 타입으로 정의)는 검사하지 않는다. 실제 스펙에서 쓰는 곳이 없어 범위에서 뺀다. README에 적는다.
7. **문서화되지 않은 헤더는 strict 모드에서도 실패로 보지 않는다.** `date`, `etag`, 프록시가 붙이는 헤더처럼 문서와 상관없는 헤더가 늘 있기 때문이다.
8. **본문 검사와 함께 모은다.** 헤더 오류가 있어도 본문 검사는 계속하고, 두 종류 오류를 한 메시지에 보여 준다. 본문이 없는 응답(`201`, `204`)에서도 헤더는 검사한다.

### 문자열 값 바꾸기(OpenAPI 헤더의 `style: simple` 규칙)

스키마(`$ref`를 따라간 결과)의 `type`으로 정한다. 3.0 `nullable`로 생긴 `['integer', 'null']` 같은 목록은 `null`이 아닌 타입을 쓴다.

| 스키마 타입 | 바꾸는 방법 | 바꿀 수 없을 때 |
|---|---|---|
| `integer`, `number` | 앞뒤 공백을 뺀 값이 숫자 형식이면 숫자로 | 문자열 그대로 두고 검사(→ "must be integer, received "soon" (string)") |
| `boolean` | `true`/`false`만 불리언으로 | 문자열 그대로 |
| `array` | `,`로 나누고 앞뒤 공백 제거, 각 항목을 `items` 타입으로 바꿈 | - |
| `object` | `explode: true`면 `k=v,k2=v2`, 아니면 `k,v,k2,v2` | 짝이 맞지 않으면 문자열 그대로 |
| `string`, 타입 없음, `oneOf` 등 | 바꾸지 않음 | - |

바꿀 수 없는 값을 문자열로 남겨 두면 Ajv가 타입 오류를 내므로, 오류 메시지가 본문과 같은 형식이 된다.

## 실패 메시지

```
expected GET /pets → 200 to satisfy the API spec

  header x-next      is required but missing
                     at openapi.yaml#/paths/~1pets/get/responses/200/headers/X-Next
  header retry-after must be integer, received "soon" (string)
                     at openapi.yaml#/components/headers/RetryAfter/schema
  $.id               must be integer, received "7" (string)
                     at openapi.yaml#/components/schemas/Pet/properties/id

  spec: openapi.yaml#/paths/~1pets/get/responses/200
```

- 헤더 오류를 본문 오류보다 먼저 보여 준다.
- `at`은 본문과 같은 방식으로, 값을 거부한 스키마의 위치(없음 오류는 헤더 정의 위치)를 가리킨다.
- 본문 오류가 없으면 `spec:` 줄은 응답 정의를 가리킨다. 본문 오류가 있으면 지금처럼 content 위치를 가리킨다.

## API 변화

- `ValidationErrorKind`에 `'header'` 추가.
- `ValidationError`에 `header?: string`(스펙에 적힌 헤더 이름) 추가. 헤더 오류의 `instancePath`는 `''`.
- 옵션 `checkHeaders`(기본 `true`). `setupOpenApi({ checkHeaders: false })`로 전부 끄고, `toSatisfyApiSpec({ checkHeaders: false })`로 한 번만 끌 수 있다. `validateResponse()`도 같은 옵션을 받는다.

## 기본값: 켬

- "응답이 스펙을 만족한다"에 헤더가 들어가는 게 사용자 기대에 맞다(#205의 요청 내용).
- 0.x라서 새 실패가 생기는 변경을 minor 버전(0.3.0)에 넣을 수 있다. CHANGELOG의 Changed와 README "Coming from jest-openapi"의 차이 목록에 적는다.
- 업그레이드로 갑자기 실패하는 사용자는 `checkHeaders: false` 한 줄로 이전 동작을 되찾는다.

## 하지 않는 것

- 요청 헤더 검사, 문서화되지 않은 헤더 감지, `content` 방식 헤더, 커버리지 변경.

## 테스트

- 단위 테스트(validate-response)
  - 필수 헤더 없음, 선택 헤더 없음
  - 정수 헤더 정상·오류, 배열 헤더, `explode` 객체 헤더
  - 대소문자 다른 이름, `Content-Type` 정의 무시
  - `#/components/headers` `$ref`, 풀리지 않는 `$ref`
  - 3.0 `nullable` 헤더
  - 본문 없는 `201`의 필수 `Location`
  - 헤더와 본문 오류 동시 보고
  - `checkHeaders: false`(전역, 1회)
- 실패 메시지 테스트(failure-message, matchers): 표의 형식, `at` 줄.
- 응답 형식별 테스트: supertest, axios, fetch, Playwright에서 여러 값 헤더(`", "`로 이어진 값)가 배열 헤더로 읽히는지.
- 실제 스펙 테스트(`test:specs`)를 다시 돌려 기존 결과가 바뀌지 않는지 확인. 예시 검사는 헤더를 쓰지 않으므로 바뀌지 않아야 한다.
- e2e(`test:package`)와 타입 검사.
