// Ported from jest-openapi (https://github.com/openapi-library/OpenAPIValidators, MIT License,
// Copyright (c) openapi-library). Only pass/fail is checked: failure messages are worded differently,
// and OpenAPI 2 cases are left out because openapi-matchers supports OpenAPI 3 only. See NOTICE.
import { beforeAll, describe, expect, it } from 'vitest';

import { jestOpenAPI, path } from './helpers.js';


const openApiSpecsDir = path.resolve(
  '../../commonTestResources/exampleOpenApiFiles/valid/satisfySchemaInApiSpec/noSchemaComponents',
);
const openApiSpecs = [
  {
    openApiVersion: 3,
    pathToApiSpec: path.join(openApiSpecsDir, 'openapi3WithNoComponents.yml'),
  },
];

openApiSpecs.forEach((spec) => {
  const { openApiVersion, pathToApiSpec } = spec;

  describe(`expect(obj).to.satisfySchemaInApiSpec(schemaName) (using an OpenAPI ${openApiVersion} spec with no schema definitions)`, () => {
    const obj = 'foo';

    beforeAll(() => {
      jestOpenAPI(pathToApiSpec);
    });

    it('fails', () => {
      const assertion = () =>
        expect(obj).toSatisfySchemaInApiSpec('NonExistentSchema');
      expect(assertion).toThrow();
    });

    it('fails when using .not', () => {
      const assertion = () =>
        expect(obj).not.toSatisfySchemaInApiSpec('NonExistentSchema');
      expect(assertion).toThrow();
    });
  });
});
