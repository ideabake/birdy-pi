import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { namesOf, toggleSpotter, logTitle, tally, spotterToken, logSighting, updateSighting, removeSighting } from './model';

const spotters = [
  { id: 'alex', name: 'Alex', avatar: null },
  { id: 'sam', name: 'Sam', avatar: null },
  { id: 'kit', name: 'Kit', avatar: null },
];

describe('sentences', () => {
  it('names one, two or three spotters', () => {
    expect(namesOf(['kit'], spotters)).toBe('Kit');
    expect(namesOf(['alex', 'kit'], spotters)).toBe('Alex and Kit');
    expect(namesOf(['alex', 'sam', 'kit'], spotters)).toBe('Alex, Sam and Kit');
  });

  it('titles the log', () => {
    expect(logTitle({ total: 0, sightings: [] }, spotters)).toBe('Not seen with our own eyes yet');
    const data = { total: 2, sightings: [{ date: '2020-11-18', time: '07:42', spotters: ['kit'] }, { date: '2020-11-01', time: '08:00', spotters: ['alex'] }] };
    expect(logTitle(data, spotters)).toBe('Seen 2 times, last by Kit on 18 Nov 2020 at 07:42');
    expect(logTitle({ total: 1, sightings: data.sightings.slice(0, 1) }, spotters)).toMatch(/^Seen once/);
  });

  it('counts who saw it most', () => {
    const t = tally([{ spotters: ['kit'] }, { spotters: ['alex', 'kit'] }], spotters);
    expect(t).toEqual([{ id: 'kit', name: 'Kit', count: 2 }, { id: 'alex', name: 'Alex', count: 1 }]);
  });

  it('toggles a spotter but never leaves a sighting with nobody', () => {
    expect(toggleSpotter(['alex'], 'kit')).toEqual(['alex', 'kit']);
    expect(toggleSpotter(['alex', 'kit'], 'alex')).toEqual(['kit']);
    expect(toggleSpotter(['alex'], 'alex')).toBeNull();
  });

  it('gives each spotter a fixed token colour', () => {
    expect(spotterToken(spotters, 'alex')).not.toBe(spotterToken(spotters, 'sam'));
    expect(spotterToken(spotters, 'kit')).toBe(spotterToken(spotters, 'kit'));
  });
});

describe('API calls', () => {
  let calls;
  beforeEach(() => {
    calls = [];
    vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
      calls.push({ url, method: opts.method, body: opts.body ? JSON.parse(opts.body) : undefined });
      return { ok: true, json: async () => ({ sighting: { id: 7, spotters: ['alex'] } }) };
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('logs, updates and removes a sighting', async () => {
    const s = await logSighting({ scientificName: 'Erithacus rubecula', spotters: ['alex'] });
    expect(s.id).toBe(7);
    await updateSighting(7, { spotters: ['alex', 'kit'] });
    await removeSighting(7);
    expect(calls).toEqual([
      { url: '/api/sightings', method: 'POST', body: { scientificName: 'Erithacus rubecula', spotters: ['alex'] } },
      { url: '/api/sightings/7', method: 'PATCH', body: { spotters: ['alex', 'kit'] } },
      { url: '/api/sightings/7', method: 'DELETE', body: undefined },
    ]);
  });

  it('throws the server error on a refusal', async () => {
    fetch.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ error: 'Unknown spotter' }) });
    await expect(logSighting({ scientificName: 'X', spotters: ['grandad'] })).rejects.toThrow('Unknown spotter');
  });
});

describe('family league', () => {
  const row = (id, name, rank, species, sightings, firsts = 0) => ({ id, name, rank, species, sightings, firsts });
  it('names the leader, a tie, or nobody yet', async () => {
    const { leagueTitle, leagueLine } = await import('./model');
    expect(leagueTitle({ period: 'year', spotters: [row('kit', 'Kit', 1, 12, 30), row('alex', 'Alex', 2, 4, 5)] }))
      .toBe('Kit leads with 12 species this year');
    expect(leagueTitle({ period: 'all', spotters: [row('alex', 'Alex', 1, 1, 1), row('sam', 'Sam', 1, 1, 1)] }))
      .toBe('Alex and Sam are level on 1 species so far');
    expect(leagueTitle({ period: 'month', spotters: [row('alex', 'Alex', 1, 0, 0)] })).toBe('No spots yet this month');
    expect(leagueTitle({ period: 'all', spotters: [row('alex', 'Alex', 1, 0, 0)] })).toBe('No spots yet');
    expect(leagueLine(row('kit', 'Kit', 1, 1, 3, 1))).toBe('1 species · 3 spots · 1 first');
  });
});
