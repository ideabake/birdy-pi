/**
 * The garden year: every charted species by week, grouped by seasonal status.
 * Shade = detections per day that week, as a share of that species' own busiest week
 * (square-root steps). A hollow ring is a week with only isolated records.
 * Each species name links to its page.
 */

import { useMemo } from 'react';
import { useMeasuredWidth } from '../../charts/useMeasuredWidth';
import { useTooltip } from '../../charts/Tooltip';
import { timeScale } from '../../charts/scales';
import { MonthLines, MonthLabels } from '../../charts/MonthAxis';
import { HEAT_FILLS, HeatLegend } from '../../charts/heat';
import { formatDate } from '../../charts/format';
import { StatusDot } from '../ui/StatusChip';
import { buildGardenYear, shortName, addDays } from '../../seasons/model';

const rate = (v) => (v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString('en-GB'));

export default function GardenYear({ pheno, weekly, params, onSelectSpecies }) {
  const [ref, width] = useMeasuredWidth();
  const tip = useTooltip();
  const model = useMemo(() => buildGardenYear(pheno, weekly), [pheno, weekly]);
  const { start, end } = pheno.range;
  const narrow = width > 0 && width < 560;
  const labelW = narrow ? 112 : 168;
  const stripW = Math.max(0, width - labelW);
  const rowH = narrow ? 14 : 16;
  const scale = timeScale(start, end, stripW);

  const cellX = (week) => scale.x(week < start ? start : week);
  const cellW = (week) => {
    const a = week < start ? start : week;
    const b = addDays(week, 6) > end ? end : addDays(week, 6);
    return Math.max(0.5, scale.x(b) + scale.dayWidth - scale.x(a) - 1);
  };

  return (
    <div>
      <div ref={ref}>
        {width > 0 && (
          <div role="img" aria-label={`${model.title}. Weekly activity of each species across the year; a table version follows.`}>
            <div className="flex" style={{ paddingLeft: labelW }}>
              <MonthLabels start={start} end={end} scale={scale} width={stripW} narrow={narrow} />
            </div>
            {model.groups.map((g) => (
              <div key={g.status} className="mt-3">
                <p className="flex items-center gap-2 t-small font-semibold text-ink mb-1">
                  <StatusDot status={g.status} />
                  {g.title} · {g.rows.length}
                  {g.note && <span className="font-normal text-ink-3 hidden min-[700px]:inline">({g.note})</span>}
                </p>
                {g.rows.map((r) => (
                  <div key={r.scientificName} className="flex items-center">
                    <button
                      type="button"
                      onClick={() => onSelectSpecies?.({ scientificName: r.scientificName, commonName: r.commonName })}
                      className="text-right pr-2 t-caption text-ink-2 hover:text-ink truncate rounded-sm"
                      style={{ width: labelW, height: rowH }}
                      title={r.commonName}
                      aria-label={`${r.commonName}, ${r.statusLabel}. Open species page`}
                    >
                      {shortName(r.commonName)}
                    </button>
                    <svg width={stripW} height={rowH} aria-hidden="true" className="block">
                      <MonthLines start={start} end={end} scale={scale} height={rowH} />
                      {r.cells.map((c) => {
                        const x = cellX(c.week);
                        const w = cellW(c.week);
                        const show = (e) => tip.show(e, (
                          <>
                            <b>{r.commonName}</b><br />
                            Week of {formatDate(c.week < start ? start : c.week)}: {rate(c.perDay)} a day
                            {c.perDay > 0 && !c.inSpell && <><br />Isolated records only</>}
                          </>
                        ));
                        if (c.perDay > 0 && !c.inSpell) {
                          return (
                            <g key={c.week} onPointerEnter={show} onPointerLeave={tip.hide} onClick={show}>
                              <rect x={x} y={0} width={w} height={rowH - 1} fill="transparent" />
                              <circle cx={x + w / 2} cy={(rowH - 1) / 2} r={narrow ? 1.8 : 2.4} fill="none" className="stroke-ink-3" strokeWidth="1.2" />
                            </g>
                          );
                        }
                        return (
                          <rect
                            key={c.week}
                            x={x}
                            y={0}
                            width={w}
                            height={rowH - 1}
                            rx="1.5"
                            className={HEAT_FILLS[c.step]}
                            onPointerEnter={c.perDay > 0 ? show : undefined}
                            onPointerLeave={tip.hide}
                            onClick={c.perDay > 0 ? show : undefined}
                          />
                        );
                      })}
                    </svg>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        {width === 0 && <div className="skeleton h-[900px]" />}
      </div>
      {tip.element}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 t-caption text-ink-3">
          <svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="3.5" fill="none" className="stroke-ink-3" strokeWidth="1.2" /></svg>
          Week with only isolated records
        </span>
        <HeatLegend note="Shade = detections per day, as a share of that species' own busiest week" />
      </div>

      <details className="mt-4 t-small text-ink-2">
        <summary className="cursor-pointer text-ink">
          {model.occasional.length} more species were occasional and are listed, not charted
        </summary>
        <p className="mt-2">
          Fewer than {params.MIN_QDAYS_TO_CHART} days with a confident detection, or never sustained:{' '}
          {model.occasional.map((s) => `${shortName(s.commonName)} (${s.detections})`).join(' · ')}
        </p>
      </details>

      <details className="mt-2 t-small text-ink-2">
        <summary className="cursor-pointer text-ink">View as table</summary>
        <div className="overflow-x-auto mt-2">
          <table className="w-full text-left tabular">
            <thead className="text-ink-3">
              <tr><th className="py-1 pr-3 font-medium">Species</th><th className="pr-3 font-medium">Status</th><th className="pr-3 font-medium">Sustained</th><th className="pr-3 font-medium">Peak</th><th className="font-medium">Detections</th></tr>
            </thead>
            <tbody>
              {model.groups.flatMap((g) => g.rows).map((r) => (
                <tr key={r.scientificName} className="border-t border-grid">
                  <td className="py-1 pr-3 text-ink">{r.commonName}</td>
                  <td className="pr-3">{r.statusLabel}</td>
                  <td className="pr-3">{r.spells.map((s) => `${formatDate(s.arrival)} to ${formatDate(s.departure)}`).join('; ')}</td>
                  <td className="pr-3">{r.peak ? formatDate(r.peak.date) : '–'}</td>
                  <td>{r.detections.toLocaleString('en-GB')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
