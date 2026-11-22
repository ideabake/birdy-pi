/**
 * Titles against real /api/today and /api/insights responses (2026-11-16, __fixtures__).
 */

import { describe, it, expect } from 'vitest';
import today from './__fixtures__/today.json';
import past from './__fixtures__/today-past.json';
import insights from './__fixtures__/insights.json';
import {
  todayHoursTitle, topFiveTitle, latestLine, chorusPhrase, moversTitle, weekTitle,
  chorusTitle, chorusShift, weatherTitle, ratioLabel, change,
} from './model';

describe('today', () => {
  it('compares so far with the same clock time on usual days', () => {
    expect(todayHoursTitle(today)).toMatch(/^(Busier|Quieter) than usual so far: [\d,]+ detections by \d\d:\d\d, against a typical [\d,]+$|^About a usual day so far/);
  });
  it('describes a past day against its fortnight', () => {
    expect(past.isToday).toBe(false);
    expect(todayHoursTitle(past)).toMatch(/^(A typical day|A (busier|quieter) day than the fortnight before)/);
  });
  it('picks the clearest outlier among the top five, or says they are usual', () => {
    expect(topFiveTitle(today)).toMatch(/is well (above|below) its usual|close to their usual/);
  });
  it('words the latest detection and the chorus', () => {
    expect(latestLine({ minutesAgo: 3, time: '08:56', confidence: 0.81 })).toBe('3 min ago · 81% confidence');
    expect(latestLine({ minutesAgo: null, time: '19:10', confidence: 0.9 })).toBe('at 19:10 · 90% confidence');
    expect(chorusPhrase(394.6, -50.4)).toBe('06:35, 50 min before sunrise');
  });
});

describe('insights', () => {
  it('names the surges (by size of change) and falls the review found', () => {
    expect(moversTitle(insights.movers)).toBe('Goldfinch, Redwing and Blackbird have surged; Jackdaw and Rook have fallen back');
  });
  it('leaves near-zero baselines out of the title', () => {
    expect(insights.movers.up[0].commonName).toBe('Ring-necked Pheasant');
    expect(insights.movers.up[0].nearZeroBase).toBe(true);
  });
  it('says so when nothing moved', () => {
    expect(moversTitle({ up: [], down: [], steady: 20 })).toBe('Nothing outside its usual range this fortnight');
  });
  it('words the week, chorus and weather', () => {
    expect(weekTitle(insights.tiles.week)).toBe('About 9,259 detections this week, in line with the last 8 weeks');
    expect(chorusTitle(insights.tiles.chorus)).toBe('This week the dawn chorus starts about 06:25, 54 minutes before sunrise');
    expect(chorusShift(insights.tiles.chorus)).toBe('5 min later than last week, while sunrise moved 13 min later');
    expect(weatherTitle(insights.weather)).toBe('Detections fall a little as the wind rises; rain shows no clear effect');
  });
  it('labels ratios and changes', () => {
    expect([ratioLabel(-2), ratioLabel(0), ratioLabel(3)]).toEqual(['÷4', 'same', '×8']);
    expect(change(110, 100)).toBeCloseTo(0.1);
    expect(change(5, 0)).toBe(null);
  });
});
