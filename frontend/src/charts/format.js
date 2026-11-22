/**
 * One time format and one date format everywhere (DESIGN_SYSTEM.md, section 3):
 * 24-hour "06:26", and "4 May" with the year only when it isn't the current one.
 */

import { localDate } from '../utils/localDate';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "06:26" from "06:26:13", "6:26", or minutes after midnight (number). */
export function formatTime(value) {
  if (value == null || value === '') return '';
  let h;
  let m;
  if (typeof value === 'number') {
    const total = Math.round(value);
    h = Math.floor(total / 60) % 24;
    m = total % 60;
  } else {
    [h, m] = value.split(':').map(Number);
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** "4 May", or "4 May 2025" when not in the current (London) year. */
export function formatDate(dateStr, { today = localDate() } = {}) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  const base = `${d} ${MONTHS[m - 1]}`;
  return String(y) === today.slice(0, 4) ? base : `${base} ${y}`;
}

/** Signed percentage change for delta chips: "+3%", "−12%", "0%". */
export function formatDelta(fraction) {
  if (fraction == null || Number.isNaN(fraction)) return '';
  const pct = Math.round(fraction * 100);
  if (pct === 0) return '0%';
  return `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`;
}
