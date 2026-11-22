/**
 * Today's five commonest species, each against its own usual hours (small multiples on a
 * shared hour axis, each scaled to its own peak).
 */

import HoursAgainstUsual from './HoursAgainstUsual';
import { formatTime } from '../../charts/format';
import { nf, change } from '../../overview/model';
import DeltaChip from '../ui/DeltaChip';

export default function TopFive({ top, isToday, onSelectSpecies }) {
  if (!top.length) return <p className="t-small text-ink-3">Nothing detected yet.</p>;
  return (
    <div className="grid grid-cols-1 min-[560px]:grid-cols-2 min-[900px]:grid-cols-5 gap-4">
      {top.map((s) => {
        const hours = s.hours.map((h) => ({ ...h, q1: null, q3: null }));
        const r = s.usualByNow >= 3 ? change(s.today, s.usualByNow) : null;
        return (
          <div key={s.scientificName} className="min-w-0">
            <button
              type="button"
              onClick={() => onSelectSpecies?.({ scientificName: s.scientificName, commonName: s.commonName })}
              className="t-small font-semibold text-ink hover:text-accent truncate block max-w-full text-left rounded-sm"
            >
              {s.commonName}
            </button>
            <p className="t-caption text-ink-3 tabular">
              {nf(s.today)} {isToday ? 'so far' : 'that day'} · usually {nf(s.usualByNow)}
            </p>
            <div className="mt-1">
              <HoursAgainstUsual hours={hours} height={64} compact label={`${s.commonName}: today by hour against its usual`} />
            </div>
            <div className="flex justify-between t-caption text-ink-3 tabular">
              <span>{formatTime(3 * 60)}</span><span>{formatTime(12 * 60)}</span><span>{formatTime(22 * 60)}</span>
            </div>
            {r != null && <DeltaChip value={r} against={isToday ? 'its usual by now' : 'its usual'} />}
          </div>
        );
      })}
    </div>
  );
}
