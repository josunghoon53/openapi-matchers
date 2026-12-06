import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/** The OpenAPI document of the app. main.ts serves it, and the tests check responses against it. */
export function createOpenApiDocument(app: INestApplication) {
  const config = new DocumentBuilder().setTitle('Pets').setVersion('1.0').build();
  return SwaggerModule.createDocument(app, config);
}
