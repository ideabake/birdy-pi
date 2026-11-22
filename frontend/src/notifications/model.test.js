import { describe, it, expect } from 'vitest';
import { relativeTime, groupByDay, bellLabel, keyToBytes, pushSupport } from './model';

// 10:00 London (BST) on 15 June 2026
const now = new Date('2026-06-15T09:00:00Z');

describe('notifications model', () => {
  it('says how long ago', () => {
    expect(relativeTime('2026-06-15T08:59:40Z', now)).toBe('Just now');
    expect(relativeTime('2026-06-15T08:55:00Z', now)).toBe('5 min ago');
    expect(relativeTime('2026-06-15T05:30:00Z', now)).toBe('3 h ago');
    expect(relativeTime('2026-06-14T12:00:00Z', now)).toBe('Yesterday');
    expect(relativeTime('2026-06-02T12:00:00Z', now)).toBe('2 Jun');
  });

  it('uses the London day, not UTC', () => {
    // 23:30 UTC on the 14th is 00:30 BST on the 15th: today, not yesterday
    expect(relativeTime('2026-06-14T23:30:00Z', now)).toBe('9 h ago');
  });

  it('groups by the day the bird was heard', () => {
    const groups = groupByDay([
      { id: 3, date: '2026-06-15' }, { id: 2, date: '2026-06-15' }, { id: 1, date: '2026-06-14' }, { id: 0, date: '2026-06-01' },
    ], now);
    expect(groups.map((g) => [g.label, g.items.length])).toEqual([['Today', 2], ['Yesterday', 1], ['Earlier', 1]]);
  });

  it('names the bell', () => {
    expect(bellLabel(0)).toBe('Notifications');
    expect(bellLabel(2)).toBe('Notifications, 2 unread');
  });
});

describe('push helpers', () => {
  it('decodes a base64url key', () => {
    expect(Array.from(keyToBytes('AQID_-8'))).toEqual([1, 2, 3, 255, 239]);
  });

  it('knows when push can work', () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';
    expect(pushSupport({ ua: iphone, standalone: false, secure: true, hasPush: false })).toBe('ios-browser');
    expect(pushSupport({ ua: iphone, standalone: true, secure: true, hasPush: true })).toBe('ok');
    expect(pushSupport({ ua: 'Chrome', standalone: false, secure: false, hasPush: true })).toBe('insecure');
    expect(pushSupport({ ua: 'Chrome', standalone: false, secure: true, hasPush: false })).toBe('unsupported');
  });
});
