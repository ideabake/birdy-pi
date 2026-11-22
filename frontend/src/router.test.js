import { describe, it, expect } from 'vitest';
import { pathFor, routeFor } from './router';

describe('router paths', () => {
  it('maps views to paths and back', () => {
    for (const view of ['today', 'trends', 'seasons', 'heldback', 'watchlist', 'learn']) {
      expect(routeFor(pathFor({ view }))).toEqual({ view });
    }
    expect(pathFor({ view: 'trends' })).toBe('/insights');
  });
  it('round-trips species with underscores for spaces', () => {
    expect(pathFor({ view: 'species', scientificName: 'Turdus merula' })).toBe('/species/Turdus_merula');
    expect(routeFor('/species/Turdus_merula')).toEqual({ view: 'species', scientificName: 'Turdus merula' });
    expect(routeFor('/species/Turdus%20merula/')).toEqual({ view: 'species', scientificName: 'Turdus merula' });
  });
  it('round-trips a Learning round, and rejects odd unit ids', () => {
    expect(pathFor({ view: 'learnRound', unit: 'doves' })).toBe('/learn/round/doves');
    expect(routeFor('/learn/round/child-1')).toEqual({ view: 'learnRound', unit: 'child-1' });
    expect(routeFor('/learn/round/review/')).toEqual({ view: 'learnRound', unit: 'review' });
    expect(routeFor('/learn/round/..%2Fx')).toEqual({ view: 'today' });
  });
  it('falls back to Today for unknown or malformed paths', () => {
    expect(routeFor('/nope')).toEqual({ view: 'today' });
    expect(routeFor('/journal')).toEqual({ view: 'today' });
    expect(routeFor('/chorus')).toEqual({ view: 'today' });
    expect(routeFor('/species/%E0%A4%A')).toEqual({ view: 'today' });
  });
});
