// Ported from jest-openapi (https://github.com/openapi-library/OpenAPIValidators, MIT License,
// Copyright (c) openapi-library). Only pass/fail is checked: failure messages are worded differently,
// and OpenAPI 2 cases are left out because openapi-matchers supports OpenAPI 3 only. See NOTICE.
import { beforeAll, describe, expect, it } from 'vitest';

import { jestOpenAPI, path } from './helpers.js';




const dirContainingApiSpec = path.resolve(
  '../../commonTestResources/exampleOpenApiFiles/valid/serversDefinedDifferently',
);

describe('Using OpenAPI 3 specs that define servers differently', () => {
  describe('spec has no server property', () => {
    beforeAll(() => {
      const pathToApiSpec = path.join(
        dirContainingApiSpec,
        'noServersProperty.yml',
      );
      jestOpenAPI(pathToApiSpec);
    });

    describe('res.req.path matches an endpoint path', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/endpointPath',
        },
        body: 'valid body (string)',
      };

      it('passes', () => {
        expect(res).toSatisfyApiSpec();
      });

      it('fails when using .not', () => {
        const assertion = () => expect(res).not.toSatisfyApiSpec();
        expect(assertion).toThrow();
      });
    });

    describe('res.req.path matches no endpoint paths', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/nonExistentEndpointPath',
        },
        body: 'valid body (string)',
      };

      it('fails', () => {
        const assertion = () => expect(res).toSatisfyApiSpec();
        expect(assertion).toThrow();
      });

      it('passes when using .not', () => {
        expect(res).not.toSatisfyApiSpec();
      });
    });
  });

  describe("spec's server property is an empty array", () => {
    beforeAll(() => {
      const pathToApiSpec = path.join(
        dirContainingApiSpec,
        'serversIsEmptyArray.yml',
      );
      jestOpenAPI(pathToApiSpec);
    });

    describe('res.req.path matches an endpoint path', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/endpointPath',
        },
        body: 'valid body (string)',
      };

      it('passes', () => {
        expect(res).toSatisfyApiSpec();
      });

      it('fails when using .not', () => {
        const assertion = () => expect(res).not.toSatisfyApiSpec();
        expect(assertion).toThrow();
      });
    });

    describe('res.req.path matches no endpoint paths', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/nonExistentEndpointPath',
        },
        body: 'valid body (string)',
      };

      it('fails', () => {
        const assertion = () => expect(res).toSatisfyApiSpec();
        expect(assertion).toThrow();
      });

      it('passes when using .not', () => {
        expect(res).not.toSatisfyApiSpec();
      });
    });
  });

  describe('spec defines various (relative and absolute) servers', () => {
    beforeAll(() => {
      const pathToApiSpec = path.join(
        dirContainingApiSpec,
        'variousServers.yml',
      );
      jestOpenAPI(pathToApiSpec);
    });

    describe('res.req.path matches no servers', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/nonExistentServer',
        },
        body: 'valid body (string)',
      };

      it('fails', () => {
        const assertion = () => expect(res).toSatisfyApiSpec();
        expect(assertion).toThrow();
      });

      it('passes when using .not', () => {
        expect(res).not.toSatisfyApiSpec();
      });
    });

    const tests = {
      'a relative server url': {
        serverBasePath: '/relativeServer',
        expectedMatchingServers: ['/relativeServer'],
      },
      'a different relative server url': {
        serverBasePath: '/differentRelativeServer',
        expectedMatchingServers: ['/differentRelativeServer'],
      },
      'multiple server urls': {
        serverBasePath: '/relativeServer2',
        expectedMatchingServers: ['/relativeServer', '/relativeServer2'],
      },
      'base path of absolute server url with http scheme': {
        serverBasePath: '/basePath1',
        expectedMatchingServers: ['http://api.example.com/basePath1'],
      },
      'base path of absolute server url with https scheme': {
        serverBasePath: '/basePath2',
        expectedMatchingServers: ['https://api.example.com/basePath2'],
      },
      'base path of absolute server url with ws scheme': {
        serverBasePath: '/basePath3',
        expectedMatchingServers: ['ws://api.example.com/basePath3'],
      },
      'base path of absolute server url with wss scheme': {
        serverBasePath: '/basePath4',
        expectedMatchingServers: ['wss://api.example.com/basePath4'],
      },
      'base path of absolute server url with port': {
        serverBasePath: '/basePath5',
        expectedMatchingServers: ['http://api.example.com:8443/basePath5'],
      },
      'base path of absolute server url with localhost': {
        serverBasePath: '/basePath6',
        expectedMatchingServers: ['http://localhost:3025/basePath6'],
      },
      'base path of absolute server url with IPv4 host': {
        serverBasePath: '/basePath7',
        expectedMatchingServers: ['http://10.0.81.36/basePath7'],
      },
    };

    Object.entries(tests).forEach(([testName, test]) => {
      describe(`res.req.path matches ${testName}`, () => {
        const { serverBasePath, expectedMatchingServers } = test;

        describe('res.req.path matches a server and an endpoint path', () => {
          const res = {
            status: 200,
            req: {
              method: 'GET',
              path: `${serverBasePath}/endpointPath`,
            },
            body: 'valid body (string)',
          };

          it('passes', () => {
            expect(res).toSatisfyApiSpec();
          });

          it('fails when using .not', () => {
            const assertion = () => expect(res).not.toSatisfyApiSpec();
            expect(assertion).toThrow();
          });
        });

        describe('res.req.path matches a server but no endpoint paths', () => {
          const res = {
            status: 200,
            req: {
              method: 'GET',
              path: `${serverBasePath}/nonExistentEndpointPath`,
            },
            body: 'valid body (string)',
          };

          it('fails', () => {
            const assertion = () => expect(res).toSatisfyApiSpec();
            expect(assertion).toThrow();
          });

          it('passes when using .not', () => {
            expect(res).not.toSatisfyApiSpec();
          });
        });
      });
    });
  });

  describe('spec defines only absolute servers with base paths', () => {
    beforeAll(() => {
      const pathToApiSpec = path.join(
        dirContainingApiSpec,
        'onlyAbsoluteServersWithBasePaths.yml',
      );
      jestOpenAPI(pathToApiSpec);
    });

    describe('res.req.matches a server and an endpoint path', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/basePath1/endpointPath',
        },
        body: 'valid body (string)',
      };

      it('passes', () => {
        expect(res).toSatisfyApiSpec();
      });

      it('fails when using .not', () => {
        const assertion = () => expect(res).not.toSatisfyApiSpec();
        expect(assertion).toThrow();
      });
    });

    describe('res.req.path matches a server but no endpoint paths', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/basePath1/nonExistentEndpointPath',
        },
        body: 'valid body (string)',
      };

      it('fails', () => {
        const assertion = () => expect(res).toSatisfyApiSpec();
        expect(assertion).toThrow();
      });

      it('passes when using .not', () => {
        expect(res).not.toSatisfyApiSpec();
      });
    });

    describe('res.req.path matches no servers', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/nonExistentServer',
        },
        body: 'valid body (string)',
      };

      it('fails', () => {
        const assertion = () => expect(res).toSatisfyApiSpec();
        expect(assertion).toThrow();
      });

      it('passes when using .not', () => {
        expect(res).not.toSatisfyApiSpec();
      });
    });
  });

  describe('spec defines only absolute servers without base paths', () => {
    beforeAll(() => {
      const pathToApiSpec = path.join(
        dirContainingApiSpec,
        'noServersWithBasePaths.yml',
      );
      jestOpenAPI(pathToApiSpec);
    });

    describe('res.req.path matches an endpoint path', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/endpointPath',
        },
        body: 'valid body (string)',
      };

      it('passes', () => {
        expect(res).toSatisfyApiSpec();
      });

      it('fails when using .not', () => {
        const assertion = () => expect(res).not.toSatisfyApiSpec();
        expect(assertion).toThrow();
      });
    });

    describe('res.req.path matches no endpoint paths', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/nonExistentEndpointPath',
        },
        body: 'valid body (string)',
      };

      it('fails', () => {
        const assertion = () => expect(res).toSatisfyApiSpec();
        expect(assertion).toThrow();
      });

      it('passes when using .not', () => {
        expect(res).not.toSatisfyApiSpec();
      });
    });
  });

  describe('spec defines servers using server variables', () => {
    beforeAll(() => {
      const pathToApiSpec = path.join(
        dirContainingApiSpec,
        'withServerVariables.yml',
      );
      jestOpenAPI(pathToApiSpec);
    });

    describe('res.req.path matches a server with a server variable in the path (matches the default value)', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/defaultValueOfVariableInPath/endpointPath',
        },
        body: 'valid body (string)',
      };

      it('passes', () => {
        expect(res).toSatisfyApiSpec();
      });

      it('fails when using .not', () => {
        const assertion = () => expect(res).not.toSatisfyApiSpec();
        expect(assertion).toThrow();
      });
    });

    describe('res.req.path matches a server with a server variable in the path (matches a non-default value)', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/enumValueOfVariableInPath/endpointPath',
        },
        body: 'valid body (string)',
      };

      it('passes', () => {
        expect(res).toSatisfyApiSpec();
      });

      it('fails when using .not', () => {
        const assertion = () => expect(res).not.toSatisfyApiSpec();
        expect(assertion).toThrow();
      });
    });

    describe('res.req.path matches a server with multiple server variables in the path', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/defaultValueOfFirstVariableInPath/defaultValueOfSecondVariableInPath/endpointPath',
        },
        body: 'valid body (string)',
      };

      it('passes', () => {
        expect(res).toSatisfyApiSpec();
      });

      it('fails when using .not', () => {
        const assertion = () => expect(res).not.toSatisfyApiSpec();
        expect(assertion).toThrow();
      });
    });

    describe('res.req.path matches a server with server variables only before the path', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/endpointPath',
        },
        body: 'valid body (string)',
      };

      it('passes', () => {
        expect(res).toSatisfyApiSpec();
      });

      it('fails when using .not', () => {
        const assertion = () => expect(res).not.toSatisfyApiSpec();
        expect(assertion).toThrow();
      });
    });

    describe('res.req.path matches a server with server variables before and after the path', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/defaultValueOfVariableInDifferentPath/endpointPath',
        },
        body: 'valid body (string)',
      };

      it('passes', () => {
        expect(res).toSatisfyApiSpec();
      });

      it('fails when using .not', () => {
        const assertion = () => expect(res).not.toSatisfyApiSpec();
        expect(assertion).toThrow();
      });
    });

    describe('res.req.path matches a server with server variables, but matches no endpoint paths', () => {
      const res = {
        status: 200,
        req: {
          method: 'GET',
          path: '/defaultValueOfVariableInPath/nonExistentEndpointPath',
        },
        body: 'valid body (string)',
      };

      it('fails', () => {
        const assertion = () => expect(res).toSatisfyApiSpec();
        expect(assertion).toThrow();
      });

      it('passes when using .not', () => {
        expect(res).not.toSatisfyApiSpec();
      });
    });
  });
});
