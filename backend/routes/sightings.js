/**
 * Sightings routes (services/sightings.js): birds you saw with your own eyes.
 *
 *   GET    /api/sightings/spotters            who can log a sighting (spotters.json in the data folder)
 *   GET    /api/sightings/league?period=all   family league table: month | year | all
 *   GET    /api/sightings?species=Turdus merula   that species' log, newest first, with total and lastSeen
 *                                             (no species: the latest sightings of every species)
 *   POST   /api/sightings                     { scientificName, commonName?, spotters: [id], date?, time?, note?, count? }
 *   PATCH  /api/sightings/:id                 { spotters?, note?, count?, date?, time? }
 *   DELETE /api/sightings/:id
 *
 * A sighting shows that species on that day in the likelihood filter, so any write that changes
 * the sighted species-days rescores (refreshDerived, about two seconds).
 */

import express from 'express';
import { refreshDerived } from '../services/derived.js';
import {
  getSpotters, leagueOf, addSighting, updateSighting, deleteSighting, getSighting, listSightings, sightedKey,
} from '../services/sightings.js';
import { isIsoDate, isScientificName } from '../utils/validate.js';
import { localDate } from '../utils/localDate.js';

const router = express.Router();

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Checks the optional fields of a POST or PATCH body; returns an error string or null. */
function checkFields(b, { requireSpotters }) {
  if (requireSpotters || b.spotters !== undefined) {
    const ids = new Set(getSpotters().map((s) => s.id));
    if (!Array.isArray(b.spotters) || b.spotters.length === 0 || b.spotters.length > 20) return 'spotters must be a non-empty list';
    if (b.spotters.some((id) => !ids.has(id))) return 'Unknown spotter';
    if (new Set(b.spotters).size !== b.spotters.length) return 'Duplicate spotter';
  }
  if (b.date !== undefined && !isIsoDate(b.date)) return 'Invalid date';
  if (b.time !== undefined && (typeof b.time !== 'string' || !TIME.test(b.time))) return 'time must be HH:MM';
  if (b.note !== undefined && b.note !== null && (typeof b.note !== 'string' || b.note.length > 500)) return 'Invalid note';
  if (b.count !== undefined && b.count !== null && !(Number.isInteger(b.count) && b.count >= 1 && b.count <= 10000)) return 'Invalid count';
  return null;
}

/** Rescore only if the set of sighted species-days changed. */
function rescoreIfChanged(before) {
  if (sightedKey() === before) return null;
  const r = refreshDerived();
  return r ? { full: r.full, heldBack: r.held, ms: r.ms } : null;
}

const parseId = (raw) => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

router.get('/spotters', (req, res) => {
  res.json({ spotters: getSpotters() });
});

const PERIODS = {
  month: (today) => `${today.slice(0, 7)}-01`,
  year: (today) => `${today.slice(0, 4)}-01-01`,
  all: () => null,
};

router.get('/league', (req, res) => {
  const period = req.query.period ?? 'all';
  if (!PERIODS[period]) return res.status(400).json({ error: 'period must be month, year or all' });
  try {
    const league = leagueOf(listSightings(null, { limit: 100000 }), getSpotters(), { from: PERIODS[period](localDate()) });
    res.json({ period, ...league });
  } catch (error) {
    console.error('Error building the league:', error);
    res.status(500).json({ error: 'Failed to build the league' });
  }
});

router.get('/', (req, res) => {
  const sci = req.query.species ? String(req.query.species).replace(/_/g, ' ') : null;
  if (sci && !isScientificName(sci)) return res.status(400).json({ error: 'Invalid scientific name' });
  try {
    const sightings = listSightings(sci);
    res.json({
      scientificName: sci,
      total: sightings.length,
      lastSeen: sightings[0] ? { date: sightings[0].date, time: sightings[0].time } : null,
      sightings,
    });
  } catch (error) {
    console.error('Error listing sightings:', error);
    res.status(500).json({ error: 'Failed to list sightings' });
  }
});

router.post('/', (req, res) => {
  const b = req.body ?? {};
  if (!isScientificName(b.scientificName)) return res.status(400).json({ error: 'Invalid scientific name' });
  if (b.commonName != null && (typeof b.commonName !== 'string' || b.commonName.length > 100)) {
    return res.status(400).json({ error: 'Invalid common name' });
  }
  const bad = checkFields(b, { requireSpotters: true });
  if (bad) return res.status(400).json({ error: bad });
  try {
    const before = sightedKey();
    const sighting = addSighting({
      scientificName: b.scientificName, commonName: b.commonName ?? null, spotters: b.spotters,
      date: b.date, time: b.time, note: b.note ?? null, count: b.count ?? null,
    });
    res.status(201).json({ ok: true, sighting, rescored: rescoreIfChanged(before) });
  } catch (error) {
    console.error('Error saving sighting:', error);
    res.status(500).json({ error: 'Failed to save sighting' });
  }
});

router.patch('/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });
  const b = req.body ?? {};
  const bad = checkFields(b, { requireSpotters: false });
  if (bad) return res.status(400).json({ error: bad });
  try {
    if (!getSighting(id)) return res.status(404).json({ error: 'No such sighting' });
    const before = sightedKey();
    const sighting = updateSighting(id, {
      spotters: b.spotters, note: b.note === '' ? null : b.note, count: b.count, date: b.date, time: b.time,
    });
    res.json({ ok: true, sighting, rescored: rescoreIfChanged(before) });
  } catch (error) {
    console.error('Error updating sighting:', error);
    res.status(500).json({ error: 'Failed to update sighting' });
  }
});

router.delete('/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });
  try {
    const before = sightedKey();
    if (!deleteSighting(id)) return res.status(404).json({ error: 'No such sighting' });
    res.json({ ok: true, rescored: rescoreIfChanged(before) });
  } catch (error) {
    console.error('Error deleting sighting:', error);
    res.status(500).json({ error: 'Failed to delete sighting' });
  }
});

export default router;
