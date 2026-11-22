import { describe, expect, it } from 'vitest';
import { bandOf, bandLabel, likelihoodTitle, heldSummary, heldTodayLine, heldFacts } from './model';

describe('likelihood model', () => {
  it('bands match the backend thresholds', () => {
    expect(bandOf(100)).toBe('expected');
    expect(bandOf(60)).toBe('expected');
    expect(bandOf(59)).toBe('possible');
    expect(bandOf(30)).toBe('possible');
    expect(bandOf(29)).toBe('unlikely');
    expect(bandOf(10)).toBe('unlikely');
    expect(bandOf(9)).toBe('very_unlikely');
    expect(bandOf(null)).toBe(null);
    expect(bandLabel('very_unlikely')).toBe('Very unlikely');
  });

  it('titles carry the score', () => {
    expect(likelihoodTitle(86)).toBe('Likelihood 86 of 100: Expected');
    expect(likelihoodTitle(null)).toBe(null);
  });

  it('Held back summary and Today line', () => {
    expect(heldSummary({ totalSpecies: 0, days: 30 })).toBe('Nothing held back in the last 30 days.');
    expect(heldSummary({ totalSpecies: 1, totalDetections: 1, days: 1 })).toMatch(/^1 species \(1 detection\) held back in the last 1 day\./);
    const data = { totalSpecies: 3, species: [{ commonName: 'Hawfinch' }, { commonName: 'Short-toed Treecreeper' }, { commonName: 'Curlew' }] };
    expect(heldTodayLine(data)).toBe('Held back today as likely misidentifications: Hawfinch, Short-toed Treecreeper and 1 more.');
    expect(heldTodayLine({ totalSpecies: 2, species: data.species.slice(0, 2) }, { isToday: false })).toBe('Held back that day as likely misidentifications: Hawfinch and Short-toed Treecreeper.');
    expect(heldTodayLine({ totalSpecies: 0, species: [] })).toBe(null);
  });

  it('facts line', () => {
    expect(heldFacts({ lastDate: '2026-11-17', days: 3, detections: 4, bestConfidence: 0.823 })).toBe('Last 2026-11-17 · 3 days · 4 detections · best 82%');
  });
});
