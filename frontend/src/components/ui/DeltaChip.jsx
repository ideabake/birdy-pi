/**
 * Change against a baseline (DESIGN_SYSTEM.md, sections 2 and 5): ▲ blue for above, ▼ amber
 * for below, a dash within ±2%. Always signed, always followed by what it is against.
 * Neither direction means "good"; direction is carried by the arrow and sign, not colour alone.
 *
 * <DeltaChip value={0.03} against="its 8-week norm" />  →  ▲ +3% on its 8-week norm
 */

import { cn } from '../../utils/cn';
import { formatDelta } from '../../charts/format';

const FLAT = 0.02;

export default function DeltaChip({ value, against, className }) {
  if (value == null || Number.isNaN(value)) return null;
  const dir = value > FLAT ? 'up' : value < -FLAT ? 'down' : 'flat';
  const arrow = dir === 'up' ? '▲' : dir === 'down' ? '▼' : '–';
  const tone = dir === 'up' ? 'text-above-3' : dir === 'down' ? 'text-below-3' : 'text-ink-3';
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-1 t-caption', className)}>
      <span className={cn('font-semibold tabular whitespace-nowrap', tone)}>
        <span aria-hidden="true">{arrow} </span>
        {dir === 'flat' ? 'about the same' : formatDelta(value)}
      </span>
      {against && <span className="text-ink-3">{dir === 'flat' ? `as ${against}` : `on ${against}`}</span>}
    </span>
  );
}
