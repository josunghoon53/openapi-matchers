import { Test } from '@nestjs/testing';
import { setupOpenApi } from 'openapi-matchers/vitest';

import { AppModule } from '../src/app.module.js';
import { createOpenApiDocument } from '../src/openapi.js';

// The spec is the document @nestjs/swagger builds from the app's decorators, so it never goes stale.
const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
const app = moduleRef.createNestApplication();
setupOpenApi({ spec: createOpenApiDocument(app) });
await app.close();
