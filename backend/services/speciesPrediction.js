/**
 * "When to expect" for the species page: a sentence built from the garden's own records
 * (services/speciesInsights.js). No model writes it.
 */

import { getSpeciesInsights } from './speciesInsights.js';
import { getPhenology } from './phenology.js';

// Below this many detections the sentence says how thin the evidence is
const FEW_DETECTIONS = 100;

export function getSpeciesPrediction(scientificName) {
  const insights = getSpeciesInsights(scientificName);
  if (!insights || !insights.insightText) return null;

  const detections = getPhenology().species.find((s) => s.scientificName === scientificName)?.detections ?? 0;
  const prediction = detections < FEW_DETECTIONS
    ? `${insights.insightText} (Based on only ${detections} detections, so treat this as a rough guide.)`
    : insights.insightText;
  return { prediction, source: 'algorithmic', ...insights };
}
