import { mkdtempSync, rmSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { http, HttpResponse, passthrough, type JsonBodyType } from 'msw';
import { setupServer } from 'msw/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { COVERAGE_DIR_ENV } from '../../src/coverage/recorder.js';
import { OpenApiMockError, watchMswResponses, type ValidateMswOptions } from '../../src/runtime/msw.js';
import { getState } from '../../src/runtime/state.js';
import type { OpenApiOptions } from '../../src/runtime/state.js';
import { setupOpenApi } from '../../src/vitest/index.js';
import { fakeRunner } from './runner.js';
import { mswSpec, requestId } from './spec.js';

const pet = (body: JsonBodyType, init: ResponseInit = { headers: requestId }) =>
  http.get('https://api.example.com/pets/:id', () => HttpResponse.json(body, init));

const servers: Array<ReturnType<typeof setupServer>> = [];

// A response whose body the test leaves unread is aborted by undici when it is garbage collected. If its
// connection closes after that, Node 26 fails an assertion inside undici at a random later test. So every
// response is kept, and the unread bodies are cancelled before the server closes.
const realFetch = globalThis.fetch;
const responses: Response[] = [];
beforeEach(() => {
  vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
    const response = await realFetch(...args);
    responses.push(response);
    return response;
  });
});
afterEach(async () => {
  for (const response of responses.splice(0)) {
    if (!response.bodyUsed) await response.body?.cancel().catch(() => undefined);
  }
  for (const server of servers.splice(0)) server.close();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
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

/**
 * A body that sends part of the JSON and then fails. It is emitted without a network: through MSW and
 * the Node fetch, an erroring body trips an assertion inside undici on Node 26.
 */
function brokenBody(): Response {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"id":'));
      setTimeout(() => controller.error(new Error('boom')), 10);
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'application/json', ...requestId } });
}

/** Watches a stand-in for an MSW server whose life-cycle events the test emits itself. */
function startEmitter() {
  setupOpenApi({ spec: mswSpec });
  const events = new EventEmitter();
  const runner = fakeRunner();
  watchMswResponses({ events }, {}, runner.hooks);
  const mocked = (url: string, response: Response) => {
    const request = new Request(url);
    events.emit('request:start', { request });
    events.emit('response:mocked', { request, response });
  };
  return { runner, mocked };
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

  it('names the test in afterAll even when the runner still reports it as current', async () => {
    const runner = start([pet({ id: 1 })]);

    runner.startTest('last test');
    await fetch('https://api.example.com/pets/1');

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

  it('does not fail the test when a handler throws, since MSW reports that itself', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const runner = start([
        http.get('https://api.example.com/pets/:id', () => {
          throw new Error('handler bug');
        }),
      ]);

      await fetch('https://api.example.com/pets/1');

      await expect(runner.afterEach()).resolves.toBeUndefined();
    } finally {
      consoleError.mockRestore();
    }
  });

  it('reports every response it could not check together with the violations, in one error', async () => {
    const { runner, mocked } = startEmitter();

    mocked('https://api.example.com/pets/1', brokenBody());
    mocked('https://api.example.com/pets/2', brokenBody());
    mocked('https://api.example.com/pets/3', Response.json({ id: 3 }, { headers: requestId }));

    const message = await runner.afterEach().then(
      () => '',
      (error: Error) => error.message,
    );
    expect(message).toContain('$.name  is required but missing');
    expect(message).toContain('Could not check the MSW mock response of GET https://api.example.com/pets/1: ');
    expect(message).toContain('Could not check the MSW mock response of GET https://api.example.com/pets/2: ');
    await expect(runner.afterEach()).resolves.toBeUndefined();
  });

  it('gives up on a body that never finishes', async () => {
    const runner = start([
      http.get(
        'https://api.example.com/pets/:id',
        // The body never ends.
        () =>
          new HttpResponse(new ReadableStream({ start: (controller) => controller.enqueue(new TextEncoder().encode('{"id":1}\n')) }), {
            headers: { 'Content-Type': 'application/x-ndjson', ...requestId },
          }),
      ),
    ]);

    await fetch('https://api.example.com/pets/1');

    await expect(runner.afterEach()).rejects.toThrow('body did not finish within 2000 ms');
  }, 5000);

  it('gives up on a body that never finishes even with fake timers', async () => {
    const runner = start([
      http.get(
        'https://api.example.com/pets/:id',
        () =>
          new HttpResponse(new ReadableStream({ start: (controller) => controller.enqueue(new TextEncoder().encode('{"id":1}\n')) }), {
            headers: { 'Content-Type': 'application/x-ndjson', ...requestId },
          }),
      ),
    ]);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await fetch('https://api.example.com/pets/1');
      await expect(runner.afterEach()).rejects.toThrow('body did not finish within 2000 ms');
    } finally {
      vi.useRealTimers();
    }
  }, 5000);

  it('names the test a check error comes from', async () => {
    const { runner, mocked } = startEmitter();

    mocked('https://api.example.com/pets/1', brokenBody());
    runner.startTest('next test');

    const error = await runner.afterEach().catch((caught: unknown) => caught);
    expect((error as Error).message).toMatch(/Could not check the MSW mock response of GET https:\/\/api\.example\.com\/pets\/1: .*\n  requested in: first test$/s);
    expect((error as Error).cause).toBeDefined();
  });

  it('leaves the body readable for a listener that is registered after it', async () => {
    const seen: string[] = [];
    const runner = start([pet({ id: 1, name: 'Rex' })]);
    // A user listener registered after the check of this module.
    servers.at(-1)!.events.on('response:mocked', ({ response }: { response: Response }) => {
      void response.text().then((text) => seen.push(text));
    });

    await fetch('https://api.example.com/pets/1');
    await expect(runner.afterEach()).resolves.toBeUndefined();
    await vi.waitFor(() => expect(seen).toEqual(['{"id":1,"name":"Rex"}']));
  });

  it('checks the status of an event stream', async () => {
    const runner = start([
      http.get('https://api.example.com/events', () => new HttpResponse('data: 1\n\n', { status: 418, headers: { 'Content-Type': 'text/event-stream' } })),
    ]);

    await fetch('https://api.example.com/events');

    await expect(runner.afterEach()).rejects.toThrow('→ 418 (mocked)');
  });
});
