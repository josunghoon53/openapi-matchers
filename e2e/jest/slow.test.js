const { writeFileSync } = require('node:fs');

// Only runs when e2e/run.mjs interrupts the run: it says it started, then waits to be stopped.
(process.env.OM_READY_FILE ? it : it.skip)('waits until the run is interrupted', async () => {
  writeFileSync(process.env.OM_READY_FILE, '');
  await new Promise((resolve) => setTimeout(resolve, 10_000));
}, 20_000);
