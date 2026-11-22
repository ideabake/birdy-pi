/**
 * Movers: last 14 days (per week) against the previous 8 weeks, on a ratio scale, so ×2 and ÷2
 * are the same length. Only species outside their own 8-week range are shown. Blue = up,
 * amber = down; direction is also carried by the side and the numbers.
 */

import { ratioLabel, nf, shortName } from '../../overview/model';

export default function Movers({ movers, onSelectSpecies }) {
  const rows = [...movers.up, ...movers.down];
  if (!rows.length) return <p className="t-small text-ink-3">Every species with at least 10 detections a week stayed inside its usual range.</p>;
  const M = Math.max(2, Math.ceil(Math.max(...rows.map((r) => Math.abs(r.log2)))));
  const ticks = [];
  for (let k = -M; k <= M; k += 1) if (k % (M > 4 ? 2 : 1) === 0) ticks.push(k);

  return (
    <div>
      <div className="grid grid-cols-[minmax(6rem,9rem)_1fr_auto] gap-x-3 gap-y-1.5 items-center">
        {rows.map((r) => {
          const w = (Math.abs(r.log2) / M) * 50;
          const up = r.log2 > 0;
          return (
            <div key={r.scientificName} className="contents">
              <button
                type="button"
                onClick={() => onSelectSpecies?.({ scientificName: r.scientificName, commonName: r.commonName })}
                className="t-small text-ink-2 hover:text-ink text-right truncate rounded-sm"
                title={r.commonName}
              >
                {shortName(r.commonName)}
              </button>
              <div className="relative h-5" title={`${r.commonName}: ${nf(r.base)} a week before (range ${nf(r.lo)} to ${nf(r.hi)}), ${nf(r.recent)} a week now`}>
                <div className="absolute inset-y-0 left-1/2 w-px bg-axis" />
                <div
                  className={`absolute top-1 bottom-1 ${up ? 'bg-above-2 rounded-r-[4px]' : 'bg-below-2 rounded-l-[4px]'}`}
                  style={up ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }}
                />
              </div>
              <span className="t-caption tabular text-ink-2 whitespace-nowrap">
                {nf(r.base)} → {nf(r.recent)}{r.nearZeroBase && <span className="text-ink-3"> *</span>}
              </span>
            </div>
          );
        })}
        <span />
        <div className="relative h-5 mt-1">
          {ticks.map((k) => (
            <span key={k} className="absolute -translate-x-1/2 t-caption text-ink-3 tabular" style={{ left: `${50 + (k / M) * 50}%` }}>
              {ratioLabel(k)}
            </span>
          ))}
        </div>
        <span />
      </div>
    </div>
  );
}

/** The card's ⓘ: what is compared, and how to read the numbers */
export function MoversInfo({ movers }) {
  const rows = [...movers.up, ...movers.down];
  return (
    <>
      <p>Detections a week over the last 14 days against the 8 weeks before, on a ratio scale. Only species outside their own 8-week range are shown.</p>
      <p>Numbers are detections a week: the 8 weeks before → the last 14 days.{rows.some((r) => r.nearZeroBase) && ' * starts from almost nothing, so the ratio is large but the count is what matters.'}</p>
      <p>{movers.steady} other species with at least 10 a week stayed inside their usual range.</p>
    </>
  );
}
