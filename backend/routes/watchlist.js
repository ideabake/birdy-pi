/**
 * Watchlist API Routes
 * 
 * Manages a persistent watchlist of bird species.
 * Users can add/remove species from their watchlist and check if a species is watchlisted.
 * Data is stored in watchlist.json.
 */

import express from 'express';
import { localDate, localTime, addDays } from '../utils/localDate.js';
import { getAppDatabase } from '../services/appDb.js';
import { loadWatchlist, saveWatchlist, findWatched } from '../services/watchlist.js';
import { getDatabase } from '../db.js';
import '../services/speciesFilter.js'; // registers SQL shown()
import { isScientificName, scientificNameParam } from '../utils/validate.js';

const router = express.Router();

router.param('scientificName', scientificNameParam);

/**
 * GET /api/watchlist
 * 
 * Returns all species in the watchlist.
 * Response: { species: [{ scientificName, commonName, addedAt }] }
 */
router.get('/', (req, res) => {
  try {
    const watchlist = loadWatchlist();
    res.json(watchlist);
  } catch (error) {
    console.error('Error fetching watchlist:', error);
    res.status(500).json({ error: 'Failed to fetch watchlist' });
  }
});

/**
 * GET /api/watchlist/summary
 *
 * Each watched species with when it was last heard (a shown detection, with its clip) and on
 * how many of the last 30 days. Watchlist order, newest added first.
 * Returns: { species: [{ scientificName, commonName, addedAt, notify, lastHeard, days30 }] }
 */
router.get('/summary', (req, res) => {
  try {
    const watchlist = loadWatchlist();
    const db = getDatabase();
    const app = getAppDatabase();
    const today = localDate();
    const last = db.prepare(`
      SELECT Date AS date, Time AS time, Confidence AS confidence, File_Name AS fileName
      FROM detections WHERE Sci_Name = ? AND shown(Date, Sci_Name)
      ORDER BY Date DESC, Time DESC LIMIT 1`);
    let days;
    try {
      days = app.prepare('SELECT COUNT(*) AS n FROM species_day WHERE sci_name = ? AND date > ?');
    } catch {
      days = null; // derived tables not built yet
    }
    const species = watchlist.species.map((s) => ({
      ...s,
      lastHeard: last.get(s.scientificName) || null,
      days30: days ? days.get(s.scientificName, addDays(today, -30)).n : null,
    })).reverse();
    res.json({ species, today });
  } catch (error) {
    console.error('Error building watchlist summary:', error);
    res.status(500).json({ error: 'Failed to build watchlist summary' });
  }
});

/**
 * GET /api/watchlist/check/:scientificName
 * 
 * Check if a specific species is in the watchlist.
 * Returns: { inWatchlist: boolean }
 */
router.get('/check/:scientificName', (req, res) => {
  try {
    const { scientificName } = req.params;
    const watchlist = loadWatchlist();
    
    // Check if species exists in watchlist (case-insensitive)
    const inWatchlist = watchlist.species.some(
      species => species.scientificName.toLowerCase() === scientificName.toLowerCase()
    );
    
    res.json({ inWatchlist });
  } catch (error) {
    console.error(`Error checking watchlist for ${req.params.scientificName}:`, error);
    res.status(500).json({ error: 'Failed to check watchlist' });
  }
});

/**
 * POST /api/watchlist
 * 
 * Add a species to the watchlist.
 * Body: { scientificName: string, commonName: string }
 * Returns: { success: boolean, message: string }
 */
router.post('/', (req, res) => {
  try {
    const { scientificName, commonName } = req.body;
    
    // Validate required fields
    if (!scientificName || !commonName) {
      return res.status(400).json({
        error: 'scientificName and commonName are required'
      });
    }

    if (!isScientificName(scientificName) || typeof commonName !== 'string' || commonName.length > 100) {
      return res.status(400).json({ error: 'Invalid scientificName or commonName' });
    }
    
    const watchlist = loadWatchlist();
    
    // Check if species already exists in watchlist (case-insensitive)
    const exists = watchlist.species.some(
      species => species.scientificName.toLowerCase() === scientificName.toLowerCase()
    );
    
    if (exists) {
      return res.status(409).json({ 
        error: 'Species already in watchlist',
        success: false 
      });
    }
    
    // Add species to watchlist
    watchlist.species.push({
      scientificName,
      commonName,
      addedAt: new Date().toISOString(),
      notify: true,
    });
    
    saveWatchlist(watchlist);
    
    console.log(`Added to watchlist: ${commonName} (${scientificName})`);
    res.json({ 
      success: true, 
      message: 'Species added to watchlist' 
    });
  } catch (error) {
    console.error('Error adding to watchlist:', error);
    res.status(500).json({ error: 'Failed to add species to watchlist' });
  }
});

/**
 * PATCH /api/watchlist/:scientificName  { notify: boolean }
 * Turn notifications for one watched species on or off.
 */
router.patch('/:scientificName', (req, res) => {
  const { notify } = req.body || {};
  if (typeof notify !== 'boolean') return res.status(400).json({ error: 'notify must be true or false' });
  try {
    const watchlist = loadWatchlist();
    const entry = findWatched(watchlist, req.params.scientificName);
    if (!entry) return res.status(404).json({ error: 'Species not found in watchlist' });
    entry.notify = notify;
    saveWatchlist(watchlist);
    res.json({ success: true, species: entry });
  } catch (error) {
    console.error('Error updating watchlist:', error);
    res.status(500).json({ error: 'Failed to update watchlist' });
  }
});

/**
 * DELETE /api/watchlist/:scientificName
 * 
 * Remove a species from the watchlist.
 * Returns: { success: boolean, message: string }
 */
router.delete('/:scientificName', (req, res) => {
  try {
    const { scientificName } = req.params;
    const watchlist = loadWatchlist();
    
    // Find and remove the species (case-insensitive)
    const originalLength = watchlist.species.length;
    watchlist.species = watchlist.species.filter(
      species => species.scientificName.toLowerCase() !== scientificName.toLowerCase()
    );
    
    // Check if species was found and removed
    if (watchlist.species.length === originalLength) {
      return res.status(404).json({ 
        error: 'Species not found in watchlist',
        success: false 
      });
    }
    
    saveWatchlist(watchlist);
    
    console.log(`Removed from watchlist: ${scientificName}`);
    res.json({ 
      success: true, 
      message: 'Species removed from watchlist' 
    });
  } catch (error) {
    console.error(`Error removing ${req.params.scientificName} from watchlist:`, error);
    res.status(500).json({ error: 'Failed to remove species from watchlist' });
  }
});

/**
 * GET /api/watchlist/recent?since=<timestamp>
 * 
 * Get recent detections of watchlist species since a given timestamp.
 * Query param 'since' should be ISO 8601 timestamp or Unix timestamp in milliseconds.
 * 
 * Returns: [{ scientificName, commonName, date, time, confidence, fileName }]
 */
router.get('/recent', (req, res) => {
  try {
    const { since } = req.query;
    
    if (!since) {
      return res.status(400).json({ 
        error: 'Missing "since" query parameter (ISO timestamp or Unix ms)' 
      });
    }
    
    // Load watchlist
    const watchlist = loadWatchlist();
    
    // If watchlist is empty, return empty array
    if (watchlist.species.length === 0) {
      return res.json([]);
    }
    
    // Convert timestamp to date/time for SQLite query
    const sinceDate = new Date(since);
    if (isNaN(sinceDate.getTime())) {
      return res.status(400).json({ 
        error: 'Invalid timestamp format' 
      });
    }
    
    // Format for SQLite: London YYYY-MM-DD and HH:MM:SS, as BirdNET-Pi stores them
    // (previously a UTC date paired with a local time, an hour out each night in BST)
    const sinceDateTime = localDate(sinceDate);
    const sinceTime = localTime(sinceDate);
    
    // Get database connection
    const db = getDatabase();
    
    // Build query to find detections of watchlist species since timestamp
    // BirdNET-Pi stores detections in a 'detections' table with columns:
    // Date, Time, Sci_Name, Com_Name, Confidence, File_Name
    const scientificNames = watchlist.species.map(s => s.scientificName);
    const placeholders = scientificNames.map(() => '?').join(',');
    
    // Query for detections after the given timestamp
    const query = `
      SELECT 
        Date as date,
        Time as time,
        Sci_Name as scientificName,
        Com_Name as commonName,
        Confidence as confidence,
        File_Name as fileName
      FROM detections
      WHERE Sci_Name IN (${placeholders})
        AND shown(Date, Sci_Name)
        AND (
          Date > ? 
          OR (Date = ? AND Time >= ?)
        )
      ORDER BY Date DESC, Time DESC
      LIMIT 100
    `;
    
    const params = [
      ...scientificNames,
      sinceDateTime,
      sinceDateTime,
      sinceTime
    ];
    
    const stmt = db.prepare(query);
    const detections = stmt.all(...params);
    
    console.log(`[Watchlist Recent] Found ${detections.length} new detections since ${since}`);
    
    res.json(detections);
  } catch (error) {
    console.error('Error fetching recent watchlist detections:', error);
    res.status(500).json({ error: 'Failed to fetch recent detections' });
  }
});

export default router;

