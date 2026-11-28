/**
 * The dashboard itself (server.js starts this once setup is done; before that it starts setupApp.js).
 * 
 * Serves the dashboard for a BirdNET-Pi's detections.
 */

import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// Import our route handlers
import detectionsRouter from './routes/detections.js';
import imagesRouter from './routes/images.js';
import audioRouter from './routes/audio.js';
import weatherRouter from './routes/weather.js';
import speciesRouter from './routes/species.js';
import playlistRouter from './routes/playlist.js';
import watchlistRouter from './routes/watchlist.js';
import notificationsRouter from './routes/notifications.js';
import { checkEvents } from './services/notifications.js';
import { sendPending } from './services/push.js';
import phenologyRouter from './routes/phenology.js';
import seriesRouter from './routes/series.js';
import { todayRouter, insightsRouter } from './routes/overview.js';
import shareRouter from './routes/share.js';
import updatesRouter from './routes/updates.js';
import likelihoodRouter from './routes/likelihood.js';
import sightingsRouter from './routes/sightings.js';
import learningRouter from './routes/learning.js';
import { learningHealth } from './services/learning/media.js';
import { startDerivedRefresh } from './services/derived.js';

import { startScheduler, isSchedulerEnabled } from './scheduler.js';
import { clipArchiveHealth } from './services/clipArchive.js';
import { getDatabase, requireBirdnetDbPath } from './db.js';
import { statSync } from 'fs';

// Import the species filter service
import { initSpeciesFilter, getFilterStats } from './services/speciesFilter.js';
import settingsRouter, { publicConfig } from './routes/settings.js';
import { startDetectionsSync, syncState } from './services/detectionsSync.js';
import { refreshDerived } from './services/derived.js';
import { startJobs } from './services/jobs.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Create the Express app
const app = express();
const PORT = process.env.PORT || 3001;
// Listen on loopback only by default: Tailscale serve proxies to localhost, and there is no auth.
// Set HOST=0.0.0.0 in .env to expose the dashboard on the LAN as well.
const HOST = process.env.HOST || '127.0.0.1';

// Middleware setup
// - cors: allows the frontend to make requests to this server
// - express.json: parses incoming JSON data
// Same-origin only: the built frontend is served from here, so no other site may call the API
app.use(cors({ origin: false }));
app.use(express.json({ limit: '6mb' })); // room for a few avatar photos from Settings

// Nothing is built until the first copy of BirdNET-Pi's detections is in place
let ready = false;
app.get('/api/config', (req, res) => res.json(publicConfig({ ready, sync: syncState() })));
app.use('/api/settings', settingsRouter);
app.use('/api/updates', updatesRouter()); // before the gate: an update must not wait for the first build
app.use('/avatars', express.static(process.env.AVATARS_DIR, { maxAge: '1h' }));
app.use('/api', (req, res, next) => {
  if (ready || req.path === '/health') return next();
  res.status(503).json({ error: 'Getting ready', sync: syncState() });
});

// Mount the route handlers
// - /api/detections: endpoints for bird detection data
// - /api/images: endpoints for bird images from Wikipedia
// - /api/audio: endpoints for bird call recordings
// - /api/weather: endpoints for weather data from Open-Meteo
// - /api/species: endpoints for species info from iNaturalist
// - /api/playlist: endpoints for playlist generation
// - /api/watchlist: endpoints for managing the species watchlist
app.use('/api/detections', detectionsRouter);
app.use('/api/images', imagesRouter);
app.use('/api/audio', audioRouter);
app.use('/api/weather', weatherRouter);
app.use('/api/species', speciesRouter);
app.use('/api/playlist', playlistRouter);
app.use('/api/watchlist', watchlistRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/phenology', phenologyRouter);
app.use('/api/series', seriesRouter);
app.use('/api/today', todayRouter);
app.use('/api/insights', insightsRouter);
app.use('/api/share', shareRouter);
app.use('/api/likelihood', likelihoodRouter);
app.use('/api/sightings', sightingsRouter);
app.use('/api/learning', learningRouter);

// Health check: is the server up, and how fresh is the birds.db mirror?
// snapshotAgeSeconds = time since the sync last verified the snapshot against the Pi
// (backend/sync/pull-birdnet.sh touches last_ok next to birds.db on every good run).
const STALE_AFTER_SECONDS = 180;
app.get('/api/health', (req, res) => {
  const result = { status: 'ok', scheduler: isSchedulerEnabled() };
  try {
    const dbPath = requireBirdnetDbPath();
    let verifiedAt;
    try {
      verifiedAt = statSync(join(dirname(dbPath), 'last_ok')).mtime;
    } catch {
      verifiedAt = statSync(dbPath).mtime;
    }
    result.snapshotVerifiedAt = verifiedAt.toISOString();
    result.snapshotAgeSeconds = Math.round((Date.now() - verifiedAt.getTime()) / 1000);
    const last = getDatabase()
      .prepare("SELECT Date, Time FROM detections ORDER BY Date DESC, Time DESC LIMIT 1")
      .get();
    result.lastDetection = last ? `${last.Date} ${last.Time}` : null;
    if (result.snapshotAgeSeconds > STALE_AFTER_SECONDS) result.status = 'stale';
    // The nightly clip keeper (services/clipArchive.js): reported, but doesn't change status
    result.clipArchive = clipArchiveHealth();
    // Learning's own recordings and photos (services/learning/media.js): reported only
    result.learning = learningHealth();
    // The likelihood filter: eBird feed and history, and how much is held back
    result.likelihood = getFilterStats();
  } catch (error) {
    result.status = 'error';
    result.error = error.message;
  }
  res.status(result.status === 'error' ? 503 : 200).json(result);
});

// Serve the frontend static files (for production deployment)
// The frontend is built and placed in ../frontend/dist
const frontendPath = join(__dirname, '..', 'frontend', 'dist');
app.use(express.static(frontendPath));

// Unknown API paths are real 404s, not the SPA shell
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found', path: req.originalUrl });
});

// For any non-API routes, serve the frontend's index.html
// This allows client-side routing to work properly
app.get('*', (req, res) => {
  res.sendFile(join(frontendPath, 'index.html'));
});

// Last-resort error handler: JSON with a real status (e.g. malformed JSON bodies -> 400)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('Unhandled error:', err);
  if (res.headersSent) return res.end();
  res.status(status).json({ error: status >= 500 ? 'Internal server error' : err.message });
});

/** Start the dashboard. Resolves once it is listening; the first copy and build go on after that. */
export function start() {
  return new Promise((resolveStart) => {
    app.listen(PORT, HOST, async () => {
      console.log(`Birdy running on http://${HOST}:${PORT}`);
      resolveStart();

      // 1. Birdy's own copy of the detections (services/detectionsSync.js). A reconcile that
      //    changed past days rebuilds the derived tables, which otherwise build each past day once.
      const sync = await startDetectionsSync({
        onReconciled: () => {
          try { refreshDerived({ full: true }); } catch (error) { console.error('[Derived] Rebuild failed:', error.message); }
        },
      });

      // 2. eBird feed for the likelihood filter (skipped without a key)
      await initSpeciesFilter();

      // 3. Derived tables (a full build on first run), then birds of note and push after each refresh
      startDerivedRefresh(isSchedulerEnabled() ? () => {
        checkEvents();
        sendPending().catch((error) => console.error('[Push] Failed:', error.message));
      } : null);
      ready = true;

      // 4. Clip keeper, weather, nightly reconcile; one-off background jobs (eBird history, photos)
      startScheduler({ reconcile: sync.reconcileNow });
      if (isSchedulerEnabled()) startJobs();
    });
  });
}
