#!/usr/bin/env node
/**
 * Calibration report for the likelihood score: every detected species, how many of its days are
 * shown or held back in each season, its typical score, and why the held days were held.
 * Read it before go-live, and after changing PARAMS in services/likelihood.js or
 * config/ukStatus.json. Reads app.db (species_day_all) only; run scripts/rebuild_derived.js first
 * if the scoring changed.
 *
 *   node scripts/likelihood_report.js [--out report.md]
 *
 * Ends with the checks the score must pass (exit code 1 if any fails).
 */

import '../config/site.js';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const { getAppDatabase } = await import('../services/appDb.js');
const { historyStats } = await import('../services/ebirdHistory.js');

const args = process.argv.slice(2);
const oi = args.indexOf('--out');
const outPath = oi >= 0 ? args[oi + 1] : null;

const app = getAppDatabase();
const SEASON = ['Win', 'Win', 'Spr', 'Spr', 'Spr', 'Sum', 'Sum', 'Sum', 'Aut', 'Aut', 'Aut', 'Win'];
const rows = app.prepare('SELECT date, sci_name, com_name, n, max_conf, likelihood, shown, why FROM species_day_all').all();

const species = new Map();
for (const r of rows) {
  let s = species.get(r.sci_name);
  if (!s) {
    s = { sci: r.sci_name, com: r.com_name, n: 0, nHeld: 0, days: 0, held: 0, scores: [], seasons: {}, reasons: new Map() };
    species.set(r.sci_name, s);
  }
  const season = SEASON[Number(r.date.slice(5, 7)) - 1];
  const se = (s.seasons[season] ??= { shown: 0, held: 0 });
  s.n += r.n;
  s.days++;
  s.scores.push(r.likelihood ?? 0);
  if (r.shown) se.shown++;
  else {
    se.held++;
    s.held++;
    s.nHeld += r.n;
    let reason = '';
    try { reason = JSON.parse(r.why).reason ?? ''; } catch {}
    reason = reason.replace(/\d+ of \d+ days/g, 'N of M days');
    s.reasons.set(reason, (s.reasons.get(reason) ?? 0) + 1);
  }
}

const median = (a) => {
  const b = [...a].sort((x, y) => x - y);
  return b.length ? b[Math.floor(b.length / 2)] : null;
};

const lines = [];
const out = (s = '') => lines.push(s);
const h = historyStats();
out('# Likelihood calibration report');
out();
out(`eBird history: local ${h.local.days} days (${h.local.from_}..${h.local.to_}), county ${h.county.days} days; epoch ${h.epoch ?? 'not set (backfill incomplete)'}`);
const totalHeld = [...species.values()].reduce((t, s) => t + s.nHeld, 0);
const total = [...species.values()].reduce((t, s) => t + s.n, 0);
out(`${species.size} species, ${rows.length} species-days. Held back: ${[...species.values()].reduce((t, s) => t + s.held, 0)} species-days, ${totalHeld} of ${total} detections (${(100 * totalHeld / total).toFixed(2)}%).`);
out();

const fmtSeasons = (s) => ['Win', 'Spr', 'Sum', 'Aut'].map((k) => {
  const v = s.seasons[k];
  return v ? `${k} ${v.shown}/${v.held}` : `${k} -`;
}).join('  ');

const list = [...species.values()];
out('## Held back on some or all days');
out();
out('Seasons show shown/held days. Reasons are the commonest for held days.');
out();
for (const s of list.filter((x) => x.held > 0).sort((a, b) => b.nHeld - a.nHeld)) {
  const reason = [...s.reasons].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  out(`- **${s.com}** (${s.sci}): ${s.held} of ${s.days} days held (${s.nHeld} of ${s.n} detections); median score ${median(s.scores)}. ${fmtSeasons(s)}`);
  out(`  - ${reason}`);
}
out();
out('## Always shown');
out();
out(list.filter((x) => x.held === 0).sort((a, b) => b.n - a.n).map((s) => `${s.com} (${median(s.scores)})`).join(', '));
out();

// Checks the score must pass
const checks = [];
const shownIn = (com, months) => {
  const ok = rows.filter((r) => r.com_name === com && months.includes(Number(r.date.slice(5, 7))));
  return { total: ok.length, shown: ok.filter((r) => r.shown).length };
};
const mustShow = (com, months, label, min = 0.9) => {
  const { total: t, shown } = shownIn(com, months);
  checks.push({ ok: t > 0 && shown / t >= min, text: `${com} shown ${label}: ${shown}/${t} days` });
};
const mustHold = (com, months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], label = 'all year') => {
  const { total: t, shown } = shownIn(com, months);
  checks.push({ ok: t === 0 || shown === 0, text: `${com} held back ${label}: ${t - shown}/${t} days` });
};
mustShow('Eurasian Wren', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'all year');
mustShow('Eurasian Jackdaw', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'all year');
mustShow('Reed Bunting', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 'all year', 0.7);
mustShow('Common Swift', [5, 6, 7], 'May-Jul');
mustShow('Redwing', [11, 12, 1, 2], 'Nov-Feb');
mustHold('Black Woodpecker');
mustHold('Melodious Warbler');
mustHold('Short-toed Treecreeper');
mustHold('Whimbrel', [11, 12, 1, 2], 'in winter');
out('## Checks');
out();
for (const c of checks) out(`- ${c.ok ? 'PASS' : 'FAIL'} ${c.text}`);

const text = lines.join('\n');
if (outPath) writeFileSync(outPath, text + '\n');
console.log(text);
process.exit(checks.every((c) => c.ok) ? 0 : 1);
