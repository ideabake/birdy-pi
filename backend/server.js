/**
 * Birdy's entry point.
 *
 * Before setup (no config.json in the data folder) it serves only the setup wizard (setupApp.js).
 * Once the wizard has written the settings, or on any later start, it runs the dashboard (app.js).
 * The settings are loaded first because the dashboard's modules read them as they load.
 */

import { isConfigured } from './config/site.js';

if (isConfigured()) {
  const { start } = await import('./app.js');
  await start();
} else {
  const { startSetup } = await import('./setupApp.js');
  await startSetup({
    onDone: async () => {
      const { start } = await import('./app.js');
      await start();
    },
  });
}
