#!/usr/bin/env node
/**
 * Run the clip keeper by hand (it also runs nightly at 04:30; see services/clipArchive.js).
 *
 *   node scripts/archive_clips.js                    # every month the mirror still holds
 *   node scripts/archive_clips.js --dry-run          # report what it would copy, change nothing
 *   node scripts/archive_clips.js --month 2026-11    # one month
 */

import '../config/site.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const { archiveClips } = await import('../services/clipArchive.js');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const i = args.indexOf('--month');
const months = i >= 0 ? [args[i + 1]] : undefined;
if (months && !/^\d{4}-\d{2}$/.test(months[0])) {
  console.error('Usage: archive_clips.js [--dry-run] [--month YYYY-MM]');
  process.exit(1);
}

const result = archiveClips({ dryRun, months });
for (const m of result.months) {
  console.log(`${m.month}: ${m.species} species, ${m.kept} clips kept (${m.copied} new, ${m.removed} replaced), ${m.lost} better clips already gone`);
}
process.exit(result.error ? 1 : 0);
