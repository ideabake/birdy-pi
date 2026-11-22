/**
 * Local calendar dates for the garden (Europe/London, like the Pi).
 *
 * BirdNET-Pi writes Date/Time in local time, so "today" must be the London date, not the UTC
 * date from toISOString(): those differ between midnight and 01:00 while BST is in force.
 * Intl does the time-zone work, so this is right whatever TZ the process runs under.
 */

export const LOCAL_TZ = 'Europe/London';

const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: LOCAL_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
});
const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: LOCAL_TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

/** London calendar date (YYYY-MM-DD) of an instant; defaults to now. */
export function localDate(at = new Date()) {
  return dateFmt.format(at);
}

/** London wall-clock time (HH:MM:SS) of an instant; defaults to now. */
export function localTime(at = new Date()) {
  return timeFmt.format(at);
}

/** Calendar arithmetic on a YYYY-MM-DD string (no time zone involved). */
export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** London date `days` away from today (e.g. -1 for yesterday). */
export function localDateOffset(days, at = new Date()) {
  return addDays(localDate(at), days);
}

/** London { year, month } (month 1-12) of an instant. */
export function localYearMonth(at = new Date()) {
  const [year, month] = localDate(at).split('-').map(Number);
  return { year, month };
}

/**
 * Register `local_date()` on a better-sqlite3 connection so SQL can use the London date
 * instead of date('now'), which is UTC: `WHERE Date >= date(local_date(), '-7 days')`.
 */
export function registerLocalDateFunction(db) {
  db.function('local_date', { deterministic: false }, () => localDate());
}
