import { lowerCaseHeaders } from '../response/normalize-response.js';
import { fromFetch } from '../response/read-response.js';
import type { NormalizedResponse } from '../types.js';
import { checkResponse } from './check-response.js';
import { formatMockViolations, type MockViolation } from './failure-message.js';
import { getState } from './state.js';

/** The part of an MSW setupServer() or setupWorker() result that is used: its life-cycle events. */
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
  requestId: string;
}

interface MockedEvent extends RequestEvent {
  response: Response;
}

/**
 * Checks every response an MSW handler returns against the spec of setupOpenApi(). The mismatches
 * fail the test in afterEach, since an error thrown in an MSW listener does not reach the test.
 */
export function watchMswResponses(server: MswEventSource, options: ValidateMswOptions, hooks: TestHooks): void {
  getState('validateMswResponses');
  const unknownPaths = options.unknownPaths ?? 'skip';
  const startedIn = new Map<string, string | undefined>();
  const pending = new Set<Promise<void>>();
  const collected: Collected[] = [];
  const crashes: unknown[] = [];

  const onStart = ({ requestId }: RequestEvent) => {
    startedIn.set(requestId, hooks.currentTest());
  };
  // response:mocked comes after request:end in MSW, so the test name is taken here and not at request:end.
  const onMocked = ({ request, requestId, response }: MockedEvent) => {
    const test = startedIn.get(requestId);
    startedIn.delete(requestId);
    const task = check(request, response, test).catch((error: unknown) => {
      crashes.push(error);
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
        { ...(await fromFetch(response.clone(), { method: request.method })), url: request.url };

    const outcome = checkResponse(state, normalized);
    if (outcome.kind !== 'checked') return;

    // A stream may never end, so its body is not read and not checked.
    const errors = outcome.result.errors.filter((error) => !streaming || error.kind !== 'body');
    if (errors.length === 0) return;
    if (unknownPaths === 'skip' && errors.every((error) => error.kind === 'path')) return;

    collected.push({ response: normalized, errors, startedIn: test });
  }

  async function report(): Promise<void> {
    while (pending.size > 0) await Promise.all([...pending]);

    const crash = crashes.splice(0)[0];
    if (crash !== undefined) throw crash;

    const found = collected.splice(0);
    if (found.length === 0) return;

    const current = hooks.currentTest();
    throw new OpenApiMockError(
      formatMockViolations(
        found.map(({ startedIn: test, ...violation }) => (test !== undefined && test !== current ? { ...violation, requestedIn: test } : violation)),
      ),
    );
  }

  server.events.on('request:start', onStart);
  server.events.on('response:mocked', onMocked);
  hooks.afterEach(report);
  hooks.afterAll(async () => {
    server.events.removeListener('request:start', onStart);
    server.events.removeListener('response:mocked', onMocked);
    startedIn.clear();
    await report();
  });
}

function isEventStream(contentType: string | null): boolean {
  return (contentType ?? '').split(';')[0]!.trim().toLowerCase() === 'text/event-stream';
}
