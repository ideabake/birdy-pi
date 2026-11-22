/**
 * Scheduled jobs (London time, like BirdNET-Pi): the clip keeper, Learning's recordings, and the
 * daily weather with a catch-up for days that were missed.
 */

import cron from 'node-cron';
import { getDatabase } from './db.js';
import { getAppDatabase } from './services/appDb.js';
import { fetchAndStoreWeather } from './services/weatherStorage.js';
import { LOCAL_TZ, localDate, localDateOffset } from './utils/localDate.js';

// Every job runs on London wall-clock time, like the Pi, whatever TZ the process has
const CRON_OPTIONS = { timezone: LOCAL_TZ };

let catchUpRunning = false;

/** Past days (before today, London) that have detections, oldest first. */
function getPastDetectionDates() {
  return getDatabase()
    .prepare('SELECT DISTINCT Date AS date FROM detections WHERE Date < ? ORDER BY Date')
    .all(localDate())
    .map(r => r.date);
}

/** Past detection days with no usable daily_weather row. */
export function findMissingWeatherDates() {
  const have = new Set(
    getAppDatabase()
      .prepare('SELECT date FROM daily_weather WHERE temp_high IS NOT NULL')
      .all()
      .map(r => r.date)
  );
  return getPastDetectionDates().filter(d => !have.has(d));
}

/** Fill in weather for missed days (cheap API calls, one at a time). Safe to run repeatedly. */
export async function runCatchUp() {
  if (catchUpRunning) {
    console.log('[CatchUp] Already running, skipped');
    return null;
  }
  catchUpRunning = true;
  const result = { weatherFilled: [], weatherFailed: [] };

  try {
    for (const date of findMissingWeatherDates()) {
      const ok = await fetchAndStoreWeather(date);
      (ok ? result.weatherFilled : result.weatherFailed).push(date);
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  } catch (error) {
    console.error('[CatchUp] Error:', error);
  } finally {
    catchUpRunning = false;
  }

  console.log(`[CatchUp] weather filled ${result.weatherFilled.length} (failed ${result.weatherFailed.length})`);
  return result;
}

/** ENABLE_SCHEDULER=false is for a second copy (a dev server) reading the same data. */
export function isSchedulerEnabled() {
  return !/^(false|0|no|off)$/i.test(process.env.ENABLE_SCHEDULER ?? 'true');
}

export function startScheduler({ reconcile = null } = {}) {
  // The clip keeper always runs: BirdNET-Pi deletes audio after about a month
  cron.schedule('30 4 * * *', async () => {
    const { archiveClips } = await import('./services/clipArchive.js');
    archiveClips();
  }, CRON_OPTIONS);

  // Learning's recordings, topped up after the clip keeper for the same reason
  cron.schedule('40 4 * * *', async () => {
    const { archiveLearningClips } = await import('./services/learning/media.js');
    archiveLearningClips();
  }, CRON_OPTIONS);

  // Detections deleted or relabelled in BirdNET-Pi (services/detectionsSync.js), before the clip keeper
  if (reconcile) cron.schedule('30 3 * * *', () => reconcile(), CRON_OPTIONS);

  if (!isSchedulerEnabled()) {
    console.log('Scheduler disabled (ENABLE_SCHEDULER=false) - no weather jobs');
    return;
  }

  // Yesterday's weather at 00:05, once the day is complete
  cron.schedule('5 0 * * *', async () => {
    const date = localDateOffset(-1);
    const ok = await fetchAndStoreWeather(date);
    console.log(ok ? `[Weather] Stored weather for ${date}` : `[Weather] Failed to fetch weather for ${date}`);
  }, CRON_OPTIONS);

  // Catch-up at 00:30, and once shortly after startup so a restart doesn't wait for it
  cron.schedule('30 0 * * *', () => runCatchUp(), CRON_OPTIONS);
  setTimeout(() => { runCatchUp(); }, 2 * 60 * 1000).unref();

  console.log('Scheduler started: clips 04:30, learning clips 04:40, weather 00:05, catch-up 00:30');
}
