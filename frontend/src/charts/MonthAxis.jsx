/**
 * The one time axis (DESIGN_SYSTEM.md, section 6): month ticks at the first of each month,
 * Jan…Dec (single letters under 560px), the year on January. Used by every date chart.
 *
 * <MonthLines> draws the vertical month boundaries inside a row or panel;
 * <MonthLabels> draws the labels in their own strip.
 */

import { monthTicks } from './scales';

export function MonthLines({ start, end, scale, height, y = 0 }) {
  return monthTicks(start, end).map((t) => (
    <line
      key={t.date}
      x1={scale.x(t.date)}
      x2={scale.x(t.date)}
      y1={y}
      y2={y + height}
      className={t.month === 1 ? 'stroke-axis' : 'stroke-grid'}
      strokeWidth="1"
    />
  ));
}

export function MonthLabels({ start, end, scale, width, narrow = false, height = 16 }) {
  return (
    <svg width={width} height={height} aria-hidden="true" className="block overflow-visible">
      {monthTicks(start, end, { narrow }).map((t) => (
        <text key={t.date} x={scale.x(t.date) + 3} y={height - 4} fontSize="11" className="fill-ink-3">
          {t.label}
        </text>
      ))}
    </svg>
  );
}
