// Ported from jest-openapi (https://github.com/openapi-library/OpenAPIValidators, MIT License,
// Copyright (c) openapi-library). Only pass/fail is checked: failure messages are worded differently,
// and OpenAPI 2 cases are left out because openapi-matchers supports OpenAPI 3 only. See NOTICE.
import { beforeAll, describe, expect, it } from 'vitest';

import { jestOpenAPI, path } from './helpers.js';




const openApiSpecsDir = path.resolve(
  '../../commonTestResources/exampleOpenApiFiles/valid/satisfySchemaInApiSpec',
);
const openApiSpecs = [
  {
    openApiVersion: 3,
    pathToApiSpec: path.join(openApiSpecsDir, 'openapi3.yml'),
  },
];

openApiSpecs.forEach((spec) => {
  const { openApiVersion, pathToApiSpec } = spec;

  describe(`expect(obj).toSatisfySchemaInApiSpec(schemaName) (using an OpenAPI ${openApiVersion} spec)`, () => {
    beforeAll(() => {
      jestOpenAPI(pathToApiSpec);
    });

    describe("when 'obj' matches a schema defined in the API spec, such that spec expects obj to", () => {
      describe('be a string', () => {
        const schemaName = 'StringSchema';

        describe("'obj' satisfies the spec", () => {
          const validObj = 'string';

          it('passes', () => {
            expect(validObj).toSatisfySchemaInApiSpec(schemaName);
          });

          it('fails when using .not', () => {
            const assertion = () =>
              expect(validObj).not.toSatisfySchemaInApiSpec(schemaName);
            expect(assertion).toThrow();
          });
        });

        describe("'obj' does not satisfy the spec", () => {
          const invalidObj = 123;

          it('fails and outputs a useful error message', () => {
            const assertion = () =>
              expect(invalidObj).toSatisfySchemaInApiSpec(schemaName);
            expect(assertion).toThrow();
          });

          it('passes when using .not', () => {
            expect(invalidObj).not.toSatisfySchemaInApiSpec(schemaName);
          });
        });
      });

      describe('be an integer', () => {
        const schemaName = 'IntegerSchema';

        describe("'obj' satisfies the spec", () => {
          const validObj = 123;

          it('passes', () => {
            expect(validObj).toSatisfySchemaInApiSpec(schemaName);
          });

          it('fails when using .not', () => {
            const assertion = () =>
              expect(validObj).not.toSatisfySchemaInApiSpec(schemaName);
            expect(assertion).toThrow();
          });
        });

        describe("'obj' does not satisfy the spec", () => {
          const invalidObj = 'must be integer';

          it('fails and outputs a useful error message', () => {
            const assertion = () =>
              expect(invalidObj).toSatisfySchemaInApiSpec(schemaName);
            expect(assertion).toThrow();
          });

          it('passes when using .not', () => {
            expect(invalidObj).not.toSatisfySchemaInApiSpec(schemaName);
          });
        });
      });

      describe('be a simple object', () => {
        const schemaName = 'SimpleObjectSchema';

        describe("'obj' satisfies the spec", () => {
          const validObj = { property1: 'string' };

          it('passes', () => {
            expect(validObj).toSatisfySchemaInApiSpec(schemaName);
          });

          it('fails when using .not and outputs a useful error message', () => {
            const assertion = () =>
              expect(validObj).not.toSatisfySchemaInApiSpec(schemaName);
            expect(assertion).toThrow();
          });
        });

        describe("'obj' does not satisfy the spec", () => {
          const invalidObj = { property1: 123 };

          it('fails and outputs a useful error message', () => {
            const assertion = () =>
              expect(invalidObj).toSatisfySchemaInApiSpec(schemaName);
            expect(assertion).toThrow();
          });

          it('passes when using .not', () => {
            expect(invalidObj).not.toSatisfySchemaInApiSpec(schemaName);
          });
        });
      });

      describe('satisfy a schema referencing another schema', () => {
        const schemaName = 'SchemaReferencingAnotherSchema';
        const definitions =
          openApiVersion === 2 ? 'definitions' : 'components/schemas';

        describe("'obj' satisfies the spec", () => {
          const validObj = { property1: 'string' };

          it('passes', () => {
            expect(validObj).toSatisfySchemaInApiSpec(schemaName);
          });

          it('fails when using .not and outputs a useful error message', () => {
            const assertion = () =>
              expect(validObj).not.toSatisfySchemaInApiSpec(schemaName);
            expect(assertion).toThrow();
          });
        });

        describe("'obj' does not satisfy the spec", () => {
          const invalidObj = { property1: 123 };

          it('fails and outputs a useful error message', () => {
            const assertion = () =>
              expect(invalidObj).toSatisfySchemaInApiSpec(schemaName);
            expect(assertion).toThrow();
          });

          it('passes when using .not', () => {
            expect(invalidObj).not.toSatisfySchemaInApiSpec(schemaName);
          });
        });
      });

      describe('satisfy allOf 2 schemas', () => {
        const schemaName = 'SchemaUsingAllOf';

        describe("'obj' satisfies the spec", () => {
          const validObj = { property1: 'string', property2: 'string' };

          it('passes', () => {
            expect(validObj).toSatisfySchemaInApiSpec(schemaName);
          });

          it('fails when using .not', () => {
            const assertion = () =>
              expect(validObj).not.toSatisfySchemaInApiSpec(schemaName);
            expect(assertion).toThrow();
          });
        });

        describe("'obj' does not satisfy the spec", () => {
          const invalidObj = { property1: 'string', property2: 123 };

          it('fails', () => {
            const assertion = () =>
              expect(invalidObj).toSatisfySchemaInApiSpec(schemaName);
            expect(assertion).toThrow();
          });

          it('passes when using .not', () => {
            expect(invalidObj).not.toSatisfySchemaInApiSpec(schemaName);
          });
        });
      });

      if (openApiVersion === 3) {
        describe('satisfy anyOf 2 schemas', () => {
          const schemaName = 'SchemaUsingAnyOf';

          describe("'obj' satisfies the spec", () => {
            const validObj = { property1: 123, property2: 'string' };

            it('passes', () => {
              expect(validObj).toSatisfySchemaInApiSpec(schemaName);
            });

            it('fails when using .not', () => {
              const assertion = () =>
                expect(validObj).not.toSatisfySchemaInApiSpec(schemaName);
              expect(assertion).toThrow();
            });
          });

          describe("'obj' does not satisfy the spec", () => {
            const invalidObj = { property1: 123, property2: 123 };

            it('fails and outputs a useful error message', () => {
              const assertion = () =>
                expect(invalidObj).toSatisfySchemaInApiSpec(schemaName);
              expect(assertion).toThrow();
            });

            it('passes when using .not', () => {
              expect(invalidObj).not.toSatisfySchemaInApiSpec(schemaName);
            });
          });
        });

        describe('satisfy oneOf 2 schemas', () => {
          const schemaName = 'SchemaUsingOneOf';

          describe("'obj' satisfies the spec", () => {
            const validObj = { property1: 123, property2: 'string' };

            it('passes', () => {
              expect(validObj).toSatisfySchemaInApiSpec(schemaName);
            });

            it('fails when using .not', () => {
              const assertion = () =>
                expect(validObj).not.toSatisfySchemaInApiSpec(schemaName);
              expect(assertion).toThrow();
            });
          });

          describe("'obj' does not satisfy the spec", () => {
            const invalidObj = { property1: 'string', property2: 'string' };

            it('fails and outputs a useful error message', () => {
              const assertion = () =>
                expect(invalidObj).toSatisfySchemaInApiSpec(schemaName);
              expect(assertion).toThrow();
            });

            it('passes when using .not', () => {
              expect(invalidObj).not.toSatisfySchemaInApiSpec(schemaName);
            });
          });
        });
      }
    });

    describe("when 'obj' matches NO schemas defined in the API spec", () => {
      const obj = 'foo';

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
});
