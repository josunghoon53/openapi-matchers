// Type check only: the matchers on the @types/jest global expect and on @jest/globals.
import { expect as jestGlobalsExpect } from '@jest/globals';
import 'openapi-matchers/jest';

expect({}).toSatisfyApiSpec();
expect({}).not.toSatisfySchemaInApiSpec('Pet', { strict: true });
jestGlobalsExpect({}).toSatisfyApiSpec({ strict: false });
// @ts-expect-error the schema name is required
expect({}).toSatisfySchemaInApiSpec();
