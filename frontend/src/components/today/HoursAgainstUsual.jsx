/**
 * Today against usual hours: detections in each hour (bars), against the middle half of the
 * same hour on the previous 14 days (band) and its median (tick). Later hours of today are
 * left empty, not drawn as zero.
 */

import { useMeasuredWidth } from '../../charts/useMeasuredWidth';
import { useTooltip } from '../../charts/Tooltip';
import { niceTicks, formatCompact } from '../../charts/scales';
import { formatTime } from '../../charts/format';
import { nf } from '../../overview/model';

const FIRST = 3;
const LAST = 22;

export default function HoursAgainstUsual({ hours, height = 160, compact = false, label }) {
  const [ref, width] = useMeasuredWidth();
  const tip = useTooltip();
  const shown = hours.filter((h) => h.hour >= FIRST && h.hour <= LAST);
  const max = Math.max(1, ...shown.map((h) => Math.max(h.today ?? 0, h.q3 ?? h.median ?? 0)));
  const ticks = compact ? [0, max] : niceTicks(max, 3);
  const top = compact ? max : ticks[ticks.length - 1];
  const L = compact ? 0 : 34;
  const B = compact ? 4 : 18;
  const innerW = Math.max(0, width - L);
  const slot = innerW / shown.length;
  const barW = Math.max(2, Math.min(18, slot - (compact ? 1.5 : 3)));
  const y = (v) => 4 + (1 - v / top) * (height - B - 4);
  const x = (i) => L + i * slot + (slot - barW) / 2;

  return (
    <div ref={ref} className="w-full">
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label}>
          {!compact && ticks.map((t) => (
            <g key={t}>
              <line x1={L} x2={width} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-axis' : 'stroke-grid'} />
              <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" className="fill-ink-3 tabular">{formatCompact(t)}</text>
            </g>
          ))}
          {compact && <line x1={0} x2={width} y1={y(0)} y2={y(0)} className="stroke-axis" />}
          {shown.map((h, i) => {
            const show = (e) => tip.show(e, (
              <>
                <b>{formatTime(h.hour * 60)}–{formatTime((h.hour + 1) * 60)}</b><br />
                {h.today == null ? 'Not reached yet' : `${nf(h.today)} detections`}<br />
                Usual: {nf(h.median)}{h.q1 != null && !compact ? ` (middle half ${nf(h.q1)}–${nf(h.q3)})` : ''}
              </>
            ));
            return (
              <g key={h.hour} onPointerEnter={show} onPointerLeave={tip.hide} onClick={show}>
                <rect x={L + i * slot} y={0} width={slot} height={height - B} fill="transparent" />
                {h.q1 != null && h.q3 > h.q1 && (
                  <rect x={x(i) - 1} y={y(h.q3)} width={barW + 2} height={Math.max(1, y(h.q1) - y(h.q3))} rx="2" className="fill-sunken" />
                )}
                {h.today != null && h.today > 0 && (
                  <rect x={x(i) + barW * 0.2} y={y(h.today)} width={barW * 0.6} height={Math.max(1, y(0) - y(h.today))} rx="1.5" className="fill-accent" />
                )}
                {h.median != null && h.median > 0 && (
                  <line x1={x(i) - 1} x2={x(i) + barW + 1} y1={y(h.median)} y2={y(h.median)} className="stroke-ink-2" strokeWidth="1.5" />
                )}
              </g>
            );
          })}
          {!compact && shown.filter((h) => h.hour % 3 === 0).map((h) => (
            <text key={h.hour} x={L + (h.hour - FIRST) * slot + slot / 2} y={height - 4} textAnchor="middle" fontSize="11" className="fill-ink-3 tabular">
              {formatTime(h.hour * 60)}
            </text>
          ))}
        </svg>
      )}
      {width === 0 && <div className="skeleton" style={{ height }} />}
      {tip.element}
    </div>
  );
}

export function HoursLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 t-caption text-ink-3">
      <span className="flex items-center gap-1.5"><svg width="8" height="12" aria-hidden="true"><rect x="1" y="1" width="6" height="11" rx="1.5" className="fill-accent" /></svg>Today</span>
      <span className="flex items-center gap-1.5"><svg width="14" height="8" aria-hidden="true"><line x1="0" x2="14" y1="4" y2="4" className="stroke-ink-2" strokeWidth="1.5" /></svg>Usual (median of the previous 14 days)</span>
      <span className="flex items-center gap-1.5"><svg width="12" height="12" aria-hidden="true"><rect x="0" y="0" width="12" height="12" rx="2" className="fill-sunken stroke-line" /></svg>Middle half of those days</span>
    </div>
  );
}
