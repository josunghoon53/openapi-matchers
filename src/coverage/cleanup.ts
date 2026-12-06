import { renameSync, rmSync } from 'node:fs';

/** The parts of `process` that the cleanup uses, so tests can pass a stand-in. */
export interface ProcessLike extends Pick<NodeJS.EventEmitter, 'on' | 'off' | 'listenerCount'> {
  readonly pid: number;
  kill(pid: number, signal: NodeJS.Signals): unknown;
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

// The Jest global setup and teardown can load this module twice, so the listeners are kept on globalThis.
const registryKey = Symbol.for('openapi-matchers.coverage-cleanup');
const globals = globalThis as { [registryKey]?: Map<string, () => void> };
const registry = (globals[registryKey] ??= new Map());

/**
 * Removes the directory when the process ends before the report removes it, for example after
 * Ctrl+C or a crash. A signal that the runner handles is left to the runner: it ends the process
 * with `process.exit`, and the exit listener removes the directory. A signal that nothing handles
 * would end the process without an exit event, so this removes the directory and sends the signal
 * again, which then ends the process the way it would have.
 */
export function keepUntilExit(directory: string, target: ProcessLike = process): void {
  const remove = () => {
    // The process is ending: a failure here has nowhere to go, and must not change how it ends.
    try {
      removeDirectory(directory);
    } catch {}
  };
  // Only signals that nothing listened to yet: a runner's own once() listener is gone by the
  // time ours would run, so ours could not tell that the runner is already handling it.
  const signals = SIGNALS.filter((signal) => target.listenerCount(signal) === 0);

  const stop = () => {
    target.off('exit', remove);
    for (const signal of signals) target.off(signal, onSignal);
    registry.delete(directory);
  };
  const onSignal = (signal: NodeJS.Signals) => {
    // A handler added later decides what the signal does; the exit listener still cleans up.
    if (target.listenerCount(signal) > 1) return;
    stop();
    remove();
    target.kill(target.pid, signal);
  };

  target.on('exit', remove);
  for (const signal of signals) target.on(signal, onSignal);
  registry.set(directory, stop);
}

/** Removes the directory now and stops watching the process for it. */
export function removeNow(directory: string): void {
  registry.get(directory)?.();
  removeDirectory(directory);
}

/**
 * When the process is stopped, workers can still be writing their files, and a file written
 * between listing the directory and removing it fails the removal with ENOTEMPTY. Workers write
 * by path, so after a rename nothing new can land in the directory. Where the rename fails,
 * for example on Windows while a file is open, the directory is removed in place.
 */
function removeDirectory(directory: string): void {
  const removing = `${directory}.removing`;
  try {
    renameSync(directory, removing);
  } catch {
    rmSync(directory, { recursive: true, force: true });
    return;
  }
  rmSync(removing, { recursive: true, force: true });
}
