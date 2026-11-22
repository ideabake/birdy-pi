/**
 * Playlist Generation API Routes
 * 
 * Generates playlists of bird recordings for specified time periods.
 * Selects the best (highest confidence) recording for each species.
 */

import 'dotenv/config';
import express from 'express';
import { getDatabase } from '../db.js';
import { isIsoDate } from '../utils/validate.js';
import { localDate } from '../utils/localDate.js';
import '../services/speciesFilter.js'; // registers SQL shown()

const router = express.Router();

/**
 * Calculate the date range for a given period
 * @param {string} period - 'day', 'week', 'month', 'season', or 'year'
 * @param {string} referenceDate - The reference date (YYYY-MM-DD format)
 * @returns {{ startDate: string, endDate: string }}
 */
function calculateDateRange(period, referenceDate) {
  // Local noon of the reference day (default: today in London), so day arithmetic never
  // crosses midnight
  const refDate = new Date((referenceDate || localDate()) + 'T12:00:00');
  let startDate, endDate;
  
  switch (period) {
    case 'day':
      // Single day
      startDate = new Date(refDate);
      endDate = new Date(refDate);
      break;
      
    case 'week':
      // Last 7 days ending on reference date
      endDate = new Date(refDate);
      startDate = new Date(refDate);
      startDate.setDate(startDate.getDate() - 6);
      break;
      
    case 'month':
      // Last 30 days ending on reference date
      endDate = new Date(refDate);
      startDate = new Date(refDate);
      startDate.setDate(startDate.getDate() - 29);
      break;
      
    case 'season':
      // Determine which season the reference date falls in
      const month = refDate.getMonth(); // 0-indexed
      const year = refDate.getFullYear();
      
      if (month >= 2 && month <= 4) {
        // Spring: March - May
        startDate = new Date(year, 2, 1); // March 1
        endDate = new Date(year, 4, 31);  // May 31
      } else if (month >= 5 && month <= 7) {
        // Summer: June - August
        startDate = new Date(year, 5, 1);  // June 1
        endDate = new Date(year, 7, 31);   // August 31
      } else if (month >= 8 && month <= 10) {
        // Autumn: September - November
        startDate = new Date(year, 8, 1);  // September 1
        endDate = new Date(year, 10, 30);  // November 30
      } else {
        // Winter: December - February
        if (month === 11) {
          // December - use current year for Dec, next year for Jan-Feb
          startDate = new Date(year, 11, 1);     // December 1
          endDate = new Date(year + 1, 1, 28);   // February 28 (simplified)
        } else {
          // January or February - use previous year for Dec
          startDate = new Date(year - 1, 11, 1); // December 1 of previous year
          endDate = new Date(year, 1, 28);       // February 28
        }
      }
      break;
      
    case 'year':
      // Last 365 days ending on reference date
      endDate = new Date(refDate);
      startDate = new Date(refDate);
      startDate.setDate(startDate.getDate() - 364);
      break;
      
    default:
      // Default to week
      endDate = new Date(refDate);
      startDate = new Date(refDate);
      startDate.setDate(startDate.getDate() - 6);
  }
  
  // Format dates as YYYY-MM-DD from their local calendar fields. toISOString() would give the
  // UTC date, a day early for local midnights during BST.
  const formatDate = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  
  return {
    startDate: formatDate(startDate),
    endDate: formatDate(endDate)
  };
}

/**
 * GET /api/playlist/generate
 * 
 * Generates a playlist of bird recordings for a specified time period.
 * Selects one recording per species (the one with highest confidence).
 * 
 * Query params:
 * - period: 'day' | 'week' | 'month' | 'season' | 'year' (default: 'week')
 * - date: Reference date in YYYY-MM-DD format (default: today)
 */
router.get('/generate', (req, res) => {
  try {
    const db = getDatabase();
    const period = req.query.period || 'week';
    const referenceDate = req.query.date || null;

    if (referenceDate !== null && !isIsoDate(referenceDate)) {
      return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD.' });
    }

    // Validate period
    const validPeriods = ['day', 'week', 'month', 'season', 'year'];
    if (!validPeriods.includes(period)) {
      return res.status(400).json({ 
        error: `Invalid period. Must be one of: ${validPeriods.join(', ')}` 
      });
    }
    
    // Calculate date range
    const { startDate, endDate } = calculateDateRange(period, referenceDate);
    
    // Query to get the best recording (highest confidence) for each species
    // This uses a subquery to find the max confidence per species, then joins back
    const playlist = db.prepare(`
      SELECT 
        d.Com_Name as commonName,
        d.Sci_Name as scientificName,
        d.File_Name as fileName,
        d.Confidence as confidence,
        d.Date as date,
        d.Time as time
      FROM detections d
      INNER JOIN (
        SELECT 
          Sci_Name,
          MAX(Confidence) as maxConfidence
        FROM detections
        WHERE Date >= ? AND Date <= ? AND shown(Date, Sci_Name)
          AND File_Name IS NOT NULL
          AND File_Name != ''
        GROUP BY Sci_Name
      ) best ON d.Sci_Name = best.Sci_Name AND d.Confidence = best.maxConfidence
      WHERE d.Date >= ? AND d.Date <= ? AND shown(d.Date, d.Sci_Name)
        AND d.File_Name IS NOT NULL
        AND d.File_Name != ''
      GROUP BY d.Sci_Name
      ORDER BY d.Confidence DESC
    `).all(startDate, endDate, startDate, endDate);
    
    // Held-back species-days are already left out in SQL (shown())
    const filteredPlaylist = playlist;
    
    // Format confidence as percentage for readability
    const formattedPlaylist = filteredPlaylist.map(item => ({
      ...item,
      confidence: Math.round(item.confidence * 100) / 100
    }));
    
    res.json({
      period,
      startDate,
      endDate,
      totalSpecies: formattedPlaylist.length,
      playlist: formattedPlaylist
    });
    
  } catch (error) {
    console.error('Error generating playlist:', error);
    res.status(500).json({ error: 'Failed to generate playlist' });
  }
});

/**
 * GET /api/playlist/periods
 * 
 * Returns available period options for playlist generation.
 * Useful for frontend dropdowns.
 */
router.get('/periods', (req, res) => {
  res.json({
    periods: [
      { id: 'day', label: 'Today' },
      { id: 'week', label: 'This Week' },
      { id: 'month', label: 'This Month' },
      { id: 'season', label: 'This Season' },
      { id: 'year', label: 'This Year' }
    ]
  });
});

export default router;

