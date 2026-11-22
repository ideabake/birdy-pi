/**
 * Request validation helpers shared by the route handlers.
 *
 * Route params and query strings come straight from the client, so anything that ends up in a
 * filesystem path, a SQL parameter or an outbound URL is checked here first.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// Scientific names as BirdNET writes them: letters (incl. accented), spaces, hyphens, dots,
// apostrophes and parentheses, up to 100 characters, e.g. "Turdus merula". No slashes.
const SCI_NAME = /^[\p{L}][\p{L} .'()-]{0,99}$/u;

/** True for a real calendar date in YYYY-MM-DD form. */
export function isIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** True for a plausible species scientific name (no slashes, dots-only or control characters). */
export function isScientificName(value) {
  return typeof value === 'string' && SCI_NAME.test(value) && !value.includes('..');
}

/**
 * Parse an integer query value and clamp it to [min, max].
 * Missing or unparseable values return `fallback`.
 */
export function clampInt(raw, { min, max, fallback }) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Express `router.param` handlers. Mount with e.g. `router.param('date', dateParam)`; any route
 * using `:date` then rejects bad values with 400 before the handler runs.
 */
export function dateParam(req, res, next, value) {
  if (!isIsoDate(value)) {
    return res.status(400).json({ error: 'Invalid date', message: 'Date must be a real date in YYYY-MM-DD format' });
  }
  next();
}

export function scientificNameParam(req, res, next, value) {
  if (!isScientificName(value)) {
    return res.status(400).json({ error: 'Invalid scientific name' });
  }
  next();
}
