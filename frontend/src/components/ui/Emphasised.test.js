import { describe, it, expect } from 'vitest';
import { emphasiseNumbers } from './Emphasised';

const parts = (t) => emphasiseNumbers(t).filter((p) => p.number).map((p) => p.part);

describe('emphasiseNumbers', () => {
  it('picks out counts, thousands, decimals and times', () => {
    expect(parts('About a usual day so far: 1,272 detections by 19:45, against a typical 1,308')).toEqual(['1,272', '19:45', '1,308']);
    expect(parts('Blackbirds are 2.4 times as busy as usual')).toEqual(['2.4']);
  });
  it('leaves dates plain', () => {
    expect(parts('Swift: sustained from 28 Apr to 14 Aug, peaking around 7 Jul')).toEqual([]);
    expect(parts('The record, on 14 June 2026: 7,639 calls')).toEqual(['7,639']);
    expect(parts('Busiest in June 2026, 412 a day')).toEqual(['412']);
  });
  it('keeps the text intact', () => {
    const t = 'In June, a bird was heard every 20 seconds';
    expect(emphasiseNumbers(t).map((p) => p.part).join('')).toBe(t);
  });
});
