/**
 * Setup mode: what Birdy serves before it has any settings. Only the wizard (the built frontend)
 * and the few endpoints it needs; none of the dashboard's modules are loaded.
 *   GET  /api/config            { configured: false }
 *   GET  /api/setup/detect      what was found of BirdNET-Pi on this machine, with checks
 *   POST /api/setup/ebird-test  { apiKey, lat, lng }
 *   POST /api/setup/finish      the wizard's form: writes the settings, then the dashboard starts
 */

import express from 'express';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { reloadSiteConfig } from './config/site.js';
import { detectBirdnet, testEbird, saveSettings, saveSpotters, SetupInputError } from './services/setup.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

export function startSetup({ onDone }) {
  const app = express();
  const PORT = process.env.PORT || 3001;
  const HOST = process.env.HOST || '127.0.0.1';
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/config', (req, res) => res.json({ configured: false }));
  app.get('/api/setup/detect', (req, res) => res.json(detectBirdnet()));
  app.post('/api/setup/ebird-test', async (req, res) => {
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    if (!apiKey) return res.status(400).json({ error: 'Paste your eBird key first' });
    res.json(await testEbird({ apiKey, lat: Number(req.body?.lat), lng: Number(req.body?.lng) }));
  });

  let server;
  let finished = false;
  app.post('/api/setup/finish', (req, res) => {
    if (finished) return res.status(409).json({ error: 'Setup has already finished' });
    try {
      const detected = detectBirdnet();
      if (!detected.ok) return res.status(400).json({ error: detected.checks.find((c) => !c.ok && c.level === 'error').message });
      saveSpotters(Array.isArray(req.body?.spotters) ? req.body.spotters : []);
      saveSettings(req.body, { existing: null, detected });
    } catch (error) {
      if (error instanceof SetupInputError) return res.status(400).json({ error: error.message });
      console.error('[Setup]', error);
      return res.status(500).json({ error: 'Could not save the settings' });
    }
    finished = true;
    res.json({ ok: true });
    // Hand the port over to the dashboard, in this same process
    setTimeout(() => {
      server.closeAllConnections?.();
      server.close(async () => {
        reloadSiteConfig();
        try { await onDone(); } catch (error) { console.error('[Setup] Dashboard failed to start:', error); process.exit(1); }
      });
    }, 300);
  });

  const frontendPath = join(__dirname, '..', 'frontend', 'dist');
  app.use(express.static(frontendPath));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Birdy is not set up yet', setup: true }));
  app.get('*', (req, res) => res.sendFile(join(frontendPath, 'index.html')));

  return new Promise((resolve) => {
    server = app.listen(PORT, HOST, () => {
      console.log(`Birdy is waiting to be set up: open http://${HOST === '0.0.0.0' ? 'this-machine' : HOST}:${PORT}`);
      resolve();
    });
  });
}
