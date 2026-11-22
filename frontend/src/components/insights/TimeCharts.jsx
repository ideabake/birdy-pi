/**
 * Date charts on the shared time axis:
 * - VolumeChart: detections per day (light bars) with a centred 7-day median (line). The current,
 *   partial day is drawn hollow so it doesn't read as a collapse.
 * - ChorusChart: dawn-chorus onset in minutes before sunrise per day (dots), its 15-day median
 *   (line), and sunrise itself as the zero line.
 */

import { useMeasuredWidth } from '../../charts/useMeasuredWidth';
import { useTooltip } from '../../charts/Tooltip';
import { timeScale, niceTicks, formatCompact } from '../../charts/scales';
import { MonthLines, MonthLabels } from '../../charts/MonthAxis';
import { formatDate, formatTime } from '../../charts/format';
import { nf } from '../../overview/model';

function Frame({ start, end, height, L, children }) {
  const [ref, width] = useMeasuredWidth();
  const innerW = Math.max(0, width - L - 6);
  const scale = timeScale(start, end, innerW);
  const narrow = width > 0 && width < 560;
  return (
    <div ref={ref}>
      {width > 0 ? (
        <>
          {children({ width, innerW, scale })}
          <div style={{ paddingLeft: L }}>
            <MonthLabels start={start} end={end} scale={scale} width={innerW} narrow={narrow} />
          </div>
        </>
      ) : <div className="skeleton" style={{ height }} />}
    </div>
  );
}

export function VolumeChart({ volume, range, height = 180 }) {
  const tip = useTooltip();
  const L = 40;
  const max = Math.max(...volume.map((d) => d.n));
  const ticks = niceTicks(max, 4);
  const top = ticks[ticks.length - 1];
  const y = (v) => 6 + (1 - v / top) * (height - 10);
  return (
    <>
      <Frame start={range.start} end={range.end} height={height} L={L}>
        {({ width, scale }) => {
          const bw = Math.max(1, scale.dayWidth - 0.6);
          const line = volume.filter((d) => d.median7 != null)
            .map((d, i) => `${i ? 'L' : 'M'}${(L + scale.x(d.date) + bw / 2).toFixed(1)} ${y(d.median7).toFixed(1)}`).join('');
          return (
            <svg width={width} height={height} role="img" aria-label="Detections per day through the year, with a 7-day median">
              <g transform={`translate(${L},0)`}><MonthLines start={range.start} end={range.end} scale={scale} height={height} /></g>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={L} x2={width} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-axis' : 'stroke-grid'} />
                  <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" className="fill-ink-3 tabular">{formatCompact(t)}</text>
                </g>
              ))}
              {volume.map((d) => {
                const show = (e) => tip.show(e, <><b>{formatDate(d.date)}</b><br />{nf(d.n)} detections{d.partial ? ' so far' : ''}{d.median7 != null && <><br />7-day median {nf(d.median7)}</>}</>);
                return (
                  <rect
                    key={d.date}
                    x={L + scale.x(d.date)}
                    y={y(d.n)}
                    width={bw}
                    height={Math.max(1, y(0) - y(d.n))}
                    className={d.partial ? 'fill-transparent stroke-ink-3' : 'fill-accent/30'}
                    strokeWidth={d.partial ? 1 : 0}
                    onPointerEnter={show}
                    onPointerLeave={tip.hide}
                    onClick={show}
                  />
                );
              })}
              <path d={line} fill="none" className="stroke-accent" strokeWidth="2" strokeLinejoin="round" />
            </svg>
          );
        }}
      </Frame>
      {tip.element}
    </>
  );
}

export function ChorusChart({ days, range, height = 170 }) {
  const tip = useTooltip();
  const L = 46;
  const vals = days.filter((d) => d.rel != null).map((d) => -d.rel);  // minutes before sunrise
  // Scale to the bulk of mornings: a few winter outliers (flight calls in the dark) would squash
  // everything else. Anything beyond the axis is pinned to its edge as an open ring.
  const sorted = [...vals].sort((a, b) => a - b);
  const p98 = sorted[Math.floor(sorted.length * 0.98)] ?? 60;
  const lo = Math.min(0, sorted[Math.floor(sorted.length * 0.02)] ?? 0);
  const ticks = niceTicks(Math.max(60, p98), 4);
  const top = ticks[ticks.length - 1];
  const clamp = (v) => Math.max(lo, Math.min(top, v));
  const y = (v) => 6 + (1 - (clamp(v) - lo) / (top - lo)) * (height - 12);
  const outside = (v) => v > top || v < lo;
  return (
    <>
      <Frame start={range.start} end={range.end} height={height} L={L}>
        {({ width, scale }) => {
          const cx = (d) => L + scale.x(d) + scale.dayWidth / 2;
          const line = days.filter((d) => d.median15 != null)
            .map((d, i) => `${i ? 'L' : 'M'}${cx(d.date).toFixed(1)} ${y(-d.median15).toFixed(1)}`).join('');
          return (
            <svg width={width} height={height} role="img" aria-label="Dawn chorus start in minutes before sunrise, per day">
              <g transform={`translate(${L},0)`}><MonthLines start={range.start} end={range.end} scale={scale} height={height} /></g>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={L} x2={width} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-sun' : 'stroke-grid'} strokeWidth={t === 0 ? 1.5 : 1} />
                  <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" className={t === 0 ? 'fill-ink-2' : 'fill-ink-3 tabular'}>
                    {t === 0 ? 'sunrise' : `${t} min`}
                  </text>
                </g>
              ))}
              {days.filter((d) => d.rel != null).map((d) => {
                const show = (e) => tip.show(e, <><b>{formatDate(d.date)}</b><br />Chorus {Math.abs(d.rel)} min {d.rel <= 0 ? 'before' : 'after'} sunrise<br />Sunrise {formatTime(d.sunrise)}</>);
                return (
                  <circle key={d.date} cx={cx(d.date)} cy={y(-d.rel)} r={outside(-d.rel) ? 2.5 : 2}
                    className={outside(-d.rel) ? 'fill-none stroke-ink-3' : 'fill-ink-3'} strokeWidth="1.2" opacity={outside(-d.rel) ? 0.9 : 0.55}
                    onPointerEnter={show} onPointerLeave={tip.hide} onClick={show} />
                );
              })}
              <path d={line} fill="none" className="stroke-accent" strokeWidth="2" strokeLinejoin="round" />
            </svg>
          );
        }}
      </Frame>
      {tip.element}
    </>
  );
}
