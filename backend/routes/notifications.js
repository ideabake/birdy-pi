/**
 * Notifications API (/api/notifications): the bell's list and read state (services/notifications.js)
 * and Web Push subscriptions for each device (services/push.js).
 */

import express from 'express';
import { listNotifications, unreadCount, markRead } from '../services/notifications.js';
import {
  vapidPublicKey, saveSubscription, updatePrefs, deleteSubscription, getSubscription, sendTest, normalisePrefs,
} from '../services/push.js';

const router = express.Router();

const isId = (v) => Number.isInteger(v) && v > 0;

// GET /api/notifications?before=<id>&limit=30 → { notifications, unread }
router.get('/', (req, res) => {
  const before = req.query.before ? Number(req.query.before) : null;
  if (before !== null && !isId(before)) return res.status(400).json({ error: 'Invalid before' });
  const limit = req.query.limit ? Number(req.query.limit) : 30;
  res.json(listNotifications({ before, limit }));
});

// GET /api/notifications/unread → { count }
router.get('/unread', (req, res) => {
  res.json({ count: unreadCount() });
});

// POST /api/notifications/read { ids: [1, 2] } or { all: true } → { marked, unread }
router.post('/read', (req, res) => {
  const { ids, all } = req.body || {};
  if (all !== true && !(Array.isArray(ids) && ids.length <= 500 && ids.every(isId))) {
    return res.status(400).json({ error: 'Send { ids: [..] } or { all: true }' });
  }
  const marked = markRead(all === true ? { all: true } : { ids });
  res.json({ marked, unread: unreadCount() });
});

// --- Web Push -----------------------------------------------------------------------------

// GET /api/notifications/vapid-key → { key } (null when push isn't configured)
router.get('/vapid-key', (req, res) => {
  res.json({ key: vapidPublicKey() });
});

function readSubscription(body) {
  const sub = body?.subscription;
  const endpoint = sub?.endpoint;
  if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint) || endpoint.length > 1000) return null;
  const { p256dh, auth } = sub.keys || {};
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 200 || auth.length > 100) return null;
  return { endpoint, p256dh, auth };
}

function readEndpoint(body) {
  const e = body?.endpoint;
  return typeof e === 'string' && /^https:\/\//.test(e) && e.length <= 1000 ? e : null;
}

function readDeviceName(body) {
  const n = body?.deviceName;
  if (n == null) return null;
  return typeof n === 'string' ? n.trim().slice(0, 40) || null : null;
}

// POST /api/notifications/subscriptions { subscription, deviceName?, prefs? } → { device }
router.post('/subscriptions', (req, res) => {
  const sub = readSubscription(req.body);
  if (!sub) return res.status(400).json({ error: 'Invalid push subscription' });
  if (!vapidPublicKey()) return res.status(503).json({ error: 'Push is not set up on the server' });
  const device = saveSubscription({ ...sub, deviceName: readDeviceName(req.body), prefs: normalisePrefs(req.body.prefs) });
  res.json({ device });
});

// POST /api/notifications/subscriptions/lookup { endpoint } → { device } or 404 (POST: endpoints are long)
router.post('/subscriptions/lookup', (req, res) => {
  const endpoint = readEndpoint(req.body);
  if (!endpoint) return res.status(400).json({ error: 'Invalid endpoint' });
  const device = getSubscription(endpoint);
  if (!device) return res.status(404).json({ error: 'Not subscribed' });
  res.json({ device });
});

// PATCH /api/notifications/subscriptions { endpoint, prefs?, deviceName? } → { device }
router.patch('/subscriptions', (req, res) => {
  const endpoint = readEndpoint(req.body);
  if (!endpoint) return res.status(400).json({ error: 'Invalid endpoint' });
  const device = updatePrefs(endpoint, {
    prefs: req.body.prefs ? normalisePrefs(req.body.prefs) : null,
    deviceName: readDeviceName(req.body),
  });
  if (!device) return res.status(404).json({ error: 'Not subscribed' });
  res.json({ device });
});

// DELETE /api/notifications/subscriptions { endpoint }
router.delete('/subscriptions', (req, res) => {
  const endpoint = readEndpoint(req.body);
  if (!endpoint) return res.status(400).json({ error: 'Invalid endpoint' });
  res.json({ deleted: deleteSubscription(endpoint) });
});

// POST /api/notifications/test { endpoint } → sends "Test from Birdy" to that device
router.post('/test', async (req, res) => {
  const endpoint = readEndpoint(req.body);
  if (!endpoint) return res.status(400).json({ error: 'Invalid endpoint' });
  const r = await sendTest(endpoint);
  if (!r.ok) return res.status(r.status || 502).json({ error: r.error });
  res.json({ ok: true });
});

export default router;
