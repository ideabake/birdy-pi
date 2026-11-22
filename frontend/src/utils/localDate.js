/**
 * Garden-local dates (Europe/London, like the Pi and the backend).
 *
 * toISOString() gives the UTC date, which is yesterday between midnight and 01:00 during BST.
 * These helpers use the garden's time zone whatever the viewing device is set to.
 */

export const LOCAL_TZ = 'Europe/London';

const dateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: LOCAL_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
});
const hourFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: LOCAL_TZ, hour: '2-digit', hourCycle: 'h23',
});

/** London calendar date (YYYY-MM-DD) of an instant; defaults to now. */
export function localDate(at = new Date()) {
  return dateFmt.format(at);
}

/** London hour of day (0-23) of an instant; defaults to now. */
export function localHour(at = new Date()) {
  return parseInt(hourFmt.format(at), 10);
}
