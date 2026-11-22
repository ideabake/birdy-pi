import { describe, it, expect } from 'vitest';
import { heatStep, heatClass } from './heat';
import { timeScale, monthTicks, niceTicks, formatCompact } from './scales';
import { formatTime, formatDate, formatDelta } from './format';

describe('heatStep (square-root steps, 0 only for zero)', () => {
  it('maps zero to step 0 and anything above zero to at least 1', () => {
    expect(heatStep(0, 100)).toBe(0);
    expect(heatStep(0.01, 100)).toBe(1);
    expect(heatStep(100, 100)).toBe(7);
  });
  it('spreads low values: a quarter of the peak is already step 4', () => {
    expect(heatStep(25, 100)).toBe(4);   // sqrt(.25) * 7 = 3.5 -> 4
    expect(heatStep(4, 100)).toBe(2);    // sqrt(.04) * 7 = 1.4 -> 2
  });
  it('gives literal classes', () => {
    expect(heatClass(100, 100)).toBe('bg-seq-7');
    expect(heatClass(0, 0)).toBe('bg-seq-0');
  });
});

describe('timeScale', () => {
  it('maps days to equal widths', () => {
    const s = timeScale('2026-01-01', '2026-01-10', 100);
    expect(s.days).toBe(10);
    expect(s.dayWidth).toBe(10);
    expect(s.x('2026-01-01')).toBe(0);
    expect(s.x('2026-01-10')).toBe(90);
  });
  it('is not thrown by the clock change', () => {
    const s = timeScale('2026-10-24', '2026-10-27', 40);
    expect(s.x('2026-10-26')).toBe(20);
  });
});

describe('monthTicks', () => {
  it('ticks the first of each month and puts the year on January and the first tick', () => {
    const t = monthTicks('2025-12-27', '2026-03-05');
    expect(t.map((x) => x.date)).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
    expect(t.map((x) => x.label)).toEqual(['Jan 2026', 'Feb', 'Mar']);
  });
  it('uses single letters when narrow', () => {
    expect(monthTicks('2026-04-01', '2026-06-30', { narrow: true }).map((x) => x.label)).toEqual(['A', 'M', 'J']);
  });
});

describe('niceTicks and formatCompact', () => {
  it('gives at most four round ticks covering the max', () => {
    expect(niceTicks(1830)).toEqual([0, 1000, 2000]);
    expect(niceTicks(97)).toEqual([0, 50, 100]);
    expect(niceTicks(0)).toEqual([0]);
    expect(niceTicks(12345).length).toBeLessThanOrEqual(4);
  });
  it('compacts from 10,000', () => {
    expect(formatCompact(950)).toBe('950');
    expect(formatCompact(9500)).toBe('9,500');
    expect(formatCompact(15000)).toBe('15K');
    expect(formatCompact(129455)).toBe('129K');
    expect(formatCompact(1_250_000)).toBe('1.3M');
  });
});

describe('formatTime / formatDate / formatDelta', () => {
  it('uses 24-hour time', () => {
    expect(formatTime('06:26:13')).toBe('06:26');
    expect(formatTime('6:05')).toBe('06:05');
    expect(formatTime(386.4)).toBe('06:26');
    expect(formatTime('23:59:59')).toBe('23:59');
  });
  it('shows the year only when it is not the current one', () => {
    expect(formatDate('2026-05-04', { today: '2026-11-16' })).toBe('4 May');
    expect(formatDate('2025-12-27', { today: '2026-11-16' })).toBe('27 Dec 2025');
  });
  it('signs deltas', () => {
    expect(formatDelta(0.031)).toBe('+3%');
    expect(formatDelta(-0.12)).toBe('−12%');
    expect(formatDelta(0.001)).toBe('0%');
  });
});
