import { expect, it } from 'vitest';

// Only runs when a test wants a failing run, for example to stop it early with --bail.
it.runIf(process.env.OM_FAIL_CHECK)('fails', () => {
  expect(1).toBe(2);
});
