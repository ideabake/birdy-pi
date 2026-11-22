/**
 * Species row (DESIGN_SYSTEM.md, section 5): avatar, name, metadata line (status + change
 * against the species' own norm), and a 12-week sparkline with this week's value.
 * One component for Today, Insights and search results. The whole row is the link,
 * 56px tall, with the standard focus ring. The avatar is the species photo (BirdImage, from
 * scientificName) or an explicit imageUrl; initials only when neither is given.
 */

import { cn } from '../../utils/cn';
import StatusChip from './StatusChip';
import DeltaChip from './DeltaChip';
import Sparkline from './Sparkline';
import BirdImage from '../BirdImage';

function initials(name = '') {
  return name.split(/[\s-]+/).filter(Boolean).slice(-2).map((w) => w[0]).join('').toUpperCase();
}

export default function SpeciesRow({
  commonName, scientificName, imageUrl, status, delta, against = 'its 8-week norm',
  weekly, thisWeek, onSelect, className,
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn('w-full min-h-[56px] flex items-center gap-3 px-3 py-2 text-left rounded-md hover:bg-sunken transition-colors', className)}
    >
      {imageUrl
        ? <img src={imageUrl} alt="" className="w-9 h-9 rounded-full object-cover flex-shrink-0" />
        : scientificName
        ? <span aria-hidden="true" className="w-9 h-9 flex-shrink-0"><BirdImage scientificName={scientificName} size="fill" /></span>
        : <span aria-hidden="true" className="w-9 h-9 rounded-full bg-accent-soft text-accent t-caption font-semibold flex items-center justify-center flex-shrink-0">{initials(commonName)}</span>}
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-semibold text-ink truncate">{commonName}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
          {status && <StatusChip status={status} className="px-0 py-0 bg-transparent" />}
          {delta != null && <DeltaChip value={delta} against={against} />}
        </span>
      </span>
      {weekly?.length > 0 && (
        <span className="flex items-center gap-2 flex-shrink-0">
          <Sparkline values={weekly} width={56} label={`${commonName}, last ${weekly.length} weeks`} />
          {thisWeek != null && <span className="t-small tabular text-ink-2 min-w-[2rem] text-right">{thisWeek.toLocaleString('en-GB')}</span>}
        </span>
      )}
    </button>
  );
}
