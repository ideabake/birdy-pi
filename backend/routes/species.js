/**
 * Species Info API Routes
 * 
 * Fetches species information from iNaturalist and Wikipedia APIs.
 * Provides taxonomy, conservation status, descriptions, and vocalization info.
 * Results are cached to avoid repeated API calls.
 */

import express from 'express';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { EXTERNAL_API_TIMEOUT_MS } from '../config/http.js';
import { getSpeciesPrediction } from '../services/speciesPrediction.js';
import { scientificNameParam } from '../utils/validate.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const router = express.Router();

router.param('scientificName', scientificNameParam);

// In-memory cache for species info
// Prevents repeated API calls for the same species
const speciesCache = new Map();

/**
 * Map IUCN status codes to readable labels
 */
const conservationLabels = {
  'LC': 'Least Concern',
  'NT': 'Near Threatened',
  'VU': 'Vulnerable',
  'EN': 'Endangered',
  'CR': 'Critically Endangered',
  'EW': 'Extinct in the Wild',
  'EX': 'Extinct',
  'DD': 'Data Deficient',
  'NE': 'Not Evaluated'
};

/**
 * Extract taxonomy from iNaturalist ancestors array
 * Returns order and family names
 */
function extractTaxonomy(ancestors) {
  if (!ancestors || !Array.isArray(ancestors)) {
    return { order: null, family: null };
  }
  
  const order = ancestors.find(a => a.rank === 'order');
  const family = ancestors.find(a => a.rank === 'family');
  
  return {
    order: order?.name || null,
    family: family?.name || null
  };
}

/**
 * Strip HTML tags and clean up Wikipedia text
 */
function cleanWikiText(html) {
  if (!html) return null;
  
  // Remove reference tags like [1], [2], etc.
  let text = html.replace(/\[[\d\w]+\]/g, '');
  
  // Remove HTML tags
  text = text.replace(/<[^>]*>/g, '');
  
  // Decode HTML entities
  text = text.replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, ' ');
  
  // Clean up whitespace
  text = text.replace(/\s+/g, ' ').trim();
  
  return text || null;
}

/**
 * Fetch description and vocalization sections from Wikipedia
 * Uses the Wikipedia Parse API to get specific sections
 */
async function fetchWikipediaDetails(wikipediaUrl) {
  if (!wikipediaUrl) return { description: null, vocalization: null };
  
  try {
    // Extract page title from URL (e.g., "Northern_cardinal" from "http://en.wikipedia.org/wiki/Northern_cardinal")
    const urlMatch = wikipediaUrl.match(/\/wiki\/(.+)$/);
    if (!urlMatch) {
      console.log('[Wikipedia] Could not extract page title from URL:', wikipediaUrl);
      return { description: null, vocalization: null };
    }
    
    // Handle spaces in URL (some URLs have spaces, some have underscores)
    const pageTitle = decodeURIComponent(urlMatch[1]).replace(/ /g, '_');
    console.log('[Wikipedia] Fetching sections for:', pageTitle);
    
    // First, get the list of sections to find the right section numbers
    const sectionsUrl = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(pageTitle)}&prop=sections&format=json`;
    const sectionsResponse = await fetch(sectionsUrl, {
      signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
      headers: { 'User-Agent': 'BirdNetDashboard/1.0' }
    });
    
    if (!sectionsResponse.ok) {
      console.log('[Wikipedia] Failed to fetch sections');
      return { description: null, vocalization: null };
    }
    
    const sectionsData = await sectionsResponse.json();
    const sections = sectionsData.parse?.sections || [];
    
    // Find section numbers for Description and Vocalization
    // Wikipedia uses various names for these sections
    const descriptionSection = sections.find(s => 
      /^description$/i.test(s.line) || 
      /^appearance$/i.test(s.line) ||
      /^physical description$/i.test(s.line)
    );
    
    const vocalizationSection = sections.find(s => 
      /^vocali[sz]ations?$/i.test(s.line) || // US (z) and UK (s) spelling
      /^voice$/i.test(s.line) ||
      /^song$/i.test(s.line) ||
      /^songs? and calls?$/i.test(s.line) ||
      /^calls?$/i.test(s.line)
    );
    
    console.log('[Wikipedia] Found sections - Description:', descriptionSection?.line || 'not found', '| Vocalization:', vocalizationSection?.line || 'not found');
    
    let description = null;
    let vocalization = null;
    
    // Fetch description section content
    if (descriptionSection) {
      const descUrl = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(pageTitle)}&section=${descriptionSection.index}&prop=text&format=json`;
      const descResponse = await fetch(descUrl, {
        signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
        headers: { 'User-Agent': 'BirdNetDashboard/1.0' }
      });
      
      if (descResponse.ok) {
        const descData = await descResponse.json();
        const html = descData.parse?.text?.['*'] || '';
        // Extract just the paragraph text, not tables or lists
        const paragraphs = html.match(/<p>.*?<\/p>/gs) || [];
        description = cleanWikiText(paragraphs.slice(0, 3).join(' ')); // First 3 paragraphs
      }
    }
    
    // Fetch vocalization section content
    if (vocalizationSection) {
      const vocUrl = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(pageTitle)}&section=${vocalizationSection.index}&prop=text&format=json`;
      const vocResponse = await fetch(vocUrl, {
        signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
        headers: { 'User-Agent': 'BirdNetDashboard/1.0' }
      });
      
      if (vocResponse.ok) {
        const vocData = await vocResponse.json();
        const html = vocData.parse?.text?.['*'] || '';
        const paragraphs = html.match(/<p>.*?<\/p>/gs) || [];
        vocalization = cleanWikiText(paragraphs.slice(0, 2).join(' ')); // First 2 paragraphs
      }
    }
    
    return { description, vocalization };
  } catch (error) {
    console.error('[Wikipedia] Error fetching details:', error);
    return { description: null, vocalization: null };
  }
}

/**
 * GET /api/species/:scientificName/info
 * 
 * Fetches species information from iNaturalist.
 * Uses the scientific name to search for the taxon.
 * 
 * Returns: {
 *   taxonomy: { order: string, family: string },
 *   conservationStatus: { code: string, label: string } | null,
 *   summary: string | null,
 *   source: 'inaturalist' | 'cache'
 * }
 */
router.get('/:scientificName/info', async (req, res) => {
  try {
    const { scientificName } = req.params;
    console.log('[Species API] Fetching info for:', scientificName);
    
    // Check cache first
    if (speciesCache.has(scientificName)) {
      console.log('[Species API] Returning cached result');
      return res.json({
        ...speciesCache.get(scientificName),
        source: 'cache'
      });
    }
    
    // Fetch from iNaturalist API
    // Search for the taxon by scientific name
    // We request more results to find an exact match (fuzzy search may not return exact match first)
    const iNatUrl = `https://api.inaturalist.org/v1/taxa?q=${encodeURIComponent(scientificName)}&rank=species&per_page=10`;
    console.log('[Species API] Fetching from iNaturalist:', iNatUrl);
    
    const response = await fetch(iNatUrl, {
      signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
      headers: {
        // iNaturalist recommends identifying your app
        'User-Agent': 'BirdNetDashboard/1.0'
      }
    });
    
    console.log('[Species API] iNaturalist response status:', response.status);
    
    if (!response.ok) {
      // API error - return empty result
      console.log('[Species API] iNaturalist API error');
      const emptyResult = {
        taxonomy: { order: null, family: null },
        conservationStatus: null,
        summary: null,
        description: null,
        vocalization: null
      };
      speciesCache.set(scientificName, emptyResult);
      return res.json({ ...emptyResult, source: 'inaturalist' });
    }
    
    const data = await response.json();
    console.log('[Species API] iNaturalist results count:', data.results?.length || 0);
    
    // Check if we got any results
    if (!data.results || data.results.length === 0) {
      console.log('[Species API] No results found');
      const emptyResult = {
        taxonomy: { order: null, family: null },
        conservationStatus: null,
        summary: null,
        description: null,
        vocalization: null
      };
      speciesCache.set(scientificName, emptyResult);
      return res.json({ ...emptyResult, source: 'inaturalist' });
    }
    
    // Find a result that matches our exact scientific name
    // The search API returns fuzzy matches, so we need to verify
    const searchResult = data.results.find(
      r => r.name.toLowerCase() === scientificName.toLowerCase()
    );
    
    if (!searchResult) {
      console.log('[Species API] No exact match found. Search returned:', data.results.map(r => r.name).join(', '));
      const emptyResult = {
        taxonomy: { order: null, family: null },
        conservationStatus: null,
        summary: null,
        description: null,
        vocalization: null
      };
      speciesCache.set(scientificName, emptyResult);
      return res.json({ ...emptyResult, source: 'inaturalist' });
    }
    
    console.log('[Species API] Found exact match - ID:', searchResult.id, '| Name:', searchResult.name);
    
    // Now fetch the full taxon details using the ID
    // This endpoint returns ancestors, wikipedia_summary, and conservation_status
    const taxonUrl = `https://api.inaturalist.org/v1/taxa/${searchResult.id}`;
    console.log('[Species API] Fetching full taxon details:', taxonUrl);
    
    const taxonResponse = await fetch(taxonUrl, {
      signal: AbortSignal.timeout(EXTERNAL_API_TIMEOUT_MS),
      headers: {
        'User-Agent': 'BirdNetDashboard/1.0'
      }
    });
    
    if (!taxonResponse.ok) {
      console.log('[Species API] Failed to fetch taxon details');
      const emptyResult = {
        taxonomy: { order: null, family: null },
        conservationStatus: null,
        summary: null,
        description: null,
        vocalization: null
      };
      speciesCache.set(scientificName, emptyResult);
      return res.json({ ...emptyResult, source: 'inaturalist' });
    }
    
    const taxonData = await taxonResponse.json();
    const taxon = taxonData.results?.[0] || searchResult;
    
    console.log('[Species API] Full taxon data - Has ancestors:', !!taxon.ancestors, '| Has summary:', !!taxon.wikipedia_summary, '| Has conservation:', !!taxon.conservation_status);
    
    // Extract taxonomy from ancestors
    const taxonomy = extractTaxonomy(taxon.ancestors);
    
    // Get conservation status if available
    let conservationStatus = null;
    if (taxon.conservation_status) {
      const code = taxon.conservation_status.status?.toUpperCase();
      if (code && conservationLabels[code]) {
        conservationStatus = {
          code: code,
          label: conservationLabels[code]
        };
      }
    }
    
    // Get Wikipedia summary if available
    // iNaturalist includes a curated Wikipedia excerpt
    const summary = taxon.wikipedia_summary || null;
    
    // Fetch additional details from Wikipedia (description and vocalization)
    const wikipediaUrl = taxon.wikipedia_url || null;
    console.log('[Species API] Wikipedia URL:', wikipediaUrl);
    
    const { description, vocalization } = await fetchWikipediaDetails(wikipediaUrl);
    
    // Build the result
    const result = {
      taxonomy,
      conservationStatus,
      summary,
      description,
      vocalization
    };
    
    console.log('[Species API] Final result - has description:', !!description, '| has vocalization:', !!vocalization);
    
    // Cache the result
    speciesCache.set(scientificName, result);
    
    res.json({
      ...result,
      source: 'inaturalist'
    });
  } catch (error) {
    console.error(`Error fetching species info for ${req.params.scientificName}:`, error);
    res.status(500).json({ error: 'Failed to fetch species information' });
  }
});

/**
 * GET /api/species/:scientificName/prediction
 *
 * "When to expect" this bird, from the garden's own detection pattern.
 */
router.get('/:scientificName/prediction', (req, res) => {
  try {
    const result = getSpeciesPrediction(req.params.scientificName);
    if (!result) {
      return res.status(404).json({ error: 'No detection data for this species' });
    }
    res.json(result);
  } catch (error) {
    console.error(`[Prediction] Error for ${req.params.scientificName}:`, error);
    res.status(500).json({ error: 'Failed to build prediction' });
  }
});

export default router;
