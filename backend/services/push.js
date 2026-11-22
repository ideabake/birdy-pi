/**
 * Web Push to the family's phones. Each device that turns notifications on stores a subscription
 * in app.db `push_subscriptions`, with its own prefs (which kinds, quiet hours) and a cursor
 * (last_event_id): the newest notification it has been sent or has passed over.
 *
 * sendPending() runs after checkEvents() each minute (scheduler instance only). For each device
 * outside its quiet hours it takes pushable events after its cursor, of the kinds it wants:
 *   - one event: sent as it is;
 *   - more than 3, or any held back by quiet hours: one summary ("While you slept: …").
 * A 404/410 from the push service means the subscription is dead: it's deleted.
 *
 * Keys: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT in .env (scripts/generate_vapid.js).
 * Without them push is off and the bell still works.
 */

import webpush from 'web-push';
import { getAppDatabase } from './appDb.js';
import { pushableAfter, lastNotificationId, unreadCount, KINDS } from './notifications.js';
import { localTime } from '../utils/localDate.js';

export const DEFAULT_PREFS = Object.freeze({
  kinds: Object.freeze(Object.fromEntries(KINDS.map((k) => [k, true]))),
  quiet: Object.freeze({ on: true, from: '22:00', to: '07:00' }),
});
const COLLAPSE_OVER = 3;
const HELD_AFTER_MS = 10 * 60_000;  // an event this old when sent was held back by quiet hours
const MAX_FAILURES = 5;             // then skip the events that keep failing
const TTL_SECONDS = 6 * 3600;

let configured = null;

export function vapidPublicKey() {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
  return VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY ? VAPID_PUBLIC_KEY : null;
}

function configure() {
  if (configured !== null) return configured;
  const key = vapidPublicKey();
  if (!key) return (configured = false);
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:birdy@example.com', key, process.env.VAPID_PRIVATE_KEY);
  return (configured = true);
}

export function ensurePushSchema(app = getAppDatabase()) {
  app.exec(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      device_name TEXT,
      prefs TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_ok_at TEXT,
      failures INTEGER NOT NULL DEFAULT 0,
      last_event_id INTEGER NOT NULL DEFAULT 0
    );
  `);
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Prefs from a request, with defaults for anything missing or malformed */
export function normalisePrefs(input) {
  const kinds = Object.fromEntries(KINDS.map((k) => [k, typeof input?.kinds?.[k] === 'boolean' ? input.kinds[k] : DEFAULT_PREFS.kinds[k]]));
  const q = input?.quiet || {};
  const quiet = {
    on: typeof q.on === 'boolean' ? q.on : DEFAULT_PREFS.quiet.on,
    from: HHMM.test(q.from) ? q.from : DEFAULT_PREFS.quiet.from,
    to: HHMM.test(q.to) ? q.to : DEFAULT_PREFS.quiet.to,
  };
  return { kinds, quiet };
}

/** Is London time hh:mm inside the quiet hours? Handles hours that wrap past midnight. */
export function inQuietHours(quiet, hhmm) {
  if (!quiet?.on || quiet.from === quiet.to) return false;
  const t = hhmm.slice(0, 5);
  return quiet.from < quiet.to ? t >= quiet.from && t < quiet.to : t >= quiet.from || t < quiet.to;
}

function toDevice(r) {
  return r && {
    endpoint: r.endpoint, deviceName: r.device_name, prefs: normalisePrefs(JSON.parse(r.prefs)),
    createdAt: r.created_at, lastOkAt: r.last_ok_at, failures: r.failures,
  };
}

export function getSubscription(endpoint, { app = getAppDatabase() } = {}) {
  ensurePushSchema(app);
  return toDevice(app.prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?').get(endpoint)) || null;
}

export function listSubscriptions({ app = getAppDatabase() } = {}) {
  ensurePushSchema(app);
  return app.prepare('SELECT * FROM push_subscriptions').all();
}

/** Insert or refresh a device. A new device starts at the newest event: no backlog. */
export function saveSubscription({ endpoint, p256dh, auth, deviceName = null, prefs = DEFAULT_PREFS }, { app = getAppDatabase() } = {}) {
  ensurePushSchema(app);
  app.prepare(`
    INSERT INTO push_subscriptions (endpoint, p256dh, auth, device_name, prefs, created_at, last_event_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth,
      device_name = COALESCE(excluded.device_name, device_name), prefs = excluded.prefs, failures = 0
  `).run(endpoint, p256dh, auth, deviceName, JSON.stringify(prefs), new Date().toISOString(), lastNotificationId({ app }));
  return getSubscription(endpoint, { app });
}

export function updatePrefs(endpoint, { prefs = null, deviceName = null }, { app = getAppDatabase() } = {}) {
  const current = getSubscription(endpoint, { app });
  if (!current) return null;
  app.prepare('UPDATE push_subscriptions SET prefs = ?, device_name = COALESCE(?, device_name) WHERE endpoint = ?')
    .run(JSON.stringify(prefs || current.prefs), deviceName, endpoint);
  return getSubscription(endpoint, { app });
}

export function deleteSubscription(endpoint, { app = getAppDatabase() } = {}) {
  ensurePushSchema(app);
  return app.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint).changes > 0;
}

/** What one device should be sent now, or null. Pure, for tests. */
export function buildPayload(events, { now = new Date(), unread = 0 } = {}) {
  if (!events.length) return null;
  const held = now - Date.parse(events[0].createdAt) > HELD_AFTER_MS;
  if (events.length === 1 && !held) {
    const e = events[0];
    return { id: e.id, title: e.title, body: e.body, url: e.url, tag: `${e.kind}:${e.scientificName}`, unread };
  }
  if (events.length <= COLLAPSE_OVER && !held) return null; // sent one by one (sendPending)
  const names = events.map((e) => e.title);
  const shown = names.slice(0, 4).join('; ') + (names.length > 4 ? `; and ${names.length - 4} more` : '');
  return {
    id: events[events.length - 1].id,
    title: held ? 'While you were away' : `${events.length} birds of note`,
    body: shown,
    url: '/?notifications=open',
    tag: 'summary',
    unread,
  };
}

async function deliver(row, payload, send) {
  try {
    await send({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify(payload), { TTL: TTL_SECONDS });
    return { ok: true };
  } catch (err) {
    return { ok: false, status: err.statusCode, error: err.body || err.message };
  }
}

let running = false;

/**
 * Send what's due to every device. `send` and `now` are injectable for tests.
 * Returns [{ endpoint, sent, result }] for logging and tests.
 */
export async function sendPending({ now = new Date(), app = getAppDatabase(), send = null } = {}) {
  if (!send && !configure()) return [];
  if (running) return [];
  running = true;
  const sender = send || webpush.sendNotification.bind(webpush);
  const hhmm = localTime(now);
  const out = [];
  try {
    ensurePushSchema(app);
    const advance = app.prepare('UPDATE push_subscriptions SET last_event_id = ?, last_ok_at = COALESCE(?, last_ok_at), failures = ? WHERE endpoint = ?');
    for (const row of listSubscriptions({ app })) {
      const prefs = normalisePrefs(JSON.parse(row.prefs));
      if (inQuietHours(prefs.quiet, hhmm)) continue;
      const all = pushableAfter(row.last_event_id, { app });
      if (!all.length) continue;
      const lastId = all[all.length - 1].id;
      const events = all.filter((e) => prefs.kinds[e.kind]);
      if (!events.length) { advance.run(lastId, null, row.failures, row.endpoint); continue; }

      const unread = unreadCount({ app });
      const summary = buildPayload(events, { now, unread });
      const payloads = summary ? [summary] : events.map((e) => buildPayload([e], { now: new Date(Date.parse(e.createdAt)), unread }));
      let failed = null;
      for (const p of payloads) {
        const r = await deliver(row, p, sender);
        out.push({ endpoint: row.endpoint, sent: p, result: r });
        if (!r.ok) { failed = r; break; }
      }
      if (!failed) {
        advance.run(lastId, now.toISOString(), 0, row.endpoint);
      } else if (failed.status === 404 || failed.status === 410) {
        deleteSubscription(row.endpoint, { app });
        console.log(`[Push] Subscription gone (${failed.status}), removed: ${row.device_name || 'a device'}`);
      } else {
        const failures = row.failures + 1;
        // After repeated failures give up on these events (cursor moves on) so one bad event can't block the rest
        advance.run(failures >= MAX_FAILURES ? lastId : row.last_event_id, null, failures >= MAX_FAILURES ? 0 : failures, row.endpoint);
        console.error(`[Push] Send to ${row.device_name || 'a device'} failed (${failed.status ?? 'network'}): ${String(failed.error).slice(0, 200)}`);
      }
    }
  } finally {
    running = false;
  }
  return out;
}

export async function sendTest(endpoint, { app = getAppDatabase(), send = null } = {}) {
  if (!send && !configure()) return { ok: false, status: 503, error: 'Push is not set up on the server' };
  ensurePushSchema(app);
  const row = app.prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?').get(endpoint);
  if (!row) return { ok: false, status: 404, error: 'Not subscribed' };
  const r = await deliver(row, {
    title: 'Test from Birdy', body: `Notifications work on ${row.device_name || 'this device'}`, url: '/watchlist', tag: 'test',
    unread: unreadCount({ app }),
  }, send || webpush.sendNotification.bind(webpush));
  if (!r.ok && (r.status === 404 || r.status === 410)) deleteSubscription(endpoint, { app });
  return r.ok ? r : { ok: false, status: 502, error: `The push service said ${r.status ?? 'no'}: ${String(r.error).slice(0, 200)}` };
}
