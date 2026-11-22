/**
 * Learning routes (services/learning/*): quizzes on the garden's birds, by ear and by eye.
 *
 *   GET  /api/learning/overview?person=alex     the person's units, what is due, stickers, XP
 *   GET  /api/learning/league                    this week's XP per person, and last week's winner
 *   POST /api/learning/round                     { person, unit? | mode?: review | tricky | morning } → the round's steps
 *   POST /api/learning/round/finish              { person, unit?, met: [sci], answers: [{ scientificName, skill, kind, correct, chosen?, clipId? }] }
 *   GET  /api/learning/clip/:id                  a recording (mp3, Range), by opaque id
 *   GET  /api/learning/spectrogram/:id           the Pi's spectrogram of that recording (png)
 *   GET  /api/learning/photo/:id                 a cached iNaturalist photo
 *   POST /api/learning/clip/:id/flag             { person? }: a bad recording; deleted for good
 *   POST /api/learning/photo/:id/flag            { person? }: a bad photo; deleted for good
 *   GET  /api/learning/credits                   who took the photos, and their licences
 *
 * Media URLs carry ids, never a species name: the URL must not give the answer away.
 */

import express from 'express';
import { existsSync } from 'node:fs';
import { overview, startRound, finishRound, league, personOf, LearningError, MODES } from '../services/learning/rounds.js';
import { clipIndex, photoIndex, findClip, rejectClip, rejectPhoto } from '../services/learning/media.js';
import { loadCurriculum } from '../services/learning/curriculum.js';
import { logClipFlag } from '../services/learning/store.js';

const router = express.Router();

const CLIP_ID = /^[0-9a-f]{12}$/;
const PHOTO_ID = /^\d{1,15}$/;
const MEDIA_CACHE = { maxAge: '7d', immutable: true };

/** Run a handler; a LearningError becomes its status, anything else a logged 500. */
const handle = (what, fn) => (req, res) => {
  try {
    fn(req, res);
  } catch (error) {
    if (error instanceof LearningError) return res.status(error.status).json({ error: error.message });
    console.error(`Error ${what}:`, error);
    res.status(500).json({ error: `Failed ${what}` });
  }
};

router.param('clipId', (req, res, next, value) => {
  if (!CLIP_ID.test(value)) return res.status(400).json({ error: 'Invalid clip id' });
  next();
});

router.get('/overview', handle('loading the learning overview', (req, res) => {
  res.json(overview(String(req.query.person ?? '')));
}));

router.get('/league', handle('loading the league', (req, res) => {
  res.json(league());
}));

router.post('/round', handle('starting a round', (req, res) => {
  const b = req.body ?? {};
  if (b.unit != null && (typeof b.unit !== 'string' || b.unit.length > 40)) return res.status(400).json({ error: 'Invalid unit' });
  if (b.mode != null && !MODES.includes(b.mode)) return res.status(400).json({ error: 'Invalid mode' });
  res.json(startRound(String(b.person ?? ''), { unit: b.unit ?? null, mode: b.mode ?? null }));
}));

router.post('/round/finish', handle('saving the round', (req, res) => {
  const b = req.body ?? {};
  res.status(201).json(finishRound(String(b.person ?? ''), b));
}));

function sendMedia(res, path, type) {
  if (!path || !existsSync(path)) return res.status(404).json({ error: 'Not found' });
  // res.sendFile answers Range requests, which Safari needs before it will play audio
  res.type(type).sendFile(path, MEDIA_CACHE, (error) => {
    if (error && !res.headersSent) res.status(error.status ?? 500).json({ error: 'Could not send the file' });
  });
}

router.get('/clip/:clipId', (req, res) => sendMedia(res, findClip(req.params.clipId)?.path, 'audio/mpeg'));
router.get('/spectrogram/:clipId', (req, res) => sendMedia(res, findClip(req.params.clipId)?.png, 'image/png'));
router.get('/photo/:photoId', (req, res) => {
  if (!PHOTO_ID.test(req.params.photoId)) return res.status(400).json({ error: 'Invalid photo id' });
  sendMedia(res, photoIndex().byId.get(req.params.photoId)?.path, 'image/jpeg');
});

router.post('/clip/:clipId/flag', handle('flagging the recording', (req, res) => {
  const person = req.body?.person != null ? personOf(String(req.body.person)).id : null;
  const gone = rejectClip(req.params.clipId);
  if (!gone) return res.status(404).json({ error: 'No such recording' });
  logClipFlag({ clipId: req.params.clipId, fileName: gone.fileName, sci: gone.scientificName, person });
  res.json({ ok: true });
}));

router.post('/photo/:photoId/flag', handle('flagging the photo', (req, res) => {
  if (!PHOTO_ID.test(req.params.photoId)) return res.status(400).json({ error: 'Invalid photo id' });
  const person = req.body?.person != null ? personOf(String(req.body.person)).id : null;
  const gone = rejectPhoto(req.params.photoId);
  if (!gone) return res.status(404).json({ error: 'No such photo' });
  console.log(`[Learning] Photo ${gone.id} of ${gone.scientificName} flagged${person ? ` by ${person}` : ''}`);
  res.json({ ok: true });
}));

router.get('/credits', handle('loading the credits', (req, res) => {
  const names = loadCurriculum().species;
  const photos = [...photoIndex().bySpecies].map(([scientificName, list]) => ({
    scientificName,
    name: names.get(scientificName)?.name ?? scientificName,
    photos: list.map((p) => ({ id: p.id, attribution: p.attribution, licence: p.licence, page: p.page })),
  })).sort((a, b) => a.name.localeCompare(b.name));
  // Reference recordings from xeno-canto, credited wherever they could be played
  const recordings = [...clipIndex().bySpecies].flatMap(([scientificName, list]) => list.filter((c) => c.credit).map((c) => ({
    scientificName, name: names.get(scientificName)?.name ?? scientificName, ...c.credit,
  }))).sort((a, b) => a.name.localeCompare(b.name));
  res.json({ source: 'iNaturalist', photos, recordings });
}));

export default router;
