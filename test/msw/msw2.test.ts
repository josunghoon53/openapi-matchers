// The same checks with MSW 2.x, installed as the msw2 alias. Its setupServer() passes for MswEventSource without a cast.
import { http, HttpResponse, type JsonBodyType } from 'msw2';
import { setupServer } from 'msw2/node';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { watchMswResponses } from '../../src/runtime/msw.js';
import { setupOpenApi } from '../../src/vitest/index.js';
import { fakeRunner } from './runner.js';
import { mswSpec, requestId } from './spec.js';

const server = setupServer();
afterEach(() => server.close());

function start(body: JsonBodyType) {
  setupOpenApi({ spec: mswSpec });
  server.use(http.get('https://api.example.com/pets/:id', () => HttpResponse.json(body, { headers: requestId })));
  server.listen({ onUnhandledRequest: 'bypass' });
  const runner = fakeRunner();
  watchMswResponses(server, {}, runner.hooks);
  return runner;
}

describe('watchMswResponses with MSW 2.x', () => {
  it('passes a mocked response that satisfies the spec', async () => {
    const runner = start({ id: 1, name: 'Rex' });
    await fetch('https://api.example.com/pets/1');
    await expect(runner.afterEach()).resolves.toBeUndefined();
    await runner.afterAll();
  });

  it('fails on a mocked body that does not satisfy the schema', async () => {
    const runner = start({ id: 1 });
    await fetch('https://api.example.com/pets/1');
    await expect(runner.afterEach()).rejects.toThrow('$.name  is required but missing');
    await runner.afterAll();
  });

  it('does not fail the test when a handler throws, since MSW reports that itself', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      setupOpenApi({ spec: mswSpec });
      server.use(
        http.get('https://api.example.com/pets/:id', () => {
          throw new Error('handler bug');
        }),
      );
      server.listen({ onUnhandledRequest: 'bypass' });
      const runner = fakeRunner();
      watchMswResponses(server, {}, runner.hooks);

      await fetch('https://api.example.com/pets/1');

      await expect(runner.afterEach()).resolves.toBeUndefined();
      await runner.afterAll();
    } finally {
      consoleError.mockRestore();
    }
  });
});
