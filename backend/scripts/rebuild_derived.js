/**
 * Rebuild the derived tables (species_day, species_hour, day_summary) in app.db from scratch.
 *
 * The server keeps them current on its own; use this after changing services/derived.js, or if
 * the totals check in the tests ever disagrees. Safe while the server runs (app.db waits on locks).
 *
 * Usage, from backend/:  node scripts/rebuild_derived.js
 */

import '../config/site.js';
import { refreshDerived } from '../services/derived.js';

const result = refreshDerived({ full: true });
if (!result) {
  console.log('birds.db has no detections; nothing to build');
} else {
  console.log(`Rebuilt ${result.from}..${result.to}: ${result.speciesDays} species-days in ${result.ms} ms`);
}
process.exit(0);
