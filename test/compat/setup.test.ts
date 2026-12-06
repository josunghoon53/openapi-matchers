// Ported from jest-openapi (https://github.com/openapi-library/OpenAPIValidators, MIT License,
// Copyright (c) openapi-library). Only pass/fail is checked: failure messages are worded differently,
// and OpenAPI 2 cases are left out because openapi-matchers supports OpenAPI 3 only. See NOTICE.
import { describe, expect, it } from 'vitest';

import { fs, jestOpenAPI, path } from './helpers.js';



describe('jestOpenAPI(filepathOrObject)', () => {
  describe('number', () => {
    it('throws an error', () => {
      const func = () => jestOpenAPI(123 as never);
      expect(func).toThrow();
    });
  });

  describe('array', () => {
    it('throws an error', () => {
      const func = () => jestOpenAPI([] as never);
      expect(func).toThrow();
    });
  });

  describe('object that is not an OpenAPI spec', () => {
    it('throws an error', () => {
      const func = () => jestOpenAPI({} as never);
      expect(func).toThrow();
    });
  });

  describe('object that is an incomplete OpenAPI spec', () => {
    it('throws an error', () => {
      const func = () => jestOpenAPI({ openapi: '3.0.0' } as never);
      expect(func).toThrow();
    });
  });

  describe('object representing a valid OpenAPI spec', () => {
    it("successfully extends jest's `expect`", () => {
      const pathToApiSpec = path.resolve(
        '../../commonTestResources/exampleOpenApiFiles/valid/openapi3.json',
      );
      const apiSpec = fs.readJSONSync(pathToApiSpec);
      expect(() => jestOpenAPI(apiSpec)).not.toThrow();
    });
  });

  describe('non-absolute path', () => {
    // Intended difference: relative paths are accepted. This still throws because "./" is a directory.
    it('throws an error', () => {
      const func = () => jestOpenAPI('./');
      expect(func).toThrow();
    });
  });

  describe('absolute path to a non-existent file', () => {
    it('throws an error', () => {
      const func = () => jestOpenAPI('/non-existent-file.yml');
      expect(func).toThrow();
    });
  });

  describe('absolute path to a file that is neither YAML nor JSON', () => {
    it('throws an error', () => {
      const pathToApiSpec = path.resolve(
        '../../commonTestResources/exampleOpenApiFiles/invalid/fileFormat/neitherYamlNorJson.js',
      );
      const func = () => jestOpenAPI(pathToApiSpec);
      expect(func).toThrow();
    });
  });

  describe('absolute path to an invalid OpenAPI file', () => {
    describe('YAML file that is empty', () => {
      it('throws an error', () => {
        const pathToApiSpec = path.resolve(
          '../../commonTestResources/exampleOpenApiFiles/invalid/fileFormat/emptyYaml.yml',
        );
        const func = () => jestOpenAPI(pathToApiSpec);
        expect(func).toThrow();
      });
    });
    describe('YAML file that is invalid YAML', () => {
      it('throws an error', () => {
        const pathToApiSpec = path.resolve(
          '../../commonTestResources/exampleOpenApiFiles/invalid/fileFormat/invalidYamlFormat.yml',
        );
        const func = () => jestOpenAPI(pathToApiSpec);
        expect(func).toThrow();
      });
    });
    describe('JSON file that is invalid JSON', () => {
      // Intended difference: duplicate keys are accepted. This still throws because the file has no "paths".
      it('throws an error', () => {
        const pathToApiSpec = path.resolve(
          '../../commonTestResources/exampleOpenApiFiles/invalid/fileFormat/invalidJsonFormat.json',
        );
        const func = () => jestOpenAPI(pathToApiSpec);
        expect(func).toThrow();
      });
    });
    describe('YAML file that is invalid OpenAPI 3', () => {
      it('throws an error', () => {
        const pathToApiSpec = path.resolve(
          '../../commonTestResources/exampleOpenApiFiles/invalid/openApi/openApi3.yml',
        );
        const func = () => jestOpenAPI(pathToApiSpec);
        expect(func).toThrow();
      });
    });
  });

  describe('absolute path to a valid OpenAPI YAML file', () => {
    it("successfully extends jest's `expect`", () => {
      const pathToApiSpec = path.resolve(
        '../../commonTestResources/exampleOpenApiFiles/valid/openapi3.yml',
      );
      expect(() => jestOpenAPI(pathToApiSpec)).not.toThrow();
    });
  });

  describe('absolute path to a valid OpenAPI JSON file', () => {
    it("successfully extends jest's `expect`", () => {
      const pathToApiSpec = path.resolve(
        '../../commonTestResources/exampleOpenApiFiles/valid/openapi3.json',
      );
      expect(() => jestOpenAPI(pathToApiSpec)).not.toThrow();
    });
  });
});
