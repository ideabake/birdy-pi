/**
 * Bird Images API Routes
 * 
 * Fetches bird images from Wikipedia using the species' scientific name.
 * Images are cached to avoid repeated API calls for the same species.
 */

import express from 'express';
import { isScientificName, scientificNameParam } from '../utils/validate.js';
import { EXTERNAL_API_TIMEOUT_MS } from '../config/http.js';

const router = express.Router();

router.param('scientificName', scientificNameParam);

// Simple in-memory cache for bird images
// This prevents repeated Wikipedia API calls for the same species
const imageCache = new Map();

/**
 * GET /api/images/:scientificName
 * 
 * Fetches an image URL for a bird species from Wikipedia.
 * Uses the scientific name to search Wikipedia.
 * 
 * Returns: { imageUrl: string | null, source: 'wikipedia' | 'cache' }
 */
router.get('/:scientificName', async (req, res) => {
  try {
    const { scientificName } = req.params;
    
    // Check cache first
    if (imageCache.has(scientificName)) {
      return res.json({ 
        imageUrl: imageCache.get(scientificName),
        source: 'cache'
      });
    }
    
    // Fetch from Wikipedia API
    // The REST API returns a summary including thumbnail image
    const wikiUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(scientificName)}`;
    
    const response = await fetch(wikiUrl, {
      signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
      headers: {
        // Wikipedia API requires a User-Agent header
        'User-Agent': 'BirdNetDashboard/1.0'
      }
    });
    
    if (!response.ok) {
      // Species not found on Wikipedia - cache null to avoid repeated lookups
      imageCache.set(scientificName, null);
      return res.json({ imageUrl: null, source: 'wikipedia' });
    }
    
    const data = await response.json();
    
    // Get the thumbnail image URL if available
    // Wikipedia provides different sizes - we'll use the thumbnail
    const imageUrl = data.thumbnail?.source || null;
    
    // Cache the result
    imageCache.set(scientificName, imageUrl);
    
    res.json({ 
      imageUrl,
      source: 'wikipedia',
      // Include the Wikipedia page URL for attribution
      wikiUrl: data.content_urls?.desktop?.page || null
    });
  } catch (error) {
    console.error(`Error fetching image for ${req.params.scientificName}:`, error);
    res.status(500).json({ error: 'Failed to fetch image' });
  }
});

/**
 * GET /api/images/batch
 * POST /api/images/batch
 * 
 * Fetches images for multiple species at once.
 * Body: { species: ["Scientific name 1", "Scientific name 2", ...] }
 * 
 * Returns: { images: { "Scientific name": imageUrl, ... } }
 */
router.post('/batch', async (req, res) => {
  try {
    const { species } = req.body;
    
    if (!Array.isArray(species)) {
      return res.status(400).json({ error: 'species must be an array' });
    }
    
    const images = {};
    
    // Fetch images in parallel (but limit concurrency to be nice to Wikipedia)
    const results = await Promise.all(
      species.filter(isScientificName).slice(0, 20).map(async (name) => {
        // Check cache first
        if (imageCache.has(name)) {
          return { name, imageUrl: imageCache.get(name) };
        }
        
        try {
          const wikiUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name)}`;
          const response = await fetch(wikiUrl, {
            signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
            headers: {
              'User-Agent': 'BirdNetDashboard/1.0'
            }
          });
          
          if (!response.ok) {
            imageCache.set(name, null);
            return { name, imageUrl: null };
          }
          
          const data = await response.json();
          const imageUrl = data.thumbnail?.source || null;
          imageCache.set(name, imageUrl);
          
          return { name, imageUrl };
        } catch {
          return { name, imageUrl: null };
        }
      })
    );
    
    // Build the response object
    results.forEach(({ name, imageUrl }) => {
      images[name] = imageUrl;
    });
    
    res.json({ images });
  } catch (error) {
    console.error('Error fetching batch images:', error);
    res.status(500).json({ error: 'Failed to fetch images' });
  }
});

export default router;

