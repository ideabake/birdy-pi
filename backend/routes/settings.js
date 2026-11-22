/**
 * Settings for a running dashboard.
 *   GET  /api/settings            the settings (keys never leave the server), people, background jobs
 *   PUT  /api/settings            save and restart (most settings are read as the server starts)
 *   PUT  /api/settings/spotters   who's watching: takes effect at once
 *   POST /api/settings/ebird-test { apiKey?, lat, lng } → county found from nearby hotspots
 *   POST /api/settings/jobs/:name run a background job again
 * publicConfig() is GET /api/config: what every page needs to know (name, people, which features are on).
 */

import express from 'express';
import { getSiteConfig } from '../config/site.js';
import { saveSettings, saveSpotters, settingsView, testEbird, readSpotters, SetupInputError } from '../services/setup.js';
import { jobStatus, runJob } from '../services/jobs.js';

const router = express.Router();

export function publicConfig(extra = {}) {
  const cfg = getSiteConfig();
  return {
    configured: true,
    siteName: cfg?.siteName ?? 'Birdy',
    spotters: readSpotters(),
    features: {
      ebird: Boolean(process.env.EBIRD_API_KEY && process.env.EBIRD_COUNTY),
      push: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
      liveStream: Boolean(process.env.BIRDNET_STREAM_URL),
    },
    county: cfg?.ebird?.county ? { code: cfg.ebird.county, name: cfg.ebird.countyName, radiusKm: cfg.ebird.radiusKm } : null,
    ...extra,
  };
}

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (error instanceof SetupInputError) return res.status(400).json({ error: error.message });
    console.error('[Settings]', error);
    res.status(500).json({ error: 'Could not save the settings' });
  }
};

router.get('/', (req, res) => res.json({ settings: settingsView(), jobs: jobStatus() }));

router.put('/', handle((req, res) => {
  saveSettings(req.body);
  if (Array.isArray(req.body.spotters)) saveSpotters(req.body.spotters);
  res.json({ ok: true, restarting: true });
  // Location, eBird and paths are read as modules load: exit and let the service manager start us again
  setTimeout(() => process.exit(0), 300);
}));

router.put('/spotters', handle((req, res) => {
  res.json({ spotters: saveSpotters(req.body?.spotters) });
}));

router.post('/ebird-test', handle(async (req, res) => {
  const cfg = getSiteConfig();
  const apiKey = (typeof req.body?.apiKey === 'string' && req.body.apiKey.trim()) || cfg?.ebird?.apiKey;
  if (!apiKey) return res.status(400).json({ error: 'Paste your eBird key first' });
  res.json(await testEbird({ apiKey, lat: Number(req.body?.lat), lng: Number(req.body?.lng) }));
}));

router.post('/jobs/:name', (req, res) => {
  res.status(runJob(req.params.name) ? 202 : 409).json({ jobs: jobStatus() });
});

export default router;
