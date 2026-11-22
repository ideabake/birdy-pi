/**
 * Chart scales and ticks (DESIGN_SYSTEM.md, section 6).
 * Pure functions: draw at the container's measured width (see useMeasuredWidth), never by
 * scaling a fixed viewBox.
 */

const DAY_MS = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const dayNumber = (dateStr) => Date.parse(`${dateStr}T00:00:00Z`) / DAY_MS;

/**
 * Linear time scale over calendar dates (YYYY-MM-DD).
 * x(date) gives the left edge of that day; x(date) + dayWidth is its right edge.
 */
export function timeScale(start, end, width) {
  const d0 = dayNumber(start);
  const days = dayNumber(end) - d0 + 1;
  const dayWidth = width / days;
  return {
    days,
    dayWidth,
    x: (dateStr) => (dayNumber(dateStr) - d0) * dayWidth,
  };
}

/**
 * Month ticks at the first of each month within [start, end].
 * Labels are Jan…Dec, single letters when `narrow` (under 560px); the year is added to
 * January (and to the first tick) so a cross-year axis is never ambiguous.
 */
export function monthTicks(start, end, { narrow = false } = {}) {
  const ticks = [];
  let [y, m] = start.split('-').map(Number);
  if (start.slice(8) !== '01') { m += 1; if (m > 12) { m = 1; y += 1; } }
  for (;;) {
    const date = `${y}-${String(m).padStart(2, '0')}-01`;
    if (date > end) break;
    const name = MONTHS[m - 1];
    let label = narrow ? name[0] : name;
    if (!narrow && (m === 1 || ticks.length === 0)) label = `${name} ${y}`;
    ticks.push({ date, label, month: m, year: y });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return ticks;
}

/**
 * At most `count` (default 4) round tick values from 0 to at least `max`.
 * Steps are 1, 2, 2.5 or 5 times a power of ten.
 */
export function niceTicks(max, count = 4) {
  if (!(max > 0)) return [0];
  const raw = max / Math.max(1, count - 1);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * pow).find((s) => s >= raw);
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

/** Compact number for axes and tiles: 950, 9,500, 15K, 1.2M. */
export function formatCompact(n) {
  if (n == null || Number.isNaN(n)) return '–';
  const a = Math.abs(n);
  if (a >= 1e6) return `${trim(n / 1e6)}M`;
  if (a >= 1e4) return `${trim(n / 1e3)}K`;
  return Math.round(n).toLocaleString('en-GB');
}
const trim = (v) => (Math.abs(v) >= 100 ? Math.round(v) : Number(v.toFixed(1))).toString();
