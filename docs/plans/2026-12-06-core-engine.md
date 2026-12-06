# openapi-matchers 핵심 엔진 구현 계획 (Plan 1/3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 테스트 러너와 무관한 핵심 엔진을 만든다. 스펙을 읽고, 요청에 맞는 operation을 찾고, 응답을 문서와 비교해 구조화된 결과를 돌려주는 `validateResponse`와 `validateSchema`까지가 범위다.

**Architecture:** 스펙 파일과 그 파일이 `$ref`로 가리키는 파일을 모두 동기적으로 읽는다. 모든 `$ref`를 절대 주소로 바꾼 뒤 파일마다 Ajv(JSON Schema 2020-12)에 등록한다. 그래서 스펙 안의 어떤 스키마든 따로 컴파일할 수 있다. 3.0 스키마는 등록 전에 2020-12 형태로 바꾼다. 경로 매칭, 응답 선택, 오류 정리, 엄격 모드 검사는 각각 독립된 모듈이다.

**Tech Stack:** TypeScript 7, Vitest 5, Ajv 8 (`ajv/dist/2020.js`), ajv-formats 3, yaml 2. 테스트에만 supertest와 axios를 쓴다. 개발에는 Node 22.12 이상이 필요하다(Vitest 5 요구 사항).

**설계 문서:** `docs/specs/2026-12-06-openapi-matchers-design.md`

**전체 계획 구성**
- **Plan 1 (이 문서):** 핵심 엔진. 이 계획이 끝나면 `validateResponse`를 직접 호출해 쓸 수 있다.
- **Plan 2:** Vitest/Jest 매처, `setupOpenApi`, jest-openapi 호환 기본 내보내기, `ignorePaths`, 커버리지 수집과 보고, 실패 메시지 출력.
- **Plan 3:** 원본 이슈 회귀 모음 정리, 원본 테스트 이식(호환성), 실제 연동 예제(Express, Playwright, Nest), 빌드(tsup, ESM/CJS, `exports`), CI, README.

**검증 상태:** 이 계획의 코드는 작성 전에 임시 프로젝트에서 그대로 실행해 확인했다. 테스트 파일 11개, 테스트 85개가 통과했고 `tsc`도 통과했다(2026-12-06, Node 22.23).

## 설계 문서와 달라진 점

계획을 쓰면서 실제로 돌려 보고 바꾼 결정이다. 설계 문서도 같이 고쳤다.

1. **스펙 로더를 동기 방식으로 바꿨다.** 원본 `jestOpenAPI(path)`가 동기라서 호환하려면 동기 로딩이 필요하다. 그래서 `@apidevtools/json-schema-ref-parser`(비동기만 지원) 대신, 파일마다 Ajv에 등록하는 방식을 쓴다.
2. **v0.1에서 URL 스펙을 뺐다.** 동기 로딩과 맞지 않는다. 사용자가 직접 받아서 객체로 넘기면 된다.
3. **엄격 모드를 `unevaluatedProperties: false` 주입 대신 데이터 순회로 구현한다.** 공유 컴포넌트에 그 키워드를 넣으면, 그 컴포넌트를 `allOf`로 확장한 모든 스키마가 확장 필드를 거부한다.
4. **Playwright 응답도 `fromFetch`처럼 `fromPlaywright()`로 먼저 읽는다.** Playwright의 본문 읽기는 비동기다.
5. **오류 메시지는 영어로 쓴다.** 국제 사용자를 위한 라이브러리라서다.

## 파일 구조

```
package.json, tsconfig.json, .gitignore
src/
  index.ts                         공개 API 내보내기
  types.ts                         공용 타입 (Spec, NormalizedResponse, ValidationResult …)
  media-type.ts                    content-type 해석
  spec/pointer.ts                  JSON pointer 읽기·쓰기, 표시용 경로
  spec/convert-schema.ts           ② OpenAPI 3.0 → JSON Schema 2020-12
  spec/load-spec.ts                ① 스펙 로더 (파일·객체, 외부 $ref, 버전 판별, Ajv 등록)
  match/match-operation.ts         ③ 경로 매처
  response/normalize-response.ts   ④ supertest·axios 어댑터
  response/read-response.ts        ④ fromFetch, fromPlaywright
  validate/select-response.ts      ⑤ 상태 코드·content-type 선택
  validate/format-errors.ts        ⑤ Ajv 오류 정리 (oneOf 가장 가까운 분기)
  validate/find-undocumented.ts    엄격 모드: 문서에 없는 필드 찾기
  validate/validate-response.ts    validateResponse
  validate/validate-schema.ts      validateSchema
test/
  helpers.ts, server.ts, fixtures/{petstore-30.yaml, owner.yaml, minimal-31.yaml}
  spec/, match/, response/, validate/  (src와 같은 구조)
```

⑥ 커버리지 수집기는 매처와 함께 Plan 2에서 만든다. 이 계획의 `ValidationResult.match`가 그 입력이 된다.

---

### Task 1: 프로젝트 기본 설정

의존성, TypeScript, 공용 타입, 테스트 도우미와 픽스처를 준비한다. 테스트 코드는 없다.

**Files:**
- Create: `package.json`, `tsconfig.json`, `.gitignore`
- Create: `src/types.ts`
- Create: `test/helpers.ts`, `test/fixtures/petstore-30.yaml`, `test/fixtures/owner.yaml`, `test/fixtures/minimal-31.yaml`

- [ ] **Step 1: 설정 파일 작성**

`package.json`:

```json
{
  "name": "openapi-matchers",
  "version": "0.0.0",
  "description": "Vitest and Jest matchers that check HTTP responses against an OpenAPI 3.0/3.1 document",
  "license": "MIT",
  "type": "module",
  "engines": {
    "node": ">=20"
  },
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc -p ."
  },
  "dependencies": {
    "ajv": "^8.20.0",
    "ajv-formats": "^3.0.1",
    "yaml": "^2.9.1"
  },
  "devDependencies": {
    "@types/node": "^22.20.7",
    "@types/supertest": "^7.2.1",
    "axios": "^1.22.0",
    "supertest": "^7.3.2",
    "typescript": "^7.0.2",
    "vitest": "^5.1.2"
  }
}
```

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["src", "test"]
}
```

`.gitignore`:

```
node_modules
dist
coverage
```

- [ ] **Step 2: 의존성 설치**

```bash
npm install ajv@^8.20.0 ajv-formats@^3.0.1 yaml@^2.9.1
npm install -D typescript@^7.0.2 vitest@^5.1.2 @types/node@^22 supertest@^7.3.2 @types/supertest axios
```

기대 결과: `package.json`에 `dependencies` 3개와 `devDependencies` 6개가 추가됩니다.

- [ ] **Step 3: 공용 타입 작성**

`src/types.ts`:

```ts
import type Ajv2020 from 'ajv/dist/2020.js';

// A parsed JSON/YAML value. OpenAPI documents are loose, so code narrows it where needed.
export type JsonObject = Record<string, any>;

export interface OpenApiDocument extends JsonObject {
  openapi: string;
  servers?: Array<{ url: string; variables?: Record<string, { default?: string }> }>;
  paths?: Record<string, JsonObject>;
  components?: JsonObject;
}

// "3.1" covers every version whose schemas are JSON Schema 2020-12 (3.1 and 3.2).
export type OpenApiVersion = '3.0' | '3.1';

export interface Spec {
  readonly version: OpenApiVersion;
  /** File name shown in error messages, or "spec" for an object. */
  readonly name: string;
  /** Ajv key of the root document. Every `$ref` in the spec is absolute and starts with a key like this. */
  readonly rootKey: string;
  readonly document: OpenApiDocument;
  readonly ajv: Ajv2020;
  /** Returns the value an absolute `$ref` points to, or undefined. */
  resolveRef(ref: string): unknown;
}

export interface NormalizedResponse {
  /** Upper case, for example "GET". */
  method: string;
  /** Path and query, or a full URL. */
  url: string;
  status: number;
  /** Header names in lower case. */
  headers: Record<string, string>;
  /** Parsed JSON, text, a Buffer for binary bodies, or undefined when there is no body. */
  body: unknown;
}

export type ValidationErrorKind = 'path' | 'method' | 'status' | 'content-type' | 'body';

export interface ValidationError {
  kind: ValidationErrorKind;
  /** Where in the body the problem is, for example "$.owner.name". "$" is the whole body. */
  instancePath: string;
  message: string;
  /** Where in the spec the response is documented, for example "openapi.yaml#/paths/~1pets/get/responses/200". */
  specPointer: string;
}

export interface OperationMatch {
  pathTemplate: string;
  method: string;
  /** The responses key that was used, such as "200", "4XX" or "default". */
  statusKey?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: ValidationError[];
  /** Set once the request matched an operation. The coverage report uses it. */
  match?: OperationMatch;
}

export interface ValidateOptions {
  /** Treat response properties that the schema does not document as errors. */
  strict?: boolean;
}
```

- [ ] **Step 4: 테스트 도우미와 픽스처 작성**

`petstore-30.yaml`은 이후 거의 모든 테스트가 쓴다. 고정 경로와 파라미터 경로, 서버 base path, `4XX`와 `default` 응답, 공유 응답 `$ref`, 본문 없는 응답, 바이너리와 텍스트 응답, `nullable`, 자기 자신을 참조하는 외부 파일을 모두 담고 있다.

`test/helpers.ts`:

```ts
import { fileURLToPath } from 'node:url';

/** Absolute path of a file in test/fixtures. */
export const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
```

`test/fixtures/petstore-30.yaml`:

```yaml
openapi: 3.0.3
info:
  title: Petstore
  version: 1.0.0
servers:
  - url: https://api.example.com/v1
paths:
  /pets:
    get:
      responses:
        '200':
          description: All pets
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: '#/components/schemas/Pet'
    post:
      responses:
        '201':
          description: Created
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pet'
        4XX:
          $ref: '#/components/responses/ClientError'
  /pets/mine:
    get:
      responses:
        '200':
          description: My pets
          content:
            application/json:
              schema:
                type: array
                items:
                  $ref: '#/components/schemas/Pet'
  /pets/{petId}:
    get:
      responses:
        '200':
          description: One pet
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Pet'
        '404':
          description: Not found
        default:
          description: Unexpected error
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
    delete:
      responses:
        '204':
          description: Deleted
  /pets/{petId}/photo:
    get:
      responses:
        '200':
          description: Photo file
          content:
            application/octet-stream:
              schema:
                type: string
                format: binary
  /pets/{petId}/name:
    get:
      responses:
        '200':
          description: Name as text
          content:
            text/plain:
              schema:
                type: string
                maxLength: 5
components:
  responses:
    ClientError:
      description: Client error
      content:
        application/json:
          schema:
            $ref: '#/components/schemas/Error'
  schemas:
    Pet:
      type: object
      required: [id, name]
      properties:
        id:
          type: integer
        name:
          type: string
        tag:
          type: string
          nullable: true
        owner:
          $ref: './owner.yaml'
    Error:
      type: object
      required: [message]
      properties:
        message:
          type: string
```

`test/fixtures/owner.yaml`:

```yaml
type: object
required: [name]
properties:
  name:
    type: string
  friend:
    $ref: './owner.yaml'
```

`test/fixtures/minimal-31.yaml`:

```yaml
openapi: 3.1.0
info:
  title: Minimal
  version: 1.0.0
paths:
  /items/{id}:
    get:
      responses:
        '200':
          description: One item
          content:
            application/json:
              schema:
                type: object
                required: [id]
                properties:
                  id:
                    type: string
                    format: uuid
                  note:
                    type: [string, 'null']
```

- [ ] **Step 5: 타입 검사와 커밋**

```bash
npx tsc -p .
git add package.json package-lock.json tsconfig.json .gitignore src/types.ts test/helpers.ts test/fixtures
git commit -m "chore: 프로젝트 기본 설정과 공용 타입, 테스트 픽스처 추가"
```

기대 결과: `tsc`가 아무것도 출력하지 않고 끝납니다.

### Task 2: JSON pointer 도우미

스펙 위치 표시(`openapi.yaml#/paths/~1pets/get`), `$ref` 따라가기, 오류 경로 표시(`$.owner.name`)에 쓴다.

**Files:**
- Create: `src/spec/pointer.ts`
- Test: `test/spec/pointer.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/spec/pointer.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { getByPointer, toDisplayPath, toPointer } from '../../src/spec/pointer.js';

describe('toPointer', () => {
  it('escapes "/" and "~" in segments', () => {
    expect(toPointer(['paths', '/pets/{petId}', 'get'])).toBe('#/paths/~1pets~1{petId}/get');
    expect(toPointer(['a~b'])).toBe('#/a~0b');
  });
});

describe('getByPointer', () => {
  const document = { paths: { '/pets/{petId}': { get: { ok: true } } }, list: ['x', 'y'] };

  it('reads escaped and percent-encoded segments', () => {
    expect(getByPointer(document, '/paths/~1pets~1{petId}/get')).toEqual({ ok: true });
    expect(getByPointer(document, '/paths/~1pets~1%7BpetId%7D/get')).toEqual({ ok: true });
  });

  it('reads array items and the whole document', () => {
    expect(getByPointer(document, '/list/1')).toBe('y');
    expect(getByPointer(document, '')).toBe(document);
  });

  it('returns undefined for a missing value', () => {
    expect(getByPointer(document, '/paths/nope/get')).toBeUndefined();
  });
});

describe('toDisplayPath', () => {
  it('formats a pointer as a path that people can read', () => {
    expect(toDisplayPath('')).toBe('$');
    expect(toDisplayPath('/owner/tags/0')).toBe('$.owner.tags[0]');
    expect(toDisplayPath('/odd key/a~1b')).toBe('$["odd key"]["a/b"]');
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

실행: `npx vitest run test/spec/pointer.test.ts`

기대 결과: FAIL. 아직 구현 파일이 없어서 import 오류(`Failed to resolve import` 또는 `Cannot find module`)가 납니다.

- [ ] **Step 3: 구현**

`src/spec/pointer.ts`:

```ts
const escapeSegment = (segment: string) => segment.replace(/~/g, '~0').replace(/\//g, '~1');

const unescapeSegment = (segment: string) => {
  let decoded = segment;

  try {
    decoded = decodeURIComponent(segment);
  } catch {
    // A literal "%" that is not an escape: keep the segment as it is.
  }

  return decoded.replace(/~1/g, '/').replace(/~0/g, '~');
};

/** Builds a JSON pointer fragment such as "#/paths/~1pets/get". */
export function toPointer(segments: string[]): string {
  return `#/${segments.map(escapeSegment).join('/')}`;
}

/** Reads the value at a JSON pointer, given without the leading "#" (for example "/paths/~1pets"). */
export function getByPointer(document: unknown, pointer: string): unknown {
  if (pointer === '' || pointer === '/') {
    return document;
  }

  let current: unknown = document;

  for (const segment of pointer.slice(1).split('/').map(unescapeSegment)) {
    if (current === null || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }

  return current;
}

/** Turns a JSON pointer like "/owner/tags/0" into "$.owner.tags[0]". */
export function toDisplayPath(pointer: string): string {
  if (pointer === '') {
    return '$';
  }

  return pointer
    .slice(1)
    .split('/')
    .map((segment) => segment.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((path, segment) => {
      if (/^\d+$/.test(segment)) return `${path}[${segment}]`;
      if (/^[A-Za-z_$][\w$]*$/.test(segment)) return `${path}.${segment}`;
      return `${path}[${JSON.stringify(segment)}]`;
    }, '$');
}
```

- [ ] **Step 4: 테스트 통과 확인**

실행: `npx vitest run test/spec/pointer.test.ts`

기대 결과: PASS, 5개 테스트 통과.

- [ ] **Step 5: 타입 검사와 커밋**

```bash
npx tsc -p .
git add src/spec/pointer.ts test/spec/pointer.test.ts
git commit -m "feat: JSON pointer 도우미 추가"
```

기대 결과: `tsc`가 아무것도 출력하지 않고 끝납니다.

### Task 3: OpenAPI 3.0 스키마 변환기 (설계 ②)

3.0의 `nullable`과 boolean 형식 `exclusiveMinimum`/`exclusiveMaximum`을 JSON Schema 2020-12 형태로 바꾼다. `example`, `default`, `enum`, `const` 안의 데이터는 건드리지 않는다. `properties` 안에 `enum` 같은 이름의 필드가 있어도 스키마로 처리한다. 원본 이슈 #240(`nullable` 무시)의 기반이다.

**Files:**
- Create: `src/spec/convert-schema.ts`
- Test: `test/spec/convert-schema.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/spec/convert-schema.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { convertOpenApi30Schemas } from '../../src/spec/convert-schema.js';

const convert = <T>(value: T): T => {
  convertOpenApi30Schemas(value);
  return value;
};

describe('convertOpenApi30Schemas', () => {
  it('adds "null" to the type of a nullable schema', () => {
    expect(convert({ type: 'string', nullable: true })).toEqual({ type: ['string', 'null'] });
  });

  it('adds null to the enum of a nullable schema', () => {
    expect(convert({ type: 'string', enum: ['a'], nullable: true })).toEqual({ type: ['string', 'null'], enum: ['a', null] });
  });

  it('wraps a nullable schema without a type in anyOf', () => {
    expect(convert({ $ref: '#/x', nullable: true })).toEqual({ anyOf: [{ $ref: '#/x' }, { type: 'null' }] });
  });

  it('removes nullable: false', () => {
    expect(convert({ type: 'string', nullable: false })).toEqual({ type: 'string' });
  });

  it('turns boolean exclusive limits into numbers', () => {
    expect(convert({ type: 'number', minimum: 5, exclusiveMinimum: true, maximum: 9, exclusiveMaximum: false })).toEqual({
      type: 'number',
      exclusiveMinimum: 5,
      maximum: 9,
    });
  });

  it('converts nested schemas, including a property named like a keyword', () => {
    const schema = convert({ type: 'object', properties: { enum: { type: 'string', nullable: true } } });
    expect(schema.properties.enum).toEqual({ type: ['string', 'null'] });
  });

  it('leaves example data alone', () => {
    expect(convert({ type: 'object', example: { nullable: true } })).toEqual({ type: 'object', example: { nullable: true } });
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

실행: `npx vitest run test/spec/convert-schema.test.ts`

기대 결과: FAIL. 아직 구현 파일이 없어서 import 오류(`Failed to resolve import` 또는 `Cannot find module`)가 납니다.

- [ ] **Step 3: 구현**

`src/spec/convert-schema.ts`:

```ts
// Keys whose values are data, not schemas. Their contents must not be rewritten.
const DATA_KEYS = new Set(['example', 'examples', 'default', 'enum', 'const']);
// Keys whose values map names to schemas. A name in them is not a keyword.
const SCHEMA_MAP_KEYS = new Set(['properties', 'patternProperties', 'schemas', '$defs', 'definitions']);

/**
 * Rewrites OpenAPI 3.0 schema keywords into JSON Schema 2020-12, in place:
 * `nullable` and the boolean forms of `exclusiveMinimum` and `exclusiveMaximum`.
 */
export function convertOpenApi30Schemas(node: unknown): void {
  walk(node, false);
}

function walk(node: unknown, isSchemaMap: boolean): void {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, false);
    return;
  }

  if (node === null || typeof node !== 'object') {
    return;
  }

  const object = node as Record<string, unknown>;

  for (const [key, value] of Object.entries(object)) {
    if (!isSchemaMap && DATA_KEYS.has(key)) continue;
    walk(value, !isSchemaMap && SCHEMA_MAP_KEYS.has(key));
  }

  if (!isSchemaMap) {
    convertSchema(object);
  }
}

function convertSchema(schema: Record<string, unknown>): void {
  convertExclusive(schema, 'exclusiveMinimum', 'minimum');
  convertExclusive(schema, 'exclusiveMaximum', 'maximum');

  if (schema.nullable === true) {
    makeNullable(schema);
  } else if (schema.nullable === false) {
    delete schema.nullable;
  }
}

function convertExclusive(schema: Record<string, unknown>, exclusiveKey: string, limitKey: string): void {
  if (typeof schema[exclusiveKey] !== 'boolean') {
    return;
  }

  if (schema[exclusiveKey] === true && typeof schema[limitKey] === 'number') {
    schema[exclusiveKey] = schema[limitKey];
    delete schema[limitKey];
  } else {
    delete schema[exclusiveKey];
  }
}

function makeNullable(schema: Record<string, unknown>): void {
  delete schema.nullable;

  if (Array.isArray(schema.enum) && !schema.enum.includes(null)) {
    schema.enum = [...schema.enum, null];
  }

  if (typeof schema.type === 'string') {
    schema.type = [schema.type, 'null'];
    return;
  }

  if (Array.isArray(schema.type)) {
    if (!schema.type.includes('null')) schema.type = [...schema.type, 'null'];
    return;
  }

  // No type, for example only `$ref` or `allOf`: accept null next to the original schema.
  const original = { ...schema };
  for (const key of Object.keys(schema)) delete schema[key];
  schema.anyOf = [original, { type: 'null' }];
}
```

- [ ] **Step 4: 테스트 통과 확인**

실행: `npx vitest run test/spec/convert-schema.test.ts`

기대 결과: PASS, 7개 테스트 통과.

- [ ] **Step 5: 타입 검사와 커밋**

```bash
npx tsc -p .
git add src/spec/convert-schema.ts test/spec/convert-schema.test.ts
git commit -m "feat: OpenAPI 3.0 스키마를 JSON Schema 2020-12로 변환"
```

기대 결과: `tsc`가 아무것도 출력하지 않고 끝납니다.

### Task 4: 스펙 로더 (설계 ①)

YAML/JSON 파일이나 객체를 동기적으로 읽는다. `$ref`가 가리키는 다른 파일도 읽는다(원본 #216). 모든 `$ref`를 절대 주소로 바꾸고, 파일마다 Ajv에 등록한다. 3.0이면 등록 전에 Task 3의 변환을 적용한다. 객체로 받은 스펙은 복사해서 쓰므로 원본 객체는 바뀌지 않는다.

Ajv 옵션의 의미는 이렇다. `strict: false`는 OpenAPI 전용 키워드(`discriminator`, `example` 등)를 무시한다. `validateSchema: false`는 OpenAPI 문서 전체를 메타 스키마로 검사하지 않게 한다. `verbose: true`는 오류에 스키마와 데이터를 담아서 Task 9의 오류 정리가 쓸 수 있게 한다.

**Files:**
- Create: `src/spec/load-spec.ts`
- Test: `test/spec/load-spec.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/spec/load-spec.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { loadSpec, SpecError } from '../../src/spec/load-spec.js';
import { fixture } from '../helpers.js';

describe('loadSpec', () => {
  it('reads a YAML file and detects OpenAPI 3.0', () => {
    const spec = loadSpec(fixture('petstore-30.yaml'));

    expect(spec.version).toBe('3.0');
    expect(spec.name).toBe('petstore-30.yaml');
    expect(Object.keys(spec.document.paths ?? {})).toContain('/pets/{petId}');
  });

  it('detects OpenAPI 3.1', () => {
    expect(loadSpec(fixture('minimal-31.yaml')).version).toBe('3.1');
  });

  it('converts 3.0 schemas while loading', () => {
    const spec = loadSpec(fixture('petstore-30.yaml'));
    expect(spec.document.components?.schemas.Pet.properties.tag).toEqual({ type: ['string', 'null'] });
  });

  it('follows a $ref to another file, including one that refers to itself', () => {
    const spec = loadSpec(fixture('petstore-30.yaml'));
    const owner = spec.resolveRef(spec.document.components?.schemas.Pet.properties.owner.$ref) as Record<string, any>;

    expect(owner.required).toEqual(['name']);
    expect(spec.resolveRef(owner.properties.friend.$ref)).toBe(owner);
  });

  it('compiles schemas that use references in other files', () => {
    const spec = loadSpec(fixture('petstore-30.yaml'));
    const validate = spec.ajv.compile(spec.document.components?.schemas.Pet);

    expect(validate({ id: 1, name: 'Rex', owner: { name: 'Kim', friend: { name: 'Lee' } } })).toBe(true);
    expect(validate({ id: 1, name: 'Rex', owner: { friend: {} } })).toBe(false);
  });

  it('accepts an object and leaves it unchanged', () => {
    const source = { openapi: '3.0.3', info: { title: 't', version: '1' }, paths: {}, components: { schemas: { A: { type: 'string', nullable: true } } } };
    const spec = loadSpec(source);

    expect(spec.name).toBe('spec');
    expect(source.components.schemas.A).toEqual({ type: 'string', nullable: true });
  });

  it('rejects Swagger 2.0', () => {
    expect(() => loadSpec({ swagger: '2.0' })).toThrow(/Swagger 2\.0/);
  });

  it('rejects a document without a supported version', () => {
    expect(() => loadSpec({ openapi: '4.0.0' })).toThrow(SpecError);
  });

  it('rejects a missing file', () => {
    expect(() => loadSpec('does-not-exist.yaml')).toThrow(/not found/);
  });

  it('rejects a reference to another file in an object spec', () => {
    expect(() => loadSpec({ openapi: '3.1.0', components: { schemas: { A: { $ref: './a.yaml' } } } })).toThrow(/file path/);
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

실행: `npx vitest run test/spec/load-spec.test.ts`

기대 결과: FAIL. 아직 구현 파일이 없어서 import 오류(`Failed to resolve import` 또는 `Cannot find module`)가 납니다.

- [ ] **Step 3: 구현**

`src/spec/load-spec.ts`:

```ts
import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { parse as parseYaml } from 'yaml';

import type { OpenApiDocument, OpenApiVersion, Spec } from '../types.js';
import { convertOpenApi30Schemas } from './convert-schema.js';
import { getByPointer } from './pointer.js';

/** Ajv key of a spec that was passed as an object. */
const OBJECT_ROOT_KEY = 'openapi-matchers:spec';

export class SpecError extends Error {
  override name = 'SpecError';
}

/**
 * Loads an OpenAPI 3.0 or 3.1 document from a YAML or JSON file, or from an object.
 * Files that it references with `$ref` are loaded too. Loading is synchronous.
 */
export function loadSpec(source: string | object): Spec {
  const files = new Map<string, unknown>();
  let rootKey: string;
  let name: string;

  if (typeof source === 'string') {
    const path = resolve(source);
    if (!existsSync(path)) throw new SpecError(`OpenAPI file not found: ${path}`);
    rootKey = pathToFileURL(path).href;
    name = basename(path);
    loadFiles(rootKey, files);
  } else {
    rootKey = OBJECT_ROOT_KEY;
    name = 'spec';
    const document = structuredClone(source);
    files.set(rootKey, document);
    rewriteRefs(document, rootKey, () => {});
  }

  const document = files.get(rootKey) as OpenApiDocument;
  const version = detectVersion(document, name);

  if (version === '3.0') {
    for (const file of files.values()) convertOpenApi30Schemas(file);
  }

  const ajv = new Ajv2020({ strict: false, allErrors: true, validateSchema: false, verbose: true });
  addFormats(ajv);
  for (const [key, file] of files) ajv.addSchema(file as object, key);

  return {
    version,
    name,
    rootKey,
    document,
    ajv,
    resolveRef: (ref) => {
      const hash = ref.indexOf('#');
      const file = hash === -1 ? ref : ref.slice(0, hash);
      return getByPointer(files.get(file), hash === -1 ? '' : ref.slice(hash + 1));
    },
  };
}

function loadFiles(rootKey: string, files: Map<string, unknown>): void {
  const queue = [rootKey];

  while (queue.length > 0) {
    const href = queue.shift()!;
    if (files.has(href)) continue;

    const path = fileURLToPath(href);
    if (!existsSync(path)) throw new SpecError(`Referenced file not found: ${path}`);

    const document = parseFile(path);
    files.set(href, document);
    rewriteRefs(document, href, (file) => {
      if (!files.has(file)) queue.push(file);
    });
  }
}

function parseFile(path: string): unknown {
  const text = readFileSync(path, 'utf8');

  try {
    return path.endsWith('.json') ? JSON.parse(text) : parseYaml(text);
  } catch (error) {
    throw new SpecError(`Could not parse ${path}: ${(error as Error).message}`);
  }
}

/**
 * Makes every `$ref` absolute, so any schema in the spec can be compiled on its own.
 * Calls `found` with the file part of each reference.
 */
function rewriteRefs(node: unknown, base: string, found: (file: string) => void): void {
  if (Array.isArray(node)) {
    for (const item of node) rewriteRefs(item, base, found);
    return;
  }

  if (node === null || typeof node !== 'object') {
    return;
  }

  const object = node as Record<string, unknown>;

  for (const [key, value] of Object.entries(object)) {
    if (key === '$ref' && typeof value === 'string') {
      const absolute = absoluteRef(value, base);
      object[key] = absolute;
      found(absolute.split('#')[0]!);
    } else {
      rewriteRefs(value, base, found);
    }
  }
}

function absoluteRef(ref: string, base: string): string {
  if (ref.startsWith('#')) {
    return base + ref;
  }

  if (base === OBJECT_ROOT_KEY) {
    throw new SpecError(`The $ref "${ref}" points to another file. Pass the spec as a file path so that it can be resolved.`);
  }

  const absolute = new URL(ref, base);
  if (absolute.protocol !== 'file:') {
    throw new SpecError(`The $ref "${ref}" is not a local file. Only local files are supported.`);
  }

  return absolute.href;
}

function detectVersion(document: OpenApiDocument | undefined, name: string): OpenApiVersion {
  const version = document?.openapi;

  if (typeof version === 'string' && /^3\.0\./.test(version)) return '3.0';
  if (typeof version === 'string' && /^3\.[12]\./.test(version)) return '3.1';

  if (typeof document?.swagger === 'string') {
    throw new SpecError(`${name} is Swagger ${document.swagger}. openapi-matchers supports OpenAPI 3.0 and 3.1.`);
  }

  throw new SpecError(
    `${name} has no supported "openapi" version (found ${JSON.stringify(version)}). openapi-matchers supports OpenAPI 3.0 and 3.1.`,
  );
}
```

- [ ] **Step 4: 테스트 통과 확인**

실행: `npx vitest run test/spec/load-spec.test.ts`

기대 결과: PASS, 10개 테스트 통과.

- [ ] **Step 5: 타입 검사와 커밋**

```bash
npx tsc -p .
git add src/spec/load-spec.ts test/spec/load-spec.test.ts
git commit -m "feat: 외부 \$ref를 포함한 동기 스펙 로더 추가"
```

기대 결과: `tsc`가 아무것도 출력하지 않고 끝납니다.

### Task 5: 경로 매처 (설계 ③)

요청 메서드와 URL로 operation을 찾는다. `servers`의 base path(상대 경로 포함, #247)와 쿼리, 끝의 `/`를 정리한다. 고정 세그먼트가 많은 템플릿을 우선하고(#229), 동점이면 스펙에 먼저 나온 것을 고른다. `:`는 일반 문자로 비교한다(#286). 맞는 경로가 없으면 가장 비슷한 템플릿을 제안한다.

**Files:**
- Create: `src/match/match-operation.ts`
- Test: `test/match/match-operation.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/match/match-operation.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { matchOperation } from '../../src/match/match-operation.js';
import { loadSpec } from '../../src/spec/load-spec.js';
import type { OpenApiDocument } from '../../src/types.js';
import { fixture } from '../helpers.js';

const petstore = loadSpec(fixture('petstore-30.yaml')).document;
const templateOf = (document: OpenApiDocument, method: string, url: string) => {
  const result = matchOperation(document, method, url);
  return result.kind === 'matched' ? result.pathTemplate : result.kind;
};

describe('matchOperation', () => {
  it('matches a templated path', () => {
    expect(templateOf(petstore, 'GET', '/pets/42')).toBe('/pets/{petId}');
  });

  it('prefers a literal segment over a parameter (issue #229)', () => {
    expect(templateOf(petstore, 'GET', '/pets/mine')).toBe('/pets/mine');
  });

  it('strips the server base path, the query and a trailing slash', () => {
    expect(templateOf(petstore, 'GET', '/v1/pets/42')).toBe('/pets/{petId}');
    expect(templateOf(petstore, 'GET', 'https://api.example.com/v1/pets?limit=1')).toBe('/pets');
    expect(templateOf(petstore, 'GET', '/pets/42/')).toBe('/pets/{petId}');
  });

  it('accepts a relative server URL (issue #247)', () => {
    const document = { openapi: '3.1.0', servers: [{ url: 'api/v2' }], paths: { '/a': { get: {} } } };
    expect(templateOf(document, 'GET', '/api/v2/a')).toBe('/a');
  });

  it('reports the documented methods when the method is missing', () => {
    expect(matchOperation(petstore, 'PATCH', '/pets/42')).toEqual({
      kind: 'method-not-allowed',
      pathTemplate: '/pets/{petId}',
      allowed: ['GET', 'DELETE'],
    });
  });

  it('suggests the closest path when none matches', () => {
    expect(matchOperation(petstore, 'GET', '/petz/42')).toEqual({ kind: 'path-not-found', pathname: '/petz/42', suggestion: '/pets/{petId}' });
  });

  it('matches a parameter inside a segment', () => {
    const document = { openapi: '3.1.0', paths: { '/files/{name}.{ext}': { get: {} } } };
    expect(templateOf(document, 'GET', '/files/report.pdf')).toBe('/files/{name}.{ext}');
  });

  it('treats ":" as a literal character (issue #286)', () => {
    const document = { openapi: '3.1.0', paths: { '/items/{id}': { get: {} }, '/items:batch': { post: {} } } };
    expect(templateOf(document, 'POST', '/items:batch')).toBe('/items:batch');
    expect(templateOf(document, 'POST', '/items:other')).toBe('path-not-found');
  });

  it('picks the template with more literal segments among several parameters (issue #229)', () => {
    const document = { openapi: '3.1.0', paths: { '/a/{x}/{y}': { get: {} }, '/a/{x}/b': { get: {} } } };
    expect(templateOf(document, 'GET', '/a/1/b')).toBe('/a/{x}/b');
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

실행: `npx vitest run test/match/match-operation.test.ts`

기대 결과: FAIL. 아직 구현 파일이 없어서 import 오류(`Failed to resolve import` 또는 `Cannot find module`)가 납니다.

- [ ] **Step 3: 구현**

`src/match/match-operation.ts`:

```ts
import type { JsonObject, OpenApiDocument } from '../types.js';

const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

export type OperationLookup =
  | { kind: 'matched'; pathTemplate: string; method: string; operation: JsonObject }
  | { kind: 'path-not-found'; pathname: string; suggestion?: string }
  | { kind: 'method-not-allowed'; pathTemplate: string; allowed: string[] };

/**
 * Finds the operation for a request. When several path templates match, the one with the most
 * literal segments wins (`/pets/mine` over `/pets/{id}`); on a tie, the first one in the spec.
 */
export function matchOperation(document: OpenApiDocument, method: string, url: string): OperationLookup {
  const pathname = trimTrailingSlash(new URL(url, 'http://localhost').pathname);
  const paths = document.paths ?? {};
  const templates = Object.keys(paths);
  let best: { template: string; literals: number } | undefined;

  for (const base of basePaths(document)) {
    const path = stripBase(pathname, base);
    if (path === undefined) continue;

    for (const template of templates) {
      const literals = matchTemplate(template, path);
      if (literals !== undefined && (best === undefined || literals > best.literals)) {
        best = { template, literals };
      }
    }
  }

  if (best === undefined) {
    return { kind: 'path-not-found', pathname, suggestion: closestTemplate(pathname, templates) };
  }

  const pathItem = paths[best.template] ?? {};
  const operation = pathItem[method.toLowerCase()];

  if (operation === undefined || operation === null || typeof operation !== 'object') {
    const allowed = HTTP_METHODS.filter((name) => pathItem[name]).map((name) => name.toUpperCase());
    return { kind: 'method-not-allowed', pathTemplate: best.template, allowed };
  }

  return { kind: 'matched', pathTemplate: best.template, method: method.toUpperCase(), operation };
}

/** Path prefixes from `servers`, longest first, plus "" so that unprefixed requests match too. */
function basePaths(document: OpenApiDocument): string[] {
  const bases = (document.servers ?? []).map((server) => {
    const url = server.url.replace(/\{([^}]+)\}/g, (_, name: string) => server.variables?.[name]?.default ?? '');

    try {
      return trimTrailingSlash(new URL(url, 'http://localhost').pathname);
    } catch {
      return '';
    }
  });

  return [...new Set([...bases.map((base) => (base === '/' ? '' : base)), ''])].sort((a, b) => b.length - a.length);
}

function stripBase(pathname: string, base: string): string | undefined {
  if (base === '') return pathname;
  if (pathname === base) return '/';
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : undefined;
}

/** Returns how many literal segments matched, or undefined when the path does not fit the template. */
function matchTemplate(template: string, path: string): number | undefined {
  const templateSegments = trimTrailingSlash(template).split('/');
  const pathSegments = path.split('/');

  if (templateSegments.length !== pathSegments.length) {
    return undefined;
  }

  let literals = 0;

  for (const [index, segment] of templateSegments.entries()) {
    const actual = pathSegments[index]!;

    if (!segment.includes('{')) {
      if (segment !== actual) return undefined;
      literals += 1;
    } else if (!segmentPattern(segment).test(actual)) {
      return undefined;
    }
  }

  return literals;
}

function segmentPattern(segment: string): RegExp {
  const parts = segment.split(/\{[^}]+\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${parts.join('[^/]+')}$`);
}

function trimTrailingSlash(path: string): string {
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

function closestTemplate(pathname: string, templates: string[]): string | undefined {
  let closest: string | undefined;
  let closestDistance = Number.POSITIVE_INFINITY;

  for (const template of templates) {
    const distance = levenshtein(pathname, fillParameters(template, pathname));
    if (distance < closestDistance) {
      closest = template;
      closestDistance = distance;
    }
  }

  return closest;
}

/** Puts the request's own segments into a template's parameters, so only real differences count. */
function fillParameters(template: string, pathname: string): string {
  const templateSegments = template.split('/');
  const pathSegments = pathname.split('/');

  if (templateSegments.length !== pathSegments.length) {
    return template;
  }

  return templateSegments
    .map((segment, index) => (segment.includes('{') ? pathSegments[index]! : segment))
    .join('/');
}

function levenshtein(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);

  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost);
    }
    previous = current;
  }

  return previous[b.length]!;
}
```

- [ ] **Step 4: 테스트 통과 확인**

실행: `npx vitest run test/match/match-operation.test.ts`

기대 결과: PASS, 9개 테스트 통과.

- [ ] **Step 5: 타입 검사와 커밋**

```bash
npx tsc -p .
git add src/match/match-operation.ts test/match/match-operation.test.ts
git commit -m "feat: 고정 경로를 우선하는 operation 매처 추가"
```

기대 결과: `tsc`가 아무것도 출력하지 않고 끝납니다.

### Task 6: 응답 어댑터: supertest와 axios (설계 ④)

클라이언트 응답을 공통 형태 `NormalizedResponse`로 바꾼다. 실제 HTTP 서버를 띄워서 진짜 supertest·axios 응답으로 테스트한다. 계획 작성 때 확인한 실제 동작은 이렇다. supertest는 빈 본문이면 `text`가 `""`이고 `body`가 `{}`다. 텍스트 본문이면 `body`가 `{}`라서 `text`를 써야 한다. 바이너리면 `text`가 없고 `body`가 Buffer다. axios는 빈 본문이면 `data`가 `""`다.

**Files:**
- Create: `src/media-type.ts`
- Create: `src/response/normalize-response.ts`
- Create: `test/server.ts`
- Test: `test/response/normalize-response.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/server.ts`:

```ts
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** A small HTTP server with one route per kind of body. */
export async function startServer(): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server: Server = createServer((request, response) => {
    const path = request.url ?? '/';

    if (path.startsWith('/json')) {
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ id: 1 }));
    } else if (path === '/empty') {
      response.writeHead(204);
      response.end();
    } else if (path === '/text') {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('hello');
    } else {
      response.writeHead(200, { 'content-type': 'application/octet-stream' });
      response.end(Buffer.from([1, 2, 3]));
    }
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
```

`test/response/normalize-response.test.ts`:

```ts
import axios from 'axios';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { normalizeResponse, UnsupportedResponseError } from '../../src/response/normalize-response.js';
import { startServer } from '../server.js';

let server: Awaited<ReturnType<typeof startServer>>;

beforeAll(async () => {
  server = await startServer();
});

afterAll(() => server.close());

describe('normalizeResponse with supertest', () => {
  it('reads method, path with query, status, headers and the parsed JSON body', async () => {
    const response = normalizeResponse(await request(server.baseUrl).post('/json?x=1'));

    expect(response).toMatchObject({ method: 'POST', url: '/json?x=1', status: 200, body: { id: 1 } });
    expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
  });

  it('gives undefined for an empty body', async () => {
    expect(normalizeResponse(await request(server.baseUrl).get('/empty')).body).toBeUndefined();
  });

  it('gives the text of a text body', async () => {
    expect(normalizeResponse(await request(server.baseUrl).get('/text')).body).toBe('hello');
  });

  it('gives a Buffer for a binary body', async () => {
    expect(normalizeResponse(await request(server.baseUrl).get('/binary')).body).toBeInstanceOf(Uint8Array);
  });
});

describe('normalizeResponse with axios', () => {
  it('reads method, URL, status, headers and data', async () => {
    const response = normalizeResponse(await axios.post(`${server.baseUrl}/json?x=1`));

    expect(response).toMatchObject({ method: 'POST', url: `${server.baseUrl}/json?x=1`, status: 200, body: { id: 1 } });
    expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
  });

  it('joins baseURL and a relative URL', async () => {
    const client = axios.create({ baseURL: `${server.baseUrl}/` });
    expect(normalizeResponse(await client.get('json')).url).toBe(`${server.baseUrl}/json`);
  });

  it('gives undefined for an empty body', async () => {
    expect(normalizeResponse(await axios.get(`${server.baseUrl}/empty`)).body).toBeUndefined();
  });
});

describe('normalizeResponse with other values', () => {
  it('returns a normalized response as it is', () => {
    const response = { method: 'GET', url: '/pets', status: 200, headers: {}, body: [] };
    expect(normalizeResponse(response)).toBe(response);
  });

  it('asks for fromFetch when given a fetch Response', async () => {
    const response = await fetch(`${server.baseUrl}/json`);
    expect(() => normalizeResponse(response)).toThrow(/fromFetch/);
  });

  it('asks for fromPlaywright when given a Playwright response', () => {
    const playwrightLike = { status: () => 200, url: () => '/', headers: () => ({}), text: async () => '' };
    expect(() => normalizeResponse(playwrightLike)).toThrow(/fromPlaywright/);
  });

  it('rejects anything else', () => {
    expect(() => normalizeResponse({ foo: 1 })).toThrow(UnsupportedResponseError);
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

실행: `npx vitest run test/response/normalize-response.test.ts`

기대 결과: FAIL. 아직 구현 파일이 없어서 import 오류(`Failed to resolve import` 또는 `Cannot find module`)가 납니다.

- [ ] **Step 3: 구현**

`src/media-type.ts`:

```ts
/** "application/json; charset=utf-8" → "application/json". */
export function mediaTypeOf(contentType: string | undefined): string | undefined {
  const mediaType = contentType?.split(';')[0]?.trim().toLowerCase();
  return mediaType === '' ? undefined : mediaType;
}

/** application/json, application/problem+json and the like. */
export function isJsonMediaType(contentType: string | undefined): boolean {
  return /^[\w.+-]+\/(?:[\w.-]+\+)?json$/.test(mediaTypeOf(contentType) ?? '');
}
```

`src/response/normalize-response.ts`:

```ts
import { isJsonMediaType } from '../media-type.js';
import type { NormalizedResponse } from '../types.js';

export class UnsupportedResponseError extends Error {
  override name = 'UnsupportedResponseError';
}

type Unknown = Record<string, unknown>;

const isObject = (value: unknown): value is Unknown => value !== null && typeof value === 'object';

/**
 * Turns a supertest or axios response, or an already normalized response, into a NormalizedResponse.
 * fetch and Playwright responses have to be read first with fromFetch() or fromPlaywright().
 */
export function normalizeResponse(response: unknown): NormalizedResponse {
  if (isSupertest(response)) return fromSupertest(response);
  if (isAxios(response)) return fromAxios(response);
  if (isNormalized(response)) return response;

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
    'Unsupported response object. Pass a supertest or axios response, the result of fromFetch() or fromPlaywright(), ' +
      'or an object with { method, url, status, headers, body }.',
  );
}

export function lowerCaseHeaders(headers: unknown): Record<string, string> {
  const source = isObject(headers) && typeof headers.toJSON === 'function' ? (headers.toJSON as () => unknown)() : headers;
  const result: Record<string, string> = {};

  if (isObject(source)) {
    for (const [name, value] of Object.entries(source)) {
      if (value === undefined || value === null) continue;
      result[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
    }
  }

  return result;
}

/** Parses a text body the way a JSON client would. An empty body becomes undefined. */
export function parseTextBody(text: string, contentType: string | undefined): unknown {
  if (text === '') return undefined;
  if (!isJsonMediaType(contentType)) return text;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

interface SupertestResponse {
  status: number;
  headers: unknown;
  body: unknown;
  text?: string;
  req: { method: string; path: string };
}

function isSupertest(value: unknown): value is SupertestResponse {
  return (
    isObject(value) &&
    typeof value.status === 'number' &&
    isObject(value.req) &&
    typeof value.req.method === 'string' &&
    typeof value.req.path === 'string'
  );
}

function fromSupertest(response: SupertestResponse): NormalizedResponse {
  const headers = lowerCaseHeaders(response.headers);
  let body: unknown;

  if (response.text === '') {
    body = undefined;
  } else if (isJsonMediaType(headers['content-type']) || typeof response.text !== 'string') {
    // JSON is parsed by supertest; binary bodies come as a Buffer with no text.
    body = response.body;
  } else {
    body = response.text;
  }

  return { method: response.req.method.toUpperCase(), url: response.req.path, status: response.status, headers, body };
}

interface AxiosResponse {
  status: number;
  headers: unknown;
  data: unknown;
  config: { method?: string; url?: string; baseURL?: string };
}

function isAxios(value: unknown): value is AxiosResponse {
  return isObject(value) && typeof value.status === 'number' && isObject(value.config) && 'data' in value;
}

function fromAxios(response: AxiosResponse): NormalizedResponse {
  return {
    method: (response.config.method ?? 'get').toUpperCase(),
    url: axiosUrl(response.config),
    status: response.status,
    headers: lowerCaseHeaders(response.headers),
    body: response.data === '' ? undefined : response.data,
  };
}

function axiosUrl(config: AxiosResponse['config']): string {
  const url = config.url ?? '';
  if (/^[a-z][a-z\d+.-]*:/i.test(url) || !config.baseURL) return url;
  return `${config.baseURL.replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`;
}

function isNormalized(value: unknown): value is NormalizedResponse {
  return (
    isObject(value) &&
    typeof value.method === 'string' &&
    typeof value.url === 'string' &&
    typeof value.status === 'number' &&
    isObject(value.headers) &&
    'body' in value
  );
}
```

- [ ] **Step 4: 테스트 통과 확인**

실행: `npx vitest run test/response/normalize-response.test.ts`

기대 결과: PASS, 11개 테스트 통과.

- [ ] **Step 5: 타입 검사와 커밋**

```bash
npx tsc -p .
git add src/media-type.ts src/response/normalize-response.ts test/response/normalize-response.test.ts test/server.ts
git commit -m "feat: supertest와 axios 응답 어댑터 추가"
```

기대 결과: `tsc`가 아무것도 출력하지 않고 끝납니다.

### Task 7: 응답 읽기: fromFetch와 fromPlaywright (설계 ④)

fetch와 Playwright 응답은 본문을 비동기로 읽어야 해서 매처 전에 한 번 읽는다. 두 응답 모두 요청 메서드를 기록하지 않으므로 `{ method }` 옵션으로 받고, 없으면 GET으로 본다. Playwright 실제 연동 테스트는 Plan 3에서 한다. 여기서는 `APIResponse`와 같은 모양의 객체로 테스트한다.

**Files:**
- Create: `src/response/read-response.ts`
- Test: `test/response/read-response.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/response/read-response.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { fromFetch, fromPlaywright } from '../../src/response/read-response.js';
import { startServer } from '../server.js';

let server: Awaited<ReturnType<typeof startServer>>;

beforeAll(async () => {
  server = await startServer();
});

afterAll(() => server.close());

describe('fromFetch', () => {
  it('reads a JSON response', async () => {
    const response = await fromFetch(await fetch(`${server.baseUrl}/json`, { method: 'POST' }), { method: 'post' });

    expect(response).toMatchObject({ method: 'POST', url: `${server.baseUrl}/json`, status: 200, body: { id: 1 } });
    expect(response.headers['content-type']).toBe('application/json; charset=utf-8');
  });

  it('defaults to GET and gives undefined for an empty body', async () => {
    const response = await fromFetch(await fetch(`${server.baseUrl}/empty`));
    expect(response).toMatchObject({ method: 'GET', status: 204, body: undefined });
  });

  it('keeps a text body as text', async () => {
    expect((await fromFetch(await fetch(`${server.baseUrl}/text`))).body).toBe('hello');
  });
});

describe('fromPlaywright', () => {
  it('reads a Playwright APIResponse', async () => {
    const playwrightLike = {
      status: () => 201,
      url: () => 'http://localhost/pets',
      headers: () => ({ 'content-type': 'application/json' }),
      text: async () => '{"id":7}',
    };

    expect(await fromPlaywright(playwrightLike, { method: 'POST' })).toEqual({
      method: 'POST',
      url: 'http://localhost/pets',
      status: 201,
      headers: { 'content-type': 'application/json' },
      body: { id: 7 },
    });
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

실행: `npx vitest run test/response/read-response.test.ts`

기대 결과: FAIL. 아직 구현 파일이 없어서 import 오류(`Failed to resolve import` 또는 `Cannot find module`)가 납니다.

- [ ] **Step 3: 구현**

`src/response/read-response.ts`:

```ts
import type { NormalizedResponse } from '../types.js';
import { lowerCaseHeaders, parseTextBody } from './normalize-response.js';

export interface ReadOptions {
  /** The request method. fetch and Playwright responses do not record it. Defaults to GET. */
  method?: string;
}

/** Reads a fetch Response so that it can be checked: expect(await fromFetch(res)).toSatisfyApiSpec(). */
export async function fromFetch(response: Response, options: ReadOptions = {}): Promise<NormalizedResponse> {
  const headers = lowerCaseHeaders(Object.fromEntries(response.headers.entries()));
  const text = await response.text();

  return {
    method: (options.method ?? 'GET').toUpperCase(),
    url: response.url,
    status: response.status,
    headers,
    body: parseTextBody(text, headers['content-type']),
  };
}

/** The parts of Playwright's APIResponse that are needed here. */
export interface PlaywrightResponse {
  status(): number;
  url(): string;
  headers(): Record<string, string>;
  text(): Promise<string>;
}

/** Reads a Playwright APIResponse so that it can be checked. */
export async function fromPlaywright(response: PlaywrightResponse, options: ReadOptions = {}): Promise<NormalizedResponse> {
  const headers = lowerCaseHeaders(response.headers());
  const text = await response.text();

  return {
    method: (options.method ?? 'GET').toUpperCase(),
    url: response.url(),
    status: response.status(),
    headers,
    body: parseTextBody(text, headers['content-type']),
  };
}
```

- [ ] **Step 4: 테스트 통과 확인**

실행: `npx vitest run test/response/read-response.test.ts`

기대 결과: PASS, 4개 테스트 통과.

- [ ] **Step 5: 타입 검사와 커밋**

```bash
npx tsc -p .
git add src/response/read-response.ts test/response/read-response.test.ts
git commit -m "feat: fetch와 Playwright 응답 읽기 함수 추가"
```

기대 결과: `tsc`가 아무것도 출력하지 않고 끝납니다.

### Task 8: 응답 정의와 content-type 선택 (설계 ⑤)

상태 코드 정의는 정확한 코드, 범위(`4XX`, 소문자 허용), `default` 순서로 고른다(#226). `components/responses`를 가리키는 `$ref`도 따라간다. content-type은 정확한 타입, `type/*`, `*/*` 순서로 고른다(#288). 헤더가 없고 문서화된 타입이 하나뿐이면 그 타입을 쓴다.

**Files:**
- Create: `src/validate/select-response.ts`
- Test: `test/validate/select-response.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/validate/select-response.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { selectContent, selectResponse } from '../../src/validate/select-response.js';

const noRefs = () => undefined;

describe('selectResponse', () => {
  const operation = { responses: { '200': { description: 'ok' }, '4XX': { description: 'client' }, default: { description: 'other' } } };

  it('prefers the exact status code', () => {
    expect(selectResponse(operation, 200, noRefs)).toMatchObject({ kind: 'found', statusKey: '200' });
  });

  it('falls back to the range, then to default (issue #226)', () => {
    expect(selectResponse(operation, 404, noRefs)).toMatchObject({ kind: 'found', statusKey: '4XX' });
    expect(selectResponse(operation, 500, noRefs)).toMatchObject({ kind: 'found', statusKey: 'default' });
  });

  it('accepts a lower case range', () => {
    expect(selectResponse({ responses: { '5xx': {} } }, 503, noRefs)).toMatchObject({ kind: 'found', statusKey: '5xx' });
  });

  it('lists the documented codes when none fits', () => {
    expect(selectResponse({ responses: { '200': {} } }, 500, noRefs)).toEqual({ kind: 'status-not-documented', documented: ['200'] });
  });

  it('follows a $ref to a shared response', () => {
    const shared = { description: 'shared', content: {} };
    const result = selectResponse({ responses: { '404': { $ref: 'spec#/components/responses/NotFound' } } }, 404, () => shared);
    expect(result).toEqual({ kind: 'found', statusKey: '404', definition: shared });
  });
});

describe('selectContent', () => {
  const definition = {
    content: {
      'application/json': { schema: { type: 'object' } },
      'text/*': { schema: { type: 'string' } },
    },
  };

  it('reports a response without content', () => {
    expect(selectContent({ description: 'none' }, 'application/json')).toEqual({ kind: 'no-content' });
  });

  it('matches the media type without parameters', () => {
    expect(selectContent(definition, 'application/json; charset=utf-8')).toMatchObject({ kind: 'found', mediaType: 'application/json' });
  });

  it('falls back to a wildcard (issue #288)', () => {
    expect(selectContent(definition, 'text/html')).toMatchObject({ kind: 'found', mediaType: 'text/*' });
    expect(selectContent({ content: { '*/*': {} } }, 'image/png')).toMatchObject({ kind: 'found', mediaType: '*/*' });
  });

  it('uses the only media type when there is no content-type header', () => {
    expect(selectContent({ content: { 'application/json': {} } }, undefined)).toMatchObject({ kind: 'found', mediaType: 'application/json' });
  });

  it('reports an undocumented content type', () => {
    expect(selectContent(definition, 'image/png')).toEqual({
      kind: 'content-type-not-documented',
      received: 'image/png',
      documented: ['application/json', 'text/*'],
    });
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

실행: `npx vitest run test/validate/select-response.test.ts`

기대 결과: FAIL. 아직 구현 파일이 없어서 import 오류(`Failed to resolve import` 또는 `Cannot find module`)가 납니다.

- [ ] **Step 3: 구현**

`src/validate/select-response.ts`:

```ts
import { mediaTypeOf } from '../media-type.js';
import type { JsonObject } from '../types.js';

export type ResponseSelection =
  | { kind: 'found'; statusKey: string; definition: JsonObject }
  | { kind: 'status-not-documented'; documented: string[] };

/** Picks the response definition for a status: the exact code, then its range ("4XX"), then "default". */
export function selectResponse(
  operation: JsonObject,
  status: number,
  resolveRef: (ref: string) => unknown,
): ResponseSelection {
  const responses: JsonObject = operation.responses ?? {};
  const keys = Object.keys(responses);
  const range = `${String(status).charAt(0)}XX`;
  const statusKey =
    keys.find((key) => key === String(status)) ??
    keys.find((key) => key.toUpperCase() === range) ??
    keys.find((key) => key === 'default');

  if (statusKey === undefined) {
    return { kind: 'status-not-documented', documented: keys };
  }

  let definition = responses[statusKey];
  if (typeof definition?.$ref === 'string') {
    definition = resolveRef(definition.$ref);
  }

  return { kind: 'found', statusKey, definition: definition ?? {} };
}

export type ContentSelection =
  | { kind: 'no-content' }
  | { kind: 'found'; mediaType: string; schema: unknown }
  | { kind: 'content-type-not-documented'; received: string | undefined; documented: string[] };

/**
 * Picks the media type for a response's content-type: the exact type, then "type/*", then "*\/*".
 * With no content-type header, a single documented media type is used.
 */
export function selectContent(definition: JsonObject, contentType: string | undefined): ContentSelection {
  const content: JsonObject = definition.content ?? {};
  const documented = Object.keys(content);

  if (documented.length === 0) {
    return { kind: 'no-content' };
  }

  const received = mediaTypeOf(contentType);
  let mediaType: string | undefined;

  if (received === undefined) {
    mediaType = documented.length === 1 ? documented[0] : undefined;
  } else {
    const wildcard = `${received.split('/')[0]}/*`;
    mediaType =
      documented.find((key) => mediaTypeOf(key) === received) ??
      documented.find((key) => mediaTypeOf(key) === wildcard) ??
      documented.find((key) => key === '*/*');
  }

  if (mediaType === undefined) {
    return { kind: 'content-type-not-documented', received, documented };
  }

  return { kind: 'found', mediaType, schema: content[mediaType]?.schema };
}
```

- [ ] **Step 4: 테스트 통과 확인**

실행: `npx vitest run test/validate/select-response.test.ts`

기대 결과: PASS, 10개 테스트 통과.

- [ ] **Step 5: 타입 검사와 커밋**

```bash
npx tsc -p .
git add src/validate/select-response.ts test/validate/select-response.test.ts
git commit -m "feat: 상태 코드와 content-type에 맞는 응답 정의 선택"
```

기대 결과: `tsc`가 아무것도 출력하지 않고 끝납니다.

### Task 9: Ajv 오류 정리 (설계 6절)

Ajv 오류를 "경로 + 사람이 읽는 메시지" 한 줄씩으로 바꾼다. `required` 오류는 빠진 필드 자체를 가리키게 한다.

`oneOf`/`anyOf`가 실패하면 Ajv는 모든 분기의 오류를 쏟아내고, `$ref`를 건너면 어느 분기에서 나온 오류인지도 알려 주지 않는다(계획 작성 때 확인). 그래서 그 위치 아래의 오류는 버리고, 한 분기를 골라 다시 검증한 결과만 보여 준다. `discriminator`가 있으면 그것이 가리키는 분기를, 없으면 오류가 가장 적은 분기를 고른다(#257). 여러 분기에 동시에 맞으면 그렇다고 알려 준다.

**Files:**
- Create: `src/validate/format-errors.ts`
- Test: `test/validate/format-errors.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/validate/format-errors.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { loadSpec } from '../../src/spec/load-spec.js';
import { formatAjvErrors } from '../../src/validate/format-errors.js';

const spec = loadSpec({
  openapi: '3.1.0',
  info: { title: 't', version: '1' },
  paths: {},
  components: {
    schemas: {
      Cat: { type: 'object', required: ['kind', 'meow'], properties: { kind: { const: 'Cat' }, meow: { type: 'boolean' } } },
      Dog: { type: 'object', required: ['kind', 'bark'], properties: { kind: { const: 'Dog' }, bark: { type: 'boolean' } } },
      Pet: {
        oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }],
        discriminator: { propertyName: 'kind' },
      },
      LoosePet: { oneOf: [{ $ref: '#/components/schemas/Cat' }, { $ref: '#/components/schemas/Dog' }] },
      Either: { oneOf: [{ type: 'string' }, { type: 'string', maxLength: 3 }] },
      Box: {
        type: 'object',
        required: ['size'],
        additionalProperties: false,
        properties: {
          size: { type: 'integer' },
          color: { enum: ['red', 'blue'] },
          id: { type: 'string', format: 'uuid' },
          pet: { $ref: '#/components/schemas/Pet' },
          loose: { $ref: '#/components/schemas/LoosePet' },
        },
      },
    },
  },
});

const errorsFor = (schemaName: string, value: unknown) => {
  const validate = spec.ajv.compile(spec.document.components?.schemas[schemaName]);
  validate(value);
  return formatAjvErrors(spec.ajv, validate.errors ?? []);
};

describe('formatAjvErrors', () => {
  it('points a missing property at the property itself', () => {
    expect(errorsFor('Box', {})).toEqual([{ instancePath: '/size', message: 'is required but missing' }]);
  });

  it('describes type, enum, format and additional property errors', () => {
    expect(errorsFor('Box', { size: '3', color: 'green', id: 'x', extra: 1 })).toEqual([
      { instancePath: '/extra', message: 'is not allowed by the schema' },
      { instancePath: '/size', message: 'must be integer, received "3" (string)' },
      { instancePath: '/color', message: 'must be one of ["red","blue"], received "green" (string)' },
      { instancePath: '/id', message: 'must match format "uuid", received "x" (string)' },
    ]);
  });

  it('uses the discriminator to show only the named branch', () => {
    expect(errorsFor('Box', { size: 1, pet: { kind: 'Dog', bark: 'yes' } })).toEqual([
      { instancePath: '/pet', message: 'does not match any oneOf schema; closest is Dog' },
      { instancePath: '/pet/bark', message: 'must be boolean, received "yes" (string)' },
    ]);
  });

  it('shows the branch with the fewest errors without a discriminator (issue #257)', () => {
    expect(errorsFor('Box', { size: 1, loose: { kind: 'Dog', bark: 1 } })).toEqual([
      { instancePath: '/loose', message: 'does not match any oneOf schema; closest is Dog' },
      { instancePath: '/loose/bark', message: 'must be boolean, received 1 (number)' },
    ]);
  });

  it('explains a value that matches more than one oneOf branch', () => {
    expect(errorsFor('Either', 'ab')).toEqual([
      { instancePath: '', message: 'matches more than one oneOf schema (oneOf[0], oneOf[1]); it must match exactly one' },
    ]);
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

실행: `npx vitest run test/validate/format-errors.test.ts`

기대 결과: FAIL. 아직 구현 파일이 없어서 import 오류(`Failed to resolve import` 또는 `Cannot find module`)가 납니다.

- [ ] **Step 3: 구현**

`src/validate/format-errors.ts`:

```ts
import type Ajv2020 from 'ajv/dist/2020.js';
import type { ErrorObject } from 'ajv/dist/2020.js';

export interface FormattedError {
  /** JSON pointer into the checked value, "" for the value itself. */
  instancePath: string;
  message: string;
}

type Schema = Record<string, any>;

/**
 * Turns Ajv errors into one line per problem. For a failed oneOf or anyOf, Ajv reports every
 * branch's errors; this shows only the branch the value was most likely meant to be.
 * The spec must be loaded with Ajv's `verbose` option so that errors carry their schema and data.
 */
export function formatAjvErrors(ajv: Ajv2020, errors: ErrorObject[], prefix = ''): FormattedError[] {
  const compositions = outermostCompositionErrors(errors);
  const result: FormattedError[] = [];

  for (const error of errors) {
    if (compositions.includes(error)) {
      result.push(...formatCompositionError(ajv, error, prefix));
    } else if (!compositions.some((composition) => isWithin(error.instancePath, composition.instancePath))) {
      // Errors under a failed oneOf/anyOf belong to its branches, which are reported above.
      // Ajv does not say which schema an error came from once a $ref is crossed, so all of them are dropped.
      result.push(formatError(error, prefix));
    }
  }

  return dedupe(result);
}

function outermostCompositionErrors(errors: ErrorObject[]): ErrorObject[] {
  const compositions = errors
    .filter((error) => error.keyword === 'oneOf' || error.keyword === 'anyOf')
    .sort((a, b) => a.instancePath.length - b.instancePath.length);
  const outermost: ErrorObject[] = [];

  for (const error of compositions) {
    if (!outermost.some((outer) => isWithin(error.instancePath, outer.instancePath))) {
      outermost.push(error);
    }
  }

  return outermost;
}

function formatCompositionError(ajv: Ajv2020, error: ErrorObject, prefix: string): FormattedError[] {
  const instancePath = prefix + error.instancePath;
  const parent = (error.parentSchema ?? {}) as Schema;
  const branches: unknown[] = Array.isArray(parent[error.keyword]) ? parent[error.keyword] : [];
  const passing = (error.params as { passingSchemas?: number[] | null }).passingSchemas;

  if (error.keyword === 'oneOf' && passing) {
    const names = passing.map((index) => branchName(branches[index], error.keyword, index));
    return [{ instancePath, message: `matches more than one oneOf schema (${names.join(', ')}); it must match exactly one` }];
  }

  if (branches.length === 0) {
    return [{ instancePath, message: `must match a schema in ${error.keyword}` }];
  }

  const index = discriminatorBranch(parent, branches, error.data) ?? closestBranch(ajv, branches, error.data);
  const validate = ajv.compile(branches[index] as Schema);
  validate(error.data);

  return [
    {
      instancePath,
      message: `does not match any ${error.keyword} schema; closest is ${branchName(branches[index], error.keyword, index)}`,
    },
    ...formatAjvErrors(ajv, validate.errors ?? [], instancePath),
  ];
}

/** With a discriminator, the branch is the one the discriminator value names. */
function discriminatorBranch(parent: Schema, branches: unknown[], data: unknown): number | undefined {
  const propertyName = parent.discriminator?.propertyName;
  if (typeof propertyName !== 'string' || data === null || typeof data !== 'object') return undefined;

  const value = (data as Record<string, unknown>)[propertyName];
  if (typeof value !== 'string') return undefined;

  const target: string = parent.discriminator.mapping?.[value] ?? value;
  // A mapping value is either a reference or a schema name in components.schemas.
  const fragment = target.includes('#') ? target.slice(target.indexOf('#')) : `#/components/schemas/${target}`;
  const index = branches.findIndex((branch) => typeof (branch as Schema)?.$ref === 'string' && (branch as Schema).$ref.endsWith(fragment));

  return index === -1 ? undefined : index;
}

/** Without a discriminator, the closest branch is the one with the fewest errors. */
function closestBranch(ajv: Ajv2020, branches: unknown[], data: unknown): number {
  let closest = 0;
  let fewest = Number.POSITIVE_INFINITY;

  for (const [index, branch] of branches.entries()) {
    const validate = ajv.compile(branch as Schema);
    const count = validate(data) ? 0 : (validate.errors?.length ?? 0);
    if (count < fewest) {
      closest = index;
      fewest = count;
    }
  }

  return closest;
}

function branchName(branch: unknown, keyword: string, index: number): string {
  const ref = (branch as Schema | undefined)?.$ref;
  if (typeof ref !== 'string') return `${keyword}[${index}]`;

  const fragment = ref.slice(ref.indexOf('#') + 1);
  const schemaName = /^\/components\/schemas\/([^/]+)$/.exec(fragment)?.[1];
  return schemaName ? decodeURIComponent(schemaName) : `#${fragment}`;
}

function formatError(error: ErrorObject, prefix: string): FormattedError {
  const instancePath = prefix + error.instancePath;
  const params = error.params as Record<string, any>;

  switch (error.keyword) {
    case 'required':
      return { instancePath: `${instancePath}/${escape(params.missingProperty)}`, message: 'is required but missing' };
    case 'additionalProperties':
      return { instancePath: `${instancePath}/${escape(params.additionalProperty)}`, message: 'is not allowed by the schema' };
    case 'unevaluatedProperties':
      return { instancePath: `${instancePath}/${escape(params.unevaluatedProperty)}`, message: 'is not allowed by the schema' };
    case 'type':
      return { instancePath, message: `must be ${[params.type].flat().join(' or ')}, received ${describe(error.data)}` };
    case 'enum':
      return { instancePath, message: `must be one of ${JSON.stringify(params.allowedValues)}, received ${describe(error.data)}` };
    case 'const':
      return { instancePath, message: `must be ${JSON.stringify(params.allowedValue)}, received ${describe(error.data)}` };
    case 'format':
      return { instancePath, message: `must match format "${params.format}", received ${describe(error.data)}` };
    default:
      return { instancePath, message: `${error.message ?? `fails ${error.keyword}`}, received ${describe(error.data)}` };
  }
}

function describe(value: unknown): string {
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const json = JSON.stringify(value) ?? String(value);
  return `${json.length > 60 ? `${json.slice(0, 57)}...` : json} (${kind})`;
}

const escape = (segment: string) => segment.replace(/~/g, '~0').replace(/\//g, '~1');

const isWithin = (path: string, parent: string) => path === parent || path.startsWith(`${parent}/`);

function dedupe(errors: FormattedError[]): FormattedError[] {
  const seen = new Set<string>();
  return errors.filter((error) => {
    const key = `${error.instancePath}\n${error.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
```

- [ ] **Step 4: 테스트 통과 확인**

실행: `npx vitest run test/validate/format-errors.test.ts`

기대 결과: PASS, 5개 테스트 통과.

- [ ] **Step 5: 타입 검사와 커밋**

```bash
npx tsc -p .
git add src/validate/format-errors.ts test/validate/format-errors.test.ts
git commit -m "feat: oneOf 가장 가까운 분기를 보여 주는 오류 정리"
```

기대 결과: `tsc`가 아무것도 출력하지 않고 끝납니다.

### Task 10: 엄격 모드: 문서에 없는 필드 찾기 (원본 #298, #206)

데이터를 순회하며 스키마에 없는 필드를 찾는다. `allOf` 멤버의 필드는 모두 문서화된 것으로 보고, `oneOf`/`anyOf`는 값이 맞는 분기의 필드만 문서화된 것으로 본다. `additionalProperties`나 `patternProperties`가 있거나 `properties`가 하나도 없는 객체는 자유 형식이라 검사하지 않는다.

**Files:**
- Create: `src/validate/find-undocumented.ts`
- Test: `test/validate/find-undocumented.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/validate/find-undocumented.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { loadSpec } from '../../src/spec/load-spec.js';
import { findUndocumentedProperties } from '../../src/validate/find-undocumented.js';

const spec = loadSpec({
  openapi: '3.1.0',
  info: { title: 't', version: '1' },
  paths: {},
  components: {
    schemas: {
      Base: { type: 'object', properties: { id: { type: 'integer' } } },
      Extended: { allOf: [{ $ref: '#/components/schemas/Base' }, { type: 'object', properties: { name: { type: 'string' } } }] },
      User: {
        type: 'object',
        properties: { name: { type: 'string' }, manager: { $ref: '#/components/schemas/User' }, tags: { type: 'array', items: { $ref: '#/components/schemas/Base' } } },
      },
      Shape: {
        oneOf: [
          { type: 'object', required: ['radius'], properties: { radius: { type: 'number' } } },
          { type: 'object', required: ['side'], properties: { side: { type: 'number' } } },
        ],
      },
      Settings: { type: 'object', properties: { theme: { type: 'string' } }, additionalProperties: true },
      FreeForm: { type: 'object' },
    },
  },
});

const undocumented = (schemaName: string, value: unknown) =>
  findUndocumentedProperties(spec, spec.document.components?.schemas[schemaName], value);

describe('findUndocumentedProperties', () => {
  it('reports a property the schema does not list', () => {
    expect(undocumented('User', { name: 'a', password: 'x' })).toEqual(['/password']);
  });

  it('reports nested properties through $ref and array items', () => {
    expect(undocumented('User', { manager: { name: 'b', secret: 1 }, tags: [{ id: 1 }, { id: 2, extra: true }] })).toEqual([
      '/manager/secret',
      '/tags/1/extra',
    ]);
  });

  it('counts the properties of every allOf member', () => {
    expect(undocumented('Extended', { id: 1, name: 'a' })).toEqual([]);
    expect(undocumented('Extended', { id: 1, name: 'a', other: 1 })).toEqual(['/other']);
  });

  it('counts only the oneOf branch that the value matches', () => {
    expect(undocumented('Shape', { radius: 1 })).toEqual([]);
    // radius is not a number, so only the "side" branch matches and radius is not documented by it.
    expect(undocumented('Shape', { side: 2, radius: 'big' })).toEqual(['/radius']);
  });

  it('skips objects that allow additional properties or list none', () => {
    expect(undocumented('Settings', { theme: 'dark', anything: 1 })).toEqual([]);
    expect(undocumented('FreeForm', { anything: 1 })).toEqual([]);
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

실행: `npx vitest run test/validate/find-undocumented.test.ts`

기대 결과: FAIL. 아직 구현 파일이 없어서 import 오류(`Failed to resolve import` 또는 `Cannot find module`)가 납니다.

- [ ] **Step 3: 구현**

`src/validate/find-undocumented.ts`:

```ts
import type { Spec } from '../types.js';

type Schema = Record<string, any>;

/**
 * Lists the properties in `data` that `schema` does not document, as JSON pointers.
 * Properties count as documented when the schema, any allOf member, or a oneOf/anyOf branch that
 * the value matches lists them. Objects with additionalProperties, patternProperties or no
 * properties at all are free-form and are not checked.
 *
 * This walks the data instead of adding `unevaluatedProperties: false` to schemas, because that
 * keyword on a shared component would reject the extra properties of every allOf that extends it.
 */
export function findUndocumentedProperties(spec: Spec, schema: unknown, data: unknown, at = ''): string[] {
  if (Array.isArray(data)) {
    const itemSchemas = applicableSchemas(spec, schema, data).flatMap((applied) =>
      applied.items !== null && typeof applied.items === 'object' ? [applied.items] : [],
    );
    if (itemSchemas.length === 0) return [];
    return data.flatMap((item, index) => findUndocumentedProperties(spec, { allOf: itemSchemas }, item, `${at}/${index}`));
  }

  if (data === null || typeof data !== 'object') {
    return [];
  }

  const applied = applicableSchemas(spec, schema, data);
  const documented = new Map<string, unknown[]>();

  for (const candidate of applied) {
    if (candidate.properties === null || typeof candidate.properties !== 'object') continue;
    for (const [name, propertySchema] of Object.entries(candidate.properties)) {
      documented.set(name, [...(documented.get(name) ?? []), propertySchema]);
    }
  }

  const freeForm = documented.size === 0 || applied.some(isOpen);
  const undocumented: string[] = [];

  for (const [name, value] of Object.entries(data)) {
    const path = `${at}/${name.replace(/~/g, '~0').replace(/\//g, '~1')}`;
    const propertySchemas = documented.get(name);

    if (propertySchemas) {
      undocumented.push(...findUndocumentedProperties(spec, { allOf: propertySchemas }, value, path));
    } else if (!freeForm) {
      undocumented.push(path);
    }
  }

  return undocumented;
}

/** The schema itself, its allOf members, and the oneOf/anyOf branches the data matches, with $refs followed. */
function applicableSchemas(spec: Spec, schema: unknown, data: unknown, seen = new Set<unknown>()): Schema[] {
  let current = schema;

  while (current !== null && typeof current === 'object' && typeof (current as Schema).$ref === 'string') {
    if (seen.has(current)) return [];
    seen.add(current);
    const target = spec.resolveRef((current as Schema).$ref);
    // A $ref may sit next to other keywords in 3.1; keep those as their own schema.
    const { $ref: _ref, ...rest } = current as Schema;
    current = Object.keys(rest).length === 0 ? target : { allOf: [target, rest] };
  }

  if (current === null || typeof current !== 'object' || seen.has(current)) {
    return [];
  }

  seen.add(current);
  const object = current as Schema;
  const result: Schema[] = [object];

  for (const member of asArray(object.allOf)) {
    result.push(...applicableSchemas(spec, member, data, seen));
  }

  for (const keyword of ['oneOf', 'anyOf'] as const) {
    for (const branch of asArray(object[keyword])) {
      if (spec.ajv.compile(branch as Schema)(data)) {
        result.push(...applicableSchemas(spec, branch, data, seen));
      }
    }
  }

  return result;
}

function isOpen(schema: Schema): boolean {
  const allows = (value: unknown) => value !== undefined && value !== false;
  return allows(schema.additionalProperties) || schema.patternProperties !== undefined || allows(schema.unevaluatedProperties);
}

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
```

- [ ] **Step 4: 테스트 통과 확인**

실행: `npx vitest run test/validate/find-undocumented.test.ts`

기대 결과: PASS, 5개 테스트 통과.

- [ ] **Step 5: 타입 검사와 커밋**

```bash
npx tsc -p .
git add src/validate/find-undocumented.ts test/validate/find-undocumented.test.ts
git commit -m "feat: 엄격 모드용 문서에 없는 필드 탐지"
```

기대 결과: `tsc`가 아무것도 출력하지 않고 끝납니다.

### Task 11: validateResponse

앞의 모듈을 이어 붙인다. 순서는 응답 정규화 → operation 찾기 → 상태 코드 정의 선택 → content-type 선택 → 본문 검증 → (엄격 모드) 문서에 없는 필드다. 단계마다 실패하면 해당 `kind`의 오류로 바로 끝난다.

본문 규칙은 이렇다.
- 정의에 본문이 없는데 응답에 본문이 있으면 엄격 모드에서만 실패한다(#299).
- 정의에 본문이 있는데 응답에 없으면 실패한다.
- JSON 본문은 항상 검증한다. 그 밖의 본문은 텍스트이고 스키마가 `format: binary`가 아닌 문자열일 때만 검증한다(#275).

결과의 `match`는 Plan 2의 커버리지 수집기가 쓴다.

**Files:**
- Create: `src/validate/validate-response.ts`
- Test: `test/validate/validate-response.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/validate/validate-response.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { loadSpec } from '../../src/spec/load-spec.js';
import type { NormalizedResponse } from '../../src/types.js';
import { validateResponse } from '../../src/validate/validate-response.js';
import { fixture } from '../helpers.js';

const spec = loadSpec(fixture('petstore-30.yaml'));
const json = { 'content-type': 'application/json' };
const response = (overrides: Partial<NormalizedResponse>): NormalizedResponse => ({
  method: 'GET',
  url: '/pets/1',
  status: 200,
  headers: json,
  body: { id: 1, name: 'Rex' },
  ...overrides,
});

describe('validateResponse', () => {
  it('passes a response that matches the spec and reports the match', () => {
    expect(validateResponse(spec, response({}))).toEqual({
      ok: true,
      errors: [],
      match: { pathTemplate: '/pets/{petId}', method: 'GET', statusKey: '200' },
    });
  });

  it('accepts null for a nullable 3.0 property (issue #240)', () => {
    expect(validateResponse(spec, response({ body: { id: 1, name: 'Rex', tag: null } })).ok).toBe(true);
  });

  it('reports body errors with a readable path and the spec location', () => {
    const result = validateResponse(spec, response({ body: { id: 'one', owner: { friend: {} } } }));

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual([
      { kind: 'body', instancePath: '$.name', message: 'is required but missing', specPointer: 'petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json' },
      { kind: 'body', instancePath: '$.id', message: 'must be integer, received "one" (string)', specPointer: 'petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json' },
      { kind: 'body', instancePath: '$.owner.name', message: 'is required but missing', specPointer: 'petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json' },
      { kind: 'body', instancePath: '$.owner.friend.name', message: 'is required but missing', specPointer: 'petstore-30.yaml#/paths/~1pets~1{petId}/get/responses/200/content/application~1json' },
    ]);
  });

  it('reports undocumented properties only in strict mode', () => {
    const body = { id: 1, name: 'Rex', password: 'x' };

    expect(validateResponse(spec, response({ body })).ok).toBe(true);
    expect(validateResponse(spec, response({ body }), { strict: true }).errors).toMatchObject([
      { kind: 'body', instancePath: '$.password', message: 'is not documented in the schema (strict)' },
    ]);
  });

  it('reports a path that is not in the spec, with a suggestion', () => {
    expect(validateResponse(spec, response({ url: '/petz/1' })).errors).toEqual([
      { kind: 'path', instancePath: '$', message: 'GET /petz/1 is not in the spec. Did you mean /pets/{petId}?', specPointer: 'petstore-30.yaml#/paths' },
    ]);
  });

  it('reports a method that is not documented', () => {
    expect(validateResponse(spec, response({ method: 'PUT' })).errors[0]?.message).toBe(
      'PUT is not documented for /pets/{petId}. Documented methods: GET, DELETE',
    );
  });

  it('reports a status code that is not documented', () => {
    const result = validateResponse(spec, response({ method: 'DELETE', status: 500, body: undefined }));

    expect(result.errors[0]?.message).toBe('500 is not documented for DELETE /pets/{petId}. Documented status codes: 204');
    expect(result.match).toEqual({ pathTemplate: '/pets/{petId}', method: 'DELETE' });
  });

  it('uses range and default responses, including a shared $ref response (issue #226)', () => {
    expect(validateResponse(spec, response({ method: 'POST', url: '/pets', status: 422, body: { message: 'bad' } })).match?.statusKey).toBe('4XX');
    expect(validateResponse(spec, response({ status: 503, body: { message: 'down' } })).match?.statusKey).toBe('default');
    expect(validateResponse(spec, response({ method: 'POST', url: '/pets', status: 400, body: {} })).errors[0]?.instancePath).toBe('$.message');
  });

  it('passes a response documented without a body (issue #299)', () => {
    expect(validateResponse(spec, response({ status: 404, headers: {}, body: undefined })).ok).toBe(true);
    expect(validateResponse(spec, response({ method: 'DELETE', status: 204, headers: {}, body: undefined })).ok).toBe(true);
  });

  it('flags a body on a response documented without one in strict mode', () => {
    expect(validateResponse(spec, response({ status: 404, body: { message: 'x' } }), { strict: true }).errors[0]?.kind).toBe('body');
  });

  it('reports a missing body when one is documented', () => {
    expect(validateResponse(spec, response({ body: undefined })).errors[0]?.message).toBe(
      'the response has no body, but the spec documents one',
    );
  });

  it('reports a content type that is not documented', () => {
    expect(validateResponse(spec, response({ headers: { 'content-type': 'text/html' }, body: '<p>' })).errors[0]).toMatchObject({
      kind: 'content-type',
      message: 'content-type text/html is not documented. Documented content types: application/json',
    });
  });

  it('does not compare a binary body with a binary schema (issue #275)', () => {
    const headers = { 'content-type': 'application/octet-stream' };
    expect(validateResponse(spec, response({ url: '/pets/1/photo', headers, body: Buffer.from([1, 2]) })).ok).toBe(true);
    expect(validateResponse(spec, response({ url: '/pets/1/photo', headers, body: '\u0001\u0002' })).ok).toBe(true);
  });

  it('checks a text body against a string schema', () => {
    const headers = { 'content-type': 'text/plain' };
    expect(validateResponse(spec, response({ url: '/pets/1/name', headers, body: 'Rex' })).ok).toBe(true);
    expect(validateResponse(spec, response({ url: '/pets/1/name', headers, body: 'Rexxxxx' })).ok).toBe(false);
  });

  it('checks string formats in OpenAPI 3.1 (issue #277)', () => {
    const spec31 = loadSpec(fixture('minimal-31.yaml'));
    const ok = response({ url: '/items/1', body: { id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301', note: null } });

    expect(validateResponse(spec31, ok).ok).toBe(true);
    expect(validateResponse(spec31, { ...ok, body: { id: 'not-a-uuid' } }).errors[0]?.message).toBe(
      'must match format "uuid", received "not-a-uuid" (string)',
    );
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

실행: `npx vitest run test/validate/validate-response.test.ts`

기대 결과: FAIL. 아직 구현 파일이 없어서 import 오류(`Failed to resolve import` 또는 `Cannot find module`)가 납니다.

- [ ] **Step 3: 구현**

`src/validate/validate-response.ts`:

```ts
import { matchOperation } from '../match/match-operation.js';
import { isJsonMediaType } from '../media-type.js';
import { normalizeResponse } from '../response/normalize-response.js';
import { toDisplayPath, toPointer } from '../spec/pointer.js';
import type { OperationMatch, Spec, ValidateOptions, ValidationError, ValidationResult } from '../types.js';
import { findUndocumentedProperties } from './find-undocumented.js';
import { formatAjvErrors } from './format-errors.js';
import { selectContent, selectResponse } from './select-response.js';

/**
 * Checks a response against the spec: the path and method must be documented, the status code
 * must be documented, and the body must match the schema of its content type.
 */
export function validateResponse(spec: Spec, response: unknown, options: ValidateOptions = {}): ValidationResult {
  const res = normalizeResponse(response);
  const lookup = matchOperation(spec.document, res.method, res.url);

  if (lookup.kind === 'path-not-found') {
    const hint = lookup.suggestion ? ` Did you mean ${lookup.suggestion}?` : '';
    return failure([error(spec, 'path', ['paths'], `${res.method} ${lookup.pathname} is not in the spec.${hint}`)]);
  }

  if (lookup.kind === 'method-not-allowed') {
    const allowed = lookup.allowed.join(', ') || 'none';
    return failure([
      error(spec, 'method', ['paths', lookup.pathTemplate], `${res.method} is not documented for ${lookup.pathTemplate}. Documented methods: ${allowed}`),
    ]);
  }

  const operationPath = ['paths', lookup.pathTemplate, lookup.method.toLowerCase()];
  const selection = selectResponse(lookup.operation, res.status, spec.resolveRef);

  if (selection.kind === 'status-not-documented') {
    const documented = selection.documented.join(', ') || 'none';
    return failure(
      [error(spec, 'status', [...operationPath, 'responses'], `${res.status} is not documented for ${lookup.method} ${lookup.pathTemplate}. Documented status codes: ${documented}`)],
      { pathTemplate: lookup.pathTemplate, method: lookup.method },
    );
  }

  const match: OperationMatch = { pathTemplate: lookup.pathTemplate, method: lookup.method, statusKey: selection.statusKey };
  const responsePath = [...operationPath, 'responses', selection.statusKey];
  const content = selectContent(selection.definition, res.headers['content-type']);

  if (content.kind === 'no-content') {
    if (options.strict && res.body !== undefined) {
      return failure([error(spec, 'body', responsePath, 'the response has a body, but the spec documents none (strict)')], match);
    }
    return success(match);
  }

  if (content.kind === 'content-type-not-documented') {
    return failure(
      [error(spec, 'content-type', [...responsePath, 'content'], `content-type ${content.received ?? '(none)'} is not documented. Documented content types: ${content.documented.join(', ')}`)],
      match,
    );
  }

  const schemaPath = [...responsePath, 'content', content.mediaType];

  if (res.body === undefined) {
    return failure([error(spec, 'body', schemaPath, 'the response has no body, but the spec documents one')], match);
  }

  if (content.schema === undefined || !shouldValidateBody(spec, content.mediaType, content.schema, res.body)) {
    return success(match);
  }

  const errors = checkValue(spec, content.schema, res.body, options).map(({ instancePath, message }) =>
    error(spec, 'body', schemaPath, message, instancePath),
  );

  return errors.length > 0 ? failure(errors, match) : success(match);
}

/** Validates a value against a schema, adding undocumented properties in strict mode. */
export function checkValue(
  spec: Spec,
  schema: unknown,
  value: unknown,
  options: ValidateOptions,
): Array<{ instancePath: string; message: string }> {
  const validate = spec.ajv.compile(schema as object);
  const errors = validate(value) ? [] : formatAjvErrors(spec.ajv, validate.errors ?? []);

  if (options.strict) {
    for (const instancePath of findUndocumentedProperties(spec, schema, value)) {
      errors.push({ instancePath, message: 'is not documented in the schema (strict)' });
    }
  }

  return errors;
}

/**
 * JSON bodies are always checked. Other bodies are checked only when they are text and the schema
 * is a non-binary string, so file downloads (format: binary) are not compared byte by byte.
 */
function shouldValidateBody(spec: Spec, mediaType: string, schema: unknown, body: unknown): boolean {
  if (body instanceof Uint8Array) return false;
  if (isJsonMediaType(mediaType)) return true;
  if (typeof body !== 'string') return false;

  const resolved = (typeof (schema as { $ref?: unknown })?.$ref === 'string'
    ? spec.resolveRef((schema as { $ref: string }).$ref)
    : schema) as { type?: unknown; format?: unknown } | undefined;

  return resolved?.type === 'string' && resolved.format !== 'binary';
}

export function error(
  spec: Spec,
  kind: ValidationError['kind'],
  specPath: string[],
  message: string,
  instancePath = '',
): ValidationError {
  return { kind, instancePath: toDisplayPath(instancePath), message, specPointer: `${spec.name}${toPointer(specPath)}` };
}

const success = (match: OperationMatch): ValidationResult => ({ ok: true, errors: [], match });

const failure = (errors: ValidationError[], match?: OperationMatch): ValidationResult => ({
  ok: false,
  errors,
  ...(match ? { match } : {}),
});
```

- [ ] **Step 4: 테스트 통과 확인**

실행: `npx vitest run test/validate/validate-response.test.ts`

기대 결과: PASS, 15개 테스트 통과.

- [ ] **Step 5: 타입 검사와 커밋**

```bash
npx tsc -p .
git add src/validate/validate-response.ts test/validate/validate-response.test.ts
git commit -m "feat: 응답을 스펙과 비교하는 validateResponse 추가"
```

기대 결과: `tsc`가 아무것도 출력하지 않고 끝납니다.

### Task 12: validateSchema와 공개 API

`toSatisfySchemaInApiSpec`의 기반인 `validateSchema`를 만들고, 공개 API를 `src/index.ts`에서 내보낸다. 없는 스키마 이름은 결과가 아니라 예외로 알린다. 테스트를 잘못 쓴 경우라서다.

**Files:**
- Create: `src/validate/validate-schema.ts`, `src/index.ts`
- Test: `test/validate/validate-schema.test.ts`

- [ ] **Step 1: 실패하는 테스트 작성**

`test/validate/validate-schema.test.ts`:

```ts
import { describe, expect, it } from 'vitest';

import { loadSpec } from '../../src/spec/load-spec.js';
import { validateSchema } from '../../src/validate/validate-schema.js';
import { fixture } from '../helpers.js';

const spec = loadSpec(fixture('petstore-30.yaml'));

describe('validateSchema', () => {
  it('passes a value that matches a component schema', () => {
    expect(validateSchema(spec, { id: 1, name: 'Rex' }, 'Pet')).toEqual({ ok: true, errors: [] });
  });

  it('reports errors with the component location', () => {
    expect(validateSchema(spec, { id: 1 }, 'Pet').errors).toEqual([
      { kind: 'body', instancePath: '$.name', message: 'is required but missing', specPointer: 'petstore-30.yaml#/components/schemas/Pet' },
    ]);
  });

  it('applies strict mode', () => {
    expect(validateSchema(spec, { id: 1, name: 'Rex', extra: 1 }, 'Pet', { strict: true }).ok).toBe(false);
  });

  it('throws for an unknown schema name', () => {
    expect(() => validateSchema(spec, {}, 'Nope')).toThrow('Schema "Nope" is not in components.schemas of petstore-30.yaml. Available schemas: Pet, Error');
  });
});
```

- [ ] **Step 2: 테스트가 실패하는지 확인**

실행: `npx vitest run test/validate/validate-schema.test.ts`

기대 결과: FAIL. 아직 구현 파일이 없어서 import 오류(`Failed to resolve import` 또는 `Cannot find module`)가 납니다.

- [ ] **Step 3: 구현**

`src/validate/validate-schema.ts`:

```ts
import { SpecError } from '../spec/load-spec.js';
import type { Spec, ValidateOptions, ValidationResult } from '../types.js';
import { checkValue, error } from './validate-response.js';

/** Checks a value against a schema in components.schemas (toSatisfySchemaInApiSpec). */
export function validateSchema(spec: Spec, value: unknown, schemaName: string, options: ValidateOptions = {}): ValidationResult {
  const schemas: Record<string, unknown> = spec.document.components?.schemas ?? {};
  const schema = schemas[schemaName];

  if (schema === undefined) {
    const available = Object.keys(schemas).join(', ') || 'none';
    throw new SpecError(`Schema "${schemaName}" is not in components.schemas of ${spec.name}. Available schemas: ${available}`);
  }

  const errors = checkValue(spec, schema, value, options).map(({ instancePath, message }) =>
    error(spec, 'body', ['components', 'schemas', schemaName], message, instancePath),
  );

  return { ok: errors.length === 0, errors };
}
```

`src/index.ts`:

```ts
export { loadSpec, SpecError } from './spec/load-spec.js';
export { validateResponse } from './validate/validate-response.js';
export { validateSchema } from './validate/validate-schema.js';
export { normalizeResponse, UnsupportedResponseError } from './response/normalize-response.js';
export { fromFetch, fromPlaywright } from './response/read-response.js';
export type { PlaywrightResponse, ReadOptions } from './response/read-response.js';
export type {
  NormalizedResponse,
  OpenApiDocument,
  OpenApiVersion,
  OperationMatch,
  Spec,
  ValidateOptions,
  ValidationError,
  ValidationErrorKind,
  ValidationResult,
} from './types.js';
```

- [ ] **Step 4: 전체 테스트와 타입 검사**

실행: `npx vitest run && npx tsc -p .`

기대 결과: `Test Files  11 passed (11)`, `Tests  85 passed (85)`. 그리고 `tsc`가 아무것도 출력하지 않고 끝납니다.

- [ ] **Step 5: 커밋**

```bash
git add src/validate/validate-schema.ts src/index.ts test/validate/validate-schema.test.ts
git commit -m "feat: validateSchema와 공개 API 내보내기 추가"
```

## 이 계획이 덮는 원본 이슈

| 원본 이슈 | 테스트 위치 |
|---|---|
| #216 외부 파일 `$ref` | `test/spec/load-spec.test.ts` |
| #226 `default`·`5XX` 상태 코드 | `test/validate/select-response.test.ts`, `validate-response.test.ts` |
| #229 여러 경로 파라미터 | `test/match/match-operation.test.ts` |
| #240 `nullable` 무시 | `test/validate/validate-response.test.ts` |
| #247 상대 경로 서버 | `test/match/match-operation.test.ts` |
| #257 3개 이상 `oneOf` | `test/validate/format-errors.test.ts` |
| #275 `format: binary` 오탐 | `test/validate/validate-response.test.ts` |
| #277 `format: uuid` 검증 | `test/validate/validate-response.test.ts` |
| #286 경로의 `:` | `test/match/match-operation.test.ts` |
| #288 여러 content-type | `test/validate/select-response.test.ts` |
| #296 `allOf` 응답 스키마 | `test/validate/find-undocumented.test.ts` (엄격 모드). 원본 재현 스펙으로 하는 회귀 테스트는 Plan 3 |
| #299 본문 없는 응답 | `test/validate/validate-response.test.ts` |
