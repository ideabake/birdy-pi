/**
 * Updates from the page: version comparison, the release check, the install run (with a stand-in
 * installer and no network), the service-file comparison and the routes.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { createUpdater, isNewer, parseVersion, UpdateError } from '../services/updates.js';
import { updatesRouter } from '../routes/updates.js';

const TEMPLATE = 'User=@USER@\nExecStart=@BIRDY_HOME@/bin/birdy-run\nEnvironment=PORT=@PORT@\n';

/** A throwaway ~/birdy: app/VERSION, bin/birdy, data/. */
function makeHome({ version = 'v1.2.0', installed = true } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'birdy-home-'));
  for (const d of ['app/deploy', 'bin', 'data']) mkdirSync(join(home, d), { recursive: true });
  if (version) writeFileSync(join(home, 'app', 'VERSION'), `${version}\n`);
  writeFileSync(join(home, 'app', 'deploy', 'birdy.service'), TEMPLATE);
  if (installed) writeFileSync(join(home, 'bin', 'birdy'), '#!/bin/sh\n');
  return home;
}

const release = (tag, { asset = true, body = 'Faster cards.' } = {}) => async () => ({
  ok: true,
  json: async () => ({ tag_name: tag, body, html_url: `https://example.test/${tag}`, assets: asset ? [{ name: 'birdy-linux-arm64.tar.gz' }] : [] }),
});

/** A stand-in for the installer process. */
function fakeChild() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  return child;
}

function updater(home, extra = {}) {
  return createUpdater({ appDir: join(home, 'app'), home, dataDir: join(home, 'data'), unitPath: join(home, 'unit'), restartDelayMs: 0, ...extra });
}

const tick = () => new Promise((r) => setTimeout(r, 10));
const bold = (s) => `\n\u001b[1m${s}\u001b[0m\n`;

test('versions: only vX.Y.Z counts, and numbers compare as numbers', () => {
  assert.deepEqual(parseVersion('v0.10.3'), [0, 10, 3]);
  assert.equal(parseVersion('dev-202611281200'), null);
  assert.equal(parseVersion('v1.2.3-beta'), null);
  assert.equal(isNewer('v0.10.0', 'v0.9.2'), true);
  assert.equal(isNewer('v0.9.2', 'v0.10.0'), false);
  assert.equal(isNewer('v1.0.0', 'v1.0.0'), false);
  assert.equal(isNewer('v2.0.0', 'dev-1'), false);
});

test('off for a development build or without the installed helper', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: false, status: 500 }; };
  const dev = updater(makeHome({ version: 'dev-1' }), { fetchImpl });
  assert.equal(dev.status().enabled, false);
  await dev.checkForUpdate();
  assert.equal(calls, 0);
  assert.throws(() => dev.installUpdate(), UpdateError);

  const bare = updater(makeHome({ installed: false }), { fetchImpl });
  assert.equal(bare.status().enabled, false);
});

test('check: a newer release is offered, with its notes, and remembered', async () => {
  const home = makeHome();
  const u = updater(home, { fetchImpl: release('v1.3.0') });
  assert.equal(u.status().available, false);
  const s = await u.checkForUpdate();
  assert.equal(s.available, true);
  assert.equal(s.latest, 'v1.3.0');
  assert.equal(s.notes, 'Faster cards.');
  assert.ok(s.checkedAt);
  // A restart reads the last answer instead of asking again
  assert.equal(updater(home).status().latest, 'v1.3.0');
});

test('check: the same version, an older one, or a release without the Pi bundle is no update', async () => {
  assert.equal((await updater(makeHome(), { fetchImpl: release('v1.2.0') }).checkForUpdate()).available, false);
  assert.equal((await updater(makeHome(), { fetchImpl: release('v1.1.9') }).checkForUpdate()).available, false);
  const s = await updater(makeHome(), { fetchImpl: release('v1.3.0', { asset: false }) }).checkForUpdate();
  assert.equal(s.available, false);
  assert.equal(s.latest, null);
});

test('check: GitHub out of reach keeps the last answer and says so', async () => {
  const home = makeHome();
  await updater(home, { fetchImpl: release('v1.3.0') }).checkForUpdate();
  const s = await updater(home, { fetchImpl: async () => { throw new Error('offline'); } }).checkForUpdate();
  assert.equal(s.latest, 'v1.3.0');
  assert.match(s.checkError, /GitHub/);
});

test('install: runs the helper without the service steps, reports the steps, then exits to restart', async () => {
  const home = makeHome();
  const child = fakeChild();
  let spawned = null;
  let exited = null;
  const u = updater(home, {
    fetchImpl: release('v1.3.0'),
    spawnImpl: (cmd, args, opts) => { spawned = { cmd, args, opts }; return child; },
    exit: (code) => { exited = code; },
  });
  await u.checkForUpdate();
  assert.equal(u.installUpdate().state, 'installing');
  assert.equal(spawned.cmd, join(home, 'bin', 'birdy'));
  assert.deepEqual(spawned.args, ['update']);
  assert.equal(spawned.opts.env.BIRDY_NO_SERVICE, '1');
  assert.equal(spawned.opts.env.BIRDY_HOME, home);
  assert.throws(() => u.installUpdate(), /already running/);

  child.stdout.emit('data', Buffer.from(`${bold('Checking this machine')}  Found BirdNET-Pi\n${bold('Downloading the latest')}`));
  child.stderr.emit('data', Buffer.from('###   40%\r######  80%\r'));
  child.stdout.emit('data', Buffer.from(`${bold('Installing')}  Birdy v1.3.0\n${bold('Birdy is installed in /x (no service was set up, as asked).')}`));
  assert.deepEqual(u.status().steps, ['Checking this machine', 'Downloading the latest', 'Installing']);

  writeFileSync(join(home, 'app', 'VERSION'), 'v1.3.0\n'); // what the installer's swap does
  child.emit('close', 0);
  assert.equal(u.status().state, 'restarting');
  assert.equal(u.status().steps.at(-1), 'Restarting');
  await tick();
  assert.equal(exited, 0);
  // The log is written through a stream: give it a moment to reach the disk
  const logPath = join(home, 'data', 'update.log');
  for (let i = 0; i < 100 && !(existsSync(logPath) && readFileSync(logPath, 'utf8')); i++) await tick();
  assert.match(readFileSync(logPath, 'utf8'), /Checking this machine/);
});

test('install: a failed installer is reported in its own words and nothing restarts', async () => {
  const home = makeHome();
  const child = fakeChild();
  let exited = null;
  const u = updater(home, { fetchImpl: release('v1.3.0'), spawnImpl: () => child, exit: (c) => { exited = c; } });
  await u.checkForUpdate();
  u.installUpdate();
  child.stderr.emit('data', Buffer.from('\n\u001b[1mBirdy could not be installed:\u001b[0m the download failed. Run the install again.\n'));
  child.emit('close', 1);
  await tick();
  const s = u.status();
  assert.equal(s.state, 'failed');
  assert.equal(s.error, 'The download failed. Run the install again.');
  assert.equal(exited, null);
  // and it can be tried again
  assert.equal(updater(home, { fetchImpl: release('v1.3.0'), spawnImpl: fakeChild }).status().state, 'idle');
});

test('install: refused when there is nothing newer', async () => {
  const u = updater(makeHome(), { fetchImpl: release('v1.2.0'), spawnImpl: () => assert.fail('must not run') });
  await u.checkForUpdate();
  assert.throws(() => u.installUpdate(), /latest version/);
});

test('confirmStart: removes the pending marker and the previous version', async () => {
  const home = makeHome();
  writeFileSync(join(home, '.update-pending'), '1\n');
  mkdirSync(join(home, 'app.old', 'backend'), { recursive: true });
  updater(home).confirmStart();
  await tick();
  assert.equal(existsSync(join(home, '.update-pending')), false);
  assert.equal(existsSync(join(home, 'app.old')), false);
});

test('confirmStart: touches nothing in a development checkout', async () => {
  const home = makeHome({ installed: false });
  mkdirSync(join(home, 'app.old'));
  updater(home).confirmStart();
  await tick();
  assert.equal(existsSync(join(home, 'app.old')), true);
});

test('status: a rolled-back version and a changed service file are reported', () => {
  const home = makeHome();
  const u = updater(home);
  assert.equal(u.status().rolledBackFrom, null);
  assert.equal(u.status().needsSsh, false); // no service file to compare with

  writeFileSync(join(home, '.update-failed'), 'v1.3.0\n');
  assert.equal(u.status().rolledBackFrom, 'v1.3.0');

  const port = process.env.PORT || '3001';
  const rendered = TEMPLATE.replaceAll('@USER@', userInfo().username).replaceAll('@BIRDY_HOME@', home).replaceAll('@PORT@', port);
  writeFileSync(join(home, 'unit'), rendered);
  assert.equal(u.status().needsSsh, false);
  writeFileSync(join(home, 'unit'), rendered.replace('birdy-run', 'node server.js'));
  assert.equal(u.status().needsSsh, true);
});

test('routes: reading is open, acting needs the page\'s own header', async () => {
  const home = makeHome();
  const u = updater(home, { fetchImpl: release('v1.3.0'), spawnImpl: fakeChild, exit: () => {} });
  const app = express();
  app.use(express.json());
  app.use('/api/updates', updatesRouter(u));
  let server;
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}/api/updates`;
  try {
    assert.equal((await (await fetch(base)).json()).current, 'v1.2.0');
    assert.equal((await fetch(`${base}/check`, { method: 'POST' })).status, 403);
    assert.equal((await fetch(`${base}/install`, { method: 'POST' })).status, 403);

    const own = { method: 'POST', headers: { 'X-Birdy': '1' } };
    assert.equal((await (await fetch(`${base}/check`, own)).json()).available, true);
    const first = await fetch(`${base}/install`, own);
    assert.equal(first.status, 202);
    assert.equal((await first.json()).state, 'installing');
    const second = await fetch(`${base}/install`, own);
    assert.equal(second.status, 409);
    assert.match((await second.json()).error, /already running/);
  } finally {
    server.close();
  }
});
