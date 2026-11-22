/**
 * Sunrise and sunset for the garden (NOAA approximation, good to a minute or two).
 * Returned as local clock minutes after midnight (Europe/London, so BST is included).
 */

import { LOCAL_TZ } from './localDate.js';

// The garden's location comes from the site settings (config/site.js). Read at call time. The
// fallback (central London) is only ever used by tests that set no location.
const defaultLat = () => parseFloat(process.env.LOCATION_LAT) || 51.5074;
const defaultLon = () => parseFloat(process.env.LOCATION_LNG) || -0.1278;

const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: LOCAL_TZ, hour: '2-digit', hourCycle: 'h23' });

/** London's offset from UTC in minutes on a date (60 in BST, 0 in GMT), taken at noon. */
export function utcOffsetMinutes(dateStr) {
  const localHour = parseInt(hourFmt.format(new Date(`${dateStr}T12:00:00Z`)), 10);
  return (localHour - 12) * 60;
}

function dayOfYear(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  return Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000) + 1;
}

/** { sunrise, sunset } in local clock minutes after midnight. */
export function sunTimes(dateStr, { lat = defaultLat(), lon = defaultLon() } = {}) {
  const g = (2 * Math.PI / 365) * (dayOfYear(dateStr) - 1 + 0.5);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const la = lat * Math.PI / 180;
  const ha = Math.acos(Math.cos(90.833 * Math.PI / 180) / (Math.cos(la) * Math.cos(dec))
    - Math.tan(la) * Math.tan(dec)) * 180 / Math.PI;
  const off = utcOffsetMinutes(dateStr);
  return {
    sunrise: 720 - 4 * (lon + ha) - eqt + off,
    sunset: 720 - 4 * (lon - ha) - eqt + off,
  };
}
