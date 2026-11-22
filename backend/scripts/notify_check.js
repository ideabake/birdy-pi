#!/usr/bin/env node
/**
 * What notifications would the real data make? Dry run by default (writes nothing).
 *
 *   node scripts/notify_check.js                 today, as of now
 *   node scripts/notify_check.js --days 60       each of the last 60 days, with counts per kind
 *                                                (to tune PARAMS in services/notifications.js)
 *   node scripts/notify_check.js --write         store today's events in app.db (a dev copy!)
 *
 * Reads birds.db and app.db (species_day_all); never pushes.
 */

import '../config/site.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const { checkEvents, KINDS } = await import('../services/notifications.js');
const { localDate, addDays } = await import('../utils/localDate.js');

const args = process.argv.slice(2);
const days = args.includes('--days') ? Number(args[args.indexOf('--days') + 1]) : 0;
const write = args.includes('--write');

if (days > 0) {
  const totals = Object.fromEntries(KINDS.map((k) => [k, 0]));
  const today = localDate();
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const events = checkEvents({ now: new Date(`${date}T12:00:00Z`), dryRun: true });
    for (const e of events) totals[e.kind]++;
    if (events.length) console.log(`${date}  ${events.map((e) => `${e.kind}: ${e.com_name}`).join(', ')}`);
  }
  console.log(`\n${days} days: ${KINDS.map((k) => `${k} ${totals[k]}`).join(', ')} (as of each day's midday; watched uses today's watchlist)`);
} else {
  const events = checkEvents({ dryRun: !write });
  if (!events.length) console.log('No events today.');
  for (const e of events) console.log(`${e.kind.padEnd(8)} ${e.title} | ${e.body} | push ${e.push_ok ? 'yes' : 'no (stale)'}`);
  if (write) console.log(`\nStored ${events.length} in app.db.`);
}
