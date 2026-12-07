import { setupServer } from 'msw/node';
import { expect, it } from 'vitest';

import { watchMswResponses } from '../../src/runtime/msw.js';
import { fakeRunner } from './runner.js';

it('needs setupOpenApi() first', () => {
  expect(() => watchMswResponses(setupServer(), {}, fakeRunner().hooks)).toThrow(
    'validateMswResponses needs a spec. Call setupOpenApi() in a setup file first.',
  );
});
