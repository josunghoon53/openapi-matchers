import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { keepUntilExit, removeNow } from '../../src/coverage/cleanup.js';

/** Stands in for `process`: the same listener methods, and a kill that only records the call. */
class FakeProcess extends EventEmitter {
  readonly pid = 4242;
  readonly kill = vi.fn();
}

const scratch = () => mkdtempSync(join(tmpdir(), 'om-cleanup-test-'));

describe('keepUntilExit', () => {
  it('removes the directory when the process exits', () => {
    const target = new FakeProcess();
    const directory = scratch();

    keepUntilExit(directory, target);
    target.emit('exit', 0);

    expect(existsSync(directory)).toBe(false);
  });

  it('on a signal nothing else handles, removes the directory and sends the signal again', () => {
    const target = new FakeProcess();
    const directory = scratch();

    keepUntilExit(directory, target);
    target.emit('SIGTERM', 'SIGTERM');

    expect(existsSync(directory)).toBe(false);
    // Its own listeners are gone, so the signal now ends the process as it would have without them.
    expect(target.listenerCount('SIGTERM')).toBe(0);
    expect(target.listenerCount('exit')).toBe(0);
    expect(target.kill).toHaveBeenCalledWith(4242, 'SIGTERM');
  });

  it('leaves a signal to the runner that already handles it, and cleans up on exit', () => {
    const target = new FakeProcess();
    const directory = scratch();
    target.once('SIGINT', () => {});

    keepUntilExit(directory, target);
    target.emit('SIGINT', 'SIGINT');

    expect(existsSync(directory)).toBe(true);
    expect(target.kill).not.toHaveBeenCalled();

    target.emit('exit', 130);
    expect(existsSync(directory)).toBe(false);
  });

  it('leaves a signal to a handler added later', () => {
    const target = new FakeProcess();
    const directory = scratch();

    keepUntilExit(directory, target);
    target.on('SIGINT', () => {});
    target.emit('SIGINT', 'SIGINT');

    expect(existsSync(directory)).toBe(true);
    expect(target.kill).not.toHaveBeenCalled();
  });
});

describe('removeNow', () => {
  it('removes the directory and the listeners', () => {
    const target = new FakeProcess();
    const directory = scratch();

    keepUntilExit(directory, target);
    removeNow(directory);

    expect(existsSync(directory)).toBe(false);
    expect(target.eventNames()).toEqual([]);
  });

  it('removes a directory that was not kept', () => {
    const directory = scratch();
    removeNow(directory);
    expect(existsSync(directory)).toBe(false);
  });
});
