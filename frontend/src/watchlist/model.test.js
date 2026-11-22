import { describe, it, expect } from 'vitest';
import { lastHeardPhrase, watchedLine, watchlistTakeaway, daysBetween } from './model';

const today = '2026-11-22';

describe('watchlist model', () => {
  it('counts days across month ends and clock changes', () => {
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
    expect(daysBetween('2026-11-22', '2026-11-22')).toBe(0);
  });

  it('says when a bird was last heard', () => {
    expect(lastHeardPhrase({ date: today, time: '07:41:12' }, today)).toBe('today at 07:41');
    expect(lastHeardPhrase({ date: '2026-11-21', time: '18:02:00' }, today)).toBe('yesterday at 18:02');
    expect(lastHeardPhrase({ date: '2026-11-12', time: '09:00:00' }, today)).toBe('on 12 Nov');
    expect(lastHeardPhrase({ date: '2025-04-02', time: '09:00:00' }, today)).toBe('on 2 Apr 2025');
    expect(lastHeardPhrase(null, today)).toBeNull();
  });

  it('builds the row line', () => {
    expect(watchedLine({ lastHeard: { date: today, time: '07:41:00' }, days30: 12 }, today)).toBe('Last heard today at 07:41 · 12 of the last 30 days');
    expect(watchedLine({ lastHeard: { date: '2026-01-02', time: '07:41:00' }, days30: 0 }, today)).toBe('Last heard on 2 Jan');
    expect(watchedLine({ lastHeard: null }, today)).toBe('Not heard in the garden yet');
  });

  it('leads with how many were heard this week', () => {
    const heard = { lastHeard: { date: '2026-11-20', time: '08:00' } };
    const old = { lastHeard: { date: '2026-10-01', time: '08:00' } };
    expect(watchlistTakeaway([], today)).toBe('Nothing on your watchlist yet');
    expect(watchlistTakeaway([old], today)).toBe("Your watched bird hasn't been heard this week");
    expect(watchlistTakeaway([heard], today)).toBe('Your watched bird was heard this week');
    expect(watchlistTakeaway([heard, heard], today)).toBe('All 2 watched birds heard this week');
    expect(watchlistTakeaway([heard, old, { lastHeard: null }], today)).toBe('1 of your 3 watched birds heard this week');
  });
});
