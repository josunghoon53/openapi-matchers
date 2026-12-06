import { describe, expect, it } from 'vitest';

import { coverageKey, listOperations } from '../../src/coverage/list-operations.js';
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
