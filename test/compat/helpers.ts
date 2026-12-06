// Stand-ins for what the ported jest-openapi tests import, so their bodies stay as they were.
import { readFileSync } from 'node:fs';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';

import axios, { type AxiosResponse } from 'axios';
import express, { type Express } from 'express';
import supertest, { type Response as SuperAgentResponse } from 'supertest';

import { setupOpenApi } from '../../src/vitest/index.js';

export { axios, supertest };
export type { AxiosResponse, SuperAgentResponse };

// The original tests resolve '../../commonTestResources/...' from packages/jest-openapi.
const packageDir = fileURLToPath(new URL('packages/jest-openapi/', import.meta.url));
export const path = { ...nodePath, resolve: (...parts: string[]) => nodePath.resolve(packageDir, ...parts) };

export const fs = { readJSONSync: (file: string): object => JSON.parse(readFileSync(file, 'utf8')) };

/** jest-openapi's jestOpenAPI(filepathOrObject), on top of the Vitest entry. */
export const jestOpenAPI = (spec: string | object): void => setupOpenApi({ spec });

// commonTestResources/exampleApp.ts. Port 5000 is taken by AirPlay on macOS, so another one is used.
export const app = express() as Express & { server: ReturnType<Express['listen']> };
export const port = 5174;

app.get('/header/application/json/and/responseBody/string', (_req, res) => res.json('res.body is a string'));
app.get('/header/application/json/and/responseBody/emptyObject', (_req, res) => res.send({}));
app.get('/header/application/json/and/responseBody/boolean', (_req, res) => res.json(false));
app.get('/header/application/json/and/responseBody/nullable', (_req, res) => res.json(null));
app.get('/header/text/html', (_req, res) => res.send('res.body is a string'));
app.get('/no/content-type/header/and/no/response/body', (_req, res) => res.sendStatus(204));
