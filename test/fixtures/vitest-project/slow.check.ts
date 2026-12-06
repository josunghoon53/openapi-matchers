import { writeFileSync } from 'node:fs';

import { it } from 'vitest';

// Only runs when a test wants to interrupt the run: it says it started, then waits to be stopped.
it.runIf(process.env.OM_READY_FILE)('waits until the run is interrupted', async () => {
  writeFileSync(process.env.OM_READY_FILE as string, '');
  await new Promise((resolve) => setTimeout(resolve, 10_000));
});
