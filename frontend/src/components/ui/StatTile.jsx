/**
 * Stat tile (DESIGN_SYSTEM.md, section 5): label, value, and a required comparison line.
 * If there is no baseline yet the line says so ("no second year yet") rather than vanishing.
 * Values wrap; they never truncate. No count-up animation.
 *
 * <StatTile label="Detections today" value={1432} delta={0.12} against="the last 4 weeks' median" />
 * <StatTile label="Species this year" value={98} note="no second year yet" />
 * `share={{ eyebrow, footerRight }}` adds a share button that turns the tile into a one-number card.
 *
 * <StatStrip> holds tiles as one card, share-card style: big serif figures in the accent (words in
 * ink, a size down), cells divided by hairlines rather than boxed. Tiles inside it pass `bare`.
 */

import { cn } from '../../utils/cn';
import DeltaChip from './DeltaChip';
import ShareButton from '../share/ShareButton';
import { tilePayload } from '../../share/payloads';

const isFigure = (v) => typeof v === 'number' || /^[\d,.:%−-]+$/.test(String(v ?? ''));

export function StatStrip({ children, className }) {
  return (
    <div className={cn('grid grid-cols-2 min-[700px]:grid-cols-4 gap-px bg-line border border-line rounded-card overflow-hidden shadow-card', className)}>
      {children}
    </div>
  );
}

export default function StatTile({ label, value, delta, against, note, share, bare = false, className }) {
  const shown = typeof value === 'number' ? value.toLocaleString('en-GB') : value;
  const figure = isFigure(shown);
  return (
    <div className={cn(bare ? 'bg-surface p-4 min-[700px]:p-5 min-w-0' : 'trail-card rounded-md p-4 min-w-0', className)}>
      <div className="flex items-start justify-between gap-2">
        <p className={bare ? 't-eyebrow text-ink-3' : 't-caption text-ink-3'}>{label}</p>
        {share && (
          <ShareButton
            kind="fact"
            label={`Share ${label} as image`}
            filename={`birdy-${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
            build={() => [{ label, data: tilePayload({ label, value, delta, against, note }, share) }]}
          />
        )}
      </div>
      {bare
        ? <p className={cn('mt-2', figure ? 't-figure text-accent tabular' : 'font-serif font-semibold text-ink text-[22px] min-[700px]:text-[26px] leading-tight')}>{shown ?? '–'}</p>
        : <p className="t-stat text-ink mt-1 break-words">{shown ?? '–'}</p>}
      <div className={bare ? 'mt-2 min-h-[1.25rem]' : 'mt-1 min-h-[1.25rem]'}>
        {delta != null
          ? <DeltaChip value={delta} against={against} />
          : <span className="t-caption text-ink-3">{note ?? 'no baseline yet'}</span>}
      </div>
    </div>
  );
}
