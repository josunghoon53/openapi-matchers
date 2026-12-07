import { expect as jestExpect } from 'expect';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterEach, expect, it, vi } from 'vitest';

import { setupOpenApi, validateMswResponses } from '../../src/jest/index.js';
import { mswSpec, requestId } from '../msw/spec.js';

const server = setupServer(http.get('https://api.example.com/pets/:id', () => HttpResponse.json({ id: 1 }, { headers: requestId })));

afterEach(() => {
  vi.unstubAllGlobals();
});

it('hooks into the afterEach and afterAll of Jest', async () => {
  const hooks: Record<string, () => Promise<void>> = {};
  vi.stubGlobal('expect', jestExpect);
  vi.stubGlobal('afterEach', (fn: () => Promise<void>) => (hooks.afterEach = fn));
  vi.stubGlobal('afterAll', (fn: () => Promise<void>) => (hooks.afterAll = fn));
  setupOpenApi({ spec: mswSpec });
  server.listen();
  try {
    validateMswResponses(server);
    await fetch('https://api.example.com/pets/1');

    await expect(hooks.afterEach!()).rejects.toThrow('$.name  is required but missing');
    await expect(hooks.afterAll!()).resolves.toBeUndefined();
  } finally {
    await hooks.afterAll?.();
    server.close();
  }
});

it('says what it needs without the Jest globals', () => {
  vi.stubGlobal('expect', jestExpect);
  setupOpenApi({ spec: mswSpec });
  vi.stubGlobal('afterEach', undefined);

  expect(() => validateMswResponses(server)).toThrow('validateMswResponses needs the globals of Jest (afterEach, afterAll and expect)');
});
