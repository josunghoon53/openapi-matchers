import { lowerCaseHeaders } from '../response/normalize-response.js';
import { fromFetch } from '../response/read-response.js';
import type { NormalizedResponse } from '../types.js';
import { checkResponse } from './check-response.js';
import { formatMockViolations, type MockViolation } from './failure-message.js';
import { getState } from './state.js';

/** The part of an MSW setupServer() result that is used: its life-cycle events. */
export interface MswEventSource {
  events: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    on(type: string, listener: (event: any) => void): unknown;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    removeListener(type: string, listener: (event: any) => void): unknown;
  };
}

export interface ValidateMswOptions {
  /** What to do with a mocked response whose path the spec does not document. Default 'skip'. */
  unknownPaths?: 'skip' | 'fail';
}

/** What the test runner gives: where to report and which test is running. */
export interface TestHooks {
  afterEach(fn: () => Promise<void>): void;
  afterAll(fn: () => Promise<void>): void;
  currentTest(): string | undefined;
}

export class OpenApiMockError extends Error {
  override name = 'OpenApiMockError';
}

interface Collected extends Omit<MockViolation, 'requestedIn'> {
  startedIn: string | undefined;
}

interface RequestEvent {
  request: Request;
}

interface MockedEvent extends RequestEvent {
  response: Response;
}

/** How long a mocked body may take to arrive before it is given up on. */
const BODY_TIMEOUT_MS = 2000;

/**
 * Checks every response an MSW handler returns against the spec of setupOpenApi(). The mismatches
 * fail the test in afterEach, since an error thrown in an MSW listener does not reach the test.
 */
export function watchMswResponses(server: MswEventSource, options: ValidateMswOptions, hooks: TestHooks): void {
  getState('validateMswResponses');
  const unknownPaths = options.unknownPaths ?? 'skip';
  // MSW passes the same Request instance to request:start and response:mocked.
  const startedIn = new WeakMap<Request, string | undefined>();
  const pending = new Set<Promise<void>>();
  const collected: Collected[] = [];
  const crashes: Array<{ error: OpenApiMockError; startedIn: string | undefined }> = [];

  const onStart = ({ request }: RequestEvent) => {
    startedIn.set(request, hooks.currentTest());
  };
  // response:mocked comes after request:end in MSW, so the test name is taken from request:start.
  const onMocked = ({ request, response }: MockedEvent) => {
    // A handler that throws gets a 500 from MSW, which reports the handler error itself.
    if (response.status === 500 && response.statusText === 'Unhandled Exception') return;

    const test = startedIn.get(request);
    startedIn.delete(request);
    const task = check(request, response, test).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      crashes.push({
        error: new OpenApiMockError(`Could not check the MSW mock response of ${request.method.toUpperCase()} ${request.url}: ${reason}`, {
          cause: error,
        }),
        startedIn: test,
      });
    });
    pending.add(task);
    void task.finally(() => pending.delete(task));
  };

  async function check(request: Request, response: Response, test: string | undefined): Promise<void> {
    const state = getState('validateMswResponses');
    const streaming = isEventStream(response.headers.get('content-type'));
    const normalized: NormalizedResponse = streaming
      ? {
          method: request.method.toUpperCase(),
          url: request.url,
          status: response.status,
          headers: lowerCaseHeaders(Object.fromEntries(response.headers.entries())),
          body: undefined,
        }
      : // A mocked Response has an empty url, so the request gives it.
        { ...(await readWithTimeout(response.clone(), request.method)), url: request.url };

    const outcome = checkResponse(state, normalized);
    if (outcome.kind !== 'checked') return;

    // A stream may never end, so its body is not read and not checked.
    const errors = outcome.result.errors.filter((error) => !streaming || error.kind !== 'body');
    if (errors.length === 0) return;
    if (unknownPaths === 'skip' && errors.every((error) => error.kind === 'path')) return;

    collected.push({ response: normalized, errors, startedIn: test });
  }

  async function report(final = false): Promise<void> {
    while (pending.size > 0) await Promise.all([...pending]);

    const found = collected.splice(0);
    const failed = crashes.splice(0);
    if (found.length === 0 && failed.length === 0) return;
    const current = hooks.currentTest();
    const named = (test: string | undefined) => test !== undefined && (final || test !== current);
    if (found.length === 0 && failed.length === 1 && !named(failed[0]!.startedIn)) throw failed[0]!.error;

    const violations =
      found.length === 0
        ? []
        : [
            formatMockViolations(
              found.map(({ startedIn: test, ...violation }) =>
                named(test) ? { ...violation, requestedIn: test } : violation,
              ),
            ),
          ];
    const crashMessages = failed.map(({ error, startedIn: test }) => (named(test) ? `${error.message}\n  requested in: ${test}` : error.message));
    throw new OpenApiMockError([...violations, ...crashMessages].join('\n\n'), { cause: failed[0]?.error });
  }

  server.events.on('request:start', onStart);
  server.events.on('response:mocked', onMocked);
  // Vitest passes (context, suite) to an afterEach callback, so report() must not take them.
  hooks.afterEach(() => report());
  hooks.afterAll(async () => {
    server.events.removeListener('request:start', onStart);
    server.events.removeListener('response:mocked', onMocked);
    await report(true);
  });
}

function isEventStream(contentType: string | null): boolean {
  return (contentType ?? '').split(';')[0]!.trim().toLowerCase() === 'text/event-stream';
}

const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;

/** Rejects when a body that never ends is read, so that the test is told instead of hanging. */
function readWithTimeout(clone: Response, method: string): Promise<NormalizedResponse> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = realSetTimeout(() => {
      // Stops reading the clone; the response the app gets is not affected.
      void clone.body?.cancel().catch(() => undefined);
      reject(new Error(`body did not finish within ${BODY_TIMEOUT_MS} ms`));
    }, BODY_TIMEOUT_MS);
  });
  return Promise.race([fromFetch(clone, { method }), timeout]).finally(() => realClearTimeout(timer));
}
