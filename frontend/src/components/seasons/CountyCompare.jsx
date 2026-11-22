/**
 * Garden vs the county: each seasonal species' garden spells (thin bar, status colour) on top
 * of the county's spells from eBird reports over the same dates (wide pale band), grouped by
 * how the county sees the species. The column on the right gives the arrival and departure
 * differences in days (+ = later here). Model: buildCountyCompare in seasons/model.js.
 */

import { useMemo } from 'react';
import { useMeasuredWidth } from '../../charts/useMeasuredWidth';
import { useTooltip } from '../../charts/Tooltip';
import { timeScale } from '../../charts/scales';
import { MonthLines, MonthLabels } from '../../charts/MonthAxis';
import { formatDate } from '../../charts/format';
import StatusChip from '../ui/StatusChip';
import Emphasised from '../ui/Emphasised';
import { buildCountyCompare, shortName, signedDays } from '../../seasons/model';

// Literal classes so Tailwind keeps them
const FILL = {
  summer_visitor: 'fill-status-summer',
  passage_migrant: 'fill-status-passage',
  winter_visitor: 'fill-status-winter',
  irregular: 'fill-status-other',
};

const span = (s) => `${formatDate(s.arrival)} to ${formatDate(s.departure)}`;

function diffLine(label, n) {
  if (n == null) return null;
  if (n === 0) return <>{label} the same day as the county<br /></>;
  return <>{label} {Math.abs(n)} day{Math.abs(n) === 1 ? '' : 's'} {n > 0 ? 'later' : 'earlier'} than the county<br /></>;
}

export default function CountyCompare({ data, onSelectSpecies }) {
  const [ref, width] = useMeasuredWidth();
  const tip = useTooltip();
  const model = useMemo(() => buildCountyCompare(data), [data]);
  const { start, end } = data.range;
  const narrow = width > 0 && width < 560;
  const labelW = narrow ? 104 : 168;
  const diffW = narrow ? 44 : 112;
  const stripW = Math.max(0, width - labelW - diffW);
  const rowH = 24;
  const scale = timeScale(start, end, stripW - 6);
  const xEnd = (d) => scale.x(d) + scale.dayWidth;
  const w = (s) => Math.max(3, xEnd(s.departure) - scale.x(s.arrival));
  const cy = rowH / 2;

  const show = (e, r) => tip.show(e, (
    <>
      <b>{r.commonName}</b><br />
      Garden: {r.spells.map(span).join('; ')}<br />
      County: {r.county.spells.length ? r.county.spells.map(span).join('; ') : `reported on ${r.county.daysReported} day${r.county.daysReported === 1 ? '' : 's'}`}<br />
      {diffLine('Settled here', r.arrival)}
      {diffLine('Left', r.departure)}
    </>
  ));

  return (
    <div>
      <p className="t-takeaway text-ink"><Emphasised>{model.title}</Emphasised></p>
      <div ref={ref} className="mt-4">
        {width > 0 && (
          <div role="img" aria-label={`${model.title}. Garden and county seasons for ${data.species.length} species; tap a row for dates.`}>
            <div className="flex items-end">
              <div style={{ width: labelW }} />
              <MonthLabels start={start} end={end} scale={scale} width={stripW} narrow={narrow} />
              <p className="t-caption text-ink-3 text-right" style={{ width: diffW }}>{narrow ? 'In' : 'In · out'}</p>
            </div>
            {model.groups.map((g) => (
              <div key={g.relation} className="mt-3">
                <p className="t-small font-semibold text-ink mb-1">{g.title} · {g.rows.length}</p>
                {g.rows.map((r) => (
                  <div key={r.scientificName} className="flex items-center">
                    <button
                      type="button"
                      onClick={() => onSelectSpecies?.({ scientificName: r.scientificName, commonName: r.commonName })}
                      className="text-right pr-2 t-caption text-ink-2 hover:text-ink truncate rounded-sm"
                      style={{ width: labelW, height: rowH }}
                      title={r.commonName}
                      aria-label={`${r.commonName}. Open species page`}
                    >
                      {shortName(r.commonName)}
                    </button>
                    <svg
                      width={stripW}
                      height={rowH}
                      aria-hidden="true"
                      className="block overflow-visible"
                      onPointerEnter={(e) => show(e, r)}
                      onPointerLeave={tip.hide}
                      onClick={(e) => show(e, r)}
                    >
                      <rect x="0" y="0" width={stripW} height={rowH} fill="transparent" />
                      <MonthLines start={start} end={end} scale={scale} height={rowH} />
                      {r.county.spells.map((s) => (
                        <rect key={s.arrival} x={scale.x(s.arrival)} y={cy - 7} width={w(s)} height="14" rx="3" className="fill-usual" />
                      ))}
                      {r.spells.map((s) => (
                        <rect key={s.arrival} x={scale.x(s.arrival)} y={cy - 2.5} width={w(s)} height="5" rx="2.5" className={FILL[r.status]} />
                      ))}
                    </svg>
                    <p className="t-caption tabular-nums text-ink-2 text-right" style={{ width: diffW }}>
                      {r.relation === 'seasonal' && <>{r.arrival != null ? signedDays(r.arrival) : <span className="text-ink-3">–</span>}
                      {!narrow && <>{' · '}{r.departure != null ? signedDays(r.departure) : <span className="text-ink-3">–</span>}</>}</>}
                    </p>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        {width === 0 && <div className="skeleton h-[640px]" />}
      </div>
      {tip.element}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 t-caption text-ink-3">
        <span className="flex items-center gap-1.5">
          <svg width="22" height="12" aria-hidden="true"><rect x="0" y="0" width="22" height="12" rx="3" className="fill-usual" /></svg>
          Regular in the county
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="22" height="12" aria-hidden="true"><rect x="0" y="3.5" width="22" height="5" rx="2.5" className="fill-ink-3" /></svg>
          Settled in the garden
        </span>
        <StatusChip status="summer_visitor" />
        <StatusChip status="passage_migrant" />
        <StatusChip status="winter_visitor" />
        <StatusChip status="irregular" />
        <span>+ days = later here</span>
      </div>
    </div>
  );
}
