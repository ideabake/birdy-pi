/**
 * Series API: chart-ready data from the derived tables (services/derived.js).
 * All dates are London calendar dates; `from` and `to` (YYYY-MM-DD) are optional everywhere.
 *
 * GET /api/series/species/:scientificName   daily detections (n) and >= 0.75 confidence (nConf)
 * GET /api/series/weekly                    weekly totals per species (the garden-year chart)
 * GET /api/series/hours/:scientificName     detections by clock hour, per week
 * GET /api/series/days                      per day: totals, dawn-chorus onset, sunrise, first voice
 */

import express from 'express';
import { getAppDatabase } from '../services/appDb.js';
import { loadSeries, getPhenology } from '../services/phenology.js';
import { weekStart } from '../services/derived.js';
import { isIsoDate, scientificNameParam } from '../utils/validate.js';

const router = express.Router();

router.param('scientificName', scientificNameParam);

/** Validated { from, to } from the query string, or a 400 already sent (returns null). */
function range(req, res) {
  const { from, to } = req.query;
  for (const [name, v] of [['from', from], ['to', to]]) {
    if (v !== undefined && !isIsoDate(v)) {
      res.status(400).json({ error: `Invalid ${name}`, message: 'Use YYYY-MM-DD' });
      return null;
    }
  }
  return { from: from || '0000-01-01', to: to || '9999-12-31' };
}

const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

router.get('/species/:scientificName', (req, res) => {
  const r = range(req, res);
  if (!r) return;
  try {
    const { dates, species } = loadSeries({ start: r.from, end: r.to, sciName: req.params.scientificName });
    const s = species.get(req.params.scientificName);
    if (!s) return res.status(404).json({ error: 'Species not found' });
    res.json({ scientificName: req.params.scientificName, commonName: s.com, dates, n: s.all, nConf: s.conf });
  } catch (error) {
    console.error('Error reading species series:', error);
    res.status(500).json({ error: 'Failed to read series' });
  }
});

router.get('/weekly', (req, res) => {
  const r = range(req, res);
  if (!r) return;
  try {
    const rows = getAppDatabase().prepare(`
      SELECT date, sci_name, com_name, n FROM species_day WHERE date BETWEEN ? AND ? ORDER BY date
    `).all(r.from, r.to);
    const weeks = [];
    const weekIndex = new Map();
    const bySpecies = new Map();
    for (const row of rows) {
      const w = weekStart(row.date);
      if (!weekIndex.has(w)) { weekIndex.set(w, weeks.length); weeks.push(w); }
    }
    for (const row of rows) {
      let s = bySpecies.get(row.sci_name);
      if (!s) {
        s = { scientificName: row.sci_name, commonName: row.com_name, totals: new Array(weeks.length).fill(0) };
        bySpecies.set(row.sci_name, s);
      }
      s.totals[weekIndex.get(weekStart(row.date))] += row.n;
    }
    const status = new Map(getPhenology().species.map((p) => [p.scientificName, p]));
    const species = [...bySpecies.values()].map((s) => {
      const p = status.get(s.scientificName);
      return { ...s, status: p?.status ?? null, peak: p?.peak?.date ?? null };
    });
    res.json({ weeks, species });
  } catch (error) {
    console.error('Error reading weekly series:', error);
    res.status(500).json({ error: 'Failed to read series' });
  }
});

router.get('/hours/:scientificName', (req, res) => {
  const r = range(req, res);
  if (!r) return;
  try {
    const rows = getAppDatabase().prepare(`
      SELECT week_start, hour, n FROM species_hour
      WHERE sci_name = ? AND week_start BETWEEN ? AND ? ORDER BY week_start
    `).all(req.params.scientificName, req.query.from ? weekStart(r.from) : r.from, r.to);
    if (!rows.length) return res.status(404).json({ error: 'Species not found' });
    const weeks = [];
    const hours = [];
    for (const row of rows) {
      if (weeks[weeks.length - 1] !== row.week_start) { weeks.push(row.week_start); hours.push(new Array(24).fill(0)); }
      hours[hours.length - 1][row.hour] = row.n;
    }
    res.json({ scientificName: req.params.scientificName, weeks, hours });
  } catch (error) {
    console.error('Error reading hourly series:', error);
    res.status(500).json({ error: 'Failed to read series' });
  }
});

router.get('/days', (req, res) => {
  const r = range(req, res);
  if (!r) return;
  try {
    const rows = getAppDatabase().prepare(`
      SELECT date, n, species, chorus_onset_min, sunrise_min, sunset_min, first_voice, first_voice_sci
      FROM day_summary WHERE date BETWEEN ? AND ? ORDER BY date
    `).all(r.from, r.to);
    res.json({
      days: rows.map((d) => ({
        date: d.date,
        detections: d.n,
        species: d.species,
        chorusOnsetMin: round1(d.chorus_onset_min),
        sunriseMin: round1(d.sunrise_min),
        sunsetMin: round1(d.sunset_min),
        firstVoice: d.first_voice ? { commonName: d.first_voice, scientificName: d.first_voice_sci } : null,
      })),
    });
  } catch (error) {
    console.error('Error reading day summaries:', error);
    res.status(500).json({ error: 'Failed to read series' });
  }
});

export default router;
