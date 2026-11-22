import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildGardenYear } from '../seasons/model';
import {
  bigNumber, factPayload, tilePayload, tileComparison, gardenYearPayload, todayPayload, monthRange, dayMonth,
} from './payloads';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, '..', 'seasons', '__fixtures__');

describe('bigNumber', () => {
  it('takes the first number and a natural unit', () => {
    expect(bigNumber('Swifts stayed for just 109 days')).toEqual({ big: '109', unit: 'days' });
    expect(bigNumber('In June, a bird was heard every 20 seconds')).toEqual({ big: '20', unit: 'seconds' });
  });
  it('leaves out a unit that would not read well alone', () => {
    expect(bigNumber('799,804 bird calls, 102 kinds of bird')).toEqual({ big: '799,804', unit: undefined });
  });
  it('has no big number for a sentence without one, or for a time', () => {
    expect(bigNumber('Starlings are back for the winter')).toEqual({});
    expect(bigNumber('First song at 06:35')).toEqual({});
  });
});

describe('factPayload', () => {
  it('carries the fact, its bird and the data range', () => {
    const p = factPayload({
      id: 'summer-stay', headline: 'Swifts stayed for just 109 days', detail: 'They arrived…', support: 'Swifts winter in Africa.',
      species: { scientificName: 'Apus apus', commonName: 'Common Swift' },
    }, { range: { start: '2025-12-27', end: '2026-11-18' } });
    expect(p).toMatchObject({
      eyebrow: 'Garden facts', big: '109', unit: 'days', scientificName: 'Apus apus', footerRight: 'Dec 2025 – Nov 2026',
    });
  });
});

describe('tiles', () => {
  it('says the comparison in words', () => {
    expect(tileComparison({ delta: 0.12, against: 'its 8-week norm' })).toBe('+12% on its 8-week norm');
    expect(tileComparison({ delta: -0.01, against: 'its 8-week norm' })).toBe('About the same as its 8-week norm');
    expect(tileComparison({ note: 'no baseline yet' })).toBe('no baseline yet');
  });
  it('puts a short value big and a long one in the sentence', () => {
    expect(tilePayload({ label: 'Species, last 7 days', value: 57, delta: 0.22, against: 'its 8-week norm' }))
      .toMatchObject({ big: '57', headline: 'Species, last 7 days', detail: '+22% on its 8-week norm' });
    expect(tilePayload({ label: 'Newest arrival', value: 'Long-tailed Tit' }))
      .toMatchObject({ big: undefined, headline: 'Newest arrival: Long-tailed Tit' });
  });
});

describe('gardenYearPayload', () => {
  const pheno = JSON.parse(readFileSync(join(fixtures, 'phenology.json'), 'utf8'));
  const weekly = JSON.parse(readFileSync(join(fixtures, 'weekly.json'), 'utf8'));
  const model = buildGardenYear(pheno, weekly);

  it('keeps the busiest species in the page order, one step per week', () => {
    const p = gardenYearPayload(model, pheno.range, { top: 12 });
    expect(p.rows).toHaveLength(12);
    expect(p.title).toBe(model.title);
    for (const r of p.rows) {
      expect(r.steps).toHaveLength(model.weeks.length);
      expect(r.steps.every((s) => Number.isInteger(s) && s >= -1 && s <= 7)).toBe(true);
    }
    const order = model.groups.flatMap((g) => g.rows).map((r) => r.status);
    const statuses = p.rows.map((r) => r.status);
    expect(statuses.every((s, i) => i === 0 || order.indexOf(statuses[i - 1]) <= order.indexOf(s))).toBe(true);
  });

  it('marks isolated-only weeks', () => {
    const all = gardenYearPayload(model, pheno.range, { top: 1000 });
    const rows = model.groups.flatMap((g) => g.rows);
    const isolated = rows.flatMap((r) => r.cells).filter((c) => c.perDay > 0 && !c.inSpell).length;
    expect(all.rows.flatMap((r) => r.steps).filter((s) => s === -1).length).toBe(isolated);
  });
});

describe('todayPayload', () => {
  const t = {
    date: '2026-11-18', isToday: true,
    soFar: { detections: 648, usualDetections: 513, species: 22, usualSpecies: 19, baselineDays: 14, cutoff: '09:45' },
    hours: Array.from({ length: 24 }, (_, hour) => ({ hour, today: hour < 10 ? hour * 10 : 0, median: 5 })),
    top: Array.from({ length: 6 }, (_, i) => ({ scientificName: 'Erithacus rubecula', commonName: 'European Robin', today: 100 - i })),
  };
  it('blanks hours that have not happened yet and keeps five birds', () => {
    const p = todayPayload(t);
    expect(p.eyebrow).toBe('Today · 18 November');
    expect(p.hours[9].today).toBe(90);
    expect(p.hours[10].today).toBeNull();
    expect(p.top).toHaveLength(5);
    expect(p.top[0].name).toBe('Robin');
    expect(p.stats[1]).toEqual({ label: 'detections', value: '648', note: 'usually 513' });
  });
});

it('formats ranges and dates', () => {
  expect(monthRange('2026-11-01', '2026-11-18')).toBe('Nov 2026');
  expect(dayMonth('2026-06-04')).toBe('4 June');
});
