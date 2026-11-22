/**
 * Weather Service
 * 
 * Integrates with Open-Meteo API to fetch current and historical weather data.
 * Open-Meteo is free and requires no API key.
 * 
 * Data includes: temperature, humidity, wind speed, wind direction
 */

import dotenv from 'dotenv';
import { localDate, LOCAL_TZ } from '../utils/localDate.js';

dotenv.config();

// Location configuration - uses same env vars as speciesFilter.js
const LOCATION = {
  lat: parseFloat(process.env.LOCATION_LAT) || 51.5074,
  lng: parseFloat(process.env.LOCATION_LNG) || -0.1278
};

// Simple in-memory cache to avoid repeated API calls
// Cache entries expire after the specified duration
const cache = {
  current: { data: null, timestamp: 0 },
  hourly: {},  // Keyed by date string
  daily: {}    // Keyed by date string
};

// Cache durations in milliseconds
const CACHE_DURATION = {
  current: 10 * 60 * 1000,     // 10 minutes for current weather
  hourly: 30 * 60 * 1000,      // 30 minutes for today's hourly
  historical: 24 * 60 * 60 * 1000  // 24 hours for historical data
};

/**
 * Check if a cache entry is still valid
 */
function isCacheValid(entry, duration) {
  return entry && entry.data && (Date.now() - entry.timestamp) < duration;
}

/**
 * Convert wind direction in degrees to compass direction
 * e.g., 0 = N, 90 = E, 180 = S, 270 = W
 */
export function degreesToCompass(degrees) {
  if (degrees === null || degrees === undefined) return 'N/A';
  
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 
                      'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = Math.round(degrees / 22.5) % 16;
  return directions[index];
}

/**
 * Get today's London date in YYYY-MM-DD format
 */
function getTodayDate() {
  return localDate();
}

const METEO_TIMEOUT_MS = 15_000;

/**
 * Fetch from Open-Meteo with the garden's time zone and a timeout.
 * timezone=Europe/London makes daily values cover the local day and hourly index i mean local
 * hour i (Open-Meteo returns 24 local hours even on the DST change days); without it both are UTC.
 */
function meteoFetch(url) {
  return fetch(`${url}&timezone=${encodeURIComponent(LOCAL_TZ)}`, {
    signal: AbortSignal.timeout(METEO_TIMEOUT_MS)
  });
}

/**
 * Fetch current weather conditions
 * Returns: temperature, humidity, wind speed, wind direction
 */
export async function getCurrentWeather() {
  // Check cache first
  if (isCacheValid(cache.current, CACHE_DURATION.current)) {
    return cache.current.data;
  }
  
  try {
    const url = `https://api.open-meteo.com/v1/forecast?` +
      `latitude=${LOCATION.lat}&longitude=${LOCATION.lng}` +
      `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code`;
    
    const response = await meteoFetch(url);
    
    if (!response.ok) {
      console.error('Open-Meteo API error:', response.status);
      return null;
    }
    
    const data = await response.json();
    
    const weather = {
      temperature: data.current.temperature_2m,
      temperatureUnit: data.current_units.temperature_2m,
      humidity: data.current.relative_humidity_2m,
      windSpeed: data.current.wind_speed_10m,
      windSpeedUnit: data.current_units.wind_speed_10m,
      windDirection: data.current.wind_direction_10m,
      windDirectionCompass: degreesToCompass(data.current.wind_direction_10m),
      weatherCode: data.current.weather_code,
      timestamp: new Date().toISOString()
    };
    
    // Update cache
    cache.current = { data: weather, timestamp: Date.now() };
    
    return weather;
  } catch (error) {
    console.error('Error fetching current weather:', error);
    return null;
  }
}

/**
 * Fetch hourly weather for a specific date
 * Used for Activity Heatmap integration
 * Returns array of 24 hourly weather objects
 */
export async function getHourlyWeather(date) {
  // Validate date format
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    console.error('Invalid date format:', date);
    return null;
  }
  
  const today = getTodayDate();
  const isToday = date === today;
  const isFuture = date > today;
  
  // Check cache
  const cacheKey = date;
  const cacheDuration = isToday ? CACHE_DURATION.hourly : CACHE_DURATION.historical;
  
  if (cache.hourly[cacheKey] && isCacheValid(cache.hourly[cacheKey], cacheDuration)) {
    return cache.hourly[cacheKey].data;
  }
  
  try {
    let url;
    
    if (isFuture) {
      // Future dates - use forecast API
      url = `https://api.open-meteo.com/v1/forecast?` +
        `latitude=${LOCATION.lat}&longitude=${LOCATION.lng}` +
        `&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code` +
        `&start_date=${date}&end_date=${date}`;
    } else if (isToday) {
      // Today - use forecast API with forecast_days=1
      url = `https://api.open-meteo.com/v1/forecast?` +
        `latitude=${LOCATION.lat}&longitude=${LOCATION.lng}` +
        `&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code` +
        `&forecast_days=1`;
    } else {
      // Historical dates - use archive API
      url = `https://archive-api.open-meteo.com/v1/archive?` +
        `latitude=${LOCATION.lat}&longitude=${LOCATION.lng}` +
        `&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code` +
        `&start_date=${date}&end_date=${date}`;
    }
    
    const response = await meteoFetch(url);
    
    if (!response.ok) {
      console.error('Open-Meteo API error:', response.status);
      return null;
    }
    
    const data = await response.json();
    
    // Transform into array of hourly weather objects (24 hours)
    const hourlyData = [];
    
    for (let i = 0; i < 24; i++) {
      hourlyData.push({
        hour: i,
        temperature: data.hourly.temperature_2m[i],
        temperatureUnit: data.hourly_units.temperature_2m,
        humidity: data.hourly.relative_humidity_2m[i],
        windSpeed: data.hourly.wind_speed_10m[i],
        windSpeedUnit: data.hourly_units.wind_speed_10m,
        windDirection: data.hourly.wind_direction_10m[i],
        windDirectionCompass: degreesToCompass(data.hourly.wind_direction_10m[i]),
        weatherCode: data.hourly.weather_code?.[i]
      });
    }
    
    // Update cache
    cache.hourly[cacheKey] = { data: hourlyData, timestamp: Date.now() };
    
    return hourlyData;
  } catch (error) {
    console.error('Error fetching hourly weather:', error);
    return null;
  }
}

/**
 * Fetch daily weather summary for a specific date
 * Used for journal entries
 * Returns: min/max temp, average humidity, wind conditions
 */
export async function getDailyWeather(date) {
  // Validate date format
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    console.error('Invalid date format:', date);
    return null;
  }
  
  const today = getTodayDate();
  const isHistorical = date < today;
  
  // Check cache
  const cacheKey = date;
  const cacheDuration = isHistorical ? CACHE_DURATION.historical : CACHE_DURATION.hourly;
  
  if (cache.daily[cacheKey] && isCacheValid(cache.daily[cacheKey], cacheDuration)) {
    return cache.daily[cacheKey].data;
  }
  
  try {
    let url;
    
    if (isHistorical) {
      // Historical dates - use archive API with daily aggregates
      url = `https://archive-api.open-meteo.com/v1/archive?` +
        `latitude=${LOCATION.lat}&longitude=${LOCATION.lng}` +
        `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_direction_10m_dominant` +
        `&start_date=${date}&end_date=${date}`;
    } else {
      // Today or future - use forecast API
      url = `https://api.open-meteo.com/v1/forecast?` +
        `latitude=${LOCATION.lat}&longitude=${LOCATION.lng}` +
        `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,wind_direction_10m_dominant` +
        `&start_date=${date}&end_date=${date}`;
    }
    
    const response = await meteoFetch(url);
    
    if (!response.ok) {
      console.error('Open-Meteo API error:', response.status);
      return null;
    }
    
    const data = await response.json();

    // The archive can lag by a day or two and answers with nulls; treat that as "not yet
    // available" so nothing half-empty is cached or stored, and catch-up retries later
    if (data.daily?.temperature_2m_max?.[0] == null) {
      console.warn(`Open-Meteo has no daily values for ${date} yet`);
      return null;
    }

    const weather = {
      date: date,
      temperatureMax: data.daily.temperature_2m_max[0],
      temperatureMin: data.daily.temperature_2m_min[0],
      temperatureUnit: data.daily_units.temperature_2m_max,
      precipitation: data.daily.precipitation_sum[0],
      precipitationUnit: data.daily_units.precipitation_sum,
      windSpeedMax: data.daily.wind_speed_10m_max[0],
      windSpeedUnit: data.daily_units.wind_speed_10m_max,
      windDirection: data.daily.wind_direction_10m_dominant[0],
      windDirectionCompass: degreesToCompass(data.daily.wind_direction_10m_dominant[0])
    };
    
    // Update cache
    cache.daily[cacheKey] = { data: weather, timestamp: Date.now() };
    
    return weather;
  } catch (error) {
    console.error('Error fetching daily weather:', error);
    return null;
  }
}

/**
 * Get a human-readable weather description based on weather code
 * Weather codes follow WMO standard used by Open-Meteo
 */
export function getWeatherDescription(code) {
  const descriptions = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Foggy',
    48: 'Depositing rime fog',
    51: 'Light drizzle',
    53: 'Moderate drizzle',
    55: 'Dense drizzle',
    61: 'Slight rain',
    63: 'Moderate rain',
    65: 'Heavy rain',
    66: 'Light freezing rain',
    67: 'Heavy freezing rain',
    71: 'Slight snow',
    73: 'Moderate snow',
    75: 'Heavy snow',
    77: 'Snow grains',
    80: 'Slight rain showers',
    81: 'Moderate rain showers',
    82: 'Violent rain showers',
    85: 'Slight snow showers',
    86: 'Heavy snow showers',
    95: 'Thunderstorm',
    96: 'Thunderstorm with slight hail',
    99: 'Thunderstorm with heavy hail'
  };
  
  return descriptions[code] || 'Unknown';
}

