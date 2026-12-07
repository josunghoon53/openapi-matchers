# MSW 요청 검증 설계 (보류)

> **상태: 보류(2026-12-08).** 지금 병목은 기능이 아니라 사용자가 라이브러리를 찾지 못하는 것이어서, 정한 내용만 남기고 구현은 미룬다. 사용자가 요청 검증을 원한다는 신호(이슈, 질문)가 오면 이 문서에서 이어 간다. 아직 정하지 않은 것은 "남은 결정"에 적었다.

0.4.0의 `validateMswResponses()`는 MSW 핸들러가 돌려준 **응답**을 검사한다. 이 설계는 앱이 MSW로 **보낸 요청**(본문, 쿼리, 경로 파라미터, 헤더)을 스펙과 대조한다.

## 왜 필요한가

- 목은 어떤 요청이든 받아 준다. 앱이 필드 이름을 틀리거나(`nmae`), 필수 쿼리를 빠뜨리거나, `page=abc`처럼 타입이 틀린 값을 보내도 테스트는 통과하고 실제 서버에서야 400이 난다.
- 응답 검증과 합치면 "MSW 목을 스펙과 양방향으로 검증한다"가 된다.

## 정한 것

### 켜는 방법

기존 함수에 옵션을 더한다. 기본값은 꺼짐이라 0.4.0 사용자의 테스트가 갑자기 실패하지 않는다.

```ts
validateMswResponses(server, { requests: true });
```

검토한 다른 안: 새 함수 `validateMswRequests(server)`(둘 다 쓰려면 두 줄, 이벤트 구독도 두 번), 통합 함수 `validateMsw(server)`(이름이 두 개가 되어 문서가 길어짐).

### 검사 범위

본문, 쿼리, 경로 파라미터, 헤더를 모두 검사한다.

1. 경로와 메서드: 응답 검증과 같은 `matchOperation`을 쓴다.
2. `parameters`: path item과 operation의 것을 합치고 이름과 위치가 같으면 operation 쪽이 이긴다.
   - path: 템플릿에서 값을 뽑아 스키마 타입으로 바꾼 뒤 검사한다.
   - query: `required` 누락을 잡는다. 값은 `style`/`explode`대로 해석한다(기본 `form` + `explode: true`면 `?tag=a&tag=b`가 배열, `deepObject` 지원).
   - header: `required` 누락과 스키마를 검사한다. OpenAPI 규칙대로 `Accept`, `Content-Type`, `Authorization`은 건너뛴다.
3. `requestBody`: `required: true`인데 본문이 없으면 실패, 문서에 없는 content-type이면 실패. JSON은 스키마 검사, `application/x-www-form-urlencoded`는 쿼리처럼 해석해 검사, `multipart`와 바이너리는 건너뛴다.
4. 요청 본문에서는 `readOnly` 속성을 빼고 판정한다. 클라이언트가 `id`를 보내지 않았다고 `required` 위반으로 잡지 않기 위해서다.
5. 문서에 없는 쿼리 파라미터와 본문 속성은 `strict: true`일 때만 실패로 본다.

### 구조

엔진에 `validateRequest(spec, request, options)`를 만들어 공개 API로 내보내고 MSW 쪽은 호출만 한다. 응답 검증과 경로 매칭, 스키마 컴파일, 오류 형식을 공유하고 나중에 supertest 요청이나 서버 미들웨어에서도 쓸 수 있다.

```
src/validate/validate-request.ts   validateRequest()
src/validate/coerce-param.ts       쿼리·경로 문자열 → 스키마 타입 (coerce-header.ts의 스칼라 변환 공유)
src/runtime/msw.ts                 requests 옵션, request:start에서 요청 복제
src/runtime/failure-message.ts     요청 위반을 응답 위반과 같은 블록에 표시
```

검토한 다른 안: MSW 전용 내부 검사기(재사용 불가, 결국 같은 코드), 기존 라이브러리(`openapi-request-validator` 등: 의존성 증가, 오류 형식 불일치, 3.1 미지원인 것도 있음).

### MSW에서 확인한 사실

- 이벤트에서 요청 본문을 읽으려면 `request.clone()`을 써야 한다(MSW 문서 "Life-cycle events > Clone before reading").
- 핸들러가 복제 없이 `request.json()`으로 본문을 읽으면 그 뒤에는 복제할 수 없다. 그래서 복제는 핸들러보다 먼저 오는 `request:start`에서 동기로 해야 한다.

## 남은 결정

- 어떤 요청을 검사할지: 핸들러가 응답한 요청(`response:mocked`)만 검사할지, `passthrough()`와 처리되지 않은 요청도 검사할지. 응답한 요청만 검사하는 쪽으로 기울어 있다. 그 경우 `request:start`에서 만든 복제본은 `response:bypass`, `request:unhandled`에서 읽지 않고 취소해야 한다.
- 실패 메시지 모양: 요청 위반 블록의 첫 줄과 `at`/`spec:` 줄 형식.
- 본문 읽기 시간 제한: 응답처럼 2초로 할지.
- 테스트 계획과 README 문구.
- 브라우저(`setupWorker`) 지원은 0.4.0과 같이 범위 밖이다.
