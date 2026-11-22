/**
 * Likelihood routes (services/likelihood.js, services/speciesFilter.js).
 *
 *   GET  /api/likelihood/held?days=30   species held back in the last N days (or ?date= one day):
 *                                       dates, detections, best confidence, latest score and why,
 *                                       best clip
 *   GET  /api/likelihood/overrides      your accept/reject verdicts
 *   POST /api/likelihood/override       { scientificName, commonName?, verdict: accept|reject|clear }
 *                                       then rescores every day, so it applies to the past too
 *   GET  /api/likelihood/species        detected species shown on at least one day (search lists)
 *   GET  /api/likelihood/status         the eBird feed and history, and how much is held back
 */

import express from 'express';
import { getDatabase } from '../db.js';
import { getAppDatabase } from '../services/appDb.js';
import { refreshDerived } from '../services/derived.js';
import { getOverrides, setOverride, ensureOverrideSchema, bandOf } from '../services/likelihood.js';
import { getFilterStats, isSpeciesPlausible } from '../services/speciesFilter.js';
import { localDate, addDays } from '../utils/localDate.js';
import { clampInt, isIsoDate, isScientificName } from '../utils/validate.js';

const router = express.Router();

const parseWhy = (s) => {
  try { return JSON.parse(s); } catch { return {}; }
};

router.get('/held', (req, res) => {
  try {
    if (req.query.date != null && !isIsoDate(req.query.date)) return res.status(400).json({ error: 'Invalid date' });
    const one = req.query.date ?? null;
    const days = one ? 1 : clampInt(req.query.days, { min: 1, max: 3660, fallback: 30 });
    const from = one ?? addDays(localDate(), -(days - 1));
    const to = one ?? '9999-12-31';
    const app = getAppDatabase();
    const rows = app.prepare(`SELECT date, sci_name, com_name, n, max_conf, likelihood, why
      FROM species_day_all WHERE shown = 0 AND date BETWEEN ? AND ? ORDER BY date DESC`).all(from, to);
    const overrides = getOverrides(app);

    const bySpecies = new Map();
    for (const r of rows) {
      let s = bySpecies.get(r.sci_name);
      if (!s) {
        const why = parseWhy(r.why);
        s = {
          scientificName: r.sci_name,
          commonName: r.com_name,
          days: 0,
          detections: 0,
          bestConfidence: 0,
          lastDate: r.date,
          likelihood: r.likelihood,
          likelihoodBand: bandOf(r.likelihood ?? 0).key,
          reason: why.reason ?? null,
          parts: why,
          verdict: overrides.get(r.sci_name) ?? null,
          dates: [],
        };
        bySpecies.set(r.sci_name, s);
      }
      s.days++;
      s.detections += r.n;
      s.bestConfidence = Math.max(s.bestConfidence, r.max_conf);
      s.dates.push(r.date);
    }

    // Best clip per species from its held-back dates (the mirror keeps audio ~33 days)
    const db = getDatabase();
    for (const s of bySpecies.values()) {
      const dates = s.dates.slice(0, 200);
      const clip = db.prepare(`SELECT Date AS date, Time AS time, Confidence AS confidence, File_Name AS fileName
        FROM detections WHERE Sci_Name = ? AND Date IN (${dates.map(() => '?').join(',')})
          AND File_Name IS NOT NULL AND File_Name != ''
        ORDER BY Confidence DESC LIMIT 1`).get(s.scientificName, ...dates);
      s.clip = clip ?? null;
    }

    const species = [...bySpecies.values()].sort((a, b) => b.lastDate.localeCompare(a.lastDate) || b.detections - a.detections);
    res.json({
      from,
      date: one,
      days,
      totalSpecies: species.length,
      totalDetections: species.reduce((t, s) => t + s.detections, 0),
      species,
    });
  } catch (error) {
    console.error('Error listing held-back species:', error);
    res.status(500).json({ error: 'Failed to list held-back species' });
  }
});

router.get('/overrides', (req, res) => {
  try {
    const app = getAppDatabase();
    ensureOverrideSchema(app);
    res.json({ overrides: app.prepare('SELECT sci_name AS scientificName, com_name AS commonName, verdict, updated_at AS updatedAt FROM species_override ORDER BY updated_at DESC').all() });
  } catch (error) {
    console.error('Error listing overrides:', error);
    res.status(500).json({ error: 'Failed to list overrides' });
  }
});

router.post('/override', (req, res) => {
  const { scientificName, commonName, verdict } = req.body ?? {};
  if (!isScientificName(scientificName)) return res.status(400).json({ error: 'Invalid scientific name' });
  if (!['accept', 'reject', 'clear'].includes(verdict)) return res.status(400).json({ error: 'verdict must be accept, reject or clear' });
  if (commonName != null && (typeof commonName !== 'string' || commonName.length > 100)) {
    return res.status(400).json({ error: 'Invalid common name' });
  }
  try {
    setOverride(scientificName, commonName ?? null, verdict);
    // The override changes the likelihood key: this rescores every day (about two seconds)
    const r = refreshDerived();
    res.json({ ok: true, scientificName, verdict, rescored: r ? { full: r.full, heldBack: r.held, ms: r.ms } : null });
  } catch (error) {
    console.error('Error saving override:', error);
    res.status(500).json({ error: 'Failed to save verdict' });
  }
});

router.get('/species', (req, res) => {
  try {
    const app = getAppDatabase();
    const rows = app.prepare(`SELECT sci_name AS scientificName, MAX(com_name) AS commonName, SUM(n) AS detections, MAX(date) AS lastSeen
      FROM species_day GROUP BY sci_name ORDER BY detections DESC`).all();
    res.json({ totalSpecies: rows.length, species: rows.filter((r) => isSpeciesPlausible(r.scientificName)) });
  } catch (error) {
    console.error('Error listing species:', error);
    res.status(500).json({ error: 'Failed to list species' });
  }
});

router.get('/status', (req, res) => {
  res.json(getFilterStats());
});

export default router;
