/**
 * Notifications: which species-days become events, deduplication, stale events never pushed,
 * and Web Push delivery per device (kinds, quiet hours, summaries, dead subscriptions).
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setupFixtures } from './fixtures.js';
import { addDays } from '../utils/localDate.js';

const D = '2026-06-15';
// 10:00 in London (BST) on D
const NOW = new Date(`${D}T09:00:00Z`);
const fx = setupFixtures({ detectionDates: [addDays(D, -400), addDays(D, -3), D] }); // Robin
process.env.WATCHLIST_PATH = join(fx.dir, 'watchlist.json');
writeFileSync(process.env.WATCHLIST_PATH, JSON.stringify({ species: [
  { scientificName: 'Troglodytes troglodytes', commonName: 'Eurasian Wren', addedAt: 'x' },
  { scientificName: 'Erithacus rubecula', commonName: 'European Robin', addedAt: 'x', notify: false },
] }));

const birds = new Database(fx.birdsPath);
const ins = birds.prepare('INSERT INTO detections (Date, Time, Sci_Name, Com_Name, Confidence, File_Name) VALUES (?, ?, ?, ?, ?, ?)');
const add = (date, time, sci, com) => ins.run(date, time, sci, com, 0.9, `${com.replace(/ /g, '_')}-90-${date}-birdnet-${time}.mp3`);
for (const t of ['09:40:00', '09:45:00']) {
  add(addDays(D, -40), t, 'Turdus merula', 'Eurasian Blackbird'); // back: 40 days away
  add(D, t, 'Turdus merula', 'Eurasian Blackbird');
  add(addDays(D, -2), t, 'Troglodytes troglodytes', 'Eurasian Wren'); // watched, here 2 days ago
  add(D, t, 'Troglodytes troglodytes', 'Eurasian Wren');
}
for (const t of ['06:00:00', '06:05:00']) add(D, t, 'Pica pica', 'Eurasian Magpie'); // new, but stale by 10:00
birds.close();

const { refreshDerived } = await import('../services/derived.js');
const { checkEvents, classify, describe, listNotifications, unreadCount, markRead, PARAMS } = await import('../services/notifications.js');
const push = await import('../services/push.js');
const { getAppDatabase } = await import('../services/appDb.js');
after(() => rmSync(fx.dir, { recursive: true, force: true }));

refreshDerived({ full: true });

test('classify: new beats unusual beats back beats watched', () => {
  const base = { date: D, historyStart: addDays(D, -500), likelihood: 80, watched: true };
  assert.equal(classify({ ...base, prev: null }), 'new');
  assert.equal(classify({ ...base, prev: null, historyStart: addDays(D, -20) }), 'watched', 'no "new" without a year of history');
  assert.equal(classify({ ...base, prev: addDays(D, -20), likelihood: 12 }), 'unusual');
  assert.equal(classify({ ...base, prev: addDays(D, -3), likelihood: 12 }), 'watched', 'a settled unlikely bird is not news daily');
  assert.equal(classify({ ...base, prev: addDays(D, -PARAMS.backGapDays) }), 'back');
  assert.equal(classify({ ...base, prev: addDays(D, -1) }), 'watched');
  assert.equal(classify({ ...base, prev: addDays(D, -1), watched: false }), null);
});

test('1 January does not announce every resident', () => {
  const jan1 = '2027-01-01';
  assert.equal(classify({ date: jan1, prev: '2026-12-30', likelihood: 90, watched: false, historyStart: '2024-01-01' }), null);
});

test('describe writes the title and body', () => {
  assert.deepEqual(describe({ kind: 'back', com: 'Chiffchaff', prev: '2026-03-12', firstTime: '07:41:10', today: '2026-11-22' }),
    { title: 'Chiffchaff is back', body: 'First since 12 Mar · heard 07:41' });
  assert.equal(describe({ kind: 'back', com: 'X', prev: '2025-03-12', firstTime: '07:41', today: '2026-11-22' }).body, 'First since 12 Mar 2025 · heard 07:41');
});

test('checkEvents finds the day\'s birds of note once', () => {
  const events = checkEvents({ now: NOW });
  const byName = Object.fromEntries(events.map((e) => [e.com_name, e]));
  assert.equal(byName['Eurasian Blackbird']?.kind, 'back');
  assert.equal(byName['Eurasian Wren']?.kind, 'watched');
  assert.equal(byName['Eurasian Magpie']?.kind, 'new');
  assert.equal(byName['European Robin'], undefined, 'notify off and seen 3 days ago');
  assert.equal(byName['Eurasian Blackbird'].push_ok, 1);
  assert.equal(byName['Eurasian Magpie'].push_ok, 0, 'last heard 06:05, four hours ago: never pushed');
  assert.equal(byName['Eurasian Blackbird'].url, '/species/Turdus_merula');
  assert.equal(byName['Eurasian Blackbird'].time, '09:40:00');
  assert.match(byName['Eurasian Blackbird'].file_name, /^Eurasian_Blackbird-90-/);

  assert.deepEqual(checkEvents({ now: NOW }), [], 'a second tick adds nothing');
  assert.equal(unreadCount(), 3);
});

test('the list, newest first, and read state', () => {
  const { notifications, unread } = listNotifications();
  assert.equal(unread, 3);
  assert.equal(notifications.length, 3);
  assert.ok(notifications[0].id > notifications[2].id);
  markRead({ ids: [notifications[0].id] });
  assert.equal(unreadCount(), 2);
  markRead({ all: true });
  assert.equal(unreadCount(), 0);
});

// --- push ---------------------------------------------------------------------------------

const app = getAppDatabase();
const sub = (n) => ({ endpoint: `https://push.example/${n}`, p256dh: 'p', auth: 'a' });

function addEvent(kind, com, createdAt) {
  const id = app.prepare(`INSERT INTO notifications (created_at, kind, sci_name, com_name, date, title, body, url, dedupe_key, push_ok)
    VALUES (?, ?, ?, ?, ?, ?, 'b', '/', ?, 1)`).run(createdAt, kind, com, com, D, `${com} t`, `${com}|${createdAt}|${Math.random()}`).lastInsertRowid;
  return Number(id);
}

test('quiet hours wrap past midnight', () => {
  const q = { on: true, from: '22:00', to: '07:00' };
  assert.equal(push.inQuietHours(q, '23:10'), true);
  assert.equal(push.inQuietHours(q, '06:59:59'), true);
  assert.equal(push.inQuietHours(q, '07:00'), false);
  assert.equal(push.inQuietHours({ ...q, on: false }, '23:10'), false);
  assert.equal(push.inQuietHours({ on: true, from: '13:00', to: '14:00' }, '13:30'), true);
});

test('a new device starts with no backlog; it gets fresh events of its kinds, one at a time', async () => {
  push.saveSubscription({ ...sub(1), deviceName: 'Alex' });
  push.saveSubscription({ ...sub(2), deviceName: 'Kit', prefs: push.normalisePrefs({ kinds: { back: false } }) });
  const sent = [];
  const send = async (s, payload) => { sent.push({ to: s.endpoint, ...JSON.parse(payload) }); };
  const now = new Date();
  assert.deepEqual(await push.sendPending({ now, send }), [], 'old events are not a backlog');

  addEvent('back', 'Fieldfare', now.toISOString());
  addEvent('watched', 'Wren', now.toISOString());
  await push.sendPending({ now: new Date(`${D}T11:00:00Z`), send }); // 12:00 London: no quiet hours
  assert.deepEqual(sent.filter((s) => s.to.endsWith('/1')).map((s) => s.title), ['Fieldfare t', 'Wren t']);
  assert.deepEqual(sent.filter((s) => s.to.endsWith('/2')).map((s) => s.title), ['Wren t'], 'Kit turned "back" off');
  sent.length = 0;
  await push.sendPending({ now: new Date(`${D}T11:01:00Z`), send });
  assert.equal(sent.length, 0, 'the cursor moved on');
});

test('quiet hours hold events back, then one summary', async () => {
  const sent = [];
  const send = async (s, payload) => { sent.push({ to: s.endpoint, ...JSON.parse(payload) }); };
  const night = new Date(`${D}T02:00:00Z`); // 03:00 London
  addEvent('back', 'Redwing', night.toISOString());
  await push.sendPending({ now: night, send });
  assert.equal(sent.length, 0);
  await push.sendPending({ now: new Date(`${D}T06:30:00Z`), send }); // 07:30 London
  const alex = sent.filter((s) => s.to.endsWith('/1'));
  assert.equal(alex.length, 1);
  assert.equal(alex[0].title, 'While you were away');
  assert.match(alex[0].body, /Redwing/);
});

test('more than three at once collapse into one', () => {
  const now = new Date();
  const events = [1, 2, 3, 4, 5].map((i) => ({ id: i, kind: 'back', scientificName: `s${i}`, title: `Bird ${i} is back`, createdAt: now.toISOString() }));
  const p = push.buildPayload(events, { now });
  assert.equal(p.title, '5 birds of note');
  assert.equal(p.body, 'Bird 1 is back; Bird 2 is back; Bird 3 is back; Bird 4 is back; and 1 more');
  assert.equal(push.buildPayload(events.slice(0, 2), { now }), null, 'two are sent one by one');
});

test('a dead subscription (410) is removed; other failures retry', async () => {
  addEvent('watched', 'Wren', new Date().toISOString());
  const now = new Date(`${D}T12:00:00Z`);
  await push.sendPending({ now, send: async (s) => { if (s.endpoint.endsWith('/2')) throw Object.assign(new Error('gone'), { statusCode: 410 }); } });
  assert.equal(push.getSubscription(sub(2).endpoint), null);
  addEvent('watched', 'Wren', new Date().toISOString());
  await push.sendPending({ now, send: async () => { throw Object.assign(new Error('busy'), { statusCode: 503 }); } });
  const d = push.getSubscription(sub(1).endpoint);
  assert.equal(d.failures, 1);
});

test('prefs are cleaned up', () => {
  const p = push.normalisePrefs({ kinds: { new: false, bogus: true }, quiet: { from: '25:00', to: '06:30', on: 'yes' } });
  assert.deepEqual(p, { kinds: { new: false, unusual: true, back: true, watched: true }, quiet: { on: true, from: '22:00', to: '06:30' } });
});
