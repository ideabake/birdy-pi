/**
 * Notifications: birds of note, for the bell in the top bar and (services/push.js) the family's
 * phones. One table in app.db, `notifications`; read state is shared by the household.
 *
 * checkEvents() runs after each derived refresh, on the instance whose scheduler is on (never a dev
 * server). It is idempotent: it reads today's shown species-days (species_day_all, shown = 1) and
 * inserts at most one event per species per day (dedupe_key "sci|date"), taking the strongest kind:
 *
 *   new       never shown in the garden before (needs a year of history, so a fresh install
 *             doesn't announce every bird)
 *   unusual   shown, but its likelihood is below PARAMS.unusualBelow ("unlikely" band) and it
 *             hadn't been shown for PARAMS.unusualQuietDays (a settled spell isn't news every day)
 *   back      first time in PARAMS.backGapDays days: a migrant's return or the first of the year.
 *             A gap, not the calendar, so 1 January doesn't announce every resident
 *   watched   on the watchlist with notifications on (services/watchlist.js)
 *
 * Only an event whose latest detection is at most PARAMS.pushWithinMin minutes old may be pushed
 * (push_ok = 1), so the first run or a catch-up after downtime fills the bell without a burst
 * of notifications on everyone's phone. Each device keeps its own cursor (services/push.js).
 */

import { getDatabase } from '../db.js';
import { getAppDatabase } from './appDb.js';
import { notifySet } from './watchlist.js';
import { localDate, localTime } from '../utils/localDate.js';
import './speciesFilter.js'; // registers SQL shown()

export const PARAMS = Object.freeze({
  backGapDays: 30,
  unusualBelow: 30,
  unusualQuietDays: 14,
  newNeedsHistoryDays: 365,
  pushWithinMin: 30,
});

export const KINDS = ['new', 'unusual', 'back', 'watched'];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ensureNotificationsSchema(app = getAppDatabase()) {
  app.exec(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY,
      created_at TEXT NOT NULL,
      kind TEXT NOT NULL,
      sci_name TEXT NOT NULL,
      com_name TEXT NOT NULL,
      date TEXT NOT NULL,
      time TEXT,
      file_name TEXT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      url TEXT NOT NULL,
      dedupe_key TEXT NOT NULL UNIQUE,
      read_at TEXT,
      push_ok INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications (read_at);
  `);
}

function minutes(time) {
  const [h, m] = String(time).split(':').map(Number);
  return h * 60 + m;
}

function shortDate(date, today) {
  const [y, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${String(y) === today.slice(0, 4) ? '' : ` ${y}`}`;
}

export function speciesUrl(sci) {
  return `/species/${encodeURIComponent(sci.replace(/ /g, '_'))}`;
}

/** Which kind of event (or null) a shown species-day is. Pure, for tests. */
export function classify({ prev, likelihood, watched, date, historyStart }, P = PARAMS) {
  const gap = prev ? daysBetween(prev, date) : null;
  if (!prev) {
    if (historyStart && daysBetween(historyStart, date) >= P.newNeedsHistoryDays) return 'new';
    return watched ? 'watched' : null;
  }
  if (likelihood != null && likelihood < P.unusualBelow && gap > P.unusualQuietDays) return 'unusual';
  if (gap >= P.backGapDays) return 'back';
  return watched ? 'watched' : null;
}

function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** Title and body for an event. Pure, for tests. */
export function describe({ kind, com, prev, firstTime, today }) {
  const heard = `heard ${String(firstTime).slice(0, 5)}`;
  switch (kind) {
    case 'new': return { title: `New for the garden: ${com}`, body: `First ever detection · ${heard}` };
    case 'unusual': return { title: `Unusual visitor: ${com}`, body: `Rarely reported locally at this time of year · ${heard}` };
    case 'back': return { title: `${com} is back`, body: `First since ${shortDate(prev, today)} · ${heard}` };
    default: return { title: `${com} heard`, body: `On your watchlist · ${heard}` };
  }
}

/**
 * Find today's events and store the new ones. Returns the events it created (or would create,
 * with dryRun). `now` is injectable for tests.
 */
export function checkEvents({ now = new Date(), dryRun = false, app = getAppDatabase(), birds = getDatabase(), P = PARAMS } = {}) {
  ensureNotificationsSchema(app);
  const date = localDate(now);
  const nowMin = minutes(localTime(now));
  let rows;
  try {
    rows = app.prepare('SELECT sci_name, com_name, likelihood FROM species_day_all WHERE date = ? AND shown = 1').all(date);
  } catch {
    return []; // derived tables not built yet
  }
  if (rows.length === 0) return [];

  const historyStart = app.prepare('SELECT MIN(date) AS d FROM species_day_all').get().d;
  const prevShown = app.prepare('SELECT MAX(date) AS d FROM species_day_all WHERE sci_name = ? AND shown = 1 AND date < ?');
  const exists = app.prepare("SELECT 1 FROM notifications WHERE dedupe_key = ? OR (kind = 'new' AND sci_name = ?)");
  const detail = birds.prepare(`
    SELECT MIN(Time) AS first, MAX(Time) AS last,
      (SELECT File_Name FROM detections d2 WHERE d2.Date = d.Date AND d2.Sci_Name = d.Sci_Name
         ORDER BY Confidence DESC, Time DESC LIMIT 1) AS file
    FROM detections d WHERE Date = ? AND Sci_Name = ? AND shown(Date, Sci_Name)`);
  const insert = app.prepare(`INSERT OR IGNORE INTO notifications
    (created_at, kind, sci_name, com_name, date, time, file_name, title, body, url, dedupe_key, push_ok)
    VALUES (@created_at, @kind, @sci_name, @com_name, @date, @time, @file_name, @title, @body, @url, @dedupe_key, @push_ok)`);
  const watched = notifySet();
  const createdAt = now.toISOString();

  const events = [];
  for (const r of rows) {
    const dedupe = `${r.sci_name}|${date}`;
    if (exists.get(dedupe, r.sci_name)) continue;
    const prev = prevShown.get(r.sci_name, date).d;
    const kind = classify({ prev, likelihood: r.likelihood, watched: watched.has(r.sci_name), date, historyStart }, P);
    if (!kind) continue;
    const d = detail.get(date, r.sci_name);
    if (!d?.first) continue; // derived row ahead of the detections snapshot: next tick
    const fresh = nowMin - minutes(d.last) <= P.pushWithinMin;
    const ev = {
      created_at: createdAt,
      kind,
      sci_name: r.sci_name,
      com_name: r.com_name,
      date,
      time: d.first,
      file_name: d.file,
      ...describe({ kind, com: r.com_name, prev, firstTime: d.first, today: date }),
      url: speciesUrl(r.sci_name),
      dedupe_key: dedupe,
      push_ok: fresh ? 1 : 0,
    };
    if (!dryRun) insert.run(ev);
    events.push(ev);
  }
  if (events.length && !dryRun) console.log(`[Notifications] ${events.map((e) => `${e.kind}: ${e.com_name}`).join(', ')}`);
  return events;
}

function toApi(r) {
  return {
    id: r.id, kind: r.kind, scientificName: r.sci_name, commonName: r.com_name, date: r.date, time: r.time,
    fileName: r.file_name, title: r.title, body: r.body, url: r.url, createdAt: r.created_at, read: !!r.read_at,
  };
}

export function listNotifications({ before = null, limit = 30, app = getAppDatabase() } = {}) {
  ensureNotificationsSchema(app);
  const lim = Math.max(1, Math.min(100, limit | 0 || 30));
  const rows = before
    ? app.prepare('SELECT * FROM notifications WHERE id < ? ORDER BY id DESC LIMIT ?').all(before, lim)
    : app.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT ?').all(lim);
  return { notifications: rows.map(toApi), unread: unreadCount({ app }) };
}

export function unreadCount({ app = getAppDatabase() } = {}) {
  ensureNotificationsSchema(app);
  return app.prepare('SELECT COUNT(*) AS n FROM notifications WHERE read_at IS NULL').get().n;
}

export function markRead({ ids = null, all = false, app = getAppDatabase() } = {}) {
  ensureNotificationsSchema(app);
  const at = new Date().toISOString();
  if (all) return app.prepare('UPDATE notifications SET read_at = ? WHERE read_at IS NULL').run(at).changes;
  const stmt = app.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND read_at IS NULL');
  let n = 0;
  for (const id of ids || []) n += stmt.run(at, id).changes;
  return n;
}

/** Pushable events after a device's cursor, oldest first (services/push.js) */
export function pushableAfter(id, { app = getAppDatabase() } = {}) {
  ensureNotificationsSchema(app);
  return app.prepare('SELECT * FROM notifications WHERE id > ? AND push_ok = 1 ORDER BY id').all(id).map(toApi);
}

export function lastNotificationId({ app = getAppDatabase() } = {}) {
  ensureNotificationsSchema(app);
  return app.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM notifications').get().id;
}
