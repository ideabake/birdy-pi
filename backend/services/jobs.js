/**
 * One-off background jobs, each a script run in its own process so the server stays responsive:
 * the eBird history backfill (hours, at eBird's pace) and Learning's photos from iNaturalist.
 * Both scripts are resumable, so a job that was interrupted simply runs again on the next start.
 * State is kept in <data>/jobs.json: { [name]: { state, startedAt, finishedAt, line } }.
 */

import { spawn } from 'child_process';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { DATA_DIR } from '../config/site.js';

const BACKEND = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATE_PATH = join(DATA_DIR, 'jobs.json');

const JOBS = {
  'learning-photos': { label: 'Bird photos for Learn', script: 'scripts/fetch_learning_photos.js', args: [], wanted: () => true },
  'ebird-history': { label: 'eBird history for the likelihood filter', script: 'scripts/backfill_ebird_history.js', args: ['--years', '4'], wanted: () => Boolean(process.env.EBIRD_API_KEY && process.env.EBIRD_COUNTY) },
};

const running = new Map();
let state = {};
try { if (existsSync(STATE_PATH)) state = JSON.parse(readFileSync(STATE_PATH, 'utf8')); } catch { state = {}; }
const persist = () => { try { writeFileSync(STATE_PATH, JSON.stringify(state, null, 2)); } catch { /* reported state is best effort */ } };

export function jobStatus() {
  return Object.entries(JOBS).filter(([, j]) => j.wanted()).map(([name, j]) => ({
    name, label: j.label, state: running.has(name) ? 'running' : state[name]?.state ?? 'waiting',
    startedAt: state[name]?.startedAt ?? null, finishedAt: state[name]?.finishedAt ?? null, line: state[name]?.line ?? null,
  }));
}

export function runJob(name) {
  const job = JOBS[name];
  if (!job || running.has(name) || !job.wanted()) return false;
  const child = spawn(process.execPath, [join(BACKEND, job.script), ...job.args], { cwd: BACKEND, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  running.set(name, child);
  state[name] = { state: 'running', startedAt: new Date().toISOString(), finishedAt: null, line: null };
  persist();
  let lastWrite = 0;
  const onData = (buf) => {
    const line = buf.toString().trim().split('\n').pop()?.trim();
    if (!line) return;
    state[name].line = line.slice(0, 200);
    if (Date.now() - lastWrite > 15_000) { lastWrite = Date.now(); persist(); }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('close', (code) => {
    running.delete(name);
    state[name] = { ...state[name], state: code === 0 ? 'done' : 'failed', finishedAt: new Date().toISOString() };
    persist();
    console.log(`[Jobs] ${name} ${code === 0 ? 'finished' : `failed (exit ${code})`}: ${state[name].line ?? ''}`);
  });
  console.log(`[Jobs] Started ${name}`);
  return true;
}

/** Start whatever has not finished yet, one at a time, a little after startup. */
export function startJobs() {
  setTimeout(() => {
    const next = () => {
      const todo = Object.keys(JOBS).find((n) => JOBS[n].wanted() && state[n]?.state !== 'done' && !running.has(n) && !state[n]?.tried);
      if (!todo) return;
      state[todo] = { ...state[todo], tried: true };
      if (runJob(todo)) running.get(todo).on('close', next); else next();
    };
    for (const n of Object.keys(state)) delete state[n].tried;
    next();
  }, 30_000).unref();
}
