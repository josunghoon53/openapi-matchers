import { describe, expect, it } from 'vitest';

import { coverageKey, listOperations, specIdentity } from '../../src/coverage/list-operations.js';
import { loadSpec } from '../../src/spec/load-spec.js';
import { fixture } from '../helpers.js';

describe('listOperations', () => {
  it('lists every documented response with its responses key', () => {
    const keys = listOperations(loadSpec(fixture('petstore-30.yaml'))).map(coverageKey);

    expect(keys).toEqual([
      'GET /pets 200',
      'POST /pets 201',
      'POST /pets 4XX',
      'GET /pets/mine 200',
      'GET /pets/{petId} 200',
      'GET /pets/{petId} 404',
      'GET /pets/{petId} default',
      'DELETE /pets/{petId} 204',
      'GET /pets/{petId}/photo 200',
      'GET /pets/{petId}/name 200',
    ]);
  });

  it('follows a path item $ref into another file', () => {
    const keys = listOperations(loadSpec(fixture('split/api.yaml'))).map(coverageKey);
    expect(keys).toEqual(['GET /pets 200', 'GET /owners 200']);
  });
});

describe('specIdentity', () => {
  it('is the file URL for a spec file', () => {
    const spec = loadSpec(fixture('petstore-30.yaml'));
    expect(specIdentity(spec)).toBe(spec.rootKey);
  });

  it('is the same for the same object spec and differs for different ones', () => {
    const document = (title: string) => ({ openapi: '3.1.0', info: { title, version: '1' }, paths: {} });

    expect(specIdentity(loadSpec(document('a')))).toBe(specIdentity(loadSpec(document('a'))));
    expect(specIdentity(loadSpec(document('a')))).not.toBe(specIdentity(loadSpec(document('b'))));
  });

  it('does not depend on the order of keys in an object spec', () => {
    const a = { openapi: '3.1.0', info: { title: 'a', version: '1' }, paths: {} };
    const b = { paths: {}, info: { version: '1', title: 'a' }, openapi: '3.1.0' };

    expect(specIdentity(loadSpec(a))).toBe(specIdentity(loadSpec(b)));
  });
});

describe('listOperations details', () => {
  it('says where each response is documented, and names the operation when the spec does', () => {
    const spec = loadSpec({
      openapi: '3.1.0',
      info: { title: 't', version: '1' },
      paths: {
        '/pets/{petId}': {
          get: { operationId: 'getPet', summary: 'Find a pet', responses: { '200': { description: 'ok' }, '404': { description: 'no' } } },
          delete: { responses: { '204': { description: 'gone' } } },
        },
      },
    });

    expect(listOperations(spec)).toEqual([
      { path: '/pets/{petId}', method: 'GET', status: '200', specPointer: 'spec#/paths/~1pets~1{petId}/get/responses/200', operationId: 'getPet', summary: 'Find a pet' },
      { path: '/pets/{petId}', method: 'GET', status: '404', specPointer: 'spec#/paths/~1pets~1{petId}/get/responses/404', operationId: 'getPet', summary: 'Find a pet' },
      { path: '/pets/{petId}', method: 'DELETE', status: '204', specPointer: 'spec#/paths/~1pets~1{petId}/delete/responses/204' },
    ]);
  });
});
