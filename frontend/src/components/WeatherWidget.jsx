/**
 * Weather Widget Component
 * 
 * A compact weather display showing current conditions.
 * Used in page headers across the dashboard.
 * 
 * Props:
 * - weather: Object containing temperature, humidity, windSpeed, windDirection, description
 * - loading: Boolean to show loading state
 * - compact: Boolean for a more compact display (optional)
 */

import { useState, useEffect } from 'react';

/**
 * Weather icon based on weather code
 * Uses simple SVG icons to represent conditions
 */
function WeatherIcon({ code, className = "w-5 h-5" }) {
  // Weather codes follow WMO standard
  // 0: Clear, 1-3: Clouds, 45-48: Fog, 51-55: Drizzle, 
  // 61-65: Rain, 71-77: Snow, 80-82: Showers, 95-99: Thunderstorm
  
  if (code === 0 || code === 1) {
    // Clear/Sunny
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="4" strokeWidth={2} />
        <path strokeLinecap="round" strokeWidth={2} d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
    );
  }
  
  if (code === 2 || code === 3) {
    // Partly cloudy / Overcast
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" />
      </svg>
    );
  }
  
  if ((code >= 51 && code <= 55) || (code >= 61 && code <= 65) || (code >= 80 && code <= 82)) {
    // Rain/Drizzle/Showers
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" />
        <path strokeLinecap="round" strokeWidth={2} d="M8 19v2m4-2v2m4-2v2" />
      </svg>
    );
  }
  
  if (code >= 71 && code <= 77) {
    // Snow
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" />
        <path strokeLinecap="round" strokeWidth={2} d="M8 19l.5 1m3.5-1l.5 1m3.5-1l.5 1" />
      </svg>
    );
  }
  
  if (code >= 95) {
    // Thunderstorm
    return (
      <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16l-2 4h3l-2 4" />
      </svg>
    );
  }
  
  // Default: cloudy
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" />
    </svg>
  );
}

/**
 * Wind direction arrow
 */
function WindArrow({ direction, className = "w-3 h-3" }) {
  // Convert compass direction to rotation degrees
  const directionToDegrees = {
    'N': 0, 'NNE': 22.5, 'NE': 45, 'ENE': 67.5,
    'E': 90, 'ESE': 112.5, 'SE': 135, 'SSE': 157.5,
    'S': 180, 'SSW': 202.5, 'SW': 225, 'WSW': 247.5,
    'W': 270, 'WNW': 292.5, 'NW': 315, 'NNW': 337.5
  };
  
  const degrees = directionToDegrees[direction] || 0;
  
  return (
    <svg 
      className={className} 
      viewBox="0 0 24 24" 
      fill="currentColor"
      style={{ transform: `rotate(${degrees + 180}deg)` }}
    >
      <path d="M12 2L8 10h3v12h2V10h3L12 2z" />
    </svg>
  );
}

/**
 * Main Weather Widget Component
 */
function WeatherWidget({ weather, loading, compact = false }) {
  // Loading state
  if (loading) {
    return (
      <div className="flex items-center gap-2 text-ink-3">
        <div className="w-4 h-4 border-2 border-accent border-t-accent rounded-full animate-spin" />
        <span className="text-sm">Loading...</span>
      </div>
    );
  }
  
  // No weather data available
  if (!weather) {
    return null;
  }
  
  // Compact display for tight spaces
  if (compact) {
    return (
      <div className="flex items-center gap-2 text-ink-2">
        <WeatherIcon code={weather.weatherCode} className="w-4 h-4" />
        <span className="text-sm font-medium">
          {Math.round(weather.temperature)}{weather.temperatureUnit}
        </span>
      </div>
    );
  }
  
  // Full display
  return (
    <div className="flex items-center gap-3 text-ink-2 text-sm">
      {/* Weather icon and temperature */}
      <div className="flex items-center gap-1.5">
        <WeatherIcon code={weather.weatherCode} className="w-5 h-5 text-ink-3" />
        <span className="font-medium">
          {Math.round(weather.temperature)}{weather.temperatureUnit}
        </span>
      </div>
      
      {/* Humidity */}
      <div className="flex items-center gap-1" title="Humidity">
        <svg className="w-4 h-4 text-ink-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3c-1.5 3-6 6-6 10a6 6 0 1012 0c0-4-4.5-7-6-10z" />
        </svg>
        <span>{weather.humidity}%</span>
      </div>
      
      {/* Wind */}
      <div className="flex items-center gap-1" title={`Wind from ${weather.windDirectionCompass}`}>
        <WindArrow direction={weather.windDirectionCompass} className="w-3 h-3 text-ink-3" />
        <span>{Math.round(weather.windSpeed)} {weather.windSpeedUnit}</span>
      </div>
    </div>
  );
}

/**
 * Hook to fetch current weather
 * Can be used by any component that needs weather data
 */
export function useCurrentWeather() {
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  useEffect(() => {
    async function fetchWeather() {
      try {
        const response = await fetch('/api/weather/current');
        if (!response.ok) {
          throw new Error('Failed to fetch weather');
        }
        const data = await response.json();
        setWeather(data);
      } catch (err) {
        console.error('Error fetching weather:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    
    fetchWeather();
    
    // Refresh weather every 10 minutes
    const interval = setInterval(fetchWeather, 10 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);
  
  return { weather, loading, error };
}

/**
 * Hook to fetch hourly weather for a specific date
 * Used by ActivityHeatmap
 */
export function useHourlyWeather(date) {
  const [hourlyWeather, setHourlyWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  useEffect(() => {
    if (!date) {
      setLoading(false);
      return;
    }
    
    async function fetchHourlyWeather() {
      try {
        setLoading(true);
        const response = await fetch(`/api/weather/hourly/${date}`);
        if (!response.ok) {
          throw new Error('Failed to fetch hourly weather');
        }
        const data = await response.json();
        setHourlyWeather(data.hourly);
      } catch (err) {
        console.error('Error fetching hourly weather:', err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    
    fetchHourlyWeather();
  }, [date]);
  
  return { hourlyWeather, loading, error };
}

export default WeatherWidget;

