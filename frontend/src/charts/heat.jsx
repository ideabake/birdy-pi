/**
 * Heat-cell colour: the sequential (magnitude) ramp, seq-0 to seq-7.
 *
 * Square-root steps (DESIGN_SYSTEM.md, section 2): step = ceil(sqrt(v / max) * 7). Linear steps
 * hide everything below a quarter of the peak. Step 0 means exactly zero, so "nothing" never
 * looks like "a little".
 */

import { cn } from '../utils/cn';

// Literal class names so Tailwind keeps them
export const HEAT_CLASSES = ['bg-seq-0', 'bg-seq-1', 'bg-seq-2', 'bg-seq-3', 'bg-seq-4', 'bg-seq-5', 'bg-seq-6', 'bg-seq-7'];
export const HEAT_STEPS = HEAT_CLASSES.length - 1;
// The same ramp for SVG fills (literal, so Tailwind keeps them)
export const HEAT_FILLS = ['fill-seq-0', 'fill-seq-1', 'fill-seq-2', 'fill-seq-3', 'fill-seq-4', 'fill-seq-5', 'fill-seq-6', 'fill-seq-7'];

export function heatStep(value, max) {
  if (!(value > 0) || !(max > 0)) return 0;
  return Math.min(HEAT_STEPS, Math.max(1, Math.ceil(Math.sqrt(value / max) * HEAT_STEPS)));
}

export function heatClass(value, max) {
  return HEAT_CLASSES[heatStep(value, max)];
}

/** Ramp legend. `note` states the normalisation, e.g. "share of the busiest hour". */
export function HeatLegend({ note, className }) {
  return (
    <div className={cn('flex flex-wrap items-center justify-end gap-2 t-caption text-ink-3', className)}>
      <span>None</span>
      <div className="flex gap-px" aria-hidden="true">
        {HEAT_CLASSES.map((c, i) => (
          <span key={c} className={cn('w-3 h-3 rounded-[2px]', c, i === 0 && 'ring-1 ring-inset ring-line')} />
        ))}
      </div>
      <span>Most</span>
      {note && <span className="basis-full text-right">{note}</span>}
    </div>
  );
}
