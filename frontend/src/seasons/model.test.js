/**
 * Seasons model against real data: /api/phenology and /api/series/weekly as of 2026-11-16
 * (__fixtures__). Checks the takeaways the page will show and the week shading rules.
 */

import { describe, it, expect } from 'vitest';
import pheno from './__fixtures__/phenology.json';
import weekly from './__fixtures__/weekly.json';
import { buildGardenYear, buildTimeline, profileFacts, spellEdges, shortName, listJoin } from './model';

const sp = (sci) => pheno.species.find((s) => s.scientificName === sci);

describe('garden year', () => {
  const g = buildGardenYear(pheno, weekly);

  it('groups every charted species once, and lists the occasional ones', () => {
    const charted = pheno.species.filter((s) => s.status !== 'occasional').length;
    expect(g.groups.reduce((t, x) => t + x.rows.length, 0)).toBe(charted);
    expect(g.occasional.length).toBe(64);
  });

  it('states the counts in its title', () => {
    expect(g.title).toBe('27 species are heard most of the year; 4 come for summer, 8 for winter and 8 pass through');
  });

  it('names Swift as the sharpest summer season', () => {
    expect(g.subtitle).toMatch(/^Swift has the sharpest season: first heard 18 Apr/);
  });

  it('shades only weeks inside a spell, on square-root steps of the species own busiest week', () => {
    const swift = g.groups.find((x) => x.status === 'summer_visitor').rows.find((r) => r.scientificName === 'Apus apus');
    const april13 = swift.cells.find((c) => c.week === '2026-04-13'); // holds only the isolated 18 Apr record
    expect(april13.perDay).toBeGreaterThan(0);
    expect(april13.inSpell).toBe(false);
    expect(april13.step).toBe(0);
    expect(Math.max(...swift.cells.map((c) => c.step))).toBe(7);
    expect(swift.cells.find((c) => c.week === '2026-01-05').step).toBe(0);
  });

  it('uses per-day rates so the partial first and current weeks are comparable', () => {
    expect(g.weekDays[0]).toBe(2);            // Sat 27 and Sun 28 Dec 2025
    expect(g.weekDays[g.weekDays.length - 1]).toBe(1); // Monday 16 Nov
  });
});

describe('arrivals timeline', () => {
  const t = buildTimeline(pheno);
  it('includes only summer, passage and winter visitors, ordered by first arrival', () => {
    expect(t.rows.every((r) => ['summer_visitor', 'passage_migrant', 'winter_visitor'].includes(r.status))).toBe(true);
    expect(t.rows.length).toBe(20);
    const arrivals = t.rows.map((r) => r.spells[0].arrival);
    expect([...arrivals].sort()).toEqual(arrivals);
  });
  it('names the first summer visitor to settle and the longest stay', () => {
    expect(t.title).toMatch(/was the first summer visitor to settle \(\d+ \w{3}\); .+ stayed longest, \d+ days$/);
  });
});

describe('species profile facts', () => {
  it('Swift: sustained 28 Apr to 14 Aug, one isolated record', () => {
    const f = profileFacts(sp('Apus apus'), pheno.range);
    expect(f.title).toBe('Swift: sustained from 28 Apr to 14 Aug, peaking around 7 Jul');
    expect(f.tiles[0]).toMatchObject({ label: 'Sustained from', value: '28 Apr', note: 'first record 18 Apr, 10 days earlier' });
    expect(f.tiles[3].value).toBe('1');
  });
  it('Redwing: present since records began, back for winter, still here', () => {
    const p = sp('Turdus iliacus');
    const f = profileFacts(p, pheno.range);
    expect(f.title).toBe('Redwing wintered until 4 May and is back: main season since 10 Oct');
    expect(f.tiles[0].label).toBe('Present since');
    expect(f.tiles[2]).toMatchObject({ label: 'Still here', note: 'departure not yet observed' });
  });
  it('Cuckoo: listed, not plotted', () => {
    const f = profileFacts(sp('Cuculus canorus'), pheno.range);
    expect(f.lowData).toBe('4 detections on 4 days. Listed, not plotted.');
  });
  it('Wood-Pigeon: a resident that has gone quiet', () => {
    const f = profileFacts(sp('Columba palumbus'), pheno.range);
    expect(f.title).toBe('Wood-Pigeon is a resident that has gone quiet: last heard 26 Sep');
  });
});

describe('helpers', () => {
  it('detects open edges', () => {
    expect(spellEdges({ arrival: '2025-12-27', departure: '2026-11-16' }, pheno.range)).toEqual({ sinceStart: true, stillHere: true });
    expect(spellEdges({ arrival: '2026-04-28', departure: '2026-08-14' }, pheno.range)).toEqual({ sinceStart: false, stillHere: false });
  });
  it('shortens names and joins lists', () => {
    expect(shortName('Common Wood-Pigeon')).toBe('Wood-Pigeon');
    expect(listJoin(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('garden vs the county', async () => {
  const { buildCountyCompare, signedDays } = await import('./model');
  const county = (await import('./__fixtures__/county.json')).default;
  const m = buildCountyCompare(county);
  const row = (sci) => m.groups.flatMap((g) => g.rows).find((r) => r.scientificName === sci);

  it('puts every species in one group, seasonal first', () => {
    expect(m.groups.map((g) => g.relation)).toEqual(['seasonal', 'yearRound', 'rare']);
    expect(m.groups.reduce((t, g) => t + g.rows.length, 0)).toBe(county.species.length);
  });

  it('leads with the two biggest arrival differences', () => {
    expect(m.title).toBe('House-Martin and Barn Swallow settled here 53 and 42 days after they were regular in the county');
  });

  it('takes arrival from the first comparable spell and departure from the last', () => {
    expect([row('Hirundo rustica').arrival, row('Hirundo rustica').departure]).toEqual([42, -11]);
    expect([row('Phylloscopus trochilus').arrival, row('Phylloscopus trochilus').departure]).toEqual([21, -31]);
    expect([row('Turdus iliacus').arrival, row('Turdus iliacus').departure]).toEqual([-20, 24]);
  });

  it('formats signed days', () => {
    expect([signedDays(42), signedDays(-11), signedDays(0)]).toEqual(['+42 d', '−11 d', '0 d']);
  });
});
