/**
 * The launcher (deploy/birdy-run): starts Birdy, and goes back to the previous version when an
 * update has not started after two tries. Run here with a stand-in for node.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const LAUNCHER = fileURLToPath(new URL('../../deploy/birdy-run', import.meta.url));

function makeHome({ old = true } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'birdy-run-'));
  const version = (dir, v) => {
    mkdirSync(join(home, dir, 'backend'), { recursive: true });
    writeFileSync(join(home, dir, 'backend', 'server.js'), '');
    writeFileSync(join(home, dir, 'VERSION'), `${v}\n`);
  };
  version('app', 'v2.0.0');
  if (old) version('app.old', 'v1.0.0');
  // Stands in for node: says which version it was started in
  const node = join(home, 'fake-node');
  writeFileSync(node, '#!/bin/sh\necho "started $(cat ../VERSION) $1"\n');
  chmodSync(node, 0o755);
  return { home, node };
}

const run = ({ home, node }) => spawnSync('bash', [LAUNCHER], { env: { ...process.env, BIRDY_HOME: home, BIRDY_NODE: node }, encoding: 'utf8' });
const read = (home, f) => readFileSync(join(home, f), 'utf8').trim();

test('a normal start runs server.js from the app and leaves everything alone', () => {
  const h = makeHome();
  const r = run(h);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /started v2\.0\.0 server\.js/);
  assert.equal(existsSync(join(h.home, 'app.old')), true);
  assert.equal(existsSync(join(h.home, '.update-pending')), false);
});

test('an update gets two starts; the third goes back to the previous version', () => {
  const h = makeHome();
  writeFileSync(join(h.home, '.update-pending'), '0\n');

  assert.match(run(h).stdout, /started v2\.0\.0/);
  assert.equal(read(h.home, '.update-pending'), '1');
  assert.match(run(h).stdout, /started v2\.0\.0/);
  assert.equal(read(h.home, '.update-pending'), '2');

  const third = run(h);
  assert.match(third.stdout, /v2\.0\.0 did not start/);
  assert.match(third.stdout, /started v1\.0\.0/);
  assert.equal(read(h.home, 'app/VERSION'), 'v1.0.0');
  assert.equal(read(h.home, 'app.failed/VERSION'), 'v2.0.0');
  assert.equal(read(h.home, '.update-failed'), 'v2.0.0');
  assert.equal(existsSync(join(h.home, '.update-pending')), false);
  assert.equal(existsSync(join(h.home, 'app.old')), false);

  // and it stays there
  assert.match(run(h).stdout, /started v1\.0\.0/);
});

test('with no previous version to go back to, it keeps starting what it has', () => {
  const h = makeHome({ old: false });
  writeFileSync(join(h.home, '.update-pending'), '5\n');
  assert.match(run(h).stdout, /started v2\.0\.0/);
  assert.equal(existsSync(join(h.home, '.update-failed')), false);
});

test('a damaged marker counts from the start', () => {
  const h = makeHome();
  writeFileSync(join(h.home, '.update-pending'), 'nonsense\n');
  assert.match(run(h).stdout, /started v2\.0\.0/);
  assert.equal(read(h.home, '.update-pending'), '1');
});
