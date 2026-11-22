/**
 * Phenology API: when each species is here and what kind of visitor it is.
 * Definitions: services/phenology.js and docs/REVIEW.md, Part 2.
 *
 * GET /api/phenology                    every species, most-detected first
 * GET /api/phenology/county             garden spells next to the county's (services/countyCompare.js)
 * GET /api/phenology/:scientificName    one species
 */

import express from 'express';
import { getPhenology } from '../services/phenology.js';
import { getCountyComparison } from '../services/countyCompare.js';
import { scientificNameParam } from '../utils/validate.js';

const router = express.Router();

router.param('scientificName', scientificNameParam);

router.get('/', (req, res) => {
  try {
    res.json(getPhenology());
  } catch (error) {
    console.error('Error computing phenology:', error);
    res.status(500).json({ error: 'Failed to compute phenology' });
  }
});

router.get('/county', (req, res) => {
  try {
    res.json(getCountyComparison());
  } catch (error) {
    console.error('Error comparing with the county:', error);
    res.status(500).json({ error: 'Failed to compare with the county' });
  }
});

router.get('/:scientificName', (req, res) => {
  try {
    const { params, range, species } = getPhenology();
    const one = species.find((s) => s.scientificName === req.params.scientificName);
    if (!one) return res.status(404).json({ error: 'Species not found' });
    res.json({ params, range, ...one });
  } catch (error) {
    console.error('Error computing phenology:', error);
    res.status(500).json({ error: 'Failed to compute phenology' });
  }
});

export default router;
