/**
 * Weather API Routes
 * 
 * Endpoints for fetching weather data from Open-Meteo.
 * Used across the dashboard for current conditions, hourly data,
 * and historical weather for journal entries.
 */

import express from 'express';
import { 
  getCurrentWeather, 
  getHourlyWeather, 
  getDailyWeather,
  getWeatherDescription 
} from '../services/weather.js';

const router = express.Router();

/**
 * GET /api/weather/current
 * 
 * Returns current weather conditions.
 * Response includes: temperature, humidity, wind speed/direction
 */
router.get('/current', async (req, res) => {
  try {
    const weather = await getCurrentWeather();
    
    if (!weather) {
      return res.status(503).json({ 
        error: 'Unable to fetch weather data',
        message: 'The weather service is temporarily unavailable'
      });
    }
    
    // Add weather description if we have a weather code
    if (weather.weatherCode !== undefined) {
      weather.description = getWeatherDescription(weather.weatherCode);
    }
    
    res.json(weather);
  } catch (error) {
    console.error('Error in /api/weather/current:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/weather/hourly/:date
 * 
 * Returns hourly weather for a specific date.
 * Used by the Activity Heatmap to show weather for each hour.
 * 
 * Date format: YYYY-MM-DD
 * Response: Array of 24 hourly weather objects
 */
router.get('/hourly/:date', async (req, res) => {
  try {
    const { date } = req.params;
    
    // Validate date format
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ 
        error: 'Invalid date format',
        message: 'Date must be in YYYY-MM-DD format'
      });
    }
    
    const hourlyWeather = await getHourlyWeather(date);
    
    if (!hourlyWeather) {
      return res.status(503).json({ 
        error: 'Unable to fetch weather data',
        message: 'The weather service is temporarily unavailable'
      });
    }
    
    // Add weather descriptions
    const withDescriptions = hourlyWeather.map(hour => ({
      ...hour,
      description: hour.weatherCode !== undefined 
        ? getWeatherDescription(hour.weatherCode) 
        : null
    }));
    
    res.json({
      date,
      hourly: withDescriptions
    });
  } catch (error) {
    console.error(`Error in /api/weather/hourly/${req.params.date}:`, error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/weather/date/:date
 * 
 * Returns daily weather summary for a specific date.
 * Used for journal entries to show the day's weather.
 * 
 * Date format: YYYY-MM-DD
 * Response: Daily summary with min/max temp, precipitation, wind
 */
router.get('/date/:date', async (req, res) => {
  try {
    const { date } = req.params;
    
    // Validate date format
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ 
        error: 'Invalid date format',
        message: 'Date must be in YYYY-MM-DD format'
      });
    }
    
    const dailyWeather = await getDailyWeather(date);
    
    if (!dailyWeather) {
      return res.status(503).json({ 
        error: 'Unable to fetch weather data',
        message: 'The weather service is temporarily unavailable'
      });
    }
    
    res.json(dailyWeather);
  } catch (error) {
    console.error(`Error in /api/weather/date/${req.params.date}:`, error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;

