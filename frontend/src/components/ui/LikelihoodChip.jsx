/**
 * Likelihood chip: three bars and a word (Expected, Possible, Unlikely, Very unlikely), the
 * score in the tooltip. Sits next to BirdNET's confidence; the word is always shown, so it never
 * depends on colour. `tone="field"` is for the dark hero card.
 */

import { cn } from '../../utils/cn';
import { BANDS, bandOf, likelihoodTitle } from '../../likelihood/model';

export function LikelihoodBars({ band, tone = 'surface', className }) {
  const bars = BANDS[band]?.bars ?? 0;
  const on = tone === 'field' ? 'bg-white' : 'bg-accent';
  const off = tone === 'field' ? 'bg-white/30' : 'bg-ink-3/40';
  return (
    <span aria-hidden="true" className={cn('inline-flex items-end gap-[2px] h-3', className)}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={cn('w-[3px] rounded-sm', i <= bars ? on : off)} style={{ height: `${4 + i * 2.5}px` }} />
      ))}
    </span>
  );
}

export default function LikelihoodChip({ score, band = bandOf(score), tone = 'surface', compact = false, className }) {
  if (score == null || !band) return null;
  const title = likelihoodTitle(score, band);
  return (
    <span
      title={title}
      aria-label={title}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full font-medium',
        tone === 'field' ? 'bg-white/10 text-white px-3 py-1.5 text-sm' : 'bg-sunken text-ink-2 t-caption px-2 py-1',
        className,
      )}
    >
      <LikelihoodBars band={band} tone={tone} />
      {!compact && BANDS[band].label}
    </span>
  );
}
