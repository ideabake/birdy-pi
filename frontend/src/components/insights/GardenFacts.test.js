import { describe, it, expect } from 'vitest';
import { emphasiseNumbers } from './GardenFacts';

describe('emphasiseNumbers', () => {
  it('picks out counts, thousands, decimals and times', () => {
    const parts = (t) => emphasiseNumbers(t).filter((p) => p.number).map((p) => p.part);
    expect(parts('797,468 bird calls, 102 kinds of bird')).toEqual(['797,468', '102']);
    expect(parts('The dawn chorus starts as early as 03:23')).toEqual(['03:23']);
    expect(parts('Blackbirds are 2.4 times as busy as usual')).toEqual(['2.4']);
    expect(emphasiseNumbers('New this fortnight: Robins')).toEqual([{ part: 'New this fortnight: Robins', number: false }]);
  });
  it('keeps the text intact', () => {
    const t = 'In June, a bird was heard every 20 seconds';
    expect(emphasiseNumbers(t).map((p) => p.part).join('')).toBe(t);
  });
});
