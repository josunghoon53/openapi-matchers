// Ported from jest-openapi (https://github.com/openapi-library/OpenAPIValidators, MIT License,
// Copyright (c) openapi-library). Only pass/fail is checked: failure messages are worded differently,
// and OpenAPI 2 cases are left out because openapi-matchers supports OpenAPI 3 only. See NOTICE.
import { beforeAll, describe, expect, it } from 'vitest';

import { jestOpenAPI, path } from './helpers.js';


const openApiSpecsDir = path.resolve(
  '../../commonTestResources/exampleOpenApiFiles/valid/noResponseComponents',
);
const openApiSpecs = [
  {
    openApiVersion: 3,
    pathToApiSpec: path.join(openApiSpecsDir, 'openapi3WithNoComponents.yml'),
  },
];

openApiSpecs.forEach((spec) => {
  const { openApiVersion, pathToApiSpec } = spec;

  describe(`expect(res).toSatisfyApiSpec() (using an OpenAPI ${openApiVersion} spec with no response component definitions)`, () => {
    const res = {
      status: 204,
      req: {
        method: 'GET',
        path: '/endpointPath',
      },
    };

    beforeAll(() => {
      jestOpenAPI(pathToApiSpec);
    });

    it('fails', () => {
      const assertion = () => expect(res).toSatisfyApiSpec();
      expect(assertion).toThrow();
    });

    it('passes when using .not', () => {
      expect(res).not.toSatisfyApiSpec();
    });
  });
});
