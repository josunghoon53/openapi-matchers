import { afterAll, afterEach, beforeAll } from 'vitest';

import { setupOpenApi, validateMswResponses } from '../../../src/vitest/index.js';
import { server } from './server.js';

setupOpenApi({ spec: '../petstore-30.yaml' });
validateMswResponses(server);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
