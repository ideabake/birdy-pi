/**
 * Updates from the page: is there a newer release, and install it.
 *
 * Only on an installed Birdy (a release version in app/VERSION and ~/birdy/bin/birdy present), so a
 * development checkout never offers or installs anything.
 *
 * Installing runs the same `~/birdy/bin/birdy update` as over SSH, with BIRDY_NO_SERVICE=1 so the
 * installer skips its sudo steps; then this process exits and the service manager starts the new
 * version. The launcher (deploy/birdy-run) goes back to the previous version if the new one does
 * not start; confirmStart() tells it this one did.
 *
 * Files in ~/birdy: .update-pending (an update waiting to prove itself), app.old (the previous
 * version until then), .update-failed (the version the launcher gave up on).
 */

import { spawn as nodeSpawn } from 'child_process';
import { createWriteStream, existsSync, readFileSync, rm, rmSync, writeFileSync } from 'fs';
import { userInfo } from 'os';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { DATA_DIR } from '../config/site.js';
import { EXTERNAL_API_TIMEOUT_MS } from '../config/http.js';

const APP_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ASSET = 'birdy-linux-arm64.tar.gz';
const DEFAULT_REPO = 'ideabake/birdy-pi';
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const FIRST_CHECK_MS = 60 * 1000;
const BOLD = /\u001b\[1m(.*?)\u001b\[0m/;

export class UpdateError extends Error {}

/** "v1.2.3" → [1, 2, 3]; anything else (a dev build, a pre-release) → null. */
export function parseVersion(v) {
  const m = /^v(\d+)\.(\d+)\.(\d+)$/.exec(String(v ?? '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** True when release version `a` is newer than `b`. Unparseable versions are never newer. */
export function isNewer(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

const readText = (path) => {
  try { return readFileSync(path, 'utf8').trim() || null; } catch { return null; }
};

export function createUpdater({
  appDir = APP_DIR,
  home = process.env.BIRDY_HOME || dirname(appDir),
  dataDir = DATA_DIR,
  unitPath = '/etc/systemd/system/birdy.service',
  fetchImpl = (...a) => fetch(...a),
  spawnImpl = nodeSpawn,
  exit = (code) => process.exit(code),
  restartDelayMs = 300,
} = {}) {
  const current = readText(join(appDir, 'VERSION'));
  const enabled = Boolean(parseVersion(current)) && existsSync(join(home, 'bin', 'birdy'));
  const checkPath = join(dataDir, 'update-check.json');

  let check = { latest: null, notes: null, url: null, checkedAt: null, checkError: null };
  try { check = { ...check, ...JSON.parse(readFileSync(checkPath, 'utf8')), checkError: null }; } catch { /* no check yet */ }
  let run = { state: 'idle', steps: [], error: null, target: null };

  /** The service file this release would install differs from the one systemd has: sudo is needed. */
  function needsSsh() {
    const template = readText(join(appDir, 'deploy', 'birdy.service'));
    const installed = readText(unitPath);
    if (!template || !installed) return false;
    let user = '';
    try { user = userInfo().username; } catch { /* no passwd entry */ }
    const port = process.env.PORT || readText(join(home, '.port')) || '3001';
    const wanted = template.replaceAll('@USER@', user).replaceAll('@BIRDY_HOME@', home).replaceAll('@PORT@', String(port));
    return wanted.trim() !== installed;
  }

  function status() {
    return {
      enabled,
      current,
      latest: check.latest,
      available: enabled && isNewer(check.latest, current),
      notes: check.notes,
      url: check.url,
      checkedAt: check.checkedAt,
      checkError: check.checkError,
      state: run.state,
      steps: run.steps,
      target: run.target,
      error: run.error,
      rolledBackFrom: enabled ? readText(join(home, '.update-failed')) : null,
      needsSsh: enabled && needsSsh(),
    };
  }

  async function checkForUpdate() {
    if (!enabled) return status();
    const repo = readText(join(home, '.repo')) || DEFAULT_REPO;
    const token = readText(join(home, '.token'));
    try {
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('bad repository name');
      const base = process.env.BIRDY_UPDATE_API || 'https://api.github.com';
      const res = await fetchImpl(`${base}/repos/${repo}/releases/latest`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'birdy-pi',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
      const rel = await res.json();
      // A release without the Pi bundle (still building, or not for the Pi) is not an update
      const usable = parseVersion(rel.tag_name) && (rel.assets ?? []).some((a) => a.name === ASSET);
      check = {
        latest: usable ? rel.tag_name : check.latest,
        notes: usable ? String(rel.body ?? '').trim().slice(0, 2000) || null : check.notes,
        url: usable ? rel.html_url ?? null : check.url,
        checkedAt: new Date().toISOString(),
        checkError: null,
      };
      try { writeFileSync(checkPath, JSON.stringify({ ...check, checkError: undefined }, null, 2)); } catch { /* kept in memory */ }
    } catch (error) {
      check = { ...check, checkError: 'Could not reach GitHub to look for updates' };
      console.warn(`[Updates] Check failed: ${error.message}`);
    }
    return status();
  }

  function installUpdate() {
    if (!enabled) throw new UpdateError('Updates from the page are not available on this install');
    if (run.state === 'installing' || run.state === 'restarting') throw new UpdateError('An update is already running');
    if (!isNewer(check.latest, current)) throw new UpdateError('Birdy is already on the latest version');

    run = { state: 'installing', steps: [], error: null, target: check.latest };
    let log = null;
    try { log = createWriteStream(join(dataDir, 'update.log')); } catch { /* the log is a convenience */ }
    const child = spawnImpl(join(home, 'bin', 'birdy'), ['update'], {
      cwd: home,
      env: { ...process.env, BIRDY_HOME: home, BIRDY_NO_SERVICE: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    console.log(`[Updates] Installing ${check.latest}`);

    let failure = null;
    let rest = '';
    const onData = (buf) => {
      log?.write(buf);
      const lines = (rest + buf.toString()).split(/[\r\n]+/);
      rest = lines.pop();
      for (const line of lines) {
        const bold = BOLD.exec(line)?.[1];
        if (!bold) continue;
        if (bold.startsWith('Birdy could not be installed')) failure = line.slice(line.indexOf('\u001b[0m') + 4).trim();
        else if (!bold.startsWith('Birdy is ')) run.steps.push(bold);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (error) => {
      run = { ...run, state: 'failed', error: `The installer could not be started (${error.code ?? error.message})` };
    });
    child.on('close', (code) => {
      log?.end();
      if (run.state !== 'installing') return;
      if (code !== 0) {
        const why = failure ? failure.charAt(0).toUpperCase() + failure.slice(1) : 'The update did not finish';
        run = { ...run, state: 'failed', error: why };
        console.error(`[Updates] Failed (exit ${code}): ${why}`);
        return;
      }
      if (readText(join(appDir, 'VERSION')) === current) {
        // The installer found nothing newer after all
        run = { state: 'idle', steps: [], error: null, target: null };
        return;
      }
      run.steps.push('Restarting');
      run.state = 'restarting';
      console.log('[Updates] Installed; restarting');
      setTimeout(() => exit(0), restartDelayMs);
    });
    return status();
  }

  /** This version is up and listening: the update is kept and the previous version can go. */
  function confirmStart() {
    if (!existsSync(join(home, 'bin', 'birdy'))) return;
    try { rmSync(join(home, '.update-pending'), { force: true }); } catch { /* the launcher counts again */ }
    if (existsSync(join(home, 'app.old'))) rm(join(home, 'app.old'), { recursive: true, force: true }, () => {});
  }

  function startChecks() {
    if (!enabled) return;
    setTimeout(checkForUpdate, FIRST_CHECK_MS).unref();
    setInterval(checkForUpdate, CHECK_EVERY_MS).unref();
  }

  return { enabled, status, checkForUpdate, installUpdate, confirmStart, startChecks, needsSsh };
}

let shared = null;
/** The updater for this install. */
export function getUpdater() {
  if (!shared) shared = createUpdater();
  return shared;
}
