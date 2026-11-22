/**
 * Share cards: POST /api/share/card {kind, shape, look, data} → image/png.
 * See services/shareCard/render.js. Bad input is a 400 with a JSON reason.
 */

import express from 'express';
import { renderCard, ShareInputError } from '../services/shareCard/render.js';

const router = express.Router();
const MAX_BODY = 64 * 1024;

router.post('/card', async (req, res) => {
  if (Number(req.get('content-length') || 0) > MAX_BODY) return res.status(413).json({ error: 'Request too large' });
  try {
    const png = await renderCard(req.body);
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'no-store');
    res.send(png);
  } catch (err) {
    if (err instanceof ShareInputError) return res.status(400).json({ error: err.message });
    console.error('Share card failed:', err);
    res.status(500).json({ error: 'Could not draw the card' });
  }
});

export default router;
