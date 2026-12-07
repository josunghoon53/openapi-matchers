import { setupOpenApi } from 'openapi-matchers/vitest';

import { buildApp } from '../src/app.js';

// The spec is the document @fastify/swagger builds from the route schemas, so it never goes stale.
const app = await buildApp();
setupOpenApi({ spec: app.swagger() });
await app.close();
