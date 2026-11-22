/**
 * Per-species context for species rows: status (phenology), the last complete week against the
 * median of the 8 weeks before, and the last 12 complete weeks for a sparkline.
 * Fetched once and shared (refreshed after 30 minutes).
 */

import { useEffect, useState } from 'react';

const MAX_AGE = 30 * 60_000;
let cached = null;   // { at, value }
let pending = null;

function median(v) {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null;
}

export function buildSpeciesContext(pheno, weekly) {
  // The last week in the series is the current, partial one: leave it out
  const lastComplete = weekly.weeks.length - 2;
  const map = new Map();
  for (const s of weekly.species) {
    const t = s.totals;
    const last = t[lastComplete] ?? 0;
    const prior = t.slice(Math.max(0, lastComplete - 8), lastComplete);
    const norm = prior.length >= 4 ? median(prior) : null;
    map.set(s.scientificName, {
      commonName: s.commonName,
      status: s.status,
      lastWeek: last,
      norm,
      delta: norm != null && norm >= 3 ? last / norm - 1 : null,
      weekly: t.slice(Math.max(0, lastComplete - 11), lastComplete + 1),
    });
  }
  for (const p of pheno.species) {
    if (!map.has(p.scientificName)) map.set(p.scientificName, { commonName: p.commonName, status: p.status, delta: null, weekly: [] });
  }
  return map;
}

async function load() {
  const [p, w] = await Promise.all([
    fetch('/api/phenology').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch('/api/series/weekly').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
  ]);
  cached = { at: Date.now(), value: buildSpeciesContext(p, w) };
  return cached.value;
}

export function useSpeciesContext() {
  const [value, setValue] = useState(cached?.value ?? null);
  useEffect(() => {
    if (cached && Date.now() - cached.at < MAX_AGE) { setValue(cached.value); return undefined; }
    let alive = true;
    pending = pending ?? load().finally(() => { pending = null; });
    pending.then((v) => { if (alive) setValue(v); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return value;
}
