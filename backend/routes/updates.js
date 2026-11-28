/**
 * Updates from the page (services/updates.js).
 *   GET  /api/updates          this version, the latest release, and an install in progress
 *   POST /api/updates/check    look for a newer release now
 *   POST /api/updates/install  install the latest release, then restart
 * The POSTs need the header `X-Birdy: 1`. A page on another site cannot send it (a custom header
 * needs a CORS preflight, and this server allows no other origin), so it cannot start an install.
 */

import express from 'express';
import { getUpdater, UpdateError } from '../services/updates.js';

export function updatesRouter(updater = getUpdater()) {
  const router = express.Router();
  const ownPage = (req, res, next) => (req.get('X-Birdy') === '1' ? next() : res.status(403).json({ error: 'Not allowed' }));

  router.get('/', (req, res) => res.json(updater.status()));

  router.post('/check', ownPage, async (req, res) => res.json(await updater.checkForUpdate()));

  router.post('/install', ownPage, (req, res) => {
    try {
      res.status(202).json(updater.installUpdate());
    } catch (error) {
      if (error instanceof UpdateError) return res.status(409).json({ error: error.message });
      console.error('[Updates]', error);
      res.status(500).json({ error: 'Could not start the update' });
    }
  });

  return router;
}

export default updatesRouter;
