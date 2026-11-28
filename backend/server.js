/**
 * Birdy's entry point.
 *
 * Before setup (no config.json in the data folder) it serves only the setup wizard (setupApp.js).
 * Once the wizard has written the settings, or on any later start, it runs the dashboard (app.js).
 * The settings are loaded first because the dashboard's modules read them as they load.
 *
 * Either way, once it is listening it tells the launcher this version started (an update that
 * never gets this far is undone: deploy/birdy-run, services/updates.js).
 */

import { isConfigured } from './config/site.js';
import { getUpdater } from './services/updates.js';

async function startDashboard() {
  const { start } = await import('./app.js');
  await start();
  getUpdater().startChecks();
}

if (isConfigured()) {
  await startDashboard();
} else {
  const { startSetup } = await import('./setupApp.js');
  await startSetup({ onDone: startDashboard });
}
getUpdater().confirmStart();
