# openapi-matchers 실사용 검증 구현 계획 (Plan 5/5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 실제 사용 환경에서 라이브러리를 검증한다. Express·NestJS 예제를 묶은 패키지로 돌리고, 공개된 대형 OpenAPI 스펙 5개로 엔진을 검사하고, watch 모드와 중단된 실행(Ctrl+C·SIGTERM·`--bail`)의 커버리지 동작을 고친다. 그 과정에서 드러난 엔진 버그 2건(3.0 pattern, 3.1 문서의 3.0 키워드)도 고친다.

**Architecture:** 엔진 구조는 바뀌지 않는다. 예제는 `examples/`에 사용자 프로젝트로 두고 `e2e/run.mjs examples`가 묶은 패키지를 설치해 돌린다. 공개 스펙 검사는 `test/real-specs/`에 따로 두고 내려받은 파일을 해시로 확인한다. 커버리지는 `src/coverage/cleanup.ts`(정리), `report.ts`(취소·watch 보고), 새 진입점 `src/vitest/reporter.ts`로 나눈다.

**Tech Stack:** Plan 1~4와 같다. 예제 프로젝트가 express, supertest, axios, playwright-core, @nestjs/*, unplugin-swc를 각자 `package.json`에 둔다. 라이브러리의 런타임 의존성은 늘지 않는다.

**설계 문서:** `docs/specs/2026-12-06-openapi-matchers-design.md`
**이전 계획:** Plan 1 `core-engine`, Plan 2 `runner-integration`, Plan 3 `packaging`, Plan 4 `compat` (모두 `docs/plans/2026-12-06-*.md`, master에 병합됨)

**검증 상태:** 이 계획의 코드는 세 갈래로 나눠 미리 실행해 만들었고(2026-12-06, Node 22.23), master(`0eb1075`) 위에 다시 올려 확인했다.
- Task 1~12의 패치를 master에서 차례로 적용해 다시 확인했다(2026-12-07). 각 Task 뒤의 파일 트리는 실제 커밋과 같았다. 테스트와 구현이 나뉜 Task(5, 6, 8~11)는 테스트 패치만 적용했을 때 Step 2에 적은 개수만큼 실패했고, 구현 패치를 적용하면 전체가 통과했다. 모든 Task 뒤에 `tsc`도 통과했다.
- 최종 상태: 30개 파일, 427개 테스트 통과. `npm run lint:package`(publint 문제 없음, attw 32칸 모두 🟢), `npm run test:package` 14개 검사(Jest 30, `JEST_VERSION=29` 모두), `npm run test:examples` 5개 검사, `npm run test:specs` 26개 테스트 통과.
- Task별 `test:examples`(Task 1·2)와 `lint:package`·`test:package`(Task 8~11) 결과는 드라이런(기준점 `ac0675d`)에서 확인한 것이다. master 위에서는 최종 상태에서만 돌렸다.
- 새 커버리지 테스트(정리·취소·watch, 40개)는 10회, 전체 스위트는 5회 반복해 모두 통과했다. 반복 실행 뒤 임시 폴더에 새로 남은 `openapi-matchers-*` 디렉터리는 없었다.
- 확인하지 못한 것: GitHub Actions 실행(원격 저장소 없음), Windows, 터미널에서 직접 누른 Ctrl+C(같은 경로인 `cancelCurrentRun`과 `--bail`로 대신 확인).

## 세 갈래를 master에 올릴 때의 충돌

예제(Task 1~4), 대형 스펙(Task 5~7), watch 모드(Task 8~12)는 같은 기준점에서 따로 만들었다. 아래 패치는 충돌을 푼 뒤의 것이라 순서대로 적용하면 그대로 들어간다.
- Task 7: Task 3과 같은 자리에 CI job, npm 스크립트, `.gitignore` 항목, vitest `exclude`를 추가한다. 양쪽을 모두 남겼다.
- Task 8: Task 1이 패키지 검사를 동기 함수 `packageChecks()`로 옮겼는데, Task 8은 그 안에서 `await`를 쓴다. `packageChecks`를 `async`로 바꾸고 호출하는 쪽에서 `await`한다.

## 설계 결정

1. **3.0 pattern(Task 5):** 3.0 문서만 u 플래그를 끈다. 그래서 3.0에서 `\p{L}` 같은 패턴은 예외 대신 글자 그대로 해석된다. ES5.1 기준으로는 원래 무효한 패턴이다.
2. **3.1 문서의 `nullable`(Task 6) — 검토 필요:** 3.1 스펙대로라면 `nullable`은 무시해야 한다. 무시하면 `type`이 있을 때 null을 허용하던 지금 동작이 바뀌고, 그대로 두면 다른 형태에서 예외가 난다. 3.0과 같은 뜻으로 맞췄다.
3. **공개 스펙은 저장소에 넣지 않는다(Task 7):** 약 43MB라 테스트 때 내려받는다. 파일 하나짜리는 파일 SHA-256, DigitalOcean은 압축을 푼 디렉터리의 트리 해시(경로와 파일 해시를 정렬해 해시)로 고정한다. tarball 바이트를 고정하면 gzip이 바뀔 때 깨진다.
4. **스펙 쪽 버그는 라이브러리에서 받아주지 않는다(Task 7):** GitHub 예시 219개, OpenAI의 쿼리 붙은 경로 키 4개, DigitalOcean의 Operation `$ref` 968개 등은 `known-issues.ts`에 이유와 함께 적는다. GitHub 예시 판정은 독립 검증기(@hyperjump/json-schema)와 비교해 확인했다. Operation `$ref`는 OAS에서 허용되지 않으므로 하네스만 풀고 개수를 단정한다.
5. **strict 모드는 세기만 한다(Task 7):** 실제 예시에 스키마에 없는 필드가 흔하다(GitHub `template_repository`, Stripe `charge.source` 등 직접 확인).
6. **NestJS 예제는 Vitest만(Task 2):** Nest 12는 ESM 전용이라 Node 22의 Jest에서 돌지 않는다.
7. **watch 보고는 실행 단위(Task 11):** 시작 이후 누적하면 바뀌거나 지워진 테스트의 기록까지 세어 실제보다 높게 나온다. watch 모드의 failOnUncovered는 Vitest·Jest 모두 던지지 않고 개수만 출력한다. reporter 하나로 모든 것을 처리하지 않는 이유: CLI `--reporter`가 설정의 reporters를 통째로 바꿔 `vitest run`에서 커버리지가 조용히 사라진다. 내부 API `vitest.reporters`에 끼워 넣는 방법은 비공개 API라 버렸다.
8. **신호 처리(Task 8):** Vitest의 `once` 핸들러는 우리 핸들러보다 먼저 돌며 자신을 지우므로, 신호가 온 시점의 listenerCount로는 러너가 처리 중인지 알 수 없다. 그래서 러너가 이미 듣는 신호는 러너에 맡기고 `exit`에서 지운다. 정리 정보는 globalThis에 둬서 Jest가 setup과 teardown을 따로 불러와도 같은 것을 본다.

**남겨 두는 것(할 일 목록으로):**
- 대형 스펙 컴포넌트 전체 컴파일 성능: GitHub에서 약 8초·245MB. `{$ref: 절대 포인터}`로 컴파일하면 4.1초·85MB(실험만 함).
- DigitalOcean식 Operation `$ref` 스펙에서 "Documented status codes: none" 메시지가 헷갈린다. 로드 때 경고할지 결정 필요.
- Jest `--bail`이나 watch 실행이 새 변경으로 끊기면 끝난 테스트만으로 보고서를 쓴다(teardown이 알 방법이 없음). README에 적었다.
- SIGKILL·OOM으로 죽으면 디렉터리가 남는다. 예전 디렉터리 청소는 범위 밖.
- 여러 Vitest 프로젝트가 각자 globalSetup을 쓰면 환경 변수가 마지막 값으로 덮인다(기존 문제).
- Windows: 신호 검사를 건너뛰고, 디렉터리 이름 바꾸기가 실패하면 그 자리에서 지운다. 실제 Windows에서 확인 필요.

## 패치 적용 방법

코드는 `git diff` 형식 패치로 적었다. 코드 블록 내용을 파일로 저장해 `git apply`로 적용한다. 패치는 순서대로 쌓이므로 Task 순서를 지켜야 한다. 테스트와 구현이 나뉜 Task는 테스트 패치(`test/`, `e2e/`)를 먼저 적용해 실패를 확인한다.

## 파일 구조

```
examples/express/, examples/nest/      Task 1, 2: 사용자 프로젝트로 둔 예제
e2e/run.mjs                            Task 1 (examples 모드), 8~11 (신호·bail·watch 검사)
e2e/jest/, e2e/vitest/                 Task 8 (느린 테스트)
.github/workflows/ci.yml               Task 3, 7
src/spec/load-spec.ts                  Task 5, 6
test/real-specs/                       Task 7: manifest, 내려받기, known-issues, 검사
src/coverage/cleanup.ts                Task 8
src/coverage/report.ts                 Task 8, 9, 11
src/vitest/global.ts, watch.ts         Task 9, 11
src/vitest/reporter.ts                 Task 11 (새 진입점 openapi-matchers/vitest/reporter)
src/jest/global-teardown.ts            Task 10
package.json, tsdown.config.ts         Task 1, 7, 11
README.md, docs/specs/...              Task 4, 12 (Task 5~7, 11도 설계 문서 한 줄씩)
```

---
### Task 1: 예제: Express 앱을 supertest·axios·fetch·Playwright로 검사

묶은 패키지(`npm pack`)를 실제 사용자처럼 설치해 Express 예제 앱을 검사한다. supertest, axios, fetch(`fromFetch`), Playwright `request`(`fromPlaywright`)를 Vitest와 Jest에서 각각 쓴다. `e2e/run.mjs`에 `examples` 모드를 추가한다. 패키지 검사 코드는 `packageChecks()`, 예제 검사는 `exampleChecks()`로 나눈다.

**Files:**
- Create: `examples/express/app.js`, `examples/express/jest.config.js`, `examples/express/jest/axios.test.js`, `examples/express/jest/fetch.test.js`, `examples/express/jest/openapi.setup.js`, `examples/express/jest/playwright.test.js`, `examples/express/jest/supertest.test.js`, `examples/express/openapi.yaml`, `examples/express/package.json`, `examples/express/tsconfig.json`, `examples/express/vitest.config.mts`, `examples/express/vitest/axios.test.ts`, `examples/express/vitest/fetch.test.ts`, `examples/express/vitest/openapi.setup.ts`, `examples/express/vitest/playwright.test.ts`, `examples/express/vitest/supertest.test.ts`
- Modify: `.gitignore`, `e2e/run.mjs`, `package.json`, `vitest.config.ts`

- [ ] **Step 1: 적용한다**

아래 패치를 `task-01.patch`로 저장하고 `git apply task-01.patch`로 적용한다.

````diff
diff --git a/e2e/run.mjs b/e2e/run.mjs
index 68a9dc3..4d76d3d 100644
--- a/e2e/run.mjs
+++ b/e2e/run.mjs
@@ -1,5 +1,6 @@
 // Packs the package and runs the consumer projects in e2e/ against it, the way users install it.
 // Versions can be changed for CI: JEST_VERSION, VITEST_VERSION, TS_VERSION.
+// With the argument `examples`, runs the projects in examples/ instead, with the versions they list.
 import { execFileSync, spawnSync } from 'node:child_process';
 import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
 import { tmpdir } from 'node:os';
@@ -7,6 +8,8 @@ import { join } from 'node:path';
 import { fileURLToPath } from 'node:url';
 
 const root = fileURLToPath(new URL('..', import.meta.url));
+const suite = process.argv[2] ?? 'package';
+if (suite !== 'package' && suite !== 'examples') throw new Error(`Unknown suite ${suite}: use package or examples`);
 const jest = process.env.JEST_VERSION ?? '30';
 const vitest = process.env.VITEST_VERSION ?? '5';
 const typescript = process.env.TS_VERSION ?? '5';
@@ -43,13 +46,7 @@ function check(name, ok, output) {
   }
 }
 
-try {
-  // prepack builds dist and prints the build log to stdout, so take the tarball from its own folder.
-  const packDir = join(workspace, 'pack');
-  mkdirSync(packDir);
-  npm(root, ['pack', '--pack-destination', packDir]);
-  const tarball = join(packDir, readdirSync(packDir).find((file) => file.endsWith('.tgz')));
-
+function packageChecks(tarball) {
   for (const name of ['shared', 'vitest', 'jest']) cpSync(join(root, 'e2e', name), join(workspace, name), { recursive: true });
 
   const vitestDir = join(workspace, 'vitest');
@@ -75,6 +72,37 @@ try {
   check('jest: types for @types/jest and @jest/globals (skipLibCheck false)', result.status === 0, result.output);
   result = run(jestDir, ['tsc', '-p', 'tsconfig.node10.json']);
   check('jest: types with module commonjs (moduleResolution node10)', result.status === 0, result.output);
+}
+
+// The commands each example runs. Every example has checks that pass and checks that are meant to
+// fail (`.not` and `toThrow`), so a run that passes shows that the matchers really validate.
+const exampleCommands = {
+  express: [['vitest', 'run'], ['jest'], ['tsc', '-p', '.']],
+};
+
+function exampleChecks(tarball) {
+  for (const [name, commands] of Object.entries(exampleCommands)) {
+    const dir = join(workspace, name);
+    cpSync(join(root, 'examples', name), dir, { recursive: true, filter: (source) => !/[\\/](node_modules|package-lock\.json)$/.test(source) });
+    // The examples list openapi-matchers like users do; installing the tarball replaces that entry.
+    npm(dir, ['install', '--no-audit', '--no-fund', '-D', tarball]);
+
+    for (const command of commands) {
+      const result = run(dir, command);
+      check(`${name}: ${command.join(' ')}`, result.status === 0, result.output);
+    }
+  }
+}
+
+try {
+  // prepack builds dist and prints the build log to stdout, so take the tarball from its own folder.
+  const packDir = join(workspace, 'pack');
+  mkdirSync(packDir);
+  npm(root, ['pack', '--pack-destination', packDir]);
+  const tarball = join(packDir, readdirSync(packDir).find((file) => file.endsWith('.tgz')));
+
+  if (suite === 'package') packageChecks(tarball);
+  else exampleChecks(tarball);
 } finally {
   rmSync(workspace, { recursive: true, force: true });
 }
diff --git a/.gitignore b/.gitignore
index 89e403a..6fa19e8 100644
--- a/.gitignore
+++ b/.gitignore
@@ -2,3 +2,4 @@ node_modules
 dist
 /coverage
 openapi-coverage.json
+examples/*/package-lock.json
diff --git a/examples/express/app.js b/examples/express/app.js
new file mode 100644
index 0000000..bec5721
--- /dev/null
+++ b/examples/express/app.js
@@ -0,0 +1,35 @@
+// The API under test. Pet 3 has a bug on purpose: it was saved without a name, and the spec
+// says every pet has one. The tests show the matchers catching it.
+const express = require('express');
+
+const pets = [
+  { id: 1, name: 'Rex', tag: 'dog' },
+  { id: 2, name: 'Tom' },
+  { id: 3 },
+];
+
+const app = express();
+
+app.get('/pets', (req, res) => {
+  res.json(pets.filter((pet) => pet.name));
+});
+
+app.get('/pets/:petId', (req, res) => {
+  const pet = pets.find((p) => p.id === Number(req.params.petId));
+  if (!pet) return res.status(404).json({ message: 'Pet not found' });
+  res.json(pet);
+});
+
+/** Starts the app on a free port, for clients that need a URL (fetch, axios, Playwright). */
+function listen() {
+  return new Promise((resolve) => {
+    const server = app.listen(0, '127.0.0.1', () => {
+      resolve({
+        url: `http://127.0.0.1:${server.address().port}`,
+        close: () => new Promise((done) => server.close(done)),
+      });
+    });
+  });
+}
+
+module.exports = { app, listen };
diff --git a/examples/express/jest.config.js b/examples/express/jest.config.js
new file mode 100644
index 0000000..7d62895
--- /dev/null
+++ b/examples/express/jest.config.js
@@ -0,0 +1,5 @@
+module.exports = {
+  testEnvironment: 'node',
+  roots: ['<rootDir>/jest'],
+  setupFilesAfterEnv: ['./jest/openapi.setup.js'],
+};
diff --git a/examples/express/jest/axios.test.js b/examples/express/jest/axios.test.js
new file mode 100644
index 0000000..5016fda
--- /dev/null
+++ b/examples/express/jest/axios.test.js
@@ -0,0 +1,30 @@
+const axios = require('axios');
+
+const { listen } = require('../app');
+
+let server;
+beforeAll(async () => {
+  server = await listen();
+});
+afterAll(() => server.close());
+
+it('GET /pets satisfies the spec', async () => {
+  const response = await axios.get(`${server.url}/pets`);
+
+  expect(response).toSatisfyApiSpec();
+});
+
+it('a 404 is checked against the documented error', async () => {
+  // axios throws on 4xx and 5xx; validateStatus lets the test check the error response.
+  const response = await axios.get(`${server.url}/pets/99`, { validateStatus: () => true });
+
+  expect(response.status).toBe(404);
+  expect(response).toSatisfyApiSpec();
+});
+
+it('catches pet 3, which has no name', async () => {
+  const response = await axios.get(`${server.url}/pets/3`);
+
+  expect(response).not.toSatisfyApiSpec();
+  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
+});
diff --git a/examples/express/jest/fetch.test.js b/examples/express/jest/fetch.test.js
new file mode 100644
index 0000000..b3d5342
--- /dev/null
+++ b/examples/express/jest/fetch.test.js
@@ -0,0 +1,24 @@
+const { fromFetch } = require('openapi-matchers');
+
+const { listen } = require('../app');
+
+let server;
+beforeAll(async () => {
+  server = await listen();
+});
+afterAll(() => server.close());
+
+it('GET /pets satisfies the spec', async () => {
+  // fetch does not keep the request method; pass it when it is not GET: fromFetch(res, { method: 'POST' }).
+  const response = await fromFetch(await fetch(`${server.url}/pets`));
+
+  expect(response.status).toBe(200);
+  expect(response).toSatisfyApiSpec();
+});
+
+it('catches pet 3, which has no name', async () => {
+  const response = await fromFetch(await fetch(`${server.url}/pets/3`));
+
+  expect(response).not.toSatisfyApiSpec();
+  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
+});
diff --git a/examples/express/jest/openapi.setup.js b/examples/express/jest/openapi.setup.js
new file mode 100644
index 0000000..9ba96fb
--- /dev/null
+++ b/examples/express/jest/openapi.setup.js
@@ -0,0 +1,3 @@
+const { setupOpenApi } = require('openapi-matchers/jest');
+
+setupOpenApi({ spec: './openapi.yaml' });
diff --git a/examples/express/jest/playwright.test.js b/examples/express/jest/playwright.test.js
new file mode 100644
index 0000000..4b70917
--- /dev/null
+++ b/examples/express/jest/playwright.test.js
@@ -0,0 +1,31 @@
+const { fromPlaywright } = require('openapi-matchers');
+const { request } = require('playwright-core');
+
+const { listen } = require('../app');
+
+// Playwright's API testing client. It sends plain HTTP requests, so no browser is downloaded.
+let server;
+let api;
+beforeAll(async () => {
+  server = await listen();
+  api = await request.newContext({ baseURL: server.url });
+});
+afterAll(async () => {
+  await api.dispose();
+  await server.close();
+});
+
+it('GET /pets satisfies the spec', async () => {
+  // An APIResponse does not keep the request method; pass it so the right operation is checked.
+  const response = await fromPlaywright(await api.get('/pets'), { method: 'GET' });
+
+  expect(response.status).toBe(200);
+  expect(response).toSatisfyApiSpec();
+});
+
+it('catches pet 3, which has no name', async () => {
+  const response = await fromPlaywright(await api.get('/pets/3'), { method: 'GET' });
+
+  expect(response).not.toSatisfyApiSpec();
+  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
+});
diff --git a/examples/express/jest/supertest.test.js b/examples/express/jest/supertest.test.js
new file mode 100644
index 0000000..1cafbcf
--- /dev/null
+++ b/examples/express/jest/supertest.test.js
@@ -0,0 +1,26 @@
+const request = require('supertest');
+
+const { app } = require('../app');
+
+it('GET /pets/1 satisfies the spec', async () => {
+  const response = await request(app).get('/pets/1');
+
+  expect(response.status).toBe(200);
+  expect(response).toSatisfyApiSpec();
+  // A value can also be checked against a schema in components.schemas.
+  expect(response.body).toSatisfySchemaInApiSpec('Pet');
+});
+
+it('a 404 is checked against the documented error', async () => {
+  const response = await request(app).get('/pets/99');
+
+  expect(response.status).toBe(404);
+  expect(response).toSatisfyApiSpec();
+});
+
+it('catches pet 3, which has no name', async () => {
+  const response = await request(app).get('/pets/3');
+
+  expect(response).not.toSatisfyApiSpec();
+  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
+});
diff --git a/examples/express/openapi.yaml b/examples/express/openapi.yaml
new file mode 100644
index 0000000..b055f8c
--- /dev/null
+++ b/examples/express/openapi.yaml
@@ -0,0 +1,55 @@
+openapi: 3.1.0
+info:
+  title: Pets
+  version: 1.0.0
+paths:
+  /pets:
+    get:
+      responses:
+        '200':
+          description: All pets
+          content:
+            application/json:
+              schema:
+                type: array
+                items:
+                  $ref: '#/components/schemas/Pet'
+  /pets/{petId}:
+    get:
+      parameters:
+        - name: petId
+          in: path
+          required: true
+          schema:
+            type: integer
+      responses:
+        '200':
+          description: One pet
+          content:
+            application/json:
+              schema:
+                $ref: '#/components/schemas/Pet'
+        '404':
+          description: No pet with this id
+          content:
+            application/json:
+              schema:
+                $ref: '#/components/schemas/Error'
+components:
+  schemas:
+    Pet:
+      type: object
+      required: [id, name]
+      properties:
+        id:
+          type: integer
+        name:
+          type: string
+        tag:
+          type: string
+    Error:
+      type: object
+      required: [message]
+      properties:
+        message:
+          type: string
diff --git a/examples/express/package.json b/examples/express/package.json
new file mode 100644
index 0000000..4a90cc3
--- /dev/null
+++ b/examples/express/package.json
@@ -0,0 +1,22 @@
+{
+  "name": "openapi-matchers-example-express",
+  "private": true,
+  "scripts": {
+    "test": "vitest run && jest",
+    "test:vitest": "vitest run",
+    "test:jest": "jest",
+    "typecheck": "tsc -p ."
+  },
+  "devDependencies": {
+    "@types/node": "^22.20.7",
+    "@types/supertest": "^7.2.1",
+    "axios": "^1.22.0",
+    "express": "^5.3.0",
+    "jest": "^30.5.2",
+    "openapi-matchers": "*",
+    "playwright-core": "^1.65.2",
+    "supertest": "^7.3.2",
+    "typescript": "^5.9.3",
+    "vitest": "^5.1.2"
+  }
+}
diff --git a/examples/express/tsconfig.json b/examples/express/tsconfig.json
new file mode 100644
index 0000000..0e15e83
--- /dev/null
+++ b/examples/express/tsconfig.json
@@ -0,0 +1,13 @@
+{
+  "compilerOptions": {
+    "target": "ES2022",
+    "module": "NodeNext",
+    "moduleResolution": "NodeNext",
+    "strict": true,
+    "allowJs": true,
+    "noEmit": true,
+    "skipLibCheck": false,
+    "types": ["node"]
+  },
+  "include": ["app.js", "vitest", "vitest.config.mts"]
+}
diff --git a/examples/express/vitest.config.mts b/examples/express/vitest.config.mts
new file mode 100644
index 0000000..8f1f2ba
--- /dev/null
+++ b/examples/express/vitest.config.mts
@@ -0,0 +1,8 @@
+import { defineConfig } from 'vitest/config';
+
+export default defineConfig({
+  test: {
+    include: ['vitest/**/*.test.ts'],
+    setupFiles: ['./vitest/openapi.setup.ts'],
+  },
+});
diff --git a/examples/express/vitest/axios.test.ts b/examples/express/vitest/axios.test.ts
new file mode 100644
index 0000000..a3c7657
--- /dev/null
+++ b/examples/express/vitest/axios.test.ts
@@ -0,0 +1,31 @@
+import axios from 'axios';
+import { afterAll, beforeAll, expect, it } from 'vitest';
+
+import { listen } from '../app.js';
+
+let server: { url: string; close: () => Promise<void> };
+beforeAll(async () => {
+  server = await listen();
+});
+afterAll(() => server.close());
+
+it('GET /pets satisfies the spec', async () => {
+  const response = await axios.get(`${server.url}/pets`);
+
+  expect(response).toSatisfyApiSpec();
+});
+
+it('a 404 is checked against the documented error', async () => {
+  // axios throws on 4xx and 5xx; validateStatus lets the test check the error response.
+  const response = await axios.get(`${server.url}/pets/99`, { validateStatus: () => true });
+
+  expect(response.status).toBe(404);
+  expect(response).toSatisfyApiSpec();
+});
+
+it('catches pet 3, which has no name', async () => {
+  const response = await axios.get(`${server.url}/pets/3`);
+
+  expect(response).not.toSatisfyApiSpec();
+  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
+});
diff --git a/examples/express/vitest/fetch.test.ts b/examples/express/vitest/fetch.test.ts
new file mode 100644
index 0000000..b4cb92d
--- /dev/null
+++ b/examples/express/vitest/fetch.test.ts
@@ -0,0 +1,25 @@
+import { fromFetch } from 'openapi-matchers';
+import { afterAll, beforeAll, expect, it } from 'vitest';
+
+import { listen } from '../app.js';
+
+let server: { url: string; close: () => Promise<void> };
+beforeAll(async () => {
+  server = await listen();
+});
+afterAll(() => server.close());
+
+it('GET /pets satisfies the spec', async () => {
+  // fetch does not keep the request method; pass it when it is not GET: fromFetch(res, { method: 'POST' }).
+  const response = await fromFetch(await fetch(`${server.url}/pets`));
+
+  expect(response.status).toBe(200);
+  expect(response).toSatisfyApiSpec();
+});
+
+it('catches pet 3, which has no name', async () => {
+  const response = await fromFetch(await fetch(`${server.url}/pets/3`));
+
+  expect(response).not.toSatisfyApiSpec();
+  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
+});
diff --git a/examples/express/vitest/openapi.setup.ts b/examples/express/vitest/openapi.setup.ts
new file mode 100644
index 0000000..f3ea963
--- /dev/null
+++ b/examples/express/vitest/openapi.setup.ts
@@ -0,0 +1,3 @@
+import { setupOpenApi } from 'openapi-matchers/vitest';
+
+setupOpenApi({ spec: './openapi.yaml' });
diff --git a/examples/express/vitest/playwright.test.ts b/examples/express/vitest/playwright.test.ts
new file mode 100644
index 0000000..ca79373
--- /dev/null
+++ b/examples/express/vitest/playwright.test.ts
@@ -0,0 +1,32 @@
+import { fromPlaywright } from 'openapi-matchers';
+import { type APIRequestContext, request } from 'playwright-core';
+import { afterAll, beforeAll, expect, it } from 'vitest';
+
+import { listen } from '../app.js';
+
+// Playwright's API testing client. It sends plain HTTP requests, so no browser is downloaded.
+let server: { url: string; close: () => Promise<void> };
+let api: APIRequestContext;
+beforeAll(async () => {
+  server = await listen();
+  api = await request.newContext({ baseURL: server.url });
+});
+afterAll(async () => {
+  await api.dispose();
+  await server.close();
+});
+
+it('GET /pets satisfies the spec', async () => {
+  // An APIResponse does not keep the request method; pass it so the right operation is checked.
+  const response = await fromPlaywright(await api.get('/pets'), { method: 'GET' });
+
+  expect(response.status).toBe(200);
+  expect(response).toSatisfyApiSpec();
+});
+
+it('catches pet 3, which has no name', async () => {
+  const response = await fromPlaywright(await api.get('/pets/3'), { method: 'GET' });
+
+  expect(response).not.toSatisfyApiSpec();
+  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
+});
diff --git a/examples/express/vitest/supertest.test.ts b/examples/express/vitest/supertest.test.ts
new file mode 100644
index 0000000..7d0e050
--- /dev/null
+++ b/examples/express/vitest/supertest.test.ts
@@ -0,0 +1,27 @@
+import request from 'supertest';
+import { expect, it } from 'vitest';
+
+import { app } from '../app.js';
+
+it('GET /pets/1 satisfies the spec', async () => {
+  const response = await request(app).get('/pets/1');
+
+  expect(response.status).toBe(200);
+  expect(response).toSatisfyApiSpec();
+  // A value can also be checked against a schema in components.schemas.
+  expect(response.body).toSatisfySchemaInApiSpec('Pet');
+});
+
+it('a 404 is checked against the documented error', async () => {
+  const response = await request(app).get('/pets/99');
+
+  expect(response.status).toBe(404);
+  expect(response).toSatisfyApiSpec();
+});
+
+it('catches pet 3, which has no name', async () => {
+  const response = await request(app).get('/pets/3');
+
+  expect(response).not.toSatisfyApiSpec();
+  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.name  is required but missing');
+});
diff --git a/package.json b/package.json
index 35aefcf..443d698 100644
--- a/package.json
+++ b/package.json
@@ -100,6 +100,7 @@
     "build": "tsdown",
     "test": "vitest run",
     "test:package": "node e2e/run.mjs",
+    "test:examples": "node e2e/run.mjs examples",
     "typecheck": "tsc -p .",
     "lint:package": "npm run build && publint && attw --pack .",
     "prepack": "npm run build"
diff --git a/vitest.config.ts b/vitest.config.ts
index a6072e2..e6e31e2 100644
--- a/vitest.config.ts
+++ b/vitest.config.ts
@@ -2,7 +2,8 @@ import { configDefaults, defineConfig } from 'vitest/config';
 
 export default defineConfig({
   test: {
-    // e2e/ holds consumer projects that run against the packed package (npm run test:package).
-    exclude: [...configDefaults.exclude, 'e2e/**'],
+    // e2e/ and examples/ hold consumer projects that run against the packed package
+    // (npm run test:package and npm run test:examples).
+    exclude: [...configDefaults.exclude, 'e2e/**', 'examples/**'],
   },
 });
````

- [ ] **Step 2: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 28개 파일, 402개 테스트 통과(테스트 수 변화 없음). tsc 오류 없음.

Run: `npm run test:examples`
Expected: Express 예제 검사 `ok`.

- [ ] **Step 3: 커밋**

```bash
git add -A
git commit -m "test: 묶은 패키지로 돌리는 Express 예제 추가 (supertest·axios·fetch·Playwright를 Vitest와 Jest에서)"
```

### Task 2: 예제: NestJS(@nestjs/swagger 12) 문서로 응답 검사

`@nestjs/swagger`가 만든 문서 객체를 `jestOpenAPI`/`openApiMatchers`에 넘겨 검사하는 Nest 예제를 추가한다. Nest 12는 ESM 전용이라 Node 22의 Jest에서는 돌지 않아 Vitest + `unplugin-swc`로만 둔다(설계 결정 6).

**Files:**
- Create: `examples/nest/package.json`, `examples/nest/src/app.module.ts`, `examples/nest/src/main.ts`, `examples/nest/src/openapi.ts`, `examples/nest/src/pet.dto.ts`, `examples/nest/src/pets.controller.ts`, `examples/nest/test/openapi.setup.ts`, `examples/nest/test/pets.test.ts`, `examples/nest/tsconfig.json`, `examples/nest/vitest.config.ts`
- Modify: `e2e/run.mjs`

- [ ] **Step 1: 적용한다**

아래 패치를 `task-02.patch`로 저장하고 `git apply task-02.patch`로 적용한다.

````diff
diff --git a/e2e/run.mjs b/e2e/run.mjs
index 4d76d3d..c1b91f0 100644
--- a/e2e/run.mjs
+++ b/e2e/run.mjs
@@ -78,6 +78,7 @@ function packageChecks(tarball) {
 // fail (`.not` and `toThrow`), so a run that passes shows that the matchers really validate.
 const exampleCommands = {
   express: [['vitest', 'run'], ['jest'], ['tsc', '-p', '.']],
+  nest: [['vitest', 'run'], ['tsc', '-p', '.']],
 };
 
 function exampleChecks(tarball) {
diff --git a/examples/nest/package.json b/examples/nest/package.json
new file mode 100644
index 0000000..30a04cb
--- /dev/null
+++ b/examples/nest/package.json
@@ -0,0 +1,28 @@
+{
+  "name": "openapi-matchers-example-nest",
+  "private": true,
+  "type": "module",
+  "scripts": {
+    "test": "vitest run",
+    "typecheck": "tsc -p ."
+  },
+  "dependencies": {
+    "@nestjs/common": "^12.6.3",
+    "@nestjs/core": "^12.6.3",
+    "@nestjs/platform-express": "^12.6.3",
+    "@nestjs/swagger": "^12.1.3",
+    "reflect-metadata": "^0.2.2",
+    "rxjs": "^7.8.2"
+  },
+  "devDependencies": {
+    "@nestjs/testing": "^12.6.3",
+    "@swc/core": "^1.16.30",
+    "@types/node": "^22.20.7",
+    "@types/supertest": "^7.2.1",
+    "openapi-matchers": "*",
+    "supertest": "^7.3.2",
+    "typescript": "^5.9.3",
+    "unplugin-swc": "^2.0.0",
+    "vitest": "^5.1.2"
+  }
+}
diff --git a/examples/nest/src/app.module.ts b/examples/nest/src/app.module.ts
new file mode 100644
index 0000000..d14a8e5
--- /dev/null
+++ b/examples/nest/src/app.module.ts
@@ -0,0 +1,6 @@
+import { Module } from '@nestjs/common';
+
+import { PetsController } from './pets.controller.js';
+
+@Module({ controllers: [PetsController] })
+export class AppModule {}
diff --git a/examples/nest/src/main.ts b/examples/nest/src/main.ts
new file mode 100644
index 0000000..00948fd
--- /dev/null
+++ b/examples/nest/src/main.ts
@@ -0,0 +1,13 @@
+import { NestFactory } from '@nestjs/core';
+import { SwaggerModule } from '@nestjs/swagger';
+
+import { AppModule } from './app.module.js';
+import { createOpenApiDocument } from './openapi.js';
+
+async function bootstrap() {
+  const app = await NestFactory.create(AppModule);
+  SwaggerModule.setup('docs', app, createOpenApiDocument(app));
+  await app.listen(3000);
+}
+
+void bootstrap();
diff --git a/examples/nest/src/openapi.ts b/examples/nest/src/openapi.ts
new file mode 100644
index 0000000..ea9adf0
--- /dev/null
+++ b/examples/nest/src/openapi.ts
@@ -0,0 +1,8 @@
+import type { INestApplication } from '@nestjs/common';
+import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
+
+/** The OpenAPI document of the app. main.ts serves it, and the tests check responses against it. */
+export function createOpenApiDocument(app: INestApplication) {
+  const config = new DocumentBuilder().setTitle('Pets').setVersion('1.0').build();
+  return SwaggerModule.createDocument(app, config);
+}
diff --git a/examples/nest/src/pet.dto.ts b/examples/nest/src/pet.dto.ts
new file mode 100644
index 0000000..0bf27f9
--- /dev/null
+++ b/examples/nest/src/pet.dto.ts
@@ -0,0 +1,59 @@
+import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
+
+export enum PetKind {
+  Dog = 'dog',
+  Cat = 'cat',
+}
+
+export class OwnerDto {
+  @ApiProperty({ type: 'integer' })
+  id: number;
+
+  @ApiProperty()
+  name: string;
+}
+
+export class PetDto {
+  @ApiProperty({ type: 'integer' })
+  id: number;
+
+  @ApiProperty()
+  name: string;
+
+  @ApiProperty({ enum: PetKind, enumName: 'PetKind' })
+  kind: PetKind;
+
+  @ApiProperty({ type: String, nullable: true })
+  tag: string | null;
+
+  @ApiProperty({ type: [String] })
+  vaccines: string[];
+
+  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
+  labels?: Record<string, string>;
+
+  @ApiPropertyOptional()
+  owner?: OwnerDto;
+
+  @ApiPropertyOptional()
+  adoptedAt?: Date;
+}
+
+export class CreatePetDto {
+  @ApiProperty()
+  name: string;
+
+  @ApiProperty({ enum: PetKind, enumName: 'PetKind' })
+  kind: PetKind;
+}
+
+export class ErrorDto {
+  @ApiProperty({ type: 'integer' })
+  statusCode: number;
+
+  @ApiProperty()
+  message: string;
+
+  @ApiPropertyOptional()
+  error?: string;
+}
diff --git a/examples/nest/src/pets.controller.ts b/examples/nest/src/pets.controller.ts
new file mode 100644
index 0000000..3991974
--- /dev/null
+++ b/examples/nest/src/pets.controller.ts
@@ -0,0 +1,36 @@
+import { Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Post } from '@nestjs/common';
+import { ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse } from '@nestjs/swagger';
+
+import { CreatePetDto, ErrorDto, PetDto, PetKind } from './pet.dto.js';
+
+// Pet 3 has two bugs on purpose, for the tests to catch: its kind is not one of PetKind, and it
+// carries a field the DTO does not document, as when a database entity is returned as is.
+const pets = [
+  { id: 1, name: 'Rex', kind: PetKind.Dog, tag: null, vaccines: ['rabies'], owner: { id: 7, name: 'Ann' }, adoptedAt: new Date('2024-05-01') },
+  { id: 2, name: 'Tom', kind: PetKind.Cat, tag: 'indoor', vaccines: [], labels: { color: 'grey' } },
+  { id: 3, name: 'Nibbles', kind: 'hamster', tag: null, vaccines: [], internalNote: 'imported from the old system' },
+];
+
+@Controller('pets')
+export class PetsController {
+  @Get()
+  @ApiOkResponse({ type: PetDto, isArray: true })
+  list() {
+    return pets.slice(0, 2);
+  }
+
+  @Get(':id')
+  @ApiOkResponse({ type: PetDto })
+  @ApiNotFoundResponse({ type: ErrorDto })
+  get(@Param('id', ParseIntPipe) id: number) {
+    const pet = pets.find((p) => p.id === id);
+    if (!pet) throw new NotFoundException('Pet not found');
+    return pet;
+  }
+
+  @Post()
+  @ApiCreatedResponse({ type: PetDto })
+  create(@Body() body: CreatePetDto): PetDto {
+    return { id: 4, name: body.name, kind: body.kind, tag: null, vaccines: [] };
+  }
+}
diff --git a/examples/nest/test/openapi.setup.ts b/examples/nest/test/openapi.setup.ts
new file mode 100644
index 0000000..a4184b1
--- /dev/null
+++ b/examples/nest/test/openapi.setup.ts
@@ -0,0 +1,11 @@
+import { Test } from '@nestjs/testing';
+import { setupOpenApi } from 'openapi-matchers/vitest';
+
+import { AppModule } from '../src/app.module.js';
+import { createOpenApiDocument } from '../src/openapi.js';
+
+// The spec is the document @nestjs/swagger builds from the app's decorators, so it never goes stale.
+const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
+const app = moduleRef.createNestApplication();
+setupOpenApi({ spec: createOpenApiDocument(app) });
+await app.close();
diff --git a/examples/nest/test/pets.test.ts b/examples/nest/test/pets.test.ts
new file mode 100644
index 0000000..c5fd038
--- /dev/null
+++ b/examples/nest/test/pets.test.ts
@@ -0,0 +1,57 @@
+import type { INestApplication } from '@nestjs/common';
+import { Test } from '@nestjs/testing';
+import request from 'supertest';
+import { afterAll, beforeAll, expect, it } from 'vitest';
+
+import { AppModule } from '../src/app.module.js';
+
+let app: INestApplication;
+
+beforeAll(async () => {
+  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
+  app = moduleRef.createNestApplication();
+  await app.init();
+});
+
+afterAll(() => app.close());
+
+it('GET /pets satisfies the spec', async () => {
+  const response = await request(app.getHttpServer()).get('/pets');
+
+  expect(response.status).toBe(200);
+  expect(response).toSatisfyApiSpec();
+});
+
+it('GET /pets/1 satisfies the spec: a null tag, a nested owner and a date', async () => {
+  const response = await request(app.getHttpServer()).get('/pets/1');
+
+  expect(response).toSatisfyApiSpec();
+  expect(response.body).toSatisfySchemaInApiSpec('PetDto');
+});
+
+it('POST /pets satisfies the spec', async () => {
+  const response = await request(app.getHttpServer()).post('/pets').send({ name: 'Kitty', kind: 'cat' });
+
+  expect(response.status).toBe(201);
+  expect(response).toSatisfyApiSpec();
+});
+
+it('a 404 from NotFoundException is checked against ErrorDto', async () => {
+  const response = await request(app.getHttpServer()).get('/pets/99');
+
+  expect(response.status).toBe(404);
+  expect(response).toSatisfyApiSpec();
+});
+
+it('catches pet 3, whose kind is not a PetKind', async () => {
+  const response = await request(app.getHttpServer()).get('/pets/3');
+
+  expect(response).not.toSatisfyApiSpec();
+  expect(() => expect(response).toSatisfyApiSpec()).toThrow('$.kind  must be one of');
+});
+
+it('strict catches the field that PetDto does not document', async () => {
+  const response = await request(app.getHttpServer()).get('/pets/3');
+
+  expect(() => expect(response).toSatisfyApiSpec({ strict: true })).toThrow('internalNote');
+});
diff --git a/examples/nest/tsconfig.json b/examples/nest/tsconfig.json
new file mode 100644
index 0000000..82307f1
--- /dev/null
+++ b/examples/nest/tsconfig.json
@@ -0,0 +1,15 @@
+{
+  "compilerOptions": {
+    "target": "ES2023",
+    "module": "nodenext",
+    "moduleResolution": "nodenext",
+    "strict": true,
+    "experimentalDecorators": true,
+    "emitDecoratorMetadata": true,
+    "strictPropertyInitialization": false,
+    "noEmit": true,
+    "skipLibCheck": true,
+    "types": ["node"]
+  },
+  "include": ["src", "test", "vitest.config.ts"]
+}
diff --git a/examples/nest/vitest.config.ts b/examples/nest/vitest.config.ts
new file mode 100644
index 0000000..c2d9f78
--- /dev/null
+++ b/examples/nest/vitest.config.ts
@@ -0,0 +1,10 @@
+import swc from 'unplugin-swc';
+import { defineConfig } from 'vitest/config';
+
+export default defineConfig({
+  test: {
+    setupFiles: ['./test/openapi.setup.ts'],
+  },
+  // Nest needs decorator metadata, which Vitest's own transform does not emit. SWC does, as in Nest's Vitest recipe.
+  plugins: [swc.vite({ module: { type: 'es6' } })],
+});
````

- [ ] **Step 2: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 28개 파일, 402개 테스트 통과(테스트 수 변화 없음). tsc 오류 없음.

Run: `npm run test:examples`
Expected: Express·Nest 예제 검사 모두 `ok`.

- [ ] **Step 3: 커밋**

```bash
git add -A
git commit -m "test: @nestjs/swagger 문서로 응답을 검사하는 NestJS 예제 추가"
```

### Task 3: CI: 예제 검사 job

GitHub Actions에 Node 22로 `npm run test:examples`를 도는 `examples` job을 추가한다.

**Files:**
- Modify: `.github/workflows/ci.yml`

- [ ] **Step 1: 적용한다**

아래 패치를 `task-03.patch`로 저장하고 `git apply task-03.patch`로 적용한다.

````diff
diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml
index 65ae6f9..97559f1 100644
--- a/.github/workflows/ci.yml
+++ b/.github/workflows/ci.yml
@@ -42,3 +42,15 @@ jobs:
       - run: npm run test:package
         env:
           JEST_VERSION: ${{ matrix.jest }}
+
+  examples:
+    name: Examples (Node 22)
+    runs-on: ubuntu-latest
+    steps:
+      - uses: actions/checkout@v7
+      - uses: actions/setup-node@v7
+        with:
+          node-version: 22
+          cache: npm
+      - run: npm ci
+      - run: npm run test:examples
````

- [ ] **Step 2: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 28개 파일, 402개 테스트 통과(테스트 수 변화 없음). tsc 오류 없음.

Run: `python3 -c "import yaml;yaml.safe_load(open('.github/workflows/ci.yml'))"`
Expected: 오류 없음.

- [ ] **Step 3: 커밋**

```bash
git add -A
git commit -m "ci: 예제 검사(npm run test:examples)를 Node 22에서 실행"
```

### Task 4: README: 예제 안내와 NestJS 주의점

README에 Examples 절을 추가한다. Nest 12가 ESM 전용이라 Vitest를 써야 한다는 점을 적는다.

**Files:**
- Modify: `README.md`

- [ ] **Step 1: 적용한다**

아래 패치를 `task-04.patch`로 저장하고 `git apply task-04.patch`로 적용한다.

````diff
diff --git a/README.md b/README.md
index c3f43fb..4ccb83f 100644
--- a/README.md
+++ b/README.md
@@ -135,6 +135,31 @@ keys (it fails because it has no `paths`).
   of `''` or an empty Buffer counts as no body, as it does for supertest and axios, so it fails
   against a response that documents a body.
 
+## Examples
+
+Small projects to copy from. Each one has checks that pass and checks that catch a response that
+breaks the spec (`.not.toSatisfyApiSpec()` and the failure message).
+
+- [examples/express](examples/express): an Express app checked with supertest, axios, fetch
+  (`fromFetch`) and Playwright's API client (`fromPlaywright`), under Vitest (`vitest/`) and Jest
+  (`jest/`). Playwright uses `request.newContext()` from `playwright-core`, which sends plain HTTP
+  requests, so no browser is downloaded.
+- [examples/nest](examples/nest): a NestJS app. The spec is the document `@nestjs/swagger` builds from
+  the decorators (`SwaggerModule.createDocument`), passed to `setupOpenApi({ spec })` as an object.
+  It runs on Vitest with SWC, the setup NestJS 12 recommends. NestJS 12 packages are ESM only, and Jest
+  loads them only on Node.js 24.9 or later.
+
+With NestJS, keep in mind:
+
+- An endpoint without a response decorator, such as `@ApiOkResponse({ type: PetDto })`, is documented
+  without a body, so its body is not checked. `strict` fails on it.
+- Express sends a returned string as `text/html`, while `@ApiOkResponse({ type: String })` documents
+  `application/json`, so the check fails. Add `@Header('Content-Type', 'text/plain')` and
+  `@ApiProduces('text/plain')`.
+- Build the document from an app set up like the real one: a global prefix or versioning changes the paths.
+
+The examples run against the packed package with `npm run test:examples`.
+
 ## Options
 
 ```ts
````

- [ ] **Step 2: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 28개 파일, 402개 테스트 통과(테스트 수 변화 없음). tsc 오류 없음.

- [ ] **Step 3: 커밋**

```bash
git add -A
git commit -m "문서: README에 Express·NestJS 예제 안내와 NestJS에서 주의할 점 추가"
```

### Task 5: 스펙 로더: 3.0 pattern을 ECMA-262 5.1 방식으로 컴파일

DigitalOcean 스펙의 `^[a-zA-Z0-9_\-\:]+$`처럼 u 플래그 없이는 유효한 pattern이 `SyntaxError: Invalid escape`로 매처를 죽인다. OAS 3.0은 pattern 방언을 ECMA-262 5.1로 정했으므로 3.0 문서는 Ajv `unicodeRegExp: false`로 컴파일한다. 3.1은 기본값(u 플래그)을 쓴다.

**Files:**
- Modify: `docs/specs/2026-12-06-openapi-matchers-design.md`, `src/spec/load-spec.ts`, `test/spec/load-spec.test.ts`

- [ ] **Step 1: 테스트를 추가한다**

아래 패치를 `task-05-test.patch`로 저장하고 `git apply task-05-test.patch`로 적용한다.

````diff
diff --git a/test/spec/load-spec.test.ts b/test/spec/load-spec.test.ts
index abaea95..9eb12cd 100644
--- a/test/spec/load-spec.test.ts
+++ b/test/spec/load-spec.test.ts
@@ -291,6 +291,34 @@ describe('loadSpec', () => {
     });
   });
 
+  describe('pattern dialect', () => {
+    // DigitalOcean's public API writes this pattern. "\:" is a valid escape in the ECMA-262 5.1
+    // dialect that OpenAPI 3.0 names, but not with the "u" flag.
+    const pattern = '^[a-zA-Z0-9_\\-\\:]+$';
+
+    it('compiles a 3.0 pattern that is valid in ECMA-262 5.1 but not in unicode mode', () => {
+      const spec = loadSpec({
+        openapi: '3.0.3',
+        paths: {},
+        components: { schemas: { Tag: { type: 'string', pattern }, Map: { type: 'object', patternProperties: { [pattern]: { type: 'integer' } } } } },
+      });
+      const tag = spec.compile(spec.document.components?.schemas.Tag);
+      const map = spec.compile(spec.document.components?.schemas.Map);
+
+      expect(tag('env:prod')).toBe(true);
+      expect(tag('env prod')).toBe(false);
+      expect(map({ 'a:b': 1 })).toBe(true);
+      expect(map({ 'a:b': 'one' })).toBe(false);
+    });
+
+    it('keeps unicode patterns in 3.1, where the dialect is the one of JSON Schema', () => {
+      const spec = loadSpec({ openapi: '3.1.0', components: { schemas: { Letters: { type: 'string', pattern: '^\\p{L}+$' } } } });
+
+      expect(spec.compile(spec.document.components?.schemas.Letters)('héllo')).toBe(true);
+      expect(spec.compile(spec.document.components?.schemas.Letters)('h3llo')).toBe(false);
+    });
+  });
+
   it('ignores unknown formats quietly and still checks known ones', () => {
     const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
     const log = vi.spyOn(console, 'log').mockImplementation(() => {});
````

- [ ] **Step 2: 실패를 확인한다**

Run: `./node_modules/.bin/vitest run test/spec/load-spec.test.ts`
Expected: 38개 중 1개 실패. 새로 추가한 테스트만 실패한다.

- [ ] **Step 3: 구현한다**

아래 패치를 `task-05.patch`로 저장하고 `git apply task-05.patch`로 적용한다.

````diff
diff --git a/docs/specs/2026-12-06-openapi-matchers-design.md b/docs/specs/2026-12-06-openapi-matchers-design.md
index e279807..5eb4b45 100644
--- a/docs/specs/2026-12-06-openapi-matchers-design.md
+++ b/docs/specs/2026-12-06-openapi-matchers-design.md
@@ -92,6 +92,7 @@ ESM과 CJS를 모두 내보낸다(원본 #265). 빌드는 tsdown이 하고, 진
   `unevaluatedProperties: false`를 넣는 방식은 쓰지 않는다. 공유 컴포넌트에 넣으면 그 컴포넌트를 `allOf`로 확장한 모든 스키마가 확장 필드를 거부하기 때문이다.
   `additionalProperties`나 `patternProperties`가 있거나 `properties`가 없는 객체는 자유 형식으로 보고 검사하지 않는다.
 - 검증 엔진은 Ajv(2020-12 모드)와 `ajv-formats`를 쓴다. 컴파일한 검증 함수는 스키마별로 캐시한다.
+- `pattern`과 `patternProperties`는 3.0에서 u 플래그 없이 컴파일한다. 3.0이 따르는 ECMA-262 5.1 정규식은 `\:` 같은 이스케이프를 허용하지만 u 플래그는 거부한다(DigitalOcean 스펙). 3.1은 Ajv 기본값(u 플래그)을 따른다.
 
 ### ③ 경로 매처
 - 요청 URL에서 `servers`의 base path를 뗀다. 상대 경로 서버(#247)도 처리한다.
diff --git a/src/spec/load-spec.ts b/src/spec/load-spec.ts
index 99354bf..5f0f484 100644
--- a/src/spec/load-spec.ts
+++ b/src/spec/load-spec.ts
@@ -43,7 +43,16 @@ export function loadSpec(source: string | object): Spec {
   const version = detectVersion(document, name);
   checkTopLevel(document, name);
 
-  const ajv = new Ajv2020({ strict: false, allErrors: true, validateSchema: false, verbose: true, logger: quietFormatsLogger });
+  const ajv = new Ajv2020({
+    strict: false,
+    allErrors: true,
+    validateSchema: false,
+    verbose: true,
+    logger: quietFormatsLogger,
+    // OpenAPI 3.0 names the ECMA-262 5.1 pattern dialect, which has no "u" flag and allows escapes
+    // such as "\:" that the flag rejects. 3.1 schemas are JSON Schema, checked as Ajv does by default.
+    unicodeRegExp: version !== '3.0',
+  });
   addFormats(ajv);
 
   const context: LoadContext = {
````

- [ ] **Step 4: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 28개 파일, 404개 테스트 통과(이전보다 2개 늘어남). tsc 오류 없음.

- [ ] **Step 5: 커밋**

```bash
git add -A
git commit -m "fix: OpenAPI 3.0 스펙의 pattern은 ECMA-262 5.1 방식(u 플래그 없음)으로 컴파일해 "\:" 같은 이스케이프도 허용"
```

### Task 6: 스펙 로더: 3.1 문서에 남은 3.0 키워드

OpenAI(3.1) 스펙의 `allOf: [{$ref}, {nullable: true}]`가 Ajv에서 `"nullable" cannot be used without "type"`을 던진다. `type: null` 옆 `nullable: false`, boolean `exclusiveMinimum`도 같은 식으로 던진다. 3.0 변환(`convertOpenApi30Schemas`)을 모든 버전에 적용한다(설계 결정 2).

**Files:**
- Modify: `docs/specs/2026-12-06-openapi-matchers-design.md`, `src/spec/load-spec.ts`, `test/spec/load-spec.test.ts`

- [ ] **Step 1: 테스트를 추가한다**

아래 패치를 `task-06-test.patch`로 저장하고 `git apply task-06-test.patch`로 적용한다.

````diff
diff --git a/test/spec/load-spec.test.ts b/test/spec/load-spec.test.ts
index 9eb12cd..d6413f5 100644
--- a/test/spec/load-spec.test.ts
+++ b/test/spec/load-spec.test.ts
@@ -291,6 +291,41 @@ describe('loadSpec', () => {
     });
   });
 
+  describe('OpenAPI 3.0 keywords left in a 3.1 document', () => {
+    // OpenAI's 3.1 spec has `allOf: [{ $ref }, { nullable: true }]` and `{ $ref, nullable: true }`.
+    // Ajv already let null through `type: string, nullable: true`, but threw on the other forms.
+    const load = (schema: object) => {
+      const spec = loadSpec({ openapi: '3.1.0', components: { schemas: { S: schema } } });
+      return spec.compile(spec.document.components?.schemas.S);
+    };
+
+    it('compiles nullable without a type, and lets null through as in 3.0', () => {
+      const validate = load({ nullable: true, allOf: [{ type: 'string' }] });
+
+      expect(validate('a')).toBe(true);
+      expect(validate(null)).toBe(true);
+      expect(validate(1)).toBe(false);
+    });
+
+    it('keeps nullable with a type as it was', () => {
+      const validate = load({ type: 'string', nullable: true });
+
+      expect(validate(null)).toBe(true);
+      expect(validate(1)).toBe(false);
+    });
+
+    it('compiles nullable: false next to type "null"', () => {
+      expect(load({ type: 'null', nullable: false })(null)).toBe(true);
+    });
+
+    it('compiles a boolean exclusiveMinimum as in 3.0', () => {
+      const validate = load({ type: 'number', minimum: 1, exclusiveMinimum: true });
+
+      expect(validate(1)).toBe(false);
+      expect(validate(1.5)).toBe(true);
+    });
+  });
+
   describe('pattern dialect', () => {
     // DigitalOcean's public API writes this pattern. "\:" is a valid escape in the ECMA-262 5.1
     // dialect that OpenAPI 3.0 names, but not with the "u" flag.
````

- [ ] **Step 2: 실패를 확인한다**

Run: `./node_modules/.bin/vitest run test/spec/load-spec.test.ts`
Expected: 42개 중 3개 실패. 새로 추가한 테스트만 실패한다.

- [ ] **Step 3: 구현한다**

아래 패치를 `task-06.patch`로 저장하고 `git apply task-06.patch`로 적용한다.

````diff
diff --git a/docs/specs/2026-12-06-openapi-matchers-design.md b/docs/specs/2026-12-06-openapi-matchers-design.md
index 5eb4b45..ab54018 100644
--- a/docs/specs/2026-12-06-openapi-matchers-design.md
+++ b/docs/specs/2026-12-06-openapi-matchers-design.md
@@ -87,6 +87,7 @@ ESM과 CJS를 모두 내보낸다(원본 #265). 빌드는 tsdown이 하고, 진
 ### ② 스키마 변환기
 - 3.1 스키마는 JSON Schema 2020-12이므로 거의 그대로 쓴다.
 - 3.0 스키마는 2020-12로 바꾼다. `nullable: true`는 `type`에 `"null"`을 더하고, boolean 형식의 `exclusiveMinimum`/`exclusiveMaximum`은 숫자 형식으로 바꾸고, `example`은 무시한다.
+- 3.0에서 옮겨 온 3.1 문서에 남은 `nullable`과 boolean `exclusiveMinimum`/`exclusiveMaximum`도 3.0과 같은 뜻으로 바꾼다. JSON Schema 키워드가 아니고, 그대로 두면 Ajv가 대부분의 형태(`type` 없는 `nullable` 등)에서 컴파일 오류를 낸다(OpenAI 스펙). `type`과 함께 쓴 `nullable`은 Ajv도 이미 null을 허용했으므로 결과가 같다.
 - 엄격 모드는 스키마를 바꾸지 않고, 검증 뒤에 데이터를 순회하며 문서에 없는 필드를 찾는다.
   `allOf` 멤버의 필드는 모두 문서화된 것으로 보고, `oneOf`/`anyOf`는 값이 맞는 분기의 필드만 문서화된 것으로 본다.
   `unevaluatedProperties: false`를 넣는 방식은 쓰지 않는다. 공유 컴포넌트에 넣으면 그 컴포넌트를 `allOf`로 확장한 모든 스키마가 확장 필드를 거부하기 때문이다.
diff --git a/src/spec/load-spec.ts b/src/spec/load-spec.ts
index 5f0f484..691b9d0 100644
--- a/src/spec/load-spec.ts
+++ b/src/spec/load-spec.ts
@@ -72,9 +72,9 @@ export function loadSpec(source: string | object): Spec {
   rewriteRefs(root, { file: rootKey, document: root, context });
   loadReferencedFiles(context);
 
-  if (version === '3.0') {
-    for (const file of context.files.values()) convertOpenApi30Schemas(file);
-  }
+  // 3.1 documents converted from 3.0 often keep `nullable` and boolean `exclusiveMinimum`. They are
+  // not JSON Schema, and Ajv throws on most of their forms, so they keep their 3.0 meaning there too.
+  for (const file of context.files.values()) convertOpenApi30Schemas(file);
 
   for (const [key, file] of context.files) ajv.addSchema(file as object, key);
   // Ajv writes the location of an `$id` or anchor as a JSON pointer without escaping keys outside
````

- [ ] **Step 4: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 28개 파일, 408개 테스트 통과(이전보다 4개 늘어남). tsc 오류 없음.

- [ ] **Step 5: 커밋**

```bash
git add -A
git commit -m "fix: 3.1 문서에 남은 nullable과 boolean exclusiveMinimum/Maximum도 3.0처럼 바꿔 컴파일 오류 막기"
```

### Task 7: 공개 대형 스펙 검증: npm run test:specs

GitHub(3.0·3.1), Stripe, OpenAI, DigitalOcean 스펙을 커밋과 SHA-256으로 고정해 내려받고(`.cache/real-specs`, 약 43MB) 검사한다. 응답·컴포넌트 스키마 전부 컴파일, 예시 검증 결과가 `known-issues.ts`와 정확히 같은지, 틀린 본문(필드 제거·타입 바꿈·문서에 없는 상태 코드·경로·discriminator)이 실패하는지 본다. 기본 `vitest run`에서는 제외하고 CI에 `real-specs` job을 추가한다.

**Files:**
- Create: `test/real-specs/fetch-specs.ts`, `test/real-specs/global-setup.ts`, `test/real-specs/known-issues.ts`, `test/real-specs/manifest.ts`, `test/real-specs/real-specs.test.ts`, `test/real-specs/vitest.config.ts`, `test/real-specs/walk.ts`
- Modify: `.github/workflows/ci.yml`, `.gitignore`, `docs/specs/2026-12-06-openapi-matchers-design.md`, `package.json`, `vitest.config.ts`

- [ ] **Step 1: 적용한다**

아래 패치를 `task-07.patch`로 저장하고 `git apply task-07.patch`로 적용한다.

````diff
diff --git a/test/real-specs/fetch-specs.ts b/test/real-specs/fetch-specs.ts
new file mode 100644
index 0000000..8b3ca7c
--- /dev/null
+++ b/test/real-specs/fetch-specs.ts
@@ -0,0 +1,96 @@
+import { execFileSync } from 'node:child_process';
+import { createHash } from 'node:crypto';
+import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
+import { dirname, join, relative, sep } from 'node:path';
+import { fileURLToPath } from 'node:url';
+
+import { REAL_SPECS, type RealSpec } from './manifest.js';
+
+/** Where downloaded specs are kept between runs. CI caches this directory. */
+export const CACHE_DIR = process.env.REAL_SPECS_DIR ?? fileURLToPath(new URL('../../.cache/real-specs/', import.meta.url));
+
+export const specDir = (spec: RealSpec) => join(CACHE_DIR, spec.id);
+
+const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
+
+/**
+ * Hash of a directory: every file's path (with "/") and SHA-256, sorted by path. It does not depend
+ * on how the archive was compressed, only on the files in it.
+ */
+export function treeHash(dir: string): string {
+  const lines: string[] = [];
+  const walk = (current: string) => {
+    for (const name of readdirSync(current)) {
+      const path = join(current, name);
+      if (statSync(path).isDirectory()) walk(path);
+      else lines.push(`${relative(dir, path).split(sep).join('/')} ${sha256(readFileSync(path))}`);
+    }
+  };
+  walk(dir);
+  return sha256(lines.sort().join('\n'));
+}
+
+async function download(url: string): Promise<Buffer> {
+  let lastError: unknown;
+  for (let attempt = 1; attempt <= 3; attempt++) {
+    try {
+      const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
+      if (!response.ok) throw new Error(`HTTP ${response.status}`);
+      return Buffer.from(await response.arrayBuffer());
+    } catch (error) {
+      lastError = error;
+    }
+  }
+  throw new Error(`Could not download ${url}: ${(lastError as Error).message}`);
+}
+
+const rawUrl = (spec: RealSpec, path: string) => `${spec.repository.replace('https://github.com/', 'https://raw.githubusercontent.com/')}/${spec.commit}/${path}`;
+
+async function fetchFile(spec: RealSpec, file: { path: string; sha256: string }): Promise<void> {
+  const target = join(specDir(spec), file.path);
+  if (existsSync(target) && sha256(readFileSync(target)) === file.sha256) return;
+
+  const url = rawUrl(spec, file.path);
+  const data = await download(url);
+  const actual = sha256(data);
+  if (actual !== file.sha256) throw new Error(`${url} has SHA-256 ${actual}, but the manifest pins ${file.sha256}`);
+
+  mkdirSync(dirname(target), { recursive: true });
+  writeFileSync(target, data);
+}
+
+async function fetchArchive(spec: RealSpec, archive: { dir: string; sha256: string }): Promise<void> {
+  const target = join(specDir(spec), archive.dir);
+  if (existsSync(target) && treeHash(target) === archive.sha256) return;
+
+  const url = `${spec.repository.replace('https://github.com/', 'https://codeload.github.com/')}/tar.gz/${spec.commit}`;
+  const data = await download(url);
+  const temp = mkdtempSync(join(CACHE_DIR, `.${spec.id}-`));
+  try {
+    writeFileSync(join(temp, 'archive.tar.gz'), data);
+    mkdirSync(join(temp, 'out'));
+    // tar ships with Linux, macOS and Windows 10+; Node has no tar reader.
+    execFileSync('tar', ['-xzf', 'archive.tar.gz', '-C', 'out', '--strip-components=1'], { cwd: temp });
+
+    const extracted = join(temp, 'out', archive.dir);
+    const actual = treeHash(extracted);
+    if (actual !== archive.sha256) throw new Error(`${archive.dir} in ${url} has tree hash ${actual}, but the manifest pins ${archive.sha256}`);
+
+    rmSync(target, { recursive: true, force: true });
+    mkdirSync(dirname(target), { recursive: true });
+    renameSync(extracted, target);
+  } finally {
+    rmSync(temp, { recursive: true, force: true });
+  }
+}
+
+/** Downloads every spec that is missing from the cache or does not match its pinned hash. */
+export async function fetchRealSpecs(specs: RealSpec[] = REAL_SPECS): Promise<void> {
+  mkdirSync(CACHE_DIR, { recursive: true });
+  await Promise.all(
+    specs.map(async (spec) => {
+      for (const file of spec.files ?? []) await fetchFile(spec, file);
+      if (spec.archive) await fetchArchive(spec, spec.archive);
+    }),
+  );
+}
diff --git a/test/real-specs/global-setup.ts b/test/real-specs/global-setup.ts
new file mode 100644
index 0000000..2dc49d9
--- /dev/null
+++ b/test/real-specs/global-setup.ts
@@ -0,0 +1,19 @@
+import { existsSync, readFileSync, rmSync } from 'node:fs';
+import { join } from 'node:path';
+import { performance } from 'node:perf_hooks';
+
+import { CACHE_DIR, fetchRealSpecs } from './fetch-specs.js';
+
+export default async function setup(): Promise<() => void> {
+  const start = performance.now();
+  await fetchRealSpecs();
+  console.log(`Real specs ready in ${CACHE_DIR} (${Math.round(performance.now() - start)} ms)`);
+
+  const summary = join(CACHE_DIR, 'summary.json');
+  rmSync(summary, { force: true });
+
+  // The test file writes its measurements here; a passing test's console output is not shown.
+  return () => {
+    if (existsSync(summary)) console.table(JSON.parse(readFileSync(summary, 'utf8')));
+  };
+}
diff --git a/test/real-specs/known-issues.ts b/test/real-specs/known-issues.ts
new file mode 100644
index 0000000..76a67f1
--- /dev/null
+++ b/test/real-specs/known-issues.ts
@@ -0,0 +1,304 @@
+/**
+ * Failures in the real specs that are bugs in the specs, not in the library, each with the reason.
+ * Keys are "METHOD /path/template status media-type example-label" (see responseKey in walk.ts).
+ * The suite fails if a listed key passes, so the list stays exact.
+ */
+export interface IssueGroup {
+  reason: string;
+  keys: string[];
+}
+
+export interface KnownIssues {
+  /** Examples that do not match their own schema. */
+  examples?: IssueGroup[];
+  /** Responses that a request for the same path template does not reach. */
+  routing?: IssueGroup[];
+  /** Operation Objects written as a \$ref, which the suite resolves first (see resolveOperationRefs). */
+  operationRefs?: { count: number; reason: string };
+}
+
+// The same examples fail in the 3.0 and the 3.1 description.
+const GITHUB_EXAMPLES: IssueGroup = {
+  reason:
+    'The example does not match its schema: required fields missing, null or strings where the schema has an object or a number, values that match several oneOf branches. ' +
+    '@hyperjump/json-schema 1.18.1 (an independent validator) rejects the same examples, except POST /repos/{owner}/{repo}/pages/deployments, ' +
+    'whose page_url "developer.github.com" is not a URI; hyperjump does not check formats by default.',
+  keys: [
+    'DELETE /organizations/{org}/settings/billing/budgets/{budget_id} 200 application/json examples.default',
+    'DELETE /orgs/{org} 202 application/json examples.default',
+    'DELETE /orgs/{org}/actions/hosted-runners/{hosted_runner_id} 202 application/json examples.default',
+    'DELETE /orgs/{org}/members/{username}/codespaces/{codespace_name} 202 application/json examples.default',
+    'DELETE /repos/{owner}/{repo}/branches/{branch}/protection/restrictions/teams 200 application/json examples.default',
+    'DELETE /repos/{owner}/{repo}/pulls/{pull_number}/requested_reviewers 200 application/json examples.default',
+    'DELETE /user/codespaces/{codespace_name} 202 application/json examples.default',
+    'GET /advisories 200 application/json examples.default',
+    'GET /app/installation-requests 200 application/json examples.exampleKey1',
+    'GET /enterprises/{enterprise}/code-security/configurations/{configuration_id}/repositories 200 application/json examples.default',
+    'GET /enterprises/{enterprise}/dependabot/alerts 200 application/json examples.default',
+    'GET /enterprises/{enterprise}/dependabot/repository-access 200 application/json examples.default',
+    'GET /events 200 application/json examples.default',
+    'GET /meta 200 application/json examples.default',
+    'GET /networks/{owner}/{repo}/events 200 application/json examples.default',
+    'GET /organizations/{org}/settings/billing/budgets 200 application/json examples.default',
+    'GET /organizations/{org}/settings/billing/budgets 200 application/json examples.with_user_filter',
+    'GET /orgs/{org} 200 application/json examples.default-response',
+    'GET /orgs/{org}/actions/hosted-runners 200 application/json examples.default',
+    'GET /orgs/{org}/actions/hosted-runners/images/custom 200 application/json examples.default',
+    'GET /orgs/{org}/actions/hosted-runners/images/custom/{image_definition_id}/versions 200 application/json examples.default',
+    'GET /orgs/{org}/actions/hosted-runners/images/custom/{image_definition_id}/versions/{version} 200 application/json examples.default',
+    'GET /orgs/{org}/actions/hosted-runners/images/github-owned 200 application/json examples.default',
+    'GET /orgs/{org}/actions/hosted-runners/images/partner 200 application/json examples.default',
+    'GET /orgs/{org}/actions/hosted-runners/machine-sizes 200 application/json examples.default',
+    'GET /orgs/{org}/actions/hosted-runners/{hosted_runner_id} 200 application/json examples.default',
+    'GET /orgs/{org}/actions/oidc/customization/properties/repo 200 application/json examples.default',
+    'GET /orgs/{org}/actions/runner-groups/{runner_group_id}/hosted-runners 200 application/json examples.default',
+    'GET /orgs/{org}/actions/variables 200 application/json examples.default',
+    'GET /orgs/{org}/agents/variables 200 application/json examples.default',
+    'GET /orgs/{org}/campaigns 200 application/json examples.default',
+    'GET /orgs/{org}/campaigns/{campaign_number} 200 application/json examples.default',
+    'GET /orgs/{org}/code-security/configurations/{configuration_id}/repositories 200 application/json examples.default',
+    'GET /orgs/{org}/codespaces 200 application/json examples.default',
+    'GET /orgs/{org}/copilot-spaces 200 application/json examples.default',
+    'GET /orgs/{org}/copilot-spaces/{space_number}/collaborators 200 application/json examples.default',
+    'GET /orgs/{org}/copilot/billing/seats 200 application/json examples.default',
+    'GET /orgs/{org}/dependabot/alerts 200 application/json examples.default',
+    'GET /orgs/{org}/dependabot/repository-access 200 application/json examples.default',
+    'GET /orgs/{org}/events 200 application/json examples.200-response',
+    'GET /orgs/{org}/invitations/{invitation_id}/teams 200 application/json examples.default',
+    'GET /orgs/{org}/members/{username}/codespaces 200 application/json examples.default',
+    'GET /orgs/{org}/members/{username}/copilot 200 application/json examples.default',
+    'GET /orgs/{org}/migrations 200 application/json examples.default',
+    'GET /orgs/{org}/migrations/{migration_id} 200 application/json examples.default',
+    'GET /orgs/{org}/organization-roles/{role_id} 200 application/json examples.default',
+    'GET /orgs/{org}/organization-roles/{role_id}/teams 200 application/json examples.default',
+    'GET /orgs/{org}/projectsV2 200 application/json examples.default',
+    'GET /orgs/{org}/projectsV2/{project_number}/fields 200 application/json examples.default',
+    'GET /orgs/{org}/projectsV2/{project_number}/items 200 application/json examples.default',
+    'GET /orgs/{org}/projectsV2/{project_number}/views/{view_number}/items 200 application/json examples.default',
+    'GET /orgs/{org}/properties/installations 200 application/json examples.default',
+    'GET /orgs/{org}/rulesets 200 application/json examples.default',
+    'GET /orgs/{org}/security-advisories 200 application/json examples.default',
+    'GET /orgs/{org}/teams 200 application/json examples.default',
+    'GET /orgs/{org}/teams/{team_slug} 200 application/json examples.default',
+    'GET /orgs/{org}/teams/{team_slug}/teams 200 application/json examples.response-if-child-teams-exist',
+    'GET /repos/{owner}/{repo} 200 application/json examples.default-response',
+    'GET /repos/{owner}/{repo}/actions/jobs/{job_id} 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/actions/runs/{run_id}/attempts/{attempt_number}/jobs 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/actions/runs/{run_id}/jobs 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/actions/runs/{run_id}/pending_deployments 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/activity 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/branches 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/branches/{branch}/protection 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/branches/{branch}/protection/required_pull_request_reviews 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/branches/{branch}/protection/required_status_checks 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/branches/{branch}/protection/restrictions 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/branches/{branch}/protection/restrictions/teams 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/code-scanning/codeql/variant-analyses/{codeql_variant_analysis_id} 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/codespaces 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/codespaces/machines 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/collaborators/{username}/permission 200 application/json examples.response-if-user-has-admin-permissions',
+    'GET /repos/{owner}/{repo}/commits/{commit_sha}/pulls 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/commits/{ref} 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/dependabot/alerts 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/dependabot/alerts/{alert_number} 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/dependency-graph/compare/{basehead} 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/environments/{environment_name}/deployment_protection_rules/apps 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/events 200 application/json examples.200-response',
+    'GET /repos/{owner}/{repo}/issues/{issue_number} 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/issues/{issue_number} 200 application/json examples.pinned_comment',
+    'GET /repos/{owner}/{repo}/pages/health 202 application/json examples.default',
+    'GET /repos/{owner}/{repo}/pulls 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/pulls/{pull_number} 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/pulls/{pull_number}/requested_reviewers 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/rulesets 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/security-advisories 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/security-advisories/{ghsa_id} 200 application/json examples.default',
+    'GET /repos/{owner}/{repo}/stats/code_frequency 202 application/json examples.default',
+    'GET /repos/{owner}/{repo}/stats/commit_activity 202 application/json examples.default',
+    'GET /repos/{owner}/{repo}/stats/contributors 202 application/json examples.default',
+    'GET /repos/{owner}/{repo}/teams 200 application/json examples.default',
+    'GET /search/issues 200 application/json examples.lexical-fallback',
+    'GET /teams/{team_id} 200 application/json examples.default',
+    'GET /teams/{team_id}/teams 200 application/json examples.response-if-child-teams-exist',
+    'GET /user/codespaces 200 application/json examples.default',
+    'GET /user/codespaces/secrets 200 application/json examples.default',
+    'GET /user/codespaces/{codespace_name} 200 application/json examples.default',
+    'GET /user/codespaces/{codespace_name}/machines 200 application/json examples.default',
+    'GET /user/migrations 200 application/json examples.default',
+    'GET /user/migrations/{migration_id} 200 application/json examples.default',
+    'GET /user/teams 200 application/json examples.default',
+    'GET /users/{username}/attestations/{subject_digest} 201 application/json examples.default',
+    'GET /users/{username}/copilot-spaces 200 application/json examples.default',
+    'GET /users/{username}/events 200 application/json examples.default',
+    'GET /users/{username}/events/orgs/{org} 200 application/json examples.default',
+    'GET /users/{username}/events/public 200 application/json examples.default',
+    'GET /users/{username}/projectsV2 200 application/json examples.default',
+    'GET /users/{username}/projectsV2/{project_number}/fields 200 application/json examples.default',
+    'GET /users/{username}/projectsV2/{project_number}/items 200 application/json examples.default',
+    'GET /users/{username}/projectsV2/{project_number}/views/{view_number}/items 200 application/json examples.default',
+    'GET /users/{username}/received_events 200 application/json examples.default',
+    'GET /users/{username}/received_events/public 200 application/json examples.default',
+    'PATCH /gists/{gist_id} 200 application/json examples.deleteFile',
+    'PATCH /orgs/{org} 200 application/json examples.default',
+    'PATCH /orgs/{org}/actions/hosted-runners/{hosted_runner_id} 200 application/json examples.default',
+    'PATCH /orgs/{org}/campaigns/{campaign_number} 200 application/json examples.default',
+    'PATCH /orgs/{org}/teams/{team_slug} 200 application/json examples.default',
+    'PATCH /orgs/{org}/teams/{team_slug} 201 application/json examples.default',
+    'PATCH /repos/{owner}/{repo} 200 application/json examples.default',
+    'PATCH /repos/{owner}/{repo}/branches/{branch}/protection/required_pull_request_reviews 200 application/json examples.default',
+    'PATCH /repos/{owner}/{repo}/branches/{branch}/protection/required_status_checks 200 application/json examples.default',
+    'PATCH /repos/{owner}/{repo}/code-quality/setup 200 application/json examples.default',
+    'PATCH /repos/{owner}/{repo}/code-scanning/default-setup 200 application/json examples.default',
+    'PATCH /repos/{owner}/{repo}/pulls/{pull_number} 200 application/json examples.default',
+    'PATCH /repos/{owner}/{repo}/security-advisories/{ghsa_id} 200 application/json examples.add_credit',
+    'PATCH /repos/{owner}/{repo}/security-advisories/{ghsa_id} 200 application/json examples.default',
+    'PATCH /repos/{owner}/{repo}/security-advisories/{ghsa_id} 422 application/json examples.invalid_state_transition',
+    'PATCH /repos/{owner}/{repo}/security-advisories/{ghsa_id} 422 application/json examples.update_severity_with_cvss_set',
+    'PATCH /teams/{team_id} 200 application/json examples.default',
+    'PATCH /teams/{team_id} 201 application/json examples.default',
+    'PATCH /user/codespaces/{codespace_name} 200 application/json examples.default',
+    'POST /app/hook/deliveries/{delivery_id}/attempts 202 application/json examples.default',
+    'POST /credentials/revoke 202 application/json examples.default',
+    'POST /enterprises/{enterprise}/actions/oidc/customization/properties/repo 201 application/json examples.default',
+    'POST /enterprises/{enterprise}/code-security/configurations/{configuration_id}/attach 202 application/json examples.default',
+    'POST /orgs/{org}/actions/hosted-runners 201 application/json examples.default',
+    'POST /orgs/{org}/actions/oidc/customization/properties/repo 201 application/json examples.default',
+    'POST /orgs/{org}/actions/variables 201 application/json examples.default',
+    'POST /orgs/{org}/agents/variables 201 application/json examples.default',
+    'POST /orgs/{org}/artifacts/metadata/deployment-record/cluster/{cluster} 403 application/json examples.insufficient_repo_permissions',
+    'POST /orgs/{org}/artifacts/metadata/deployment-record/cluster/{cluster} 404 application/json examples.not_found',
+    'POST /orgs/{org}/attestations/bulk-list 200 application/json examples.default',
+    'POST /orgs/{org}/campaigns 200 application/json examples.default',
+    'POST /orgs/{org}/code-security/configurations/{configuration_id}/attach 202 application/json examples.default',
+    'POST /orgs/{org}/hooks/{hook_id}/deliveries/{delivery_id}/attempts 202 application/json examples.default',
+    'POST /orgs/{org}/members/{username}/codespaces/{codespace_name}/stop 200 application/json examples.default',
+    'POST /orgs/{org}/migrations 201 application/json examples.default',
+    'POST /orgs/{org}/personal-access-token-requests 202 application/json examples.default',
+    'POST /orgs/{org}/personal-access-tokens 202 application/json examples.default',
+    'POST /orgs/{org}/projectsV2/{project_number}/fields 201 application/json examples.iteration_field',
+    'POST /orgs/{org}/projectsV2/{project_number}/items 201 application/json examples.issue_with_id',
+    'POST /orgs/{org}/projectsV2/{project_number}/items 201 application/json examples.issue_with_nwo',
+    'POST /orgs/{org}/projectsV2/{project_number}/views 201 application/json examples.board_view',
+    'POST /orgs/{org}/projectsV2/{project_number}/views 201 application/json examples.roadmap_view',
+    'POST /orgs/{org}/projectsV2/{project_number}/views 201 application/json examples.table_view',
+    'POST /orgs/{org}/repos 201 application/json examples.default',
+    'POST /orgs/{org}/teams 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/actions/jobs/{job_id}/rerun 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/actions/runs/{run_id}/approve 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/actions/runs/{run_id}/cancel 202 application/json examples.default',
+    'POST /repos/{owner}/{repo}/actions/runs/{run_id}/force-cancel 202 application/json examples.default',
+    'POST /repos/{owner}/{repo}/actions/runs/{run_id}/rerun 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/actions/runs/{run_id}/rerun-failed-jobs 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/actions/variables 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/agents/variables 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/branches/{branch}/protection/restrictions/teams 200 application/json examples.default',
+    'POST /repos/{owner}/{repo}/branches/{branch}/rename 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/check-runs/{check_run_id}/rerequest 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/check-suites/{check_suite_id}/rerequest 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/code-scanning/codeql/variant-analyses 201 application/json examples.repositories_parameter',
+    'POST /repos/{owner}/{repo}/code-scanning/codeql/variant-analyses 201 application/json examples.repository_lists',
+    'POST /repos/{owner}/{repo}/code-scanning/codeql/variant-analyses 201 application/json examples.repository_owners',
+    'POST /repos/{owner}/{repo}/codespaces 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/codespaces 202 application/json examples.default',
+    'POST /repos/{owner}/{repo}/environments/{environment_name}/variables 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/forks 202 application/json examples.default',
+    'POST /repos/{owner}/{repo}/hooks/{hook_id}/deliveries/{delivery_id}/attempts 202 application/json examples.default',
+    'POST /repos/{owner}/{repo}/merges 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/pages/deployments 200 application/json examples.default',
+    'POST /repos/{owner}/{repo}/pulls 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/pulls/{pull_number}/codespaces 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/pulls/{pull_number}/codespaces 202 application/json examples.default',
+    'POST /repos/{owner}/{repo}/pulls/{pull_number}/requested_reviewers 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/pulls/{pull_number}/requested_reviewers/rerequest 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/security-advisories 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/security-advisories/reports 201 application/json examples.default',
+    'POST /repos/{owner}/{repo}/security-advisories/{ghsa_id}/cve 202 application/json examples.default',
+    'POST /repos/{owner}/{repo}/security-advisories/{ghsa_id}/forks 202 application/json examples.default',
+    'POST /repos/{template_owner}/{template_repo}/generate 201 application/json examples.default',
+    'POST /user/codespaces 201 application/json examples.default',
+    'POST /user/codespaces 202 application/json examples.default',
+    'POST /user/codespaces/{codespace_name}/publish 201 application/json examples.default',
+    'POST /user/codespaces/{codespace_name}/start 200 application/json examples.default',
+    'POST /user/codespaces/{codespace_name}/stop 200 application/json examples.default',
+    'POST /user/migrations 201 application/json examples.default',
+    'POST /user/repos 201 application/json examples.default',
+    'POST /users/{user_id}/projectsV2/{project_number}/views 201 application/json examples.board_view',
+    'POST /users/{user_id}/projectsV2/{project_number}/views 201 application/json examples.roadmap_view',
+    'POST /users/{user_id}/projectsV2/{project_number}/views 201 application/json examples.table_view',
+    'POST /users/{username}/attestations/bulk-list 200 application/json examples.default',
+    'POST /users/{username}/projectsV2/{project_number}/fields 201 application/json examples.iteration_field',
+    'POST /users/{username}/projectsV2/{project_number}/items 201 application/json examples.issue_with_id',
+    'POST /users/{username}/projectsV2/{project_number}/items 201 application/json examples.issue_with_nwo',
+    'PUT /orgs/{org}/actions/oidc/customization/sub 201 application/json examples.default',
+    'PUT /orgs/{org}/actions/secrets/{secret_name} 201 application/json examples.default',
+    'PUT /orgs/{org}/agents/secrets/{secret_name} 201 application/json examples.default',
+    'PUT /orgs/{org}/codespaces/secrets/{secret_name} 201 application/json examples.default',
+    'PUT /orgs/{org}/dependabot/secrets/{secret_name} 201 application/json examples.default',
+    'PUT /orgs/{org}/outside_collaborators/{username} 202 application/json examples.202',
+    'PUT /repos/{owner}/{repo}/actions/oidc/customization/sub 201 application/json examples.default',
+    'PUT /repos/{owner}/{repo}/actions/secrets/{secret_name} 201 application/json examples.default',
+    'PUT /repos/{owner}/{repo}/agents/secrets/{secret_name} 201 application/json examples.default',
+    'PUT /repos/{owner}/{repo}/branches/{branch}/protection/restrictions/teams 200 application/json examples.default',
+    'PUT /repos/{owner}/{repo}/codespaces/secrets/{secret_name} 201 application/json examples.default',
+    'PUT /repos/{owner}/{repo}/dependabot/secrets/{secret_name} 201 application/json examples.default',
+    'PUT /repos/{owner}/{repo}/environments/{environment_name}/secrets/{secret_name} 201 application/json examples.default',
+    'PUT /user/codespaces/secrets/{secret_name} 201 application/json examples.default',
+  ],
+};
+
+export const KNOWN_ISSUES: Record<string, KnownIssues> = {
+  'github-3.0': { examples: [GITHUB_EXAMPLES] },
+  'github-3.1': {
+    examples: [
+      GITHUB_EXAMPLES,
+      {
+        reason:
+          'Only in the 3.1 description: GitHub converted `nullable: true, allOf: [$ref]` into `allOf: [$ref], type: ["null"]`, which no value satisfies, ' +
+          'and `nullable: true, oneOf: [...]` into a type list with "null" next to a oneOf without a null branch, which rejects null. Checked with @hyperjump/json-schema 1.18.1 too.',
+        keys: [
+          'DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name} 200 application/json examples.default',
+          'GET /repos/{owner}/{repo}/issues/{issue_number}/labels 200 application/json examples.default',
+          'GET /repos/{owner}/{repo}/issues/{issue_number}/suggestions 200 application/json examples.default',
+          'GET /repos/{owner}/{repo}/labels 200 application/json examples.default',
+          'GET /repos/{owner}/{repo}/labels/{name} 200 application/json examples.default',
+          'GET /repos/{owner}/{repo}/milestones/{milestone_number}/labels 200 application/json examples.default',
+          'GET /search/labels 200 application/json examples.default',
+          'PATCH /repos/{owner}/{repo}/labels/{name} 200 application/json examples.default',
+          'POST /repos/{owner}/{repo}/issues/{issue_number}/labels 200 application/json examples.default',
+          'POST /repos/{owner}/{repo}/issues/{issue_number}/suggestions/{suggestion_id}/approve 200 application/json examples.default',
+          'POST /repos/{owner}/{repo}/issues/{issue_number}/suggestions/{suggestion_id}/dismiss 200 application/json examples.default',
+          'POST /repos/{owner}/{repo}/labels 201 application/json examples.default',
+          'PUT /repos/{owner}/{repo}/issues/{issue_number}/labels 200 application/json examples.default',
+        ],
+      },
+    ],
+  },
+  openai: {
+    routing: [
+      {
+        reason:
+          'The path keys "/responses?beta=true" and "/responses/compact?beta=true" contain a query string, which a path template cannot have. A request to /responses matches the template "/responses" instead.',
+        keys: [
+          'POST /responses/compact?beta=true 429 application/json examples.slowDown',
+          'POST /responses/compact?beta=true 503 application/json examples.serverOverloaded',
+          'POST /responses?beta=true 429 application/json examples.slowDown',
+          'POST /responses?beta=true 503 application/json examples.serverOverloaded',
+        ],
+      },
+    ],
+  },
+  digitalocean: {
+    operationRefs: {
+      count: 968,
+      reason:
+        'Every operation is written as `get: { $ref: resources/....yml }`. OpenAPI allows a Reference Object for a Path Item, not for an Operation Object; Redocly resolves it anyway.',
+    },
+    examples: [
+      {
+        reason:
+          'The example is `{ $ref: examples.yml#/... }`. An `example` value is literal data, so it is an object with a "$ref" key, which lacks the required "meta".',
+        keys: ['GET /v2/byoip_prefixes 200 application/json example', 'GET /v2/byoip_prefixes/{byoip_prefix_uuid}/ips 200 application/json example'],
+      },
+    ],
+  },
+};
diff --git a/test/real-specs/manifest.ts b/test/real-specs/manifest.ts
new file mode 100644
index 0000000..a5045fb
--- /dev/null
+++ b/test/real-specs/manifest.ts
@@ -0,0 +1,96 @@
+/**
+ * Public OpenAPI documents that `npm run test:specs` downloads and checks. Each one is pinned to a
+ * commit and a SHA-256, so the suite always sees the same bytes. Licenses were checked on 2026-12-06;
+ * all of them allow copying the files for testing. The files are not committed (about 43 MB in all).
+ */
+export interface RealSpec {
+  /** Directory name in the cache. */
+  id: string;
+  title: string;
+  version: '3.0' | '3.1';
+  /** What this document exercises. */
+  covers: string;
+  repository: string;
+  license: string;
+  commit: string;
+  /** Single files, downloaded from raw.githubusercontent.com at the commit. */
+  files?: Array<{ path: string; sha256: string }>;
+  /** A directory taken from the GitHub tarball of the commit. sha256 is the treeHash() of that directory. */
+  archive?: { dir: string; sha256: string };
+  /** The spec file, relative to the spec's cache directory. */
+  entry: string;
+  /** A JSON file of `{ resources: { [schemaName]: value } }` checked with validateSchema (Stripe's fixtures). */
+  fixtures?: string;
+}
+
+export const REAL_SPECS: RealSpec[] = [
+  {
+    id: 'github-3.0',
+    title: 'GitHub REST API (api.github.com), OpenAPI 3.0',
+    version: '3.0',
+    covers: 'very large (14.5 MB, 845 paths), nullable + allOf, many examples',
+    repository: 'https://github.com/github/rest-api-description',
+    license: 'MIT',
+    commit: 'b92256ce46b5b43d8b43e016c9a8158167a23b0a',
+    files: [
+      {
+        path: 'descriptions/api.github.com/api.github.com.json',
+        sha256: 'b3bed8edc0032a53f48c0ee90aa4f99a5895bf1b2123193f17e7554aadf0d6ec',
+      },
+    ],
+    entry: 'descriptions/api.github.com/api.github.com.json',
+  },
+  {
+    id: 'github-3.1',
+    title: 'GitHub REST API (api.github.com), OpenAPI 3.1',
+    version: '3.1',
+    covers: 'very large 3.1 document (14.7 MB), type arrays instead of nullable',
+    repository: 'https://github.com/github/rest-api-description',
+    license: 'MIT',
+    commit: 'b92256ce46b5b43d8b43e016c9a8158167a23b0a',
+    files: [
+      {
+        path: 'descriptions-next/api.github.com/api.github.com.json',
+        sha256: 'e24ac25f422c16067d8d02c46513a062328df52c961da6badfe6235765cddaa7',
+      },
+    ],
+    entry: 'descriptions-next/api.github.com/api.github.com.json',
+  },
+  {
+    id: 'stripe',
+    title: 'Stripe API, OpenAPI 3.0',
+    version: '3.0',
+    covers: 'large (8.3 MB), about 2,100 anyOf, expandable fields; no examples, so Stripe\'s fixtures are checked instead',
+    repository: 'https://github.com/stripe/openapi',
+    license: 'MIT',
+    commit: 'a247654c030daab5b5971d3a8d6deba1f44e6ff2',
+    files: [
+      { path: 'openapi/spec3.json', sha256: '7cff4cc46d0654101a36a3302f7544640f5f73e4f3cad6f264f0e23c19fa1776' },
+      { path: 'openapi/fixtures3.json', sha256: '8ec7366183fbd40637665b64070bc16782e82d8afb89c32faa22df8797c7482c' },
+    ],
+    entry: 'openapi/spec3.json',
+    fixtures: 'openapi/fixtures3.json',
+  },
+  {
+    id: 'openai',
+    title: 'OpenAI API, OpenAPI 3.1',
+    version: '3.1',
+    covers: 'YAML (4.5 MB), 240 discriminators, about 460 oneOf and 1,370 anyOf',
+    repository: 'https://github.com/openai/openai-openapi',
+    license: 'MIT',
+    commit: 'd7c0e715ec6c6a06f9eb8d20cc3d5a0949a7096a',
+    files: [{ path: 'openapi.yaml', sha256: '0f3a0cd326f91e77857675fb3092aa1ad30d41c58f8375dd7d392c314087c909' }],
+    entry: 'openapi.yaml',
+  },
+  {
+    id: 'digitalocean',
+    title: 'DigitalOcean public API v2, OpenAPI 3.0',
+    version: '3.0',
+    covers: 'multi-file: 3,877 YAML files joined by relative $refs, examples in other files',
+    repository: 'https://github.com/digitalocean/openapi',
+    license: 'Apache-2.0',
+    commit: 'c51fd947ea3bb0857607da2088d98cb4c7375b47',
+    archive: { dir: 'specification', sha256: '5abef026fc7d4b0c2d42a9cd1b29dcc5154d94c2fa9b1d2862698e3fcd4341bb' },
+    entry: 'specification/DigitalOcean-public.v2.yaml',
+  },
+];
diff --git a/test/real-specs/real-specs.test.ts b/test/real-specs/real-specs.test.ts
new file mode 100644
index 0000000..d10276e
--- /dev/null
+++ b/test/real-specs/real-specs.test.ts
@@ -0,0 +1,223 @@
+import { readFileSync, writeFileSync } from 'node:fs';
+import { join } from 'node:path';
+import { performance } from 'node:perf_hooks';
+
+import { afterAll, describe, expect, it } from 'vitest';
+
+import { deref } from '../../src/spec/deref.js';
+import { loadSpec } from '../../src/spec/load-spec.js';
+import type { JsonObject, Spec } from '../../src/types.js';
+import { validateResponse } from '../../src/validate/validate-response.js';
+import { validateSchema } from '../../src/validate/validate-schema.js';
+import { CACHE_DIR, specDir } from './fetch-specs.js';
+import { KNOWN_ISSUES } from './known-issues.js';
+import { REAL_SPECS } from './manifest.js';
+import { examplesOf, listResponses, resolveOperationRefs, responseFor, responseKey, type DocumentedResponse } from './walk.js';
+
+// Generous limits that only catch a pathological slowdown; measured times are in the summary.
+const LOAD_AND_COMPILE_BUDGET_MS = 60_000;
+
+const heapUsed = () => {
+  globalThis.gc?.();
+  return process.memoryUsage().heapUsed;
+};
+const mb = (bytes: number) => Math.round(bytes / 1e5) / 10;
+
+interface Summary {
+  spec: string;
+  version: string;
+  responses: number;
+  schemas: number;
+  loadMs: number;
+  compileResponsesMs: number;
+  compileComponentsMs: number;
+  heapAfterLoadMb: number;
+  heapAfterCompileMb: number;
+  examples: number;
+  examplesPassed: number;
+  examplesKnownBad: number;
+  strictFlagged: number;
+  wrongBodies: number;
+}
+const summaries: Summary[] = [];
+
+afterAll(() => {
+  writeFileSync(join(CACHE_DIR, 'summary.json'), `${JSON.stringify(summaries, null, 2)}\n`);
+});
+
+const sorted = (values: Iterable<string>) => [...values].sort();
+const isObject = (value: unknown): value is JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value);
+
+for (const manifest of REAL_SPECS) {
+  describe(manifest.title, () => {
+    const known = KNOWN_ISSUES[manifest.id] ?? {};
+    const summary = { spec: manifest.id, version: manifest.version } as Summary;
+    let spec: Spec;
+    let responses: DocumentedResponse[];
+    /** Responses with an example that passed, for the wrong-body checks. */
+    const passing: Array<{ response: DocumentedResponse; value: unknown }> = [];
+
+    it('loads', () => {
+      const before = heapUsed();
+      const start = performance.now();
+      spec = loadSpec(join(specDir(manifest), manifest.entry));
+      summary.loadMs = Math.round(performance.now() - start);
+      summary.heapAfterLoadMb = mb(heapUsed() - before);
+
+      expect(spec.version).toBe(manifest.version);
+      if (known.operationRefs) expect(resolveOperationRefs(spec)).toBe(known.operationRefs.count);
+
+      responses = listResponses(spec);
+      summary.responses = responses.length;
+      expect(responses.length).toBeGreaterThan(0);
+      summaries.push(summary);
+    });
+
+    it('compiles every response schema and every component schema', () => {
+      const before = heapUsed();
+      const failures: string[] = [];
+      const compileAll = (schemas: Array<{ where: string; schema: unknown }>) => {
+        const start = performance.now();
+        for (const { where, schema } of schemas) {
+          try {
+            spec.compile(schema as object);
+          } catch (error) {
+            failures.push(`${where}: ${(error as Error).message}`);
+          }
+        }
+        return Math.round(performance.now() - start);
+      };
+
+      const responseSchemas = responses.filter((r) => r.media.schema !== undefined).map((r) => ({ where: responseKey(r), schema: r.media.schema }));
+      const componentSchemas = Object.entries(spec.document.components?.schemas ?? {}).map(([name, schema]) => ({ where: `components.schemas.${name}`, schema }));
+      summary.compileResponsesMs = compileAll(responseSchemas);
+      summary.compileComponentsMs = compileAll(componentSchemas);
+      summary.schemas = responseSchemas.length + componentSchemas.length;
+      summary.heapAfterCompileMb = Math.round((mb(heapUsed() - before) + summary.heapAfterLoadMb) * 10) / 10;
+      expect(failures).toEqual([]);
+      expect(summary.loadMs + summary.compileResponsesMs + summary.compileComponentsMs).toBeLessThan(LOAD_AND_COMPILE_BUDGET_MS);
+    });
+
+    it('accepts the documented examples, except the known spec bugs', () => {
+      const failed = new Map<string, string[]>();
+      const misrouted = new Map<string, string>();
+      let count = 0;
+      let strictFlagged = 0;
+
+      for (const response of responses) {
+        for (const { label, value } of examplesOf(spec, response.media)) {
+          count++;
+          const key = `${responseKey(response)} ${label}`;
+          const result = validateResponse(spec, responseFor(spec, response, value));
+
+          if (result.match?.pathTemplate !== response.pathTemplate || result.match.statusKey !== response.statusKey) {
+            misrouted.set(key, `${result.match?.pathTemplate} ${result.match?.statusKey} ${result.errors[0]?.message ?? ''}`);
+          } else if (!result.ok) {
+            failed.set(key, result.errors.map((e) => `${e.instancePath} ${e.message}`));
+          } else {
+            passing.push({ response, value });
+            // Strict mode is only counted: real examples often carry fields their schema omits.
+            if (!validateResponse(spec, responseFor(spec, response, value), { strict: true }).ok) strictFlagged++;
+          }
+        }
+      }
+
+      summary.examples = count;
+      summary.examplesPassed = passing.length;
+      summary.examplesKnownBad = failed.size + misrouted.size;
+      summary.strictFlagged = strictFlagged;
+
+      const knownFailures = new Set((known.examples ?? []).flatMap((group) => group.keys));
+      const knownMisrouted = new Set((known.routing ?? []).flatMap((group) => group.keys));
+
+      // A new failure is a library bug or an unlisted spec bug; a listed one that passes must be removed from the list.
+      expect(Object.fromEntries([...failed].filter(([key]) => !knownFailures.has(key)))).toEqual({});
+      expect(sorted(knownFailures)).toEqual(sorted(failed.keys()));
+      expect(Object.fromEntries([...misrouted].filter(([key]) => !knownMisrouted.has(key)))).toEqual({});
+      expect(sorted(knownMisrouted)).toEqual(sorted(misrouted.keys()));
+    });
+
+    it('rejects wrong bodies', () => {
+      let checked = 0;
+
+      // Drop a required property from examples that passed.
+      const withRequired = passing.filter(({ response, value }) => {
+        const schema = deref(response.media.schema, spec.resolveRef);
+        return isObject(value) && isObject(schema) && Array.isArray(schema.required) && schema.required.some((name) => name in value);
+      });
+      for (const { response, value } of sample(withRequired, 20)) {
+        const schema = deref(response.media.schema, spec.resolveRef) as JsonObject;
+        const name = (schema.required as string[]).find((n) => n in (value as JsonObject))!;
+        const { [name]: _dropped, ...body } = value as JsonObject;
+        const result = validateResponse(spec, responseFor(spec, response, body));
+
+        expect(result.ok, `${responseKey(response)} without ${name}`).toBe(false);
+        expect(result.errors.every((e) => e.kind === 'body')).toBe(true);
+        checked++;
+      }
+
+      // Send a value of the wrong type where the schema has a single type and nothing that could allow another.
+      const typed = responses.filter((r) => {
+        const schema = deref(r.media.schema, spec.resolveRef);
+        return isObject(schema) && (schema.type === 'object' || schema.type === 'array') && !schema.anyOf && !schema.oneOf && !schema.allOf;
+      });
+      for (const response of sample(typed, 20)) {
+        const schema = deref(response.media.schema, spec.resolveRef) as JsonObject;
+        const result = validateResponse(spec, responseFor(spec, response, schema.type === 'object' ? ['not', 'an', 'object'] : { not: 'an array' }));
+
+        expect(result.ok, `${responseKey(response)} with a wrong type`).toBe(false);
+        expect(result.errors[0]?.kind).toBe('body');
+        checked++;
+      }
+
+      // An undocumented status code and an undocumented path.
+      const first = responses[0]!;
+      const status = validateResponse(spec, { ...responseFor(spec, first, {}), status: 299 });
+      if (!first.statusKeys.some((key) => key === '299' || /^2XX$/i.test(key) || key === 'default')) {
+        expect(status.errors.map((e) => e.kind)).toEqual(['status']);
+        checked++;
+      }
+      const path = validateResponse(spec, { method: 'GET', url: '/openapi-matchers/not/a/path', status: 200, headers: {}, body: undefined });
+      expect(path.errors.map((e) => e.kind)).toEqual(['path']);
+      checked++;
+
+      summary.wrongBodies = checked;
+    });
+
+    it('rejects bodies whose discriminator names no mapped schema', () => {
+      const schemas = Object.entries(spec.document.components?.schemas ?? {}).filter(
+        ([, schema]) => isObject(schema) && isObject(schema.discriminator) && (schema.oneOf || schema.anyOf),
+      );
+      for (const [name, schema] of sample(schemas, 20)) {
+        const property = (schema as JsonObject).discriminator.propertyName as string;
+        const result = validateSchema(spec, { [property]: 'openapi-matchers-unknown' }, name);
+        expect(result.ok, name).toBe(false);
+      }
+    });
+
+    if (manifest.fixtures) {
+      it('accepts the fixtures of the schemas they are named after', () => {
+        const { resources } = JSON.parse(readFileSync(join(specDir(manifest), manifest.fixtures!), 'utf8')) as { resources: JsonObject };
+        const schemas = spec.document.components?.schemas ?? {};
+        const failures: Record<string, string[]> = {};
+        let count = 0;
+
+        for (const [name, value] of Object.entries(resources)) {
+          if (!(name in schemas)) continue;
+          count++;
+          const result = validateSchema(spec, value, name);
+          if (!result.ok) failures[name] = result.errors.map((e) => `${e.instancePath} ${e.message}`);
+        }
+
+        expect(count).toBeGreaterThan(100);
+        expect(failures).toEqual({});
+      });
+    }
+  });
+}
+
+/** Up to n items spread evenly over the list, the same ones every run. */
+function sample<T>(items: T[], n: number): T[] {
+  if (items.length <= n) return items;
+  return Array.from({ length: n }, (_, i) => items[Math.floor((i * items.length) / n)]!);
+}
diff --git a/test/real-specs/vitest.config.ts b/test/real-specs/vitest.config.ts
new file mode 100644
index 0000000..00f7297
--- /dev/null
+++ b/test/real-specs/vitest.config.ts
@@ -0,0 +1,13 @@
+import { defineConfig } from 'vitest/config';
+
+// npm run test:specs: downloads pinned public specs (see manifest.ts) and checks the library against them.
+export default defineConfig({
+  test: {
+    include: ['test/real-specs/**/*.test.ts'],
+    globalSetup: ['test/real-specs/global-setup.ts'],
+    // Lets the suite run the garbage collector before measuring the heap.
+    execArgv: ['--expose-gc'],
+    testTimeout: 120_000,
+    hookTimeout: 300_000,
+  },
+});
diff --git a/test/real-specs/walk.ts b/test/real-specs/walk.ts
new file mode 100644
index 0000000..efc41c1
--- /dev/null
+++ b/test/real-specs/walk.ts
@@ -0,0 +1,117 @@
+import { HTTP_METHODS } from '../../src/match/match-operation.js';
+import { deref } from '../../src/spec/deref.js';
+import type { JsonObject, NormalizedResponse, Spec } from '../../src/types.js';
+
+/** One media type of one documented response. */
+export interface DocumentedResponse {
+  method: string;
+  pathTemplate: string;
+  statusKey: string;
+  /** Every responses key of the operation, to pick a status code that selects statusKey. */
+  statusKeys: string[];
+  mediaType: string;
+  media: JsonObject;
+}
+
+/** "GET /pets/{id} 200 application/json", the key used in the known-bug lists. */
+export const responseKey = (r: DocumentedResponse) => `${r.method} ${r.pathTemplate} ${r.statusKey} ${r.mediaType}`;
+
+const isObject = (value: unknown): value is JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value);
+
+export function listResponses(spec: Spec): DocumentedResponse[] {
+  const result: DocumentedResponse[] = [];
+
+  for (const [pathTemplate, rawItem] of Object.entries(spec.document.paths ?? {})) {
+    const item = deref(rawItem, spec.resolveRef);
+    if (!isObject(item)) continue;
+
+    for (const method of HTTP_METHODS) {
+      const operation = item[method];
+      if (!isObject(operation)) continue;
+      const responses: JsonObject = operation.responses ?? {};
+
+      for (const [statusKey, rawResponse] of Object.entries(responses)) {
+        const response = deref(rawResponse, spec.resolveRef);
+        if (!isObject(response)) continue;
+
+        for (const [mediaType, media] of Object.entries(response.content ?? {})) {
+          if (isObject(media)) {
+            result.push({ method: method.toUpperCase(), pathTemplate, statusKey, statusKeys: Object.keys(responses), mediaType, media });
+          }
+        }
+      }
+    }
+  }
+
+  return result;
+}
+
+/** The media type's `example` and the `value` of each of its `examples` (`externalValue` is skipped). */
+export function examplesOf(spec: Spec, media: JsonObject): Array<{ label: string; value: unknown }> {
+  const result: Array<{ label: string; value: unknown }> = [];
+  if ('example' in media) result.push({ label: 'example', value: media.example });
+
+  for (const [name, raw] of Object.entries(media.examples ?? {})) {
+    const example = deref(raw, spec.resolveRef);
+    if (isObject(example) && 'value' in example) result.push({ label: `examples.${name}`, value: example.value });
+  }
+
+  return result;
+}
+
+/**
+ * A response that the matcher should route to this documented response: the path template with
+ * every parameter filled in, under the first server's base path, and a status code that selects
+ * the responses key ("4XX" → a 4xx code with no key of its own, "default" → a code no other key takes).
+ */
+export function responseFor(spec: Spec, r: DocumentedResponse, body: unknown): NormalizedResponse {
+  return {
+    method: r.method,
+    url: basePath(spec) + r.pathTemplate.replace(/\{[^}]+\}/g, 'p1'),
+    status: statusFor(r.statusKey, r.statusKeys),
+    headers: { 'content-type': r.mediaType },
+    body,
+  };
+}
+
+function basePath(spec: Spec): string {
+  const server = spec.document.servers?.[0];
+  if (!server) return '';
+  let url = server.url;
+  for (const [name, variable] of Object.entries(server.variables ?? {})) url = url.replaceAll(`{${name}}`, variable.default ?? '');
+  return new URL(url, 'http://localhost').pathname.replace(/\/$/, '');
+}
+
+function statusFor(key: string, keys: string[]): number {
+  if (/^\d{3}$/.test(key)) return Number(key);
+
+  const taken = (status: number) =>
+    keys.some((other) => other !== key && (other === String(status) || other.toUpperCase() === `${String(status)[0]}XX`));
+  const candidates = /^\dXX$/i.test(key)
+    ? Array.from({ length: 100 }, (_, i) => Number(key[0]) * 100 + i)
+    : Array.from({ length: 500 }, (_, i) => 599 - i);
+
+  const status = candidates.find((candidate) => !taken(candidate));
+  if (status === undefined) throw new Error(`No status code selects ${key} among ${keys.join(', ')}`);
+  return status;
+}
+
+/**
+ * Replaces Operation Objects written as `{ $ref }` with what they point to. OpenAPI does not allow
+ * a Reference Object there, but split specs such as DigitalOcean's use one (Redocly resolves it).
+ * The library does not follow it, so the suite does this to reach the rest of such a spec.
+ */
+export function resolveOperationRefs(spec: Spec): number {
+  let count = 0;
+  for (const rawItem of Object.values(spec.document.paths ?? {})) {
+    const item = deref(rawItem, spec.resolveRef);
+    if (!isObject(item)) continue;
+    for (const method of HTTP_METHODS) {
+      if (isObject(item[method]) && typeof item[method].$ref === 'string') {
+        item[method] = deref(item[method], spec.resolveRef);
+        count++;
+      }
+    }
+  }
+  return count;
+}
diff --git a/.github/workflows/ci.yml b/.github/workflows/ci.yml
index 97559f1..abb630b 100644
--- a/.github/workflows/ci.yml
+++ b/.github/workflows/ci.yml
@@ -54,3 +54,19 @@ jobs:
           cache: npm
       - run: npm ci
       - run: npm run test:examples
+  real-specs:
+    name: Public OpenAPI specs
+    runs-on: ubuntu-latest
+    steps:
+      - uses: actions/checkout@v7
+      - uses: actions/setup-node@v7
+        with:
+          node-version: 24
+          cache: npm
+      # The specs are pinned by commit and SHA-256 in the manifest, so the cache only changes with it.
+      - uses: actions/cache@v6
+        with:
+          path: .cache/real-specs
+          key: real-specs-${{ hashFiles('test/real-specs/manifest.ts') }}
+      - run: npm ci
+      - run: npm run test:specs
diff --git a/.gitignore b/.gitignore
index 6fa19e8..b9e9b05 100644
--- a/.gitignore
+++ b/.gitignore
@@ -3,3 +3,4 @@ dist
 /coverage
 openapi-coverage.json
 examples/*/package-lock.json
+/.cache
diff --git a/docs/specs/2026-12-06-openapi-matchers-design.md b/docs/specs/2026-12-06-openapi-matchers-design.md
index ab54018..0c4af3a 100644
--- a/docs/specs/2026-12-06-openapi-matchers-design.md
+++ b/docs/specs/2026-12-06-openapi-matchers-design.md
@@ -235,7 +235,7 @@ Vitest의 `Assertion`과 Jest의 `Matchers` 인터페이스를 확장해 자동
 | 원본 이슈 회귀 | #216, #226, #229, #240, #247, #257, #275, #277, #286, #288, #296을 각각 재현 테스트로 작성 |
 | 호환성 | 원본 저장소 테스트 케이스를 옮겨 같은 통과/실패 결과 확인(`test/compat`). OpenAPI 2와 `request-promise` 케이스는 제외. MIT 출처와 라이선스 문구 유지 |
 | 실제 연동 | Express + supertest, axios, fetch, Playwright를 Vitest와 Jest 양쪽에서 실행. `@nestjs/swagger` 문서를 쓰는 Nest 예제 포함 |
-| 실전 스펙 | 공개된 대형 OpenAPI 스펙 몇 개를 로딩하고 검증해 오류 없이 동작하는지 확인 |
+| 실전 스펙 | 공개 스펙 5개(GitHub 3.0·3.1, Stripe, OpenAI, DigitalOcean 여러 파일)를 커밋과 SHA-256으로 고정해 테스트 때 내려받는다(`npm run test:specs`, `test/real-specs/`). 불러오기, 모든 응답·컴포넌트 스키마 컴파일, 문서의 예시 검증, 틀린 본문 거부를 확인하고 시간과 힙을 보고한다. 스펙 자체의 버그는 `known-issues.ts`에 이유와 함께 적는다 |
 | 패키지 | `npm pack`으로 묶은 패키지를 Vitest·Jest 사용자 프로젝트에 설치해 매처, 커버리지, `failOnUncovered`, `injectGlobals: false`, `skipLibCheck: false` 타입 검사를 확인(`npm run test:package`) |
 | CI | Node 22·24·26 단위 테스트 × Jest 29·30 패키지 검사 |
 
diff --git a/package.json b/package.json
index 443d698..469db14 100644
--- a/package.json
+++ b/package.json
@@ -101,6 +101,7 @@
     "test": "vitest run",
     "test:package": "node e2e/run.mjs",
     "test:examples": "node e2e/run.mjs examples",
+    "test:specs": "vitest run --config test/real-specs/vitest.config.ts",
     "typecheck": "tsc -p .",
     "lint:package": "npm run build && publint && attw --pack .",
     "prepack": "npm run build"
diff --git a/vitest.config.ts b/vitest.config.ts
index e6e31e2..ae10b87 100644
--- a/vitest.config.ts
+++ b/vitest.config.ts
@@ -4,6 +4,7 @@ export default defineConfig({
   test: {
     // e2e/ and examples/ hold consumer projects that run against the packed package
     // (npm run test:package and npm run test:examples).
-    exclude: [...configDefaults.exclude, 'e2e/**', 'examples/**'],
+    // test/real-specs/ downloads public specs and runs on its own (npm run test:specs).
+    exclude: [...configDefaults.exclude, 'e2e/**', 'examples/**', 'test/real-specs/**'],
   },
 });
````

- [ ] **Step 2: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 28개 파일, 408개 테스트 통과(테스트 수 변화 없음). tsc 오류 없음.

Run: `npm run test:specs`
Expected: 26개 테스트 통과(처음 실행은 내려받기 때문에 몇 초 더 걸린다).

- [ ] **Step 3: 커밋**

```bash
git add -A
git commit -m "test: 공개 대형 OpenAPI 스펙 5개를 고정 버전으로 내려받아 검증하는 npm run test:specs 추가"
```

### Task 8: 커버리지: 신호·크래시로 끝나도 임시 디렉터리 정리

Ctrl+C(SIGINT)·SIGTERM·uncaught exception으로 실행이 끝나면 `openapi-matchers-*` 임시 디렉터리가 남는다(Jest·Vitest, 8가지 조합 모두 재현). 러너가 듣는 신호는 러너에 맡기고 `exit`에서 지우고, 아무도 듣지 않는 신호는 지운 뒤 같은 신호를 다시 보낸다(설계 결정 8). 지울 때는 이름을 먼저 바꾼 뒤 지워 종료 중인 워커의 쓰기와 겹치는 ENOTEMPTY를 피한다.

**Files:**
- Create: `e2e/jest/slow.test.js`, `e2e/vitest/slow.test.ts`, `src/coverage/cleanup.ts`, `test/coverage/cleanup.test.ts`, `test/fixtures/vitest-project/slow.check.ts`
- Modify: `e2e/run.mjs`, `src/coverage/report.ts`, `test/coverage/report.test.ts`, `test/vitest/coverage-e2e.test.ts`

- [ ] **Step 1: 테스트를 추가한다**

아래 패치를 `task-08-test.patch`로 저장하고 `git apply task-08-test.patch`로 적용한다.

````diff
diff --git a/e2e/jest/slow.test.js b/e2e/jest/slow.test.js
new file mode 100644
index 0000000..5de5a1c
--- /dev/null
+++ b/e2e/jest/slow.test.js
@@ -0,0 +1,7 @@
+const { writeFileSync } = require('node:fs');
+
+// Only runs when e2e/run.mjs interrupts the run: it says it started, then waits to be stopped.
+(process.env.OM_READY_FILE ? it : it.skip)('waits until the run is interrupted', async () => {
+  writeFileSync(process.env.OM_READY_FILE, '');
+  await new Promise((resolve) => setTimeout(resolve, 10_000));
+}, 20_000);
diff --git a/e2e/run.mjs b/e2e/run.mjs
index c1b91f0..bf8f35e 100644
--- a/e2e/run.mjs
+++ b/e2e/run.mjs
@@ -1,8 +1,8 @@
 // Packs the package and runs the consumer projects in e2e/ against it, the way users install it.
 // Versions can be changed for CI: JEST_VERSION, VITEST_VERSION, TS_VERSION.
 // With the argument `examples`, runs the projects in examples/ instead, with the versions they list.
-import { execFileSync, spawnSync } from 'node:child_process';
-import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
+import { execFileSync, spawn, spawnSync } from 'node:child_process';
+import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
 import { tmpdir } from 'node:os';
 import { join } from 'node:path';
 import { fileURLToPath } from 'node:url';
@@ -38,6 +38,30 @@ function failedOnUncovered(result) {
   return result.status !== null && result.status !== 0 && result.output.includes('(failOnUncovered)');
 }
 
+/**
+ * Starts a runner, sends it a signal once the slow test runs, and lists the coverage directories
+ * left in its TMPDIR. Runs the runner's bin directly: through `npm exec` the signal would go to npm.
+ */
+async function interrupt(cwd, bin, args, signal) {
+  const scratch = mkdtempSync(join(workspace, 'signal-'));
+  const ready = join(scratch, 'ready');
+  const temporary = join(scratch, 'tmp');
+  mkdirSync(temporary);
+  const env = { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary, OM_READY_FILE: ready };
+  const child = spawn(process.execPath, [join(cwd, 'node_modules', bin), ...args], { cwd, env });
+  let output = '';
+  child.stdout.on('data', (chunk) => (output += chunk));
+  child.stderr.on('data', (chunk) => (output += chunk));
+  const exited = new Promise((resolve) => child.on('exit', (code, signalName) => resolve(code ?? signalName)));
+
+  const deadline = Date.now() + 30_000;
+  while (!existsSync(ready) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
+  child.kill(signal);
+  const status = await exited;
+  const leftovers = readdirSync(temporary).filter((name) => name.startsWith('openapi-matchers-'));
+  return { ok: existsSync(ready) && status !== 0 && leftovers.length === 0, output: `exit: ${status}, left: ${leftovers.join(', ')}\n${output}` };
+}
+
 function check(name, ok, output) {
   console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
   if (!ok) {
@@ -46,7 +70,7 @@ function check(name, ok, output) {
   }
 }
 
-function packageChecks(tarball) {
+async function packageChecks(tarball) {
   for (const name of ['shared', 'vitest', 'jest']) cpSync(join(root, 'e2e', name), join(workspace, name), { recursive: true });
 
   const vitestDir = join(workspace, 'vitest');
@@ -58,6 +82,13 @@ function packageChecks(tarball) {
   check('vitest: failOnUncovered fails the run', failedOnUncovered(result), result.output);
   result = run(vitestDir, ['tsc', '-p', '.']);
   check('vitest: types (skipLibCheck false)', result.status === 0, result.output);
+  // Windows has no signals to send; child.kill there ends the process at once.
+  if (process.platform !== 'win32') {
+    for (const signal of ['SIGINT', 'SIGTERM']) {
+      result = await interrupt(vitestDir, 'vitest/vitest.mjs', ['run'], signal);
+      check(`vitest: ${signal} removes the coverage directory`, result.ok, result.output);
+    }
+  }
 
   const jestDir = join(workspace, 'jest');
   npm(jestDir, ['install', '--no-audit', '--no-fund', '-D', tarball, `jest@${jest}`, `@jest/globals@${jest}`, `@types/jest@${jest}`, `typescript@${typescript}`, '@types/node@22']);
@@ -66,6 +97,12 @@ function packageChecks(tarball) {
   check('jest: matchers, jestOpenAPI and coverage', result.status === 0 && result.output.includes('2/10 documented responses tested'), result.output);
   result = run(jestDir, ['jest'], { FAIL_ON_UNCOVERED: '1' });
   check('jest: failOnUncovered fails the run', failedOnUncovered(result), result.output);
+  if (process.platform !== 'win32') {
+    for (const signal of ['SIGINT', 'SIGTERM']) {
+      result = await interrupt(jestDir, 'jest/bin/jest.js', [], signal);
+      check(`jest: ${signal} removes the coverage directory`, result.ok, result.output);
+    }
+  }
   result = run(jestDir, ['jest', '-c', 'jest.no-globals.config.js']);
   check('jest: injectGlobals false', result.status === 0, result.output);
   result = run(jestDir, ['tsc', '-p', '.']);
@@ -102,7 +139,7 @@ try {
   npm(root, ['pack', '--pack-destination', packDir]);
   const tarball = join(packDir, readdirSync(packDir).find((file) => file.endsWith('.tgz')));
 
-  if (suite === 'package') packageChecks(tarball);
+  if (suite === 'package') await packageChecks(tarball);
   else exampleChecks(tarball);
 } finally {
   rmSync(workspace, { recursive: true, force: true });
diff --git a/e2e/vitest/slow.test.ts b/e2e/vitest/slow.test.ts
new file mode 100644
index 0000000..00df641
--- /dev/null
+++ b/e2e/vitest/slow.test.ts
@@ -0,0 +1,9 @@
+import { writeFileSync } from 'node:fs';
+
+import { it } from 'vitest';
+
+// Only runs when e2e/run.mjs interrupts the run: it says it started, then waits to be stopped.
+it.runIf(process.env.OM_READY_FILE)('waits until the run is interrupted', async () => {
+  writeFileSync(process.env.OM_READY_FILE as string, '');
+  await new Promise((resolve) => setTimeout(resolve, 10_000));
+});
diff --git a/test/coverage/cleanup.test.ts b/test/coverage/cleanup.test.ts
new file mode 100644
index 0000000..2e1176a
--- /dev/null
+++ b/test/coverage/cleanup.test.ts
@@ -0,0 +1,88 @@
+import { EventEmitter } from 'node:events';
+import { existsSync, mkdtempSync } from 'node:fs';
+import { tmpdir } from 'node:os';
+import { join } from 'node:path';
+
+import { describe, expect, it, vi } from 'vitest';
+
+import { keepUntilExit, removeNow } from '../../src/coverage/cleanup.js';
+
+/** Stands in for `process`: the same listener methods, and a kill that only records the call. */
+class FakeProcess extends EventEmitter {
+  readonly pid = 4242;
+  readonly kill = vi.fn();
+}
+
+const scratch = () => mkdtempSync(join(tmpdir(), 'om-cleanup-test-'));
+
+describe('keepUntilExit', () => {
+  it('removes the directory when the process exits', () => {
+    const target = new FakeProcess();
+    const directory = scratch();
+
+    keepUntilExit(directory, target);
+    target.emit('exit', 0);
+
+    expect(existsSync(directory)).toBe(false);
+  });
+
+  it('on a signal nothing else handles, removes the directory and sends the signal again', () => {
+    const target = new FakeProcess();
+    const directory = scratch();
+
+    keepUntilExit(directory, target);
+    target.emit('SIGTERM', 'SIGTERM');
+
+    expect(existsSync(directory)).toBe(false);
+    // Its own listeners are gone, so the signal now ends the process as it would have without them.
+    expect(target.listenerCount('SIGTERM')).toBe(0);
+    expect(target.listenerCount('exit')).toBe(0);
+    expect(target.kill).toHaveBeenCalledWith(4242, 'SIGTERM');
+  });
+
+  it('leaves a signal to the runner that already handles it, and cleans up on exit', () => {
+    const target = new FakeProcess();
+    const directory = scratch();
+    target.once('SIGINT', () => {});
+
+    keepUntilExit(directory, target);
+    target.emit('SIGINT', 'SIGINT');
+
+    expect(existsSync(directory)).toBe(true);
+    expect(target.kill).not.toHaveBeenCalled();
+
+    target.emit('exit', 130);
+    expect(existsSync(directory)).toBe(false);
+  });
+
+  it('leaves a signal to a handler added later', () => {
+    const target = new FakeProcess();
+    const directory = scratch();
+
+    keepUntilExit(directory, target);
+    target.on('SIGINT', () => {});
+    target.emit('SIGINT', 'SIGINT');
+
+    expect(existsSync(directory)).toBe(true);
+    expect(target.kill).not.toHaveBeenCalled();
+  });
+});
+
+describe('removeNow', () => {
+  it('removes the directory and the listeners', () => {
+    const target = new FakeProcess();
+    const directory = scratch();
+
+    keepUntilExit(directory, target);
+    removeNow(directory);
+
+    expect(existsSync(directory)).toBe(false);
+    expect(target.eventNames()).toEqual([]);
+  });
+
+  it('removes a directory that was not kept', () => {
+    const directory = scratch();
+    removeNow(directory);
+    expect(existsSync(directory)).toBe(false);
+  });
+});
diff --git a/test/coverage/report.test.ts b/test/coverage/report.test.ts
index 5eefcad..2a59b1f 100644
--- a/test/coverage/report.test.ts
+++ b/test/coverage/report.test.ts
@@ -94,6 +94,17 @@ describe('startCoverage and finishCoverage', () => {
     expect(existsSync(directory)).toBe(false);
   });
 
+  it('stops watching the process for the directory once it reported', () => {
+    const listeners = () => ['exit', 'SIGINT', 'SIGTERM', 'SIGHUP'].map((event) => process.listenerCount(event));
+    const before = listeners();
+
+    const directory = startCoverage();
+    expect(listeners()).not.toEqual(before);
+
+    finishCoverage(directory, () => {});
+    expect(listeners()).toEqual(before);
+  });
+
   it('throws when failOnUncovered is set and a response was not tested', () => {
     const directory = startCoverage();
     const output = join(scratch(), 'coverage.json');
diff --git a/test/fixtures/vitest-project/slow.check.ts b/test/fixtures/vitest-project/slow.check.ts
new file mode 100644
index 0000000..d8949fd
--- /dev/null
+++ b/test/fixtures/vitest-project/slow.check.ts
@@ -0,0 +1,9 @@
+import { writeFileSync } from 'node:fs';
+
+import { it } from 'vitest';
+
+// Only runs when a test wants to interrupt the run: it says it started, then waits to be stopped.
+it.runIf(process.env.OM_READY_FILE)('waits until the run is interrupted', async () => {
+  writeFileSync(process.env.OM_READY_FILE as string, '');
+  await new Promise((resolve) => setTimeout(resolve, 10_000));
+});
diff --git a/test/vitest/coverage-e2e.test.ts b/test/vitest/coverage-e2e.test.ts
index 94f7630..f9a5704 100644
--- a/test/vitest/coverage-e2e.test.ts
+++ b/test/vitest/coverage-e2e.test.ts
@@ -1,5 +1,5 @@
-import { spawnSync } from 'node:child_process';
-import { mkdtempSync, readFileSync } from 'node:fs';
+import { spawn, spawnSync } from 'node:child_process';
+import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
 import { tmpdir } from 'node:os';
 import { join } from 'node:path';
 import { fileURLToPath } from 'node:url';
@@ -22,6 +22,31 @@ function runProject(pool: 'forks' | 'threads', env: Record<string, string> = {})
   return { status: run.status, stdout: run.stdout + run.stderr, output };
 }
 
+/** Starts the fixture project, sends a signal once a test is running, and resolves when Vitest exits. */
+async function interruptProject(signal: NodeJS.Signals) {
+  const scratch = mkdtempSync(join(tmpdir(), 'om-e2e-signal-'));
+  const ready = join(scratch, 'ready');
+  const output = join(scratch, 'coverage.json');
+  // Vitest's own temporary files go elsewhere; the coverage directory is made in TMPDIR.
+  const temporary = join(scratch, 'tmp');
+  mkdirSync(temporary);
+  const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST')));
+  const child = spawn(process.execPath, [vitest, 'run'], {
+    cwd: project,
+    env: { ...cleanEnv, TMPDIR: temporary, OM_READY_FILE: ready, OM_OUTPUT: output },
+  });
+  let stdout = '';
+  child.stdout.on('data', (chunk) => (stdout += chunk));
+  child.stderr.on('data', (chunk) => (stdout += chunk));
+
+  const exited = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)));
+  while (!existsSync(ready)) await new Promise((resolve) => setTimeout(resolve, 20));
+  child.kill(signal);
+  const status = await exited;
+
+  return { status, stdout, output, leftovers: readdirSync(temporary).filter((name) => name.startsWith('openapi-matchers-')) };
+}
+
 describe('coverage with a real Vitest run', () => {
   it.each(['forks', 'threads'] as const)('merges what the test files in %s checked', (pool) => {
     const run = runProject(pool);
@@ -41,4 +66,12 @@ describe('coverage with a real Vitest run', () => {
     expect(run.status).not.toBe(0);
     expect(run.stdout).toContain('8 documented responses were not tested (failOnUncovered)');
   });
+
+  it.each(['SIGINT', 'SIGTERM'] as const)('removes the coverage directory when the run gets %s', async (signal) => {
+    const run = await interruptProject(signal);
+
+    expect(run.status, run.stdout).not.toBe(0);
+    expect(run.leftovers).toEqual([]);
+    expect(existsSync(run.output)).toBe(false);
+  });
 });
````

- [ ] **Step 2: 실패를 확인한다**

Run: `./node_modules/.bin/vitest run test/coverage/cleanup.test.ts test/coverage/report.test.ts test/vitest/coverage-e2e.test.ts`
Expected: 17개 중 3개 실패. 새로 추가한 테스트만 실패한다. `cleanup.test.ts`는 구현 파일이 아직 없어 파일 단위로 실패한다.

- [ ] **Step 3: 구현한다**

아래 패치를 `task-08.patch`로 저장하고 `git apply task-08.patch`로 적용한다.

````diff
diff --git a/src/coverage/cleanup.ts b/src/coverage/cleanup.ts
new file mode 100644
index 0000000..ab86631
--- /dev/null
+++ b/src/coverage/cleanup.ts
@@ -0,0 +1,73 @@
+import { renameSync, rmSync } from 'node:fs';
+
+/** The parts of `process` that the cleanup uses, so tests can pass a stand-in. */
+export interface ProcessLike extends Pick<NodeJS.EventEmitter, 'on' | 'off' | 'listenerCount'> {
+  readonly pid: number;
+  kill(pid: number, signal: NodeJS.Signals): unknown;
+}
+
+const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;
+
+// The Jest global setup and teardown can load this module twice, so the listeners are kept on globalThis.
+const registryKey = Symbol.for('openapi-matchers.coverage-cleanup');
+const globals = globalThis as { [registryKey]?: Map<string, () => void> };
+const registry = (globals[registryKey] ??= new Map());
+
+/**
+ * Removes the directory when the process ends before the report removes it, for example after
+ * Ctrl+C or a crash. A signal that the runner handles is left to the runner: it ends the process
+ * with `process.exit`, and the exit listener removes the directory. A signal that nothing handles
+ * would end the process without an exit event, so this removes the directory and sends the signal
+ * again, which then ends the process the way it would have.
+ */
+export function keepUntilExit(directory: string, target: ProcessLike = process): void {
+  const remove = () => {
+    // The process is ending: a failure here has nowhere to go, and must not change how it ends.
+    try {
+      removeDirectory(directory);
+    } catch {}
+  };
+  // Only signals that nothing listened to yet: a runner's own once() listener is gone by the
+  // time ours would run, so ours could not tell that the runner is already handling it.
+  const signals = SIGNALS.filter((signal) => target.listenerCount(signal) === 0);
+
+  const stop = () => {
+    target.off('exit', remove);
+    for (const signal of signals) target.off(signal, onSignal);
+    registry.delete(directory);
+  };
+  const onSignal = (signal: NodeJS.Signals) => {
+    // A handler added later decides what the signal does; the exit listener still cleans up.
+    if (target.listenerCount(signal) > 1) return;
+    stop();
+    remove();
+    target.kill(target.pid, signal);
+  };
+
+  target.on('exit', remove);
+  for (const signal of signals) target.on(signal, onSignal);
+  registry.set(directory, stop);
+}
+
+/** Removes the directory now and stops watching the process for it. */
+export function removeNow(directory: string): void {
+  registry.get(directory)?.();
+  removeDirectory(directory);
+}
+
+/**
+ * When the process is stopped, workers can still be writing their files, and a file written
+ * between listing the directory and removing it fails the removal with ENOTEMPTY. Workers write
+ * by path, so after a rename nothing new can land in the directory. Where the rename fails,
+ * for example on Windows while a file is open, the directory is removed in place.
+ */
+function removeDirectory(directory: string): void {
+  const removing = `${directory}.removing`;
+  try {
+    renameSync(directory, removing);
+  } catch {
+    rmSync(directory, { recursive: true, force: true });
+    return;
+  }
+  rmSync(removing, { recursive: true, force: true });
+}
diff --git a/src/coverage/report.ts b/src/coverage/report.ts
index 408f136..7f020c6 100644
--- a/src/coverage/report.ts
+++ b/src/coverage/report.ts
@@ -1,7 +1,8 @@
-import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
+import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
 import { tmpdir } from 'node:os';
 import { join, resolve } from 'node:path';
 
+import { keepUntilExit, removeNow } from './cleanup.js';
 import { coverageKey, type CoverageItem } from './list-operations.js';
 import { COVERAGE_DIR_ENV, type CoverageFile } from './recorder.js';
 
@@ -12,9 +13,13 @@ export interface CoverageReport {
   uncovered: CoverageItem[];
 }
 
-/** Creates the directory workers write to and passes it to them in an environment variable. */
+/**
+ * Creates the directory workers write to and passes it to them in an environment variable.
+ * The directory is removed when the process ends without a report, for example on Ctrl+C.
+ */
 export function startCoverage(): string {
   const directory = mkdtempSync(join(tmpdir(), 'openapi-matchers-'));
+  keepUntilExit(directory);
   process.env[COVERAGE_DIR_ENV] = directory;
   return directory;
 }
@@ -26,7 +31,7 @@ export function startCoverage(): string {
 export function finishCoverage(directory: string, log: (message: string) => void = console.log): void {
   const files = readCoverageFiles(directory, log);
 
-  rmSync(directory, { recursive: true, force: true });
+  removeNow(directory);
   if (process.env[COVERAGE_DIR_ENV] === directory) delete process.env[COVERAGE_DIR_ENV];
   if (files.length === 0) return;
 
````

- [ ] **Step 4: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 29개 파일, 417개 테스트 통과(이전보다 9개 늘어남). tsc 오류 없음.

Run: `npm run lint:package && npm run test:package`
Expected: 오류 없음, 패키지 검사 모두 `ok`.

- [ ] **Step 5: 커밋**

```bash
git add -A
git commit -m "fix: 실행이 Ctrl+C·SIGTERM·크래시로 끝나도 커버리지 임시 디렉터리를 지운다"
```

### Task 9: 커버리지: 취소된 Vitest 실행은 보고하지 않기

`--bail`이나 Ctrl+C로 취소된 Vitest 실행이 일부 결과로 "0/10 tested" 보고서와 failOnUncovered 오류를 낸다. `project.vitest.onCancel`로 취소를 알아채고 보고서 대신 이유를 출력한다. 예전 보고서 파일은 그대로 둔다.

**Files:**
- Create: `test/fixtures/vitest-project/fail.check.ts`
- Modify: `src/coverage/report.ts`, `src/vitest/global.ts`, `test/coverage/report.test.ts`, `test/vitest/coverage-e2e.test.ts`

- [ ] **Step 1: 테스트를 추가한다**

아래 패치를 `task-09-test.patch`로 저장하고 `git apply task-09-test.patch`로 적용한다.

````diff
diff --git a/test/coverage/report.test.ts b/test/coverage/report.test.ts
index 2a59b1f..01aaef0 100644
--- a/test/coverage/report.test.ts
+++ b/test/coverage/report.test.ts
@@ -5,7 +5,7 @@ import { join } from 'node:path';
 import { afterEach, describe, expect, it } from 'vitest';
 
 import { COVERAGE_DIR_ENV, CoverageRecorder } from '../../src/coverage/recorder.js';
-import { buildReports, finishCoverage, formatReport, startCoverage } from '../../src/coverage/report.js';
+import { buildReports, discardCoverage, finishCoverage, formatReport, startCoverage } from '../../src/coverage/report.js';
 
 const getPets = { path: '/pets', method: 'GET', status: '200' };
 const postPets = { path: '/pets', method: 'POST', status: '201' };
@@ -155,6 +155,20 @@ describe('startCoverage and finishCoverage', () => {
     expect(process.env[COVERAGE_DIR_ENV]).toBe(other);
   });
 
+  it('discards a run that stopped early: no report, no JSON file, no directory', () => {
+    const directory = startCoverage();
+    const output = join(scratch(), 'coverage.json');
+    const logs: string[] = [];
+
+    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, failOnUncovered: true, operations }).record(getPets);
+    discardCoverage(directory, 'the run was cancelled', (message) => logs.push(message));
+
+    expect(logs).toEqual(['OpenAPI coverage: no report, the run was cancelled']);
+    expect(existsSync(output)).toBe(false);
+    expect(existsSync(directory)).toBe(false);
+    expect(process.env[COVERAGE_DIR_ENV]).toBeUndefined();
+  });
+
   it('does nothing when no worker turned coverage on', () => {
     const directory = startCoverage();
     const logs: string[] = [];
diff --git a/test/fixtures/vitest-project/fail.check.ts b/test/fixtures/vitest-project/fail.check.ts
new file mode 100644
index 0000000..7e2f1da
--- /dev/null
+++ b/test/fixtures/vitest-project/fail.check.ts
@@ -0,0 +1,6 @@
+import { expect, it } from 'vitest';
+
+// Only runs when a test wants a failing run, for example to stop it early with --bail.
+it.runIf(process.env.OM_FAIL_CHECK)('fails', () => {
+  expect(1).toBe(2);
+});
diff --git a/test/vitest/coverage-e2e.test.ts b/test/vitest/coverage-e2e.test.ts
index f9a5704..bba86f1 100644
--- a/test/vitest/coverage-e2e.test.ts
+++ b/test/vitest/coverage-e2e.test.ts
@@ -10,10 +10,10 @@ const project = fileURLToPath(new URL('../fixtures/vitest-project', import.meta.
 const vitest = fileURLToPath(new URL('../../node_modules/vitest/vitest.mjs', import.meta.url));
 
 /** Runs the fixture project with a real Vitest, outside this test run. */
-function runProject(pool: 'forks' | 'threads', env: Record<string, string> = {}) {
+function runProject(pool: 'forks' | 'threads', env: Record<string, string> = {}, args: string[] = []) {
   const output = join(mkdtempSync(join(tmpdir(), 'om-e2e-')), 'coverage.json');
   const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST')));
-  const run = spawnSync(process.execPath, [vitest, 'run', `--pool=${pool}`], {
+  const run = spawnSync(process.execPath, [vitest, 'run', `--pool=${pool}`, ...args], {
     cwd: project,
     env: { ...cleanEnv, ...env, OM_OUTPUT: output },
     encoding: 'utf8',
@@ -67,6 +67,17 @@ describe('coverage with a real Vitest run', () => {
     expect(run.stdout).toContain('8 documented responses were not tested (failOnUncovered)');
   });
 
+  it('writes no report when the run stops early', () => {
+    // --bail cancels the run after the first failure, the same way Ctrl+C in the terminal does.
+    const run = runProject('forks', { OM_FAIL_CHECK: '1', OM_FAIL_ON_UNCOVERED: '1' }, ['--bail=1', '--maxWorkers=1']);
+
+    expect(run.status).not.toBe(0);
+    expect(run.stdout).toContain('OpenAPI coverage: no report, the run was cancelled before all tests ran (test-failure)');
+    expect(run.stdout).not.toContain('documented responses tested');
+    expect(run.stdout).not.toContain('(failOnUncovered)');
+    expect(existsSync(run.output)).toBe(false);
+  });
+
   it.each(['SIGINT', 'SIGTERM'] as const)('removes the coverage directory when the run gets %s', async (signal) => {
     const run = await interruptProject(signal);
 
````

- [ ] **Step 2: 실패를 확인한다**

Run: `./node_modules/.bin/vitest run test/coverage/report.test.ts test/vitest/coverage-e2e.test.ts`
Expected: 19개 중 2개 실패. 새로 추가한 테스트만 실패한다.

- [ ] **Step 3: 구현한다**

아래 패치를 `task-09.patch`로 저장하고 `git apply task-09.patch`로 적용한다.

````diff
diff --git a/src/coverage/report.ts b/src/coverage/report.ts
index 7f020c6..94a97ad 100644
--- a/src/coverage/report.ts
+++ b/src/coverage/report.ts
@@ -49,6 +49,16 @@ export function finishCoverage(directory: string, log: (message: string) => void
   }
 }
 
+/**
+ * Removes the directory without a report, for a run that stopped before all tests ran: a report
+ * of the tests that happened to finish would look like a complete one.
+ */
+export function discardCoverage(directory: string, reason: string, log: (message: string) => void = console.log): void {
+  removeNow(directory);
+  if (process.env[COVERAGE_DIR_ENV] === directory) delete process.env[COVERAGE_DIR_ENV];
+  log(`OpenAPI coverage: no report, ${reason}`);
+}
+
 /** Reads the worker files. One that cannot be parsed is reported and skipped. */
 function readCoverageFiles(directory: string, log: (message: string) => void): CoverageFile[] {
   const files: CoverageFile[] = [];
diff --git a/src/vitest/global.ts b/src/vitest/global.ts
index c79b8c6..1d59658 100644
--- a/src/vitest/global.ts
+++ b/src/vitest/global.ts
@@ -1,7 +1,18 @@
-import { finishCoverage, startCoverage } from '../coverage/report.js';
+import type { TestProject } from 'vitest/node';
+
+import { discardCoverage, finishCoverage, startCoverage } from '../coverage/report.js';
 
 /** Vitest globalSetup: collects what every worker tested and reports coverage at the end. */
-export default function setup(): () => void {
+export default function setup(project: TestProject): () => void {
   const directory = startCoverage();
-  return () => finishCoverage(directory);
+  // Ctrl+C in the terminal and --bail cancel the run; the tests that did not run were not checked.
+  let cancelled: string | undefined;
+  project.vitest.onCancel((reason) => {
+    cancelled = reason;
+  });
+
+  return () => {
+    if (cancelled) discardCoverage(directory, `the run was cancelled before all tests ran (${cancelled})`);
+    else finishCoverage(directory);
+  };
 }
````

- [ ] **Step 4: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 29개 파일, 419개 테스트 통과(이전보다 2개 늘어남). tsc 오류 없음.

Run: `npm run lint:package && npm run test:package`
Expected: 오류 없음, 패키지 검사 모두 `ok`.

- [ ] **Step 5: 커밋**

```bash
git add -A
git commit -m "fix: Vitest 실행이 Ctrl+C나 --bail로 중간에 취소되면 커버리지 보고서를 쓰지 않고 그 이유를 알린다"
```

### Task 10: 커버리지: Jest watch에서 failOnUncovered가 watch를 멈추지 않게

Jest `--watch`/`--watchAll`은 실행마다 globalTeardown을 돈다. failOnUncovered 예외가 나면 watch가 멈춰 더 이상 재실행하지 않는다. watch 모드(`globalConfig.watch/watchAll`)에서는 던지지 않고 미검증 개수만 출력한다.

**Files:**
- Modify: `e2e/run.mjs`, `src/coverage/report.ts`, `src/jest/global-teardown.ts`, `test/jest/global.test.ts`

- [ ] **Step 1: 테스트를 추가한다**

아래 패치를 `task-10-test.patch`로 저장하고 `git apply task-10-test.patch`로 적용한다.

````diff
diff --git a/e2e/run.mjs b/e2e/run.mjs
index bf8f35e..2677aa4 100644
--- a/e2e/run.mjs
+++ b/e2e/run.mjs
@@ -62,6 +62,42 @@ async function interrupt(cwd, bin, args, signal) {
   return { ok: existsSync(ready) && status !== 0 && leftovers.length === 0, output: `exit: ${status}, left: ${leftovers.join(', ')}\n${output}` };
 }
 
+/**
+ * Starts a runner in watch mode, waits for each step's output, then stops it. A step is a key
+ * to press (`stdin`) or a function to call, and the text to wait for. The watch prompt reads
+ * keys from stdin even when it is not a terminal.
+ */
+async function watch(cwd, bin, args, steps, env = {}) {
+  const scratch = mkdtempSync(join(workspace, 'watch-'));
+  const temporary = join(scratch, 'tmp');
+  mkdirSync(temporary);
+  const child = spawn(process.execPath, [join(cwd, 'node_modules', bin), ...args], {
+    cwd,
+    env: { ...process.env, TMPDIR: temporary, TEMP: temporary, TMP: temporary, CI: '', ...env },
+  });
+  let output = '';
+  child.stdout.on('data', (chunk) => (output += chunk));
+  child.stderr.on('data', (chunk) => (output += chunk));
+  const exited = new Promise((resolve) => child.on('exit', resolve));
+
+  let ok = true;
+  for (const { stdin, action, until, count = 1 } of steps) {
+    if (stdin) child.stdin.write(stdin);
+    action?.();
+    const deadline = Date.now() + 20_000;
+    while (output.split(until).length - 1 < count && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
+    if (output.split(until).length - 1 < count) {
+      ok = false;
+      output += `\n[e2e] timed out waiting for ${count} x "${until}"`;
+      break;
+    }
+  }
+  child.kill('SIGTERM');
+  await exited;
+  const leftovers = readdirSync(temporary).filter((name) => name.startsWith('openapi-matchers-'));
+  return { ok: ok && leftovers.length === 0, output: `left: ${leftovers.join(', ')}\n${output}` };
+}
+
 function check(name, ok, output) {
   console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
   if (!ok) {
@@ -103,6 +139,12 @@ async function packageChecks(tarball) {
       check(`jest: ${signal} removes the coverage directory`, result.ok, result.output);
     }
   }
+  // Jest runs the global setup and teardown for every run in watch mode, so each run reports.
+  result = await watch(jestDir, 'jest/bin/jest.js', ['--watchAll'], [
+    { until: '2/10 documented responses tested' },
+    { stdin: 'a', until: '2/10 documented responses tested', count: 2 },
+  ], { FAIL_ON_UNCOVERED: '1' });
+  check('jest --watchAll: reports every run, failOnUncovered does not stop watching', result.ok && result.output.includes('failOnUncovered applies to single runs'), result.output);
   result = run(jestDir, ['jest', '-c', 'jest.no-globals.config.js']);
   check('jest: injectGlobals false', result.status === 0, result.output);
   result = run(jestDir, ['tsc', '-p', '.']);
diff --git a/test/jest/global.test.ts b/test/jest/global.test.ts
index 628805f..e113c0b 100644
--- a/test/jest/global.test.ts
+++ b/test/jest/global.test.ts
@@ -27,6 +27,23 @@ describe('Jest global setup and teardown', () => {
     expect(existsSync(directory)).toBe(false);
   });
 
+  it('in watch mode, reports without failing the run when failOnUncovered is set', () => {
+    const logs: string[] = [];
+    vi.spyOn(console, 'log').mockImplementation((message: string) => logs.push(message));
+
+    for (const watchConfig of [{ watch: true }, { watchAll: true }]) {
+      logs.length = 0;
+      globalSetup();
+      const directory = process.env[COVERAGE_DIR_ENV] as string;
+      const operations = [{ path: '/pets', method: 'GET', status: '200' }];
+      new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output: join(mkdtempSync(join(tmpdir(), 'om-jest-global-')), 'c.json'), failOnUncovered: true, operations });
+
+      expect(() => globalTeardown(watchConfig)).not.toThrow();
+      expect(logs.at(-1)).toBe('OpenAPI coverage: 1 documented responses were not tested (failOnUncovered applies to single runs, not to watch mode)');
+      expect(existsSync(directory)).toBe(false);
+    }
+  });
+
   it('teardown does nothing without the setup', () => {
     expect(() => globalTeardown()).not.toThrow();
   });
````

- [ ] **Step 2: 실패를 확인한다**

Run: `./node_modules/.bin/vitest run test/jest/global.test.ts`
Expected: 3개 중 1개 실패. 새로 추가한 테스트만 실패한다.

- [ ] **Step 3: 구현한다**

아래 패치를 `task-10.patch`로 저장하고 `git apply task-10.patch`로 적용한다.

````diff
diff --git a/src/coverage/report.ts b/src/coverage/report.ts
index 94a97ad..0de4dcd 100644
--- a/src/coverage/report.ts
+++ b/src/coverage/report.ts
@@ -24,11 +24,19 @@ export function startCoverage(): string {
   return directory;
 }
 
+export interface FinishOptions {
+  /**
+   * The runner keeps watching after this run. failOnUncovered then only prints the count:
+   * throwing would stop Jest's watch mode, and a rerun of a few files would always fail.
+   */
+  watch?: boolean;
+}
+
 /**
  * Merges what the workers wrote, prints a summary, writes the JSON reports and removes the
  * directory. Throws when failOnUncovered is set and a documented response was not tested.
  */
-export function finishCoverage(directory: string, log: (message: string) => void = console.log): void {
+export function finishCoverage(directory: string, log: (message: string) => void = console.log, options: FinishOptions = {}): void {
   const files = readCoverageFiles(directory, log);
 
   removeNow(directory);
@@ -45,6 +53,10 @@ export function finishCoverage(directory: string, log: (message: string) => void
 
   const missing = [...reports.values()].reduce((sum, report) => sum + report.uncovered.length, 0);
   if (missing > 0 && files.some((file) => file.failOnUncovered)) {
+    if (options.watch) {
+      log(`OpenAPI coverage: ${missing} documented responses were not tested (failOnUncovered applies to single runs, not to watch mode)`);
+      return;
+    }
     throw new Error(`OpenAPI coverage: ${missing} documented responses were not tested (failOnUncovered)`);
   }
 }
diff --git a/src/jest/global-teardown.ts b/src/jest/global-teardown.ts
index 1373ba9..413f008 100644
--- a/src/jest/global-teardown.ts
+++ b/src/jest/global-teardown.ts
@@ -1,8 +1,17 @@
 import { finishCoverage } from '../coverage/report.js';
 import { COVERAGE_DIR_ENV } from '../coverage/recorder.js';
 
-/** Jest globalTeardown: merges what the workers recorded and reports coverage. */
-export default function globalTeardown(): void {
+/** The part of Jest's global config that the teardown reads. */
+interface GlobalConfig {
+  watch?: boolean;
+  watchAll?: boolean;
+}
+
+/**
+ * Jest globalTeardown: merges what the workers recorded and reports coverage. In watch mode Jest
+ * runs the global setup and teardown for every run, so each run reports the tests it ran.
+ */
+export default function globalTeardown(globalConfig: GlobalConfig = {}): void {
   const directory = process.env[COVERAGE_DIR_ENV];
-  if (directory) finishCoverage(directory);
+  if (directory) finishCoverage(directory, console.log, { watch: Boolean(globalConfig.watch || globalConfig.watchAll) });
 }
````

- [ ] **Step 4: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 29개 파일, 420개 테스트 통과(이전보다 1개 늘어남). tsc 오류 없음.

Run: `npm run lint:package && npm run test:package`
Expected: 오류 없음, 패키지 검사 모두 `ok`.

- [ ] **Step 5: 커밋**

```bash
git add -A
git commit -m "fix: Jest watch 모드에서는 failOnUncovered가 예외를 던져 watch를 멈추지 않고 미검증 개수만 알린다"
```

### Task 11: 커버리지: Vitest watch 보고용 reporter

Vitest globalSetup은 watch 재실행이 끝나는 시점을 알 수 없다. 새 진입점 `openapi-matchers/vitest/reporter`를 추가해 실행마다 그 실행의 커버리지를 보고하고 JSON을 덮어쓴다. 일부 파일만 재실행하면 "in this run (N test files)"를 붙인다. reporter가 없으면 watch 모드에서 안내를 한 번 출력한다(설계 결정 7).

**Files:**
- Create: `src/vitest/reporter.ts`, `src/vitest/watch.ts`, `test/fixtures/vitest-project/watch-driver.mjs`, `test/vitest/coverage-watch.test.ts`
- Modify: `e2e/run.mjs`, `e2e/vitest/vitest.config.ts`, `package.json`, `src/coverage/report.ts`, `src/vitest/global.ts`, `test/coverage/report.test.ts`, `test/fixtures/vitest-project/vitest.config.ts`, `tsdown.config.ts`

- [ ] **Step 1: 테스트를 추가한다**

아래 패치를 `task-11-test.patch`로 저장하고 `git apply task-11-test.patch`로 적용한다.

````diff
diff --git a/e2e/run.mjs b/e2e/run.mjs
index 2677aa4..6a9d2ac 100644
--- a/e2e/run.mjs
+++ b/e2e/run.mjs
@@ -2,7 +2,7 @@
 // Versions can be changed for CI: JEST_VERSION, VITEST_VERSION, TS_VERSION.
 // With the argument `examples`, runs the projects in examples/ instead, with the versions they list.
 import { execFileSync, spawn, spawnSync } from 'node:child_process';
-import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
+import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
 import { tmpdir } from 'node:os';
 import { join } from 'node:path';
 import { fileURLToPath } from 'node:url';
@@ -118,6 +118,12 @@ async function packageChecks(tarball) {
   check('vitest: failOnUncovered fails the run', failedOnUncovered(result), result.output);
   result = run(vitestDir, ['tsc', '-p', '.']);
   check('vitest: types (skipLibCheck false)', result.status === 0, result.output);
+  // A file change reruns that file; the reporter reports each run on its own.
+  result = await watch(vitestDir, 'vitest/vitest.mjs', ['watch'], [
+    { until: 'documented responses tested in this run (3 test files)' },
+    { action: () => appendFileSync(join(vitestDir, 'pets.test.ts'), '\n'), until: 'documented responses tested in this run (1 test file)' },
+  ], { FAIL_ON_UNCOVERED: '1' });
+  check('vitest watch: reports every run, failOnUncovered does not stop watching', result.ok && result.output.includes('failOnUncovered applies to single runs'), result.output);
   // Windows has no signals to send; child.kill there ends the process at once.
   if (process.platform !== 'win32') {
     for (const signal of ['SIGINT', 'SIGTERM']) {
diff --git a/e2e/vitest/vitest.config.ts b/e2e/vitest/vitest.config.ts
index 073ab70..7df8285 100644
--- a/e2e/vitest/vitest.config.ts
+++ b/e2e/vitest/vitest.config.ts
@@ -4,5 +4,6 @@ export default defineConfig({
   test: {
     setupFiles: ['./openapi.setup.ts'],
     globalSetup: ['openapi-matchers/vitest/global'],
+    reporters: ['default', 'openapi-matchers/vitest/reporter'],
   },
 });
diff --git a/test/coverage/report.test.ts b/test/coverage/report.test.ts
index 01aaef0..6291eb1 100644
--- a/test/coverage/report.test.ts
+++ b/test/coverage/report.test.ts
@@ -5,7 +5,7 @@ import { join } from 'node:path';
 import { afterEach, describe, expect, it } from 'vitest';
 
 import { COVERAGE_DIR_ENV, CoverageRecorder } from '../../src/coverage/recorder.js';
-import { buildReports, discardCoverage, finishCoverage, formatReport, startCoverage } from '../../src/coverage/report.js';
+import { buildReports, discardCoverage, finishCoverage, finishWatchRun, formatReport, startCoverage } from '../../src/coverage/report.js';
 
 const getPets = { path: '/pets', method: 'GET', status: '200' };
 const postPets = { path: '/pets', method: 'POST', status: '201' };
@@ -179,3 +179,57 @@ describe('startCoverage and finishCoverage', () => {
     expect(existsSync(directory)).toBe(false);
   });
 });
+
+describe('finishWatchRun', () => {
+  it('reports the run, then deletes the worker files but keeps the directory for the next run', () => {
+    const directory = startCoverage();
+    const output = join(scratch(), 'coverage.json');
+    const logs: string[] = [];
+
+    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, operations }).record(getPets);
+    finishWatchRun(directory, (message) => logs.push(message), 'in this run (1 test file)');
+
+    expect(logs).toEqual([formatReport({ spec: 'api.yaml', total: 2, covered: [getPets], uncovered: [postPets] }, 'in this run (1 test file)')]);
+    expect(JSON.parse(readFileSync(output, 'utf8')).specs[0].covered).toEqual([getPets]);
+    expect(readdirSync(directory)).toEqual([]);
+    expect(process.env[COVERAGE_DIR_ENV]).toBe(directory);
+
+    // The next run reports only what its own workers wrote.
+    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, operations });
+    finishWatchRun(directory, (message) => logs.push(message));
+    expect(logs.at(-1)).toContain('0/2 documented responses tested');
+    finishCoverage(directory, () => {});
+  });
+
+  it('prints the failOnUncovered count instead of throwing', () => {
+    const directory = startCoverage();
+    const logs: string[] = [];
+
+    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output: join(scratch(), 'c.json'), failOnUncovered: true, operations });
+
+    expect(() => finishWatchRun(directory, (message) => logs.push(message))).not.toThrow();
+    expect(logs.at(-1)).toBe('OpenAPI coverage: 2 documented responses were not tested (failOnUncovered applies to single runs, not to watch mode)');
+    finishCoverage(directory, () => {});
+  });
+
+  it('discardCoverage with keepDirectory drops the run and keeps the directory', () => {
+    const directory = startCoverage();
+    const output = join(scratch(), 'coverage.json');
+
+    new CoverageRecorder(directory, { spec: 'api.yaml', specId: 'file:///api.yaml', output, operations });
+    discardCoverage(directory, 'the run was cancelled', () => {}, { keepDirectory: true });
+
+    expect(readdirSync(directory)).toEqual([]);
+    expect(existsSync(output)).toBe(false);
+    expect(process.env[COVERAGE_DIR_ENV]).toBe(directory);
+    finishCoverage(directory, () => {});
+  });
+});
+
+describe('formatReport with a scope', () => {
+  it('adds the scope to the summary line', () => {
+    expect(formatReport({ spec: 'api.yaml', total: 1, covered: [getPets], uncovered: [] }, 'in this run (2 test files)')).toBe(
+      'OpenAPI coverage (api.yaml): 1/1 documented responses tested in this run (2 test files)',
+    );
+  });
+});
diff --git a/test/fixtures/vitest-project/vitest.config.ts b/test/fixtures/vitest-project/vitest.config.ts
index 7e73342..a6e4af6 100644
--- a/test/fixtures/vitest-project/vitest.config.ts
+++ b/test/fixtures/vitest-project/vitest.config.ts
@@ -1,10 +1,11 @@
 import { defineConfig } from 'vitest/config';
 
-// A project that the e2e test runs with a real Vitest, to check coverage across workers.
+// A project that the e2e tests run with a real Vitest, to check coverage across workers and in watch mode.
 export default defineConfig({
   test: {
     include: ['*.check.ts'],
     setupFiles: ['./setup.ts'],
     globalSetup: ['../../../src/vitest/global.ts'],
+    reporters: process.env.OM_NO_REPORTER ? ['default'] : ['default', '../../../src/vitest/reporter.ts'],
   },
 });
diff --git a/test/fixtures/vitest-project/watch-driver.mjs b/test/fixtures/vitest-project/watch-driver.mjs
new file mode 100644
index 0000000..af5e84f
--- /dev/null
+++ b/test/fixtures/vitest-project/watch-driver.mjs
@@ -0,0 +1,38 @@
+// Runs the fixture project in Vitest's watch mode through the Node API, the way a file change or
+// a key press would: one run of every file, a rerun of one file, a rerun of every file, and a
+// rerun that is cancelled the way Ctrl+C cancels it. After each run it prints a marker line with
+// the JSON report as it is then, so a test can split the output.
+import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
+import { tmpdir } from 'node:os';
+import { join } from 'node:path';
+
+import { createVitest } from 'vitest/node';
+
+const output = process.env.OM_OUTPUT;
+const marker = (name) => {
+  const report = existsSync(output) ? readFileSync(output, 'utf8').replace(/\s+/g, '') : 'none';
+  console.log(`--- ${name} report=${report}`);
+};
+
+const vitest = await createVitest('test', { watch: true });
+await vitest.start();
+marker('first run');
+
+const all = await vitest.globTestSpecifications();
+await vitest.rerunTestSpecifications(all.filter((spec) => spec.moduleId.endsWith('pets.check.ts')));
+marker('rerun of pets.check.ts');
+
+await vitest.rerunTestSpecifications(all, true);
+marker('rerun of every file');
+
+// slow.check.ts only runs with OM_READY_FILE; workers started from now on see it.
+process.env.OM_READY_FILE = join(mkdtempSync(join(tmpdir(), 'om-watch-ready-')), 'ready');
+const cancelled = vitest.rerunTestSpecifications(all.filter((spec) => spec.moduleId.endsWith('slow.check.ts')));
+while (!existsSync(process.env.OM_READY_FILE)) await new Promise((resolve) => setTimeout(resolve, 20));
+await vitest.cancelCurrentRun('keyboard-input');
+await cancelled;
+marker('cancelled rerun');
+
+await vitest.close();
+marker('closed');
+process.exit(0);
diff --git a/test/vitest/coverage-watch.test.ts b/test/vitest/coverage-watch.test.ts
new file mode 100644
index 0000000..a35d1c5
--- /dev/null
+++ b/test/vitest/coverage-watch.test.ts
@@ -0,0 +1,82 @@
+import { spawnSync } from 'node:child_process';
+import { mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
+import { tmpdir } from 'node:os';
+import { join } from 'node:path';
+import { fileURLToPath } from 'node:url';
+
+import { describe, expect, it } from 'vitest';
+
+const project = fileURLToPath(new URL('../fixtures/vitest-project', import.meta.url));
+
+/**
+ * Runs watch-driver.mjs in the fixture project: a first run, a rerun of pets.check.ts, a rerun of
+ * every file, a cancelled rerun, then close. Returns the output of each step, split at the driver's markers.
+ */
+function runWatch(env: Record<string, string> = {}) {
+  const scratch = mkdtempSync(join(tmpdir(), 'om-watch-'));
+  const temporary = join(scratch, 'tmp');
+  mkdirSync(temporary);
+  const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITEST')));
+  const run = spawnSync(process.execPath, ['watch-driver.mjs'], {
+    cwd: project,
+    env: { ...cleanEnv, ...env, TMPDIR: temporary, OM_OUTPUT: join(scratch, 'coverage.json'), NO_COLOR: '1' },
+    encoding: 'utf8',
+  });
+  const stdout = run.stdout + run.stderr;
+  const steps = stdout.split(/^--- .*$/m);
+  const reports = [...stdout.matchAll(/^--- .* report=(.*)$/gm)].map(([, json]) => (json === 'none' ? undefined : JSON.parse(json as string)));
+  const leftovers = readdirSync(temporary).filter((name) => name.startsWith('openapi-matchers-'));
+
+  return { status: run.status, stdout, steps, reports, leftovers };
+}
+
+const getPets = { path: '/pets', method: 'GET', status: '200' };
+const getPet = { path: '/pets/{petId}', method: 'GET', status: '200' };
+
+describe('coverage in Vitest watch mode', () => {
+  it('reports each run on its own, and writes the JSON report for it', () => {
+    const run = runWatch();
+
+    expect(run.status, run.stdout).toBe(0);
+    expect(run.steps[0]).toContain('OpenAPI coverage (petstore-30.yaml): 2/10 documented responses tested in this run (4 test files)');
+    expect(run.reports[0].specs[0].covered).toEqual([getPets, getPet]);
+
+    // Only pets.check.ts ran again: the report is about that file, not what earlier runs checked.
+    expect(run.steps[1]).toContain('OpenAPI coverage (petstore-30.yaml): 1/10 documented responses tested in this run (1 test file)');
+    expect(run.reports[1].specs[0].covered).toEqual([getPets]);
+
+    expect(run.steps[2]).toContain('OpenAPI coverage (petstore-30.yaml): 2/10 documented responses tested in this run (4 test files)');
+    expect(run.reports[2].specs[0].covered).toEqual([getPets, getPet]);
+
+    // A cancelled run leaves the last report as it was.
+    expect(run.steps[3]).toContain('OpenAPI coverage: no report, the run was cancelled before all tests ran');
+    expect(run.steps[3]).not.toContain('documented responses tested');
+    expect(run.reports[3]).toEqual(run.reports[2]);
+
+    // Closing reports nothing more and removes the directory.
+    expect(run.steps[4]).not.toContain('OpenAPI coverage');
+    expect(run.reports[4]).toEqual(run.reports[2]);
+    expect(run.leftovers).toEqual([]);
+  });
+
+  it('keeps watching with failOnUncovered and prints the count instead', () => {
+    const run = runWatch({ OM_FAIL_ON_UNCOVERED: '1' });
+    const note = 'documented responses were not tested (failOnUncovered applies to single runs, not to watch mode)';
+
+    expect(run.status, run.stdout).toBe(0);
+    expect(run.steps[0]).toContain(`8 ${note}`);
+    expect(run.steps[1]).toContain(`9 ${note}`);
+    expect(run.steps[2]).toContain(`8 ${note}`);
+    expect(run.stdout).not.toContain('(failOnUncovered)\n');
+  });
+
+  it('without the reporter, says how to add it and reports nothing', () => {
+    const run = runWatch({ OM_NO_REPORTER: '1' });
+
+    expect(run.status, run.stdout).toBe(0);
+    expect(run.stdout.match(/add 'openapi-matchers\/vitest\/reporter'/g)).toHaveLength(1);
+    expect(run.stdout).not.toContain('documented responses tested');
+    expect(run.reports).toEqual([undefined, undefined, undefined, undefined, undefined]);
+    expect(run.leftovers).toEqual([]);
+  });
+});
````

- [ ] **Step 2: 실패를 확인한다**

Run: `./node_modules/.bin/vitest run test/coverage/report.test.ts test/vitest/coverage-watch.test.ts`
Expected: 20개 중 7개 실패. 새로 추가한 테스트만 실패한다.

- [ ] **Step 3: 구현한다**

아래 패치를 `task-11.patch`로 저장하고 `git apply task-11.patch`로 적용한다.

````diff
diff --git a/package.json b/package.json
index 469db14..0c773a9 100644
--- a/package.json
+++ b/package.json
@@ -15,6 +15,9 @@
       "vitest/global": [
         "./dist/vitest/global.d.cts"
       ],
+      "vitest/reporter": [
+        "./dist/vitest/reporter.d.cts"
+      ],
       "jest": [
         "./dist/jest/index.d.cts"
       ],
@@ -57,6 +60,16 @@
         "default": "./dist/vitest/global.cjs"
       }
     },
+    "./vitest/reporter": {
+      "import": {
+        "types": "./dist/vitest/reporter.d.mts",
+        "default": "./dist/vitest/reporter.mjs"
+      },
+      "require": {
+        "types": "./dist/vitest/reporter.d.cts",
+        "default": "./dist/vitest/reporter.cjs"
+      }
+    },
     "./jest": {
       "import": {
         "types": "./dist/jest/index.d.mts",
diff --git a/src/coverage/report.ts b/src/coverage/report.ts
index 0de4dcd..20ac44e 100644
--- a/src/coverage/report.ts
+++ b/src/coverage/report.ts
@@ -1,4 +1,4 @@
-import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
+import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
 import { tmpdir } from 'node:os';
 import { join, resolve } from 'node:path';
 
@@ -30,6 +30,8 @@ export interface FinishOptions {
    * throwing would stop Jest's watch mode, and a rerun of a few files would always fail.
    */
   watch?: boolean;
+  /** Added to each summary line, to say which tests the report is about. */
+  scope?: string;
 }
 
 /**
@@ -37,14 +39,51 @@ export interface FinishOptions {
  * directory. Throws when failOnUncovered is set and a documented response was not tested.
  */
 export function finishCoverage(directory: string, log: (message: string) => void = console.log, options: FinishOptions = {}): void {
-  const files = readCoverageFiles(directory, log);
+  const { files } = readCoverageFiles(directory, log);
 
   removeNow(directory);
   if (process.env[COVERAGE_DIR_ENV] === directory) delete process.env[COVERAGE_DIR_ENV];
+  writeReports(files, log, options);
+}
+
+/**
+ * Reports one run in watch mode, then deletes the worker files it read, so the next run starts
+ * empty: a rerun of some files then reports what those files checked, not what earlier runs did.
+ * The directory stays for the next run.
+ */
+export function finishWatchRun(directory: string, log: (message: string) => void, scope?: string): void {
+  const { names, files } = readCoverageFiles(directory, log);
+
+  for (const name of names) rmSync(join(directory, name), { force: true });
+  writeReports(files, log, { watch: true, ...(scope === undefined ? {} : { scope }) });
+}
+
+/**
+ * Drops what the workers wrote, without a report, for a run that stopped before all tests ran:
+ * a report of the tests that happened to finish would look like a complete one. Removes the
+ * directory too, unless `keepDirectory` is set for the next run in watch mode.
+ */
+export function discardCoverage(
+  directory: string,
+  reason: string,
+  log: (message: string) => void = console.log,
+  { keepDirectory = false } = {},
+): void {
+  if (keepDirectory) {
+    for (const name of coverageFileNames(directory)) rmSync(join(directory, name), { force: true });
+  } else {
+    removeNow(directory);
+    if (process.env[COVERAGE_DIR_ENV] === directory) delete process.env[COVERAGE_DIR_ENV];
+  }
+  log(`OpenAPI coverage: no report, ${reason}`);
+}
+
+/** Prints the summaries, writes the JSON reports and applies failOnUncovered. */
+function writeReports(files: readonly CoverageFile[], log: (message: string) => void, options: FinishOptions): void {
   if (files.length === 0) return;
 
   const reports = mergeBySpec(files);
-  for (const report of reports.values()) log(formatReport(report));
+  for (const report of reports.values()) log(formatReport(report, options.scope));
 
   for (const [output, specIds] of outputsOf(files)) {
     const specs = [...reports].filter(([specId]) => specIds.has(specId)).map(([, report]) => report);
@@ -61,21 +100,17 @@ export function finishCoverage(directory: string, log: (message: string) => void
   }
 }
 
-/**
- * Removes the directory without a report, for a run that stopped before all tests ran: a report
- * of the tests that happened to finish would look like a complete one.
- */
-export function discardCoverage(directory: string, reason: string, log: (message: string) => void = console.log): void {
-  removeNow(directory);
-  if (process.env[COVERAGE_DIR_ENV] === directory) delete process.env[COVERAGE_DIR_ENV];
-  log(`OpenAPI coverage: no report, ${reason}`);
+/** The finished worker files. Workers write `.json.tmp` first and rename it when done. */
+function coverageFileNames(directory: string): string[] {
+  return readdirSync(directory).filter((entry) => entry.endsWith('.json'));
 }
 
 /** Reads the worker files. One that cannot be parsed is reported and skipped. */
-function readCoverageFiles(directory: string, log: (message: string) => void): CoverageFile[] {
+function readCoverageFiles(directory: string, log: (message: string) => void): { names: string[]; files: CoverageFile[] } {
+  const names = coverageFileNames(directory);
   const files: CoverageFile[] = [];
 
-  for (const name of readdirSync(directory).filter((entry) => entry.endsWith('.json'))) {
+  for (const name of names) {
     try {
       files.push(JSON.parse(readFileSync(join(directory, name), 'utf8')) as CoverageFile);
     } catch (error) {
@@ -83,7 +118,7 @@ function readCoverageFiles(directory: string, log: (message: string) => void): C
     }
   }
 
-  return files;
+  return { names, files };
 }
 
 /** Groups worker files by spec and works out which documented responses no test checked. */
@@ -138,8 +173,8 @@ function outputsOf(files: readonly CoverageFile[]): Map<string, Set<string>> {
   return outputs;
 }
 
-export function formatReport(report: CoverageReport): string {
-  const summary = `OpenAPI coverage (${report.spec}): ${report.covered.length}/${report.total} documented responses tested`;
+export function formatReport(report: CoverageReport, scope?: string): string {
+  const summary = `OpenAPI coverage (${report.spec}): ${report.covered.length}/${report.total} documented responses tested${scope ? ` ${scope}` : ''}`;
   if (report.uncovered.length === 0) return summary;
 
   const lines = report.uncovered.map((item) => `  ${item.method} ${item.path} ${item.status}`);
diff --git a/src/vitest/global.ts b/src/vitest/global.ts
index 1d59658..fbbbdf7 100644
--- a/src/vitest/global.ts
+++ b/src/vitest/global.ts
@@ -1,10 +1,30 @@
 import type { TestProject } from 'vitest/node';
 
 import { discardCoverage, finishCoverage, startCoverage } from '../coverage/report.js';
+import { removeNow } from '../coverage/cleanup.js';
+import { COVERAGE_DIR_ENV } from '../coverage/recorder.js';
+import { hasWatchReporter } from './watch.js';
 
-/** Vitest globalSetup: collects what every worker tested and reports coverage at the end. */
+/**
+ * Vitest globalSetup: makes the directory where workers record what they tested. A single run
+ * reports at the end. In watch mode Vitest runs the teardown only on exit, so the reporter
+ * `openapi-matchers/vitest/reporter` reports each run, and the teardown only cleans up.
+ */
 export default function setup(project: TestProject): () => void {
   const directory = startCoverage();
+
+  if (project.vitest.config.watch) {
+    if (!hasWatchReporter()) {
+      console.log(
+        "OpenAPI coverage: watch mode reports after each run only with the reporter. add 'openapi-matchers/vitest/reporter' to test.reporters, next to 'default'.",
+      );
+    }
+    return () => {
+      removeNow(directory);
+      if (process.env[COVERAGE_DIR_ENV] === directory) delete process.env[COVERAGE_DIR_ENV];
+    };
+  }
+
   // Ctrl+C in the terminal and --bail cancel the run; the tests that did not run were not checked.
   let cancelled: string | undefined;
   project.vitest.onCancel((reason) => {
diff --git a/src/vitest/reporter.ts b/src/vitest/reporter.ts
new file mode 100644
index 0000000..deb2886
--- /dev/null
+++ b/src/vitest/reporter.ts
@@ -0,0 +1,36 @@
+import type { Reporter, TestModule, TestRunEndReason, Vitest } from 'vitest/node';
+
+import { COVERAGE_DIR_ENV } from '../coverage/recorder.js';
+import { discardCoverage, finishWatchRun } from '../coverage/report.js';
+import { markWatchReporter } from './watch.js';
+
+/**
+ * Vitest reporter that reports coverage after every run in watch mode. Vitest keeps the global
+ * setup for the whole watch session and runs its teardown only on exit, so the end of each run
+ * is only visible to a reporter. Single runs (`vitest run`) report in the global teardown, and
+ * this reporter does nothing there.
+ */
+export default class OpenApiCoverageReporter implements Reporter {
+  private vitest: Vitest | undefined;
+
+  onInit(vitest: Vitest): void {
+    this.vitest = vitest;
+    if (vitest.config.watch) markWatchReporter();
+  }
+
+  onTestRunEnd(testModules: ReadonlyArray<TestModule>, _errors: unknown, reason: TestRunEndReason): void {
+    const vitest = this.vitest;
+    // The global setup made the directory; without it coverage is off or the setup is missing.
+    const directory = process.env[COVERAGE_DIR_ENV];
+    if (!vitest?.config.watch || !directory) return;
+
+    const log = (message: string) => vitest.logger.log(message);
+    if (reason === 'interrupted') {
+      discardCoverage(directory, 'the run was cancelled before all tests ran', log, { keepDirectory: true });
+      return;
+    }
+
+    const count = testModules.length;
+    finishWatchRun(directory, log, `in this run (${count} test ${count === 1 ? 'file' : 'files'})`);
+  }
+}
diff --git a/src/vitest/watch.ts b/src/vitest/watch.ts
new file mode 100644
index 0000000..5431d34
--- /dev/null
+++ b/src/vitest/watch.ts
@@ -0,0 +1,13 @@
+/**
+ * The reporter sets this in watch mode, so the global setup knows that each run gets a report.
+ * Both run in Vitest's main process, but Vitest loads them as separate modules.
+ */
+const reporterKey = Symbol.for('openapi-matchers.vitest-watch-reporter');
+
+export function markWatchReporter(): void {
+  (globalThis as Record<symbol, unknown>)[reporterKey] = true;
+}
+
+export function hasWatchReporter(): boolean {
+  return (globalThis as Record<symbol, unknown>)[reporterKey] === true;
+}
diff --git a/tsdown.config.ts b/tsdown.config.ts
index ab4a9c1..94f6609 100644
--- a/tsdown.config.ts
+++ b/tsdown.config.ts
@@ -5,6 +5,7 @@ export default defineConfig({
     index: 'src/index.ts',
     'vitest/index': 'src/vitest/index.ts',
     'vitest/global': 'src/vitest/global.ts',
+    'vitest/reporter': 'src/vitest/reporter.ts',
     'jest/index': 'src/jest/index.ts',
     'jest/global-setup': 'src/jest/global-setup.ts',
     'jest/global-teardown': 'src/jest/global-teardown.ts',
````

- [ ] **Step 4: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 30개 파일, 427개 테스트 통과(이전보다 7개 늘어남). tsc 오류 없음.

Run: `npm run lint:package && npm run test:package`
Expected: 오류 없음, 패키지 검사 모두 `ok`.

- [ ] **Step 5: 커밋**

```bash
git add -A
git commit -m "feat: Vitest watch 모드에서 reporter를 추가하면 실행마다 그 실행의 커버리지를 보고하고, 취소된 실행은 보고하지 않는다"
```

### Task 12: 문서: watch 모드와 중단된 실행

README의 "watch mode is not supported yet"를 실제 동작 설명으로 바꾸고, Jest의 한계와 SIGKILL을 적는다. 설계 문서 §⑥과 진입점 목록을 고친다.

**Files:**
- Modify: `README.md`, `docs/specs/2026-12-06-openapi-matchers-design.md`

- [ ] **Step 1: 적용한다**

아래 패치를 `task-12.patch`로 저장하고 `git apply task-12.patch`로 적용한다.

````diff
diff --git a/README.md b/README.md
index 4ccb83f..eaeab78 100644
--- a/README.md
+++ b/README.md
@@ -232,7 +232,46 @@ Not tested:
 ```
 
 A response counts as tested once a check reaches its documented status code, whether the check
-passes or not. Coverage is meant for single runs such as `vitest run`; watch mode is not supported yet.
+passes or not.
+
+If a Vitest run is cancelled before all tests ran (Ctrl+C in the terminal, `--bail`), no report
+is written and `failOnUncovered` does not apply; a line says why. A report from an earlier run
+stays as it was. Jest does not tell the global teardown that a run stopped early (`--bail`, or a
+watch run cut short by a new change), so there the report covers the tests that finished.
+
+When the process is stopped (Ctrl+C, `SIGINT`, `SIGTERM`) or crashes, the temporary directory the
+workers write to is removed. `SIGKILL` cannot be caught and leaves it in the system temp directory.
+
+### Watch mode
+
+Each run in watch mode reports only the tests that ran in it. When a change reruns one test file,
+the summary and `openapi-coverage.json` cover that file, and the summary says how many test files
+ran. Results from earlier runs are not added in: they may come from tests that have since changed
+or been deleted, so a total built from them could count responses that no test checks any more.
+Vitest's own code coverage also starts over on each rerun by default (`coverage.cleanOnRerun`).
+Run every test (`a` in the watch prompt) for the full picture.
+
+`failOnUncovered` applies to single runs only. In watch mode the summary prints the number of
+untested responses instead of failing, so the watcher keeps running.
+
+Vitest runs the global setup once for the whole watch session and its teardown only on exit, so
+watch mode needs a reporter to see each run end. Add it next to the default reporter:
+
+```ts
+// vitest.config.ts
+test: {
+  setupFiles: ['./test/openapi.setup.ts'],
+  globalSetup: ['openapi-matchers/vitest/global'],
+  reporters: ['default', 'openapi-matchers/vitest/reporter'],
+}
+```
+
+Without it, watch mode prints a hint and no coverage. Reporters given on the command line
+(`--reporter`) replace the ones in the config, so add it there too. `vitest run` reports from the
+global teardown and does not need the reporter.
+
+Jest runs the global setup and teardown for every run in `--watch` and `--watchAll`, so nothing
+else is needed.
 
 ## Without a test runner
 
diff --git a/docs/specs/2026-12-06-openapi-matchers-design.md b/docs/specs/2026-12-06-openapi-matchers-design.md
index 0c4af3a..00e3848 100644
--- a/docs/specs/2026-12-06-openapi-matchers-design.md
+++ b/docs/specs/2026-12-06-openapi-matchers-design.md
@@ -51,6 +51,7 @@
 openapi-matchers            핵심 엔진 (러너와 무관)
 openapi-matchers/vitest     Vitest 매처 등록, setupOpenApi
 openapi-matchers/vitest/global   Vitest globalSetup (커버리지 집계)
+openapi-matchers/vitest/reporter Vitest reporter (watch 모드에서 실행마다 커버리지 보고)
 openapi-matchers/jest       Jest 매처 등록, setupOpenApi, 원본 호환 기본 내보내기
 openapi-matchers/jest/global-setup     Jest globalSetup (커버리지 디렉터리 준비)
 openapi-matchers/jest/global-teardown  Jest globalTeardown (커버리지 집계)
@@ -128,6 +129,8 @@ interface NormalizedResponse {
 ### ⑥ 커버리지 수집기
 - 단위는 (경로 템플릿, 메서드, 상태 코드)다. `default`와 `NXX`는 그 키 그대로 하나의 항목으로 센다.
 - Vitest와 Jest는 테스트 파일을 여러 워커에서 실행한다. 그래서 전역 setup이 임시 디렉터리를 만들어 환경 변수 `OPENAPI_MATCHERS_COVERAGE_DIR`로 워커에 넘긴다. 각 워커는 문서화된 응답 목록과 자기가 검증한 응답을 그 디렉터리에 JSON으로 쓰고, `globalSetup` 정리 단계(Vitest)나 `globalTeardown`(Jest)이 이를 합쳐 보고한다. teardown은 스펙을 다시 읽지 않는다.
+- watch 모드에서는 실행마다 그 실행에서 돈 테스트만 보고한다. 이전 실행의 기록은 바뀌었거나 지워진 테스트의 것일 수 있어 더하지 않는다. Vitest는 전역 setup을 watch 세션에 한 번 돌리고 정리 단계는 종료할 때만 돌리므로, 실행이 끝난 시점은 reporter(`openapi-matchers/vitest/reporter`)만 알 수 있다. reporter가 실행마다 보고하고 워커 파일을 지운다. Jest는 watch 실행마다 globalSetup/globalTeardown을 돌리므로 따로 할 일이 없다. watch 모드에서 `failOnUncovered`는 실패시키지 않고 개수만 알린다.
+- 중간에 취소된 Vitest 실행(Ctrl+C, `--bail`)은 보고서를 쓰지 않는다. 프로세스가 신호(`SIGINT`, `SIGTERM`, `SIGHUP`)나 크래시로 끝나도 임시 디렉터리는 지운다. 러너가 처리하는 신호는 러너의 `process.exit`에 맡기고 `exit` 이벤트에서 지우며, 아무도 처리하지 않는 신호는 지운 뒤 같은 신호를 다시 보내 원래처럼 끝나게 한다.
 - `coverage`를 켰는데 전역 setup이 없으면 `setupOpenApi`가 바로 실패하고, 추가할 설정을 알려 준다.
 - 출력은 콘솔 요약과 `openapi-coverage.json`이다. JSON은 `{ specs: [{ spec, total, covered, uncovered }] }` 형태다. 스펙은 파일 URL(객체 스펙은 문서의 해시)로 구분해 합치고, `spec`에는 표시용 이름만 쓴다. 그래서 다른 폴더의 같은 이름 파일은 따로 보고된다. 각 `output` 파일에는 그 파일을 지정한 워커의 스펙 보고만 쓴다.
 - `ignorePaths`에 있는 경로는 검증과 커버리지 모두에서 뺀다. 무시한 응답은 매처를 통과한다. 판정은 두 가지다. (1) 항목이 경로 템플릿(`/pets/{petId}`) 그대로에 맞거나, 요청이 거쳐 온 `servers` 기본 경로를 앞에 붙인 템플릿(`/v1/pets/{petId}`)에 맞으면 그 요청을 템플릿째 무시한다. 문서에 없는 메서드나 상태 코드여도 통과한다. 템플릿 그대로에 맞거나 모든 기본 경로를 붙인 형태에 다 맞으면, 그 템플릿의 문서화된 응답은 테스트가 호출하지 않아도 처음부터 보고서에서 빠진다. 서버가 여럿일 때 한 기본 경로만 무시하면(`/v2/pets`) 다른 기본 경로(`/v1/pets`)는 그대로 검증하고 보고한다. (2) 항목이 요청 경로에 맞으면 그 요청만 무시한다. 요청 경로는 끝의 `/`를 떼고, 기본 경로가 있으면 뗀 경로로도 비교한다(`/health`는 `/health/`, `/v1/health`에도 맞는다). 이때는 실제로 무시된 응답(템플릿, 메서드, 상태 키)만 워커 파일의 `ignored`에 적고, 병합할 때 어느 워커도 검증하지 않은 경우에만 보고서에서 뺀다. 문자열은 끝의 `/`를 뗀 뒤 같을 때, 정규식은 위 형태 중 하나에 맞을 때 맞는다고 본다.
````

- [ ] **Step 2: 통과를 확인한다**

Run: `./node_modules/.bin/vitest run && ./node_modules/.bin/tsc -p .`
Expected: 30개 파일, 427개 테스트 통과(테스트 수 변화 없음). tsc 오류 없음.

- [ ] **Step 3: 커밋**

```bash
git add -A
git commit -m "문서: watch 모드 커버리지 동작, 중단된 실행과 임시 디렉터리 정리를 README와 설계 문서에 설명"
```

### Task 13: 전체 확인

- [ ] **Step 1: 모든 검사**

Run: `npm run typecheck && npm test && npm run lint:package && npm run test:package && JEST_VERSION=29 npm run test:package && npm run test:examples && npm run test:specs`
Expected: tsc 오류 없음. 30개 파일, 427개 테스트 통과. publint 문제 없음, attw `No problems found`. 패키지 검사 14개 `ok`(Jest 30, 29 각각). 예제 검사 5개 `ok`. 공개 스펙 26개 테스트 통과.

- [ ] **Step 2: 임시 디렉터리 확인**

Run: `find "${TMPDIR:-/tmp}" -maxdepth 1 -name 'openapi-matchers-*' -mmin -15 | wc -l`
Expected: `0`

- [ ] **Step 3: 작업 트리 확인**

Run: `git status --short`
Expected: 출력 없음.
