/**
 * Bird Detections API Routes
 * 
 * These endpoints provide access to bird detection data from BirdNetPi.
 * Species-days the likelihood score holds back are left out everywhere
 * (services/speciesFilter.js); they are listed by /api/likelihood/held.
 */

import express from 'express';
import { getDatabase } from '../db.js';
import { localDate } from '../utils/localDate.js';
import { filterDetections, filterSpeciesSummary } from '../services/speciesFilter.js';
import { getSpeciesInsights } from '../services/speciesInsights.js';
import { clampInt, dateParam, scientificNameParam } from '../utils/validate.js';

const router = express.Router();

router.param('date', dateParam);
router.param('scientificName', scientificNameParam);

// Longest period any endpoint accepts (0 still means all time)
const MAX_PERIOD_DAYS = 3660;

function parsePeriodDays(raw, defaultDays = 30) {
  if (raw === undefined || raw === null || raw === '') return defaultDays;
  const n = parseInt(raw, 10);
  if (n === 0) return 0;
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_PERIOD_DAYS) : defaultDays;
}

/**
 * GET /api/detections/today
 * 
 * Returns all bird detections from today.
 * Each detection includes the species name, time, and confidence level.
 */
router.get('/today', (req, res) => {
  try {
    const db = getDatabase();
    
    // Today's London date, the format BirdNetPi uses (YYYY-MM-DD)
    const today = localDate();
    
    // Query the detections table for today's entries
    // BirdNetPi stores detections with Date and Time columns
    const detections = db.prepare(`
      SELECT 
        Com_Name as commonName,
        Sci_Name as scientificName,
        Date as date,
        Time as time,
        Confidence as confidence,
        File_Name as fileName
      FROM detections 
      WHERE Date = ?
      ORDER BY Time DESC
    `).all(today);
    
    // Leave out species held back that day (likelihood score); adds likelihood to each row
    const filteredDetections = filterDetections(detections);
    
    res.json(filteredDetections);
  } catch (error) {
    console.error('Error fetching today\'s detections:', error);
    res.status(500).json({ error: 'Failed to fetch detections' });
  }
});

/**
 * GET /api/detections/date/:date
 * 
 * Returns all bird detections for a specific date.
 * Date format: YYYY-MM-DD (e.g., 2024-12-29)
 */
router.get('/date/:date', (req, res) => {
  try {
    const db = getDatabase();
    const { date } = req.params;
    
    const detections = db.prepare(`
      SELECT 
        Com_Name as commonName,
        Sci_Name as scientificName,
        Date as date,
        Time as time,
        Confidence as confidence,
        File_Name as fileName
      FROM detections 
      WHERE Date = ?
      ORDER BY Time DESC
    `).all(date);
    
    // Leave out species held back that day (likelihood score); adds likelihood to each row
    const filteredDetections = filterDetections(detections);
    
    res.json(filteredDetections);
  } catch (error) {
    console.error(`Error fetching detections for ${req.params.date}:`, error);
    res.status(500).json({ error: 'Failed to fetch detections' });
  }
});

/**
 * GET /api/detections/summary/today
 * 
 * Returns a summary of today's detections:
 * - Total number of detections
 * - Unique species count
 * - List of species with their detection counts
 */
router.get('/summary/today', (req, res) => {
  try {
    const db = getDatabase();
    const today = localDate();
    
    // Get species counts for today
    const speciesSummary = db.prepare(`
      SELECT 
        Com_Name as commonName,
        Sci_Name as scientificName,
        COUNT(*) as count,
        MAX(Confidence) as maxConfidence,
        MIN(Time) as firstSeen,
        MAX(Time) as lastSeen
      FROM detections 
      WHERE Date = ?
      GROUP BY Com_Name, Sci_Name
      ORDER BY count DESC
    `).all(today);

    // Leave out species held back today (likelihood score)
    const filteredSpecies = filterSpeciesSummary(speciesSummary, today);
    
    // Calculate totals from filtered data
    const totalDetections = filteredSpecies.reduce((sum, species) => sum + species.count, 0);
    const uniqueSpecies = filteredSpecies.length;
    
    res.json({
      date: today,
      totalDetections,
      uniqueSpecies,
      species: filteredSpecies
    });
  } catch (error) {
    console.error('Error fetching summary:', error);
    res.status(500).json({ error: 'Failed to fetch summary' });
  }
});

/**
 * GET /api/detections/summary/date/:date
 * 
 * Returns a summary of detections for a specific date.
 */
router.get('/summary/date/:date', (req, res) => {
  try {
    const db = getDatabase();
    const { date } = req.params;
    
    const speciesSummary = db.prepare(`
      SELECT 
        Com_Name as commonName,
        Sci_Name as scientificName,
        COUNT(*) as count,
        MAX(Confidence) as maxConfidence,
        MIN(Time) as firstSeen,
        MAX(Time) as lastSeen
      FROM detections 
      WHERE Date = ?
      GROUP BY Com_Name, Sci_Name
      ORDER BY count DESC
    `).all(date);

    // Leave out species held back that day (likelihood score)
    const filteredSpecies = filterSpeciesSummary(speciesSummary, date);
    
    const totalDetections = filteredSpecies.reduce((sum, species) => sum + species.count, 0);
    const uniqueSpecies = filteredSpecies.length;
    
    res.json({
      date,
      totalDetections,
      uniqueSpecies,
      species: filteredSpecies
    });
  } catch (error) {
    console.error(`Error fetching summary for ${req.params.date}:`, error);
    res.status(500).json({ error: 'Failed to fetch summary' });
  }
});

/**
 * GET /api/detections/dates
 * 
 * Returns a list of all dates that have detections.
 * Useful for building a date picker or calendar view.
 */
router.get('/dates', (req, res) => {
  try {
    const db = getDatabase();
    
    const dates = db.prepare(`
      SELECT DISTINCT Date as date, COUNT(*) as count
      FROM detections
      WHERE shown(Date, Sci_Name)
      GROUP BY Date
      ORDER BY Date DESC
    `).all();
    
    res.json(dates);
  } catch (error) {
    console.error('Error fetching dates:', error);
    res.status(500).json({ error: 'Failed to fetch dates' });
  }
});

/**
 * GET /api/detections/species/:scientificName
 * 
 * Returns all detections for a specific species.
 * Query params: days (optional) - limit to recent days, limit (default 50)
 */
router.get('/species/:scientificName', (req, res) => {
  try {
    const db = getDatabase();
    const { scientificName } = req.params;
    const days = req.query.days ? clampInt(req.query.days, { min: 1, max: MAX_PERIOD_DAYS, fallback: null }) : null;
    const limit = clampInt(req.query.limit, { min: 1, max: 500, fallback: 50 });
    
    // Held-back days are left out (shown() in SQL): the likelihood score judges each date on its
    // own week, so a departed summer visitor keeps its whole season.
    let query = `
      SELECT 
        Com_Name as commonName,
        Sci_Name as scientificName,
        Date as date,
        Time as time,
        Confidence as confidence,
        File_Name as fileName
      FROM detections 
      WHERE Sci_Name = ? AND shown(Date, Sci_Name)
    `;
    
    const params = [scientificName];
    
    if (days) {
      query += ` AND Date >= date(local_date(), '-' || ? || ' days')`;
      params.push(days);
    }
    
    query += ` ORDER BY Date DESC, Time DESC LIMIT ?`;
    params.push(limit);
    
    const detections = filterDetections(db.prepare(query).all(...params));

    res.json(detections);
  } catch (error) {
    console.error('Error fetching species detections:', error);
    res.status(500).json({ error: 'Failed to fetch species detections' });
  }
});

/**
 * GET /api/detections/species/:scientificName/stats
 * 
 * Returns aggregated statistics for a specific species.
 * Query params: days (default 30)
 */
router.get('/species/:scientificName/stats', (req, res) => {
  try {
    const db = getDatabase();
    const { scientificName } = req.params;
    const days = parsePeriodDays(req.query.days, 30);
    const isAllTime = days === 0;
    
    // Held-back days are left out, as everywhere (see /species/:scientificName above).

    // Build date filter condition (empty for all-time)
    const dateFilter = isAllTime ? '' : `AND Date >= date(local_date(), '-' || ${days} || ' days')`;
    
    // Get basic info and total count for the period
    const basicStats = db.prepare(`
      SELECT 
        Com_Name as commonName,
        Sci_Name as scientificName,
        COUNT(*) as totalDetections,
        MIN(Date) as firstSeenDate,
        MAX(Date) as lastSeenDate
      FROM detections 
      WHERE Sci_Name = ? AND shown(Date, Sci_Name)
        ${dateFilter}
    `).get(scientificName);
    
    // Get all-time stats
    const allTimeStats = db.prepare(`
      SELECT 
        COUNT(*) as allTimeDetections,
        MIN(Date) as firstEverSeen
      FROM detections 
      WHERE Sci_Name = ? AND shown(Date, Sci_Name)
    `).get(scientificName);
    
    // Get last detection with time
    const lastDetection = db.prepare(`
      SELECT Date as date, Time as time
      FROM detections 
      WHERE Sci_Name = ? AND shown(Date, Sci_Name)
      ORDER BY Date DESC, Time DESC
      LIMIT 1
    `).get(scientificName);
    
    // Get daily detection counts for the period
    const dailyCounts = db.prepare(`
      SELECT 
        Date as date,
        COUNT(*) as count
      FROM detections 
      WHERE Sci_Name = ? AND shown(Date, Sci_Name)
        ${dateFilter}
      GROUP BY Date
      ORDER BY Date ASC
    `).all(scientificName);
    
    // Get hourly distribution for this species
    const hourlyDistribution = db.prepare(`
      SELECT 
        CAST(SUBSTR(Time, 1, 2) AS INTEGER) as hour,
        COUNT(*) as count
      FROM detections 
      WHERE Sci_Name = ? AND shown(Date, Sci_Name)
        ${dateFilter}
      GROUP BY hour
      ORDER BY hour ASC
    `).all(scientificName);
    
    // Fill in missing hours with 0
    const hourlyData = Array.from({ length: 24 }, (_, i) => {
      const found = hourlyDistribution.find(h => h.hour === i);
      return { hour: i, count: found ? found.count : 0 };
    });
    
    // Get monthly distribution for this species
    const monthlyDistribution = db.prepare(`
      SELECT 
        CAST(SUBSTR(Date, 6, 2) AS INTEGER) as month,
        COUNT(*) as count
      FROM detections 
      WHERE Sci_Name = ? AND shown(Date, Sci_Name)
        ${dateFilter}
      GROUP BY month
      ORDER BY month ASC
    `).all(scientificName);
    
    // Month names for display
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    
    // Fill in missing months with 0
    const monthlyData = Array.from({ length: 12 }, (_, i) => {
      const monthNum = i + 1;
      const found = monthlyDistribution.find(m => m.month === monthNum);
      return { 
        month: monthNum, 
        name: monthNames[i],
        count: found ? found.count : 0 
      };
    });
    
    // Calculate seasonal distribution from monthly data
    // Spring: Mar, Apr, May (months 3, 4, 5)
    // Summer: Jun, Jul, Aug (months 6, 7, 8)
    // Autumn: Sep, Oct, Nov (months 9, 10, 11)
    // Winter: Dec, Jan, Feb (months 12, 1, 2)
    const seasonalData = [
      { 
        season: 'Spring', 
        months: [3, 4, 5],
        count: monthlyData.filter(m => [3, 4, 5].includes(m.month)).reduce((sum, m) => sum + m.count, 0)
      },
      { 
        season: 'Summer', 
        months: [6, 7, 8],
        count: monthlyData.filter(m => [6, 7, 8].includes(m.month)).reduce((sum, m) => sum + m.count, 0)
      },
      { 
        season: 'Autumn', 
        months: [9, 10, 11],
        count: monthlyData.filter(m => [9, 10, 11].includes(m.month)).reduce((sum, m) => sum + m.count, 0)
      },
      { 
        season: 'Winter', 
        months: [12, 1, 2],
        count: monthlyData.filter(m => [12, 1, 2].includes(m.month)).reduce((sum, m) => sum + m.count, 0)
      }
    ];
    
    // Get recent detections with audio files
    const recentDetections = db.prepare(`
      SELECT 
        Date as date,
        Time as time,
        Confidence as confidence,
        File_Name as fileName
      FROM detections 
      WHERE Sci_Name = ? AND shown(Date, Sci_Name)
      ORDER BY Date DESC, Time DESC
      LIMIT 10
    `).all(scientificName);
    
    res.json({
      ...basicStats,
      allTimeDetections: allTimeStats?.allTimeDetections || 0,
      firstEverSeen: allTimeStats?.firstEverSeen,
      lastDetection,
      dailyCounts,
      hourlyDistribution: hourlyData,
      monthlyDistribution: monthlyData,
      seasonalDistribution: seasonalData,
      recentDetections: filterDetections(recentDetections.map((r) => ({ ...r, scientificName }))),
      periodDays: days
    });
  } catch (error) {
    console.error('Error fetching species stats:', error);
    res.status(500).json({ error: 'Failed to fetch species stats' });
  }
});

/**
 * GET /api/detections/species/:scientificName/insights
 * 
 * Returns predictive insights for a species based on historical patterns.
 * Analyzes seasonal activity, time of day, visit frequency, and weather preferences.
 */
router.get('/species/:scientificName/insights', (req, res) => {
  try {
    const insights = getSpeciesInsights(req.params.scientificName);
    if (!insights) {
      return res.json({ insightText: null, error: 'Species not found in local area' });
    }
    res.json(insights);
  } catch (error) {
    console.error('Error generating species insights:', error);
    res.status(500).json({ error: 'Failed to generate insights' });
  }
});

export default router;

