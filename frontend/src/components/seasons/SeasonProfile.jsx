/**
 * One species, its whole season (Species page).
 * Top: detections per day, on the shared time axis; days inside a sustained spell are bars.
 * Band: sustained presence (line), main season (thick), isolated records (hollow rings).
 * Bottom: hour of day by week (03:00–22:00) with sunrise and sunset.
 * Title, tiles and notes come from the data (seasons/model.js).
 */

import { useEffect, useMemo, useState } from 'react';
import Card from '../Card';
import StatusChip from '../ui/StatusChip';
import { useMeasuredWidth } from '../../charts/useMeasuredWidth';
import { useTooltip } from '../../charts/Tooltip';
import { timeScale, niceTicks, formatCompact } from '../../charts/scales';
import { MonthLines, MonthLabels } from '../../charts/MonthAxis';
import { HEAT_FILLS, heatStep, HeatLegend } from '../../charts/heat';
import { formatDate, formatTime } from '../../charts/format';
import { profileFacts, addDays, daysBetween } from '../../seasons/model';

const H0 = 3;   // first hour shown
const H1 = 22;  // last hour shown

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
}

function Chart({ p, daily, hours, days, range }) {
  const [ref, width] = useMeasuredWidth();
  const tip = useTooltip();
  const narrow = width > 0 && width < 560;
  const L = 40;
  const R = 6;
  const innerW = Math.max(0, width - L - R);
  const scale = timeScale(range.start, range.end, innerW);
  const x = (d) => L + scale.x(d);
  const bw = Math.max(1, scale.dayWidth - 0.5);

  const barH = narrow ? 110 : 140;
  const bandY = barH + 14;
  const heatTop = bandY + 16;
  const rowH = narrow ? 7 : 8;
  const heatH = (H1 - H0 + 1) * rowH;
  const height = heatTop + heatH + 4;

  const inSpell = (d) => p.spells.some((s) => d >= s.arrival && d <= s.departure);
  const spellDays = daily.dates.map((d, i) => ({ d, n: daily.n[i] })).filter((v) => v.n > 0 && inSpell(v.d));
  const ticks = niceTicks(Math.max(1, ...spellDays.map((v) => v.n)), 4);
  const top = ticks[ticks.length - 1];
  const y = (v) => barH - (v / top) * (barH - 6);

  // Hour heat: detections per day in each week and hour, against the busiest cell
  const weekDays = (w) => {
    const a = w < range.start ? range.start : w;
    const b = addDays(w, 6) > range.end ? range.end : addDays(w, 6);
    return Math.max(1, daysBetween(a, b) + 1);
  };
  const rates = hours ? hours.hours.map((row, k) => row.map((v) => v / weekDays(hours.weeks[k]))) : [];
  let hMax = 0;
  for (const row of rates) for (let h = H0; h <= H1; h++) hMax = Math.max(hMax, row[h]);
  const hy = (h) => heatTop + (h - H0) * rowH;

  // Sunrise/sunset lines (local clock)
  const sunPath = (key) => days.map((d, i) => `${i ? 'L' : 'M'}${(x(d.date) + bw / 2).toFixed(1)} ${(heatTop + (d[key] / 60 - H0) * rowH).toFixed(1)}`).join('');

  // Up to three annotations: arrival, peak, departure (skip ones at the data edges or that collide)
  const ann = [];
  const first = p.spells[0];
  const last = p.spells[p.spells.length - 1];
  if (daysBetween(range.start, first.arrival) > 6) ann.push([first.arrival, `from ${formatDate(first.arrival)}`]);
  if (p.peak) ann.push([p.peak.date, `peak ${formatDate(p.peak.date)}`]);
  if (daysBetween(last.departure, range.end) > 6) ann.push([last.departure, `to ${formatDate(last.departure)}`]);
  ann.sort((a, b) => a[0].localeCompare(b[0]));
  const placed = [];
  let edge = -Infinity;
  for (const [d, label] of ann) {
    const w = label.length * 6.3 + 6;
    const ax = Math.min(Math.max(x(d) - w / 2, L), width - R - w);
    if (ax < edge + 4) continue;
    edge = ax + w;
    placed.push({ d, label, ax });
  }

  return (
    <div ref={ref}>
      {width > 0 && (
        <>
          <div style={{ paddingLeft: L }} className="mb-1">
            <MonthLabels start={range.start} end={range.end} scale={scale} width={innerW} narrow={narrow} />
          </div>
          <svg width={width} height={height} role="img" aria-label={`${p.commonName}: detections per day and by hour through the year`}>
            <g transform={`translate(${L},0)`}>
              <MonthLines start={range.start} end={range.end} scale={scale} height={height} />
            </g>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={L} x2={width - R} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-axis' : 'stroke-grid'} />
                <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" className="fill-ink-3 tabular">{formatCompact(t)}</text>
              </g>
            ))}
            {spellDays.map((v) => (
              <rect
                key={v.d}
                x={x(v.d)}
                y={y(v.n)}
                width={bw}
                height={Math.max(1, y(0) - y(v.n))}
                className="fill-accent"
                onPointerEnter={(e) => tip.show(e, <><b>{formatDate(v.d)}</b><br />{v.n.toLocaleString('en-GB')} detections</>)}
                onPointerLeave={tip.hide}
                onClick={(e) => tip.show(e, <><b>{formatDate(v.d)}</b><br />{v.n.toLocaleString('en-GB')} detections</>)}
              />
            ))}
            {placed.map((a) => (
              <g key={a.label}>
                <line x1={x(a.d) + bw / 2} x2={x(a.d) + bw / 2} y1={14} y2={bandY} className="stroke-ink-3" opacity="0.45" />
                <text x={a.ax + 3} y={10} fontSize="11" className="fill-ink-2" fontWeight="600">{a.label}</text>
              </g>
            ))}
            {p.spells.map((s) => (
              <line key={s.arrival} x1={x(s.arrival)} x2={x(s.departure) + bw} y1={bandY} y2={bandY} className="stroke-ink-3" strokeWidth="2" />
            ))}
            {p.mainSeasons.map((m) => (
              <rect key={m.start} x={x(m.start)} y={bandY - 2.5} width={Math.max(2, x(m.end) + bw - x(m.start))} height="5" rx="2" className="fill-accent" />
            ))}
            {p.isolatedRecords.map((r) => (
              <circle
                key={r.date}
                cx={x(r.date) + bw / 2}
                cy={bandY}
                r="3.5"
                className="fill-surface stroke-ink-3"
                strokeWidth="1.3"
                onPointerEnter={(e) => tip.show(e, <><b>{formatDate(r.date)}</b><br />{r.detections} isolated detection{r.detections > 1 ? 's' : ''}<br />Outside any sustained spell</>)}
                onPointerLeave={tip.hide}
              />
            ))}
            {hours && hours.weeks.map((w, k) => {
              const xa = x(w < range.start ? range.start : w);
              const wEnd = addDays(w, 6) > range.end ? range.end : addDays(w, 6);
              const cw = Math.max(0.5, x(wEnd) + bw - xa - 0.6);
              const cells = [];
              for (let h = H0; h <= H1; h++) {
                const v = rates[k][h];
                cells.push(
                  <rect
                    key={h}
                    x={xa}
                    y={hy(h)}
                    width={cw}
                    height={rowH - 0.6}
                    className={HEAT_FILLS[heatStep(v, hMax)]}
                    onPointerEnter={v > 0 ? (e) => tip.show(e, <><b>Week of {formatDate(w < range.start ? range.start : w)}, {formatTime(h * 60)}</b><br />{v < 10 ? v.toFixed(1) : Math.round(v)} a day</>) : undefined}
                    onPointerLeave={tip.hide}
                  />
                );
              }
              return <g key={w}>{cells}</g>;
            })}
            {[6, 12, 18].map((h) => (
              <text key={h} x={L - 6} y={hy(h) + rowH - 1} textAnchor="end" fontSize="11" className="fill-ink-3 tabular">{formatTime(h * 60)}</text>
            ))}
            {days.length > 1 && (
              <>
                <path d={sunPath('sunriseMin')} fill="none" className="stroke-sun" strokeWidth="1.5" />
                <path d={sunPath('sunsetMin')} fill="none" className="stroke-sun" strokeWidth="1.5" />
              </>
            )}
          </svg>
        </>
      )}
      {width === 0 && <div className="skeleton h-[340px]" />}
      {tip.element}
    </div>
  );
}

/** Share of detections within ±2 h of sunrise and of sunset (whole weeks, by hour). */
function timeOfDay(hours, days) {
  if (!hours || !days.length) return null;
  const sunByDate = new Map(days.map((d) => [d.date, d]));
  let morn = 0;
  let eve = 0;
  let total = 0;
  hours.weeks.forEach((w, k) => {
    const sun = sunByDate.get(addDays(w, 3)) ?? sunByDate.get(w) ?? days[days.length - 1];
    const sr = sun.sunriseMin / 60;
    const ss = sun.sunsetMin / 60;
    hours.hours[k].forEach((v, h) => {
      total += v;
      if (h + 0.5 >= sr - 1 && h + 0.5 < sr + 3) morn += v;
      if (h + 0.5 >= ss - 3 && h + 0.5 < ss + 1) eve += v;
    });
  });
  if (!total) return null;
  const pm = Math.round((morn / total) * 100);
  const pe = Math.round((eve / total) * 100);
  if (pe > pm * 1.3) return `An evening voice: ${pe}% of detections fall in the 4 hours around sunset, ${pm}% around sunrise.`;
  if (pm > pe * 1.3) return `A morning voice: ${pm}% of detections fall in the 4 hours around sunrise, ${pe}% around sunset.`;
  return `Heard through the day: ${pm}% of detections around sunrise, ${pe}% around sunset.`;
}

export default function SeasonProfile({ scientificName }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    const sci = encodeURIComponent(scientificName);
    Promise.all([
      getJson(`/api/phenology/${sci}`),
      getJson(`/api/series/species/${sci}`),
      getJson(`/api/series/hours/${sci}`).catch(() => null),
      getJson('/api/series/days'),
    ])
      .then(([p, daily, hours, days]) => { if (!cancelled) setData({ p, daily, hours, days: days.days }); })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [scientificName]);

  const facts = useMemo(() => (data ? profileFacts(data.p, data.p.range) : null), [data]);
  const tod = useMemo(() => (data ? timeOfDay(data.hours, data.days) : null), [data]);

  if (error) {
    return (
      <Card>
        <Card.Eyebrow>Its season</Card.Eyebrow>
        <p className="t-small text-ink-2 mt-1">The seasonal profile couldn't load ({error}).</p>
      </Card>
    );
  }
  if (!data) {
    return (
      <Card>
        <Card.Eyebrow>Its season</Card.Eyebrow>
        <div className="space-y-2 mt-2"><div className="skeleton h-7 w-2/3" /><div className="skeleton h-4 w-1/2" /><div className="skeleton h-[340px] mt-4" /></div>
      </Card>
    );
  }

  const { p, daily, hours, days } = data;
  return (
    <Card>
      <Card.Eyebrow
        info={!facts.lowData && (
          <>
            <p>{p.detections.toLocaleString('en-GB')} detections on {p.daysHeard} days. Upper panel: detections per day on days inside a sustained spell. Lower panel: hour of day ({formatTime(H0 * 60)} to {formatTime(H1 * 60)}) by week.</p>
            {facts.lowTail && <p><b className="text-ink">Long low-level tail.</b> Sustained presence runs well beyond the main season at under {Math.round((p.params?.CORE_FRAC ?? 0.1) * 100)}% of the peak rate; the main-season dates are the safer ones to quote.</p>}
            {facts.smallSample && <p><b className="text-ink">Small sample.</b> Under 300 detections, so dates can move by a week with one good day.</p>}
          </>
        )}
      >
        Its season
      </Card.Eyebrow>
      <Card.Takeaway>{facts.title}</Card.Takeaway>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2">
        <StatusChip status={p.status} />
        {tod && <span className="t-small text-ink-2">{tod}</span>}
      </div>

      {facts.lowData ? (
        <div className="mt-4 rounded-md border border-dashed border-line p-4">
          <p className="font-serif text-ink">{facts.lowData}</p>
          <p className="t-small text-ink-3 mt-1">
            Fewer than {p.params?.MIN_QDAYS_TO_CHART ?? 10} days with a confident detection, or never sustained.
            {p.isolatedRecords.length > 0 && ` Heard on ${p.isolatedRecords.map((r) => formatDate(r.date)).join(', ')}.`}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 min-[700px]:grid-cols-4 gap-3 mt-4">
            {facts.tiles.map((t) => (
              <div key={t.label} className="rounded-md bg-sunken p-3 min-w-0">
                <p className="t-caption text-ink-3">{t.label}</p>
                <p className="text-[19px] leading-tight font-semibold text-ink mt-1 break-words">{t.value}</p>
                <p className="t-caption text-ink-3 mt-1">{t.note}</p>
              </div>
            ))}
          </div>
          <div className="mt-5">
            <Chart p={p} daily={daily} hours={hours} days={days} range={p.range} />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 t-caption text-ink-3">
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="flex items-center gap-1.5"><svg width="18" height="8" aria-hidden="true"><line x1="0" x2="18" y1="4" y2="4" className="stroke-ink-3" strokeWidth="2" /></svg>Sustained</span>
              <span className="flex items-center gap-1.5"><svg width="18" height="8" aria-hidden="true"><rect x="0" y="1.5" width="18" height="5" rx="2" className="fill-accent" /></svg>Main season</span>
              <span className="flex items-center gap-1.5"><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="3.5" className="fill-surface stroke-ink-3" strokeWidth="1.3" /></svg>Isolated record</span>
              <span className="flex items-center gap-1.5"><svg width="18" height="8" aria-hidden="true"><line x1="0" x2="18" y1="4" y2="4" className="stroke-sun" strokeWidth="1.5" /></svg>Sunrise, sunset</span>
            </span>
            <HeatLegend note="Lower panel: shade = detections per day in that hour, as a share of its busiest hour-week" />
          </div>
        </>
      )}
    </Card>
  );
}
