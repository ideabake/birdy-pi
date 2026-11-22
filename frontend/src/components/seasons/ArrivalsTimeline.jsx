/**
 * Who arrives first, who stays longest: summer visitors, passage migrants and winter visitors.
 * Thin line = sustained presence, thick bar = main season, hollow ring = isolated record.
 * A chevron at an edge means the arrival or departure falls outside the data so far.
 */

import { useMemo } from 'react';
import { useMeasuredWidth } from '../../charts/useMeasuredWidth';
import { useTooltip } from '../../charts/Tooltip';
import { timeScale } from '../../charts/scales';
import { MonthLines, MonthLabels } from '../../charts/MonthAxis';
import { formatDate } from '../../charts/format';
import StatusChip from '../ui/StatusChip';
import Emphasised from '../ui/Emphasised';
import { buildTimeline, spellEdges, shortName, daysBetween } from '../../seasons/model';

// Literal classes so Tailwind keeps them
const FILL = { summer_visitor: 'fill-status-summer', passage_migrant: 'fill-status-passage', winter_visitor: 'fill-status-winter' };

export default function ArrivalsTimeline({ pheno, onSelectSpecies }) {
  const [ref, width] = useMeasuredWidth();
  const tip = useTooltip();
  const model = useMemo(() => buildTimeline(pheno), [pheno]);
  const { start, end } = pheno.range;
  const narrow = width > 0 && width < 560;
  const labelW = narrow ? 112 : 168;
  const stripW = Math.max(0, width - labelW);
  const rowH = 24;
  const scale = timeScale(start, end, stripW - 6);
  const xEnd = (d) => scale.x(d) + scale.dayWidth;
  const cy = rowH / 2;

  return (
    <div>
      <p className="t-takeaway text-ink"><Emphasised>{model.title}</Emphasised></p>
      <div ref={ref} className="mt-4">
        {width > 0 && (
          <div role="img" aria-label={`${model.title}. Timeline of ${model.rows.length} seasonal species; details are in each species page.`}>
            <div style={{ paddingLeft: labelW }}>
              <MonthLabels start={start} end={end} scale={scale} width={stripW} narrow={narrow} />
            </div>
            {model.rows.map((p) => (
              <div key={p.scientificName} className="flex items-center">
                <button
                  type="button"
                  onClick={() => onSelectSpecies?.({ scientificName: p.scientificName, commonName: p.commonName })}
                  className="text-right pr-2 t-caption text-ink-2 hover:text-ink truncate rounded-sm"
                  style={{ width: labelW, height: rowH }}
                  title={p.commonName}
                  aria-label={`${p.commonName}, ${p.statusLabel}. Open species page`}
                >
                  {shortName(p.commonName)}
                </button>
                <svg width={stripW} height={rowH} aria-hidden="true" className="block overflow-visible">
                  <MonthLines start={start} end={end} scale={scale} height={rowH} />
                  {p.spells.map((s) => {
                    const edges = spellEdges(s, pheno.range);
                    const days = daysBetween(s.arrival, s.departure) + 1;
                    const show = (e) => tip.show(e, (
                      <>
                        <b>{p.commonName}</b><br />
                        {edges.sinceStart ? 'Present since records began' : `Sustained from ${formatDate(s.arrival)}`}
                        {edges.stillHere ? ', still here' : ` to ${formatDate(s.departure)}`} ({days} days)<br />
                        {p.statusLabel}
                      </>
                    ));
                    return (
                      <g key={s.arrival} onPointerEnter={show} onPointerLeave={tip.hide} onClick={show}>
                        <rect x={scale.x(s.arrival)} y={cy - 8} width={Math.max(4, xEnd(s.departure) - scale.x(s.arrival))} height="16" fill="transparent" />
                        <rect x={scale.x(s.arrival)} y={cy - 1.25} width={Math.max(2, xEnd(s.departure) - scale.x(s.arrival))} height="2.5" rx="1.25" className={FILL[p.status]} />
                        {edges.sinceStart && <path d={`M${scale.x(s.arrival) + 4} ${cy - 4} l-4 4 l4 4`} fill="none" className="stroke-ink-3" strokeWidth="1.5" />}
                        {edges.stillHere && <path d={`M${xEnd(s.departure) - 4} ${cy - 4} l4 4 l-4 4`} fill="none" className="stroke-ink-3" strokeWidth="1.5" />}
                      </g>
                    );
                  })}
                  {p.mainSeasons.map((m) => (
                    <rect
                      key={m.start}
                      x={scale.x(m.start)}
                      y={cy - 5}
                      width={Math.max(3, xEnd(m.end) - scale.x(m.start))}
                      height="10"
                      rx="4"
                      className={FILL[p.status]}
                      onPointerEnter={(e) => tip.show(e, <><b>{p.commonName}</b><br />Main season {formatDate(m.start)} to {formatDate(m.end)}</>)}
                      onPointerLeave={tip.hide}
                    />
                  ))}
                  {p.isolatedRecords.map((r) => (
                    <circle key={r.date} cx={scale.x(r.date) + scale.dayWidth / 2} cy={cy} r="2.5" className="fill-surface stroke-ink-3" strokeWidth="1.2" />
                  ))}
                </svg>
              </div>
            ))}
          </div>
        )}
        {width === 0 && <div className="skeleton h-[480px]" />}
      </div>
      {tip.element}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 t-caption text-ink-3">
        <StatusChip status="summer_visitor" />
        <StatusChip status="passage_migrant" />
        <StatusChip status="winter_visitor" />
        <span className="flex items-center gap-1.5">
          <svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="3.5" className="fill-surface stroke-ink-3" strokeWidth="1.2" /></svg>
          Isolated record
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="14" height="10" aria-hidden="true"><path d="M5 1 l4 4 l-4 4" fill="none" className="stroke-ink-3" strokeWidth="1.5" /></svg>
          Continues past the data so far
        </span>
      </div>
    </div>
  );
}
