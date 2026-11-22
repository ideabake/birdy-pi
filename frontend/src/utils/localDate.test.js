import { describe, it, expect } from 'vitest';
import { localDate, localHour } from './localDate';

describe('localDate', () => {
  it('gives the London date, not the UTC one', () => {
    expect(localDate(new Date('2026-07-01T23:30:00Z'))).toBe('2026-07-02'); // BST
    expect(localDate(new Date('2026-01-01T00:30:00Z'))).toBe('2026-01-01'); // GMT
    expect(localDate(new Date('2026-03-29T00:30:00Z'))).toBe('2026-03-29'); // clocks forward
    expect(localDate(new Date('2026-10-25T00:30:00Z'))).toBe('2026-10-25'); // clocks back
  });
});

describe('localHour', () => {
  it('gives the London hour of day', () => {
    expect(localHour(new Date('2026-07-01T23:30:00Z'))).toBe(0);
    expect(localHour(new Date('2026-01-01T13:05:00Z'))).toBe(13);
    expect(localHour(new Date('2026-10-25T00:30:00Z'))).toBe(1);
    expect(localHour(new Date('2026-10-25T01:30:00Z'))).toBe(1); // the repeated hour
  });
});
