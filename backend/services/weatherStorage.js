/**
 * Daily weather kept in app.db (table daily_weather), so charts can set it against detections
 * without calling Open-Meteo again.
 */

import { getDailyWeather } from './weather.js';
import { getAppDatabase } from './appDb.js';

function conditionsFromPrecipitation(precipitation) {
  if (precipitation === null || precipitation === undefined) return 'Unknown';
  if (precipitation === 0) return 'Dry';
  if (precipitation < 1) return 'Light rain';
  if (precipitation < 5) return 'Moderate rain';
  return 'Heavy rain';
}

export function storeWeather(weatherData) {
  getAppDatabase().prepare(`
    INSERT OR REPLACE INTO daily_weather
    (date, temp_high, temp_low, precipitation_mm, wind_speed_max, wind_direction, conditions)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    weatherData.date,
    weatherData.temperatureMax,
    weatherData.temperatureMin,
    weatherData.precipitation || 0,
    weatherData.windSpeedMax,
    weatherData.windDirectionCompass,
    conditionsFromPrecipitation(weatherData.precipitation)
  );
}

export function getStoredWeather(date) {
  return getAppDatabase().prepare('SELECT * FROM daily_weather WHERE date = ?').get(date);
}

export function getWeatherRange(startDate, endDate) {
  return getAppDatabase()
    .prepare('SELECT * FROM daily_weather WHERE date BETWEEN ? AND ? ORDER BY date')
    .all(startDate, endDate);
}

/** Fetch one day from Open-Meteo and store it. Returns true when a row was stored. */
export async function fetchAndStoreWeather(date) {
  try {
    const weather = await getDailyWeather(date);
    if (weather) {
      storeWeather(weather);
      return true;
    }
    return false;
  } catch (error) {
    console.error(`[WeatherStorage] Error fetching weather for ${date}:`, error.message);
    return false;
  }
}
