// Type check only: an MSW 2.x server passes for validateMswResponses without a cast.
import { setupServer } from 'msw/node';
import { validateMswResponses } from 'openapi-matchers/jest';

validateMswResponses(setupServer(), { unknownPaths: 'fail' });
// @ts-expect-error unknownPaths is 'skip' or 'fail'
validateMswResponses(setupServer(), { unknownPaths: 'warn' });
