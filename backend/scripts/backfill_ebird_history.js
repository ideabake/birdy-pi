#!/usr/bin/env node
/**
 * One-off backfill of eBird history for the likelihood score (services/ebirdHistory.js).
 *
 * Fetches, for every day of the last N years, the species reported at the hotspots within
 * LOCATION_RADIUS_KM and in the county. One request at a time, two seconds apart, newest first;
 * resumable (days already stored are skipped), so it can be stopped and rerun. If eBird rate-limits
 * it (HTTP 429) it waits and retries, and stops after five refusals in a row; rerun it later.
 * About 2 requests per day of history: 4 years is ~2,900 requests, several hours at eBird's pace.
 *
 *   node scripts/backfill_ebird_history.js --dry-run      # hotspots, request count, name matches
 *   node scripts/backfill_ebird_history.js [--years 4]
 *
 * When every day in the range is stored it bumps the history epoch, which makes the next
 * derived refresh rescore every past day.
 */

import '../config/site.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const eb = await import('../services/ebirdHistory.js');
const { localDate, addDays } = await import('../utils/localDate.js');
const { getDatabase } = await import('../db.js');
const { loadStatusConfig } = await import('../services/likelihood.js');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const yi = args.indexOf('--years');
const years = yi >= 0 ? Number(args[yi + 1]) : 4;
if (!(years > 0 && years <= 10)) {
  console.error('Usage: backfill_ebird_history.js [--dry-run] [--years N]  (1-10)');
  process.exit(1);
}

const to = addDays(localDate(), -1);
const from = addDays(to, -Math.round(years * 365.25) + 1);

const hotspots = await eb.getHotspots();
console.log(`${hotspots.length} hotspots within ${eb.LOCATION.radiusKm} km; county ${eb.COUNTY}`);
for (const h of hotspots.slice(0, 8)) console.log(`  ${h.locId}  ${h.name} (${h.species} species)`);

const taxa = await eb.ensureTaxonomy();
console.log(`eBird taxonomy: ${taxa} species`);

// Every species BirdNET has reported, and its eBird name
const { aliases } = loadStatusConfig();
const detected = getDatabase().prepare('SELECT Sci_Name AS sci, MAX(Com_Name) AS com, COUNT(*) AS n FROM detections GROUP BY Sci_Name').all();
const renamed = [];
const unmatched = [];
for (const s of detected) {
  const e = eb.matchEbirdName(s.sci, s.com, aliases);
  if (!e) unmatched.push(s);
  else if (e !== s.sci) renamed.push(`${s.com}: ${s.sci} → ${e}`);
}
console.log(`Detected species: ${detected.length}; under another name in eBird: ${renamed.length}; no eBird match: ${unmatched.length}`);
for (const r of renamed) console.log(`  ${r}`);
for (const u of unmatched) console.log(`  NO MATCH ${u.com} (${u.sci}, ${u.n} detections): add an alias in config/ukStatus.json`);

const todo = eb.SCOPES.reduce((n, scope) => n + eb.missingDates(scope, from, to).length, 0);
console.log(`Range ${from}..${to}: ${todo} requests to make (~${Math.ceil(todo * (eb.REQUEST_GAP_MS + 400) / 60000)} min)`);
if (dryRun) process.exit(0);

let lastLog = 0;
const result = await eb.fetchRange(from, to, {
  log: (e) => {
    if (e.error) console.log(`  ${e.date} ${e.scope}: ${e.error}`);
    else if (Date.now() - lastLog > 30_000 || e.done === e.total) {
      lastLog = Date.now();
      console.log(`  ${e.done}/${e.total}  ${e.date} ${e.scope}: ${e.species} species`);
    }
  },
});
console.log(`Done: ${result.requests} requests, ${result.failed} failed`);

const left = eb.SCOPES.reduce((n, scope) => n + eb.missingDates(scope, from, to).length, 0);
if (left === 0) {
  eb.setEbirdMeta('epoch', new Date().toISOString());
  console.log('All days stored; history epoch bumped (past days are rescored on the next derived refresh).');
} else {
  console.log(`${left} days still missing: run again to retry them.`);
}
console.log(JSON.stringify(eb.historyStats()));
process.exit(result.failed ? 1 : 0);
