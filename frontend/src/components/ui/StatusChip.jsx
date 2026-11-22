/**
 * Seasonal status chip: dot + word on sunken, pill (DESIGN_SYSTEM.md, section 5).
 * Status always appears with its word, so it never depends on colour. The hollow ring marks
 * "part-year" and "occasional" (and means "isolated record" on charts).
 *
 * `status` is a key from /api/phenology: resident | summer_visitor | winter_visitor |
 * passage_migrant | irregular | occasional.
 */

import { cn } from '../../utils/cn';

export const STATUS = {
  resident: { label: 'Resident', dot: 'bg-status-resident' },
  summer_visitor: { label: 'Summer visitor', dot: 'bg-status-summer' },
  winter_visitor: { label: 'Winter visitor', dot: 'bg-status-winter' },
  passage_migrant: { label: 'Passage migrant', dot: 'bg-status-passage' },
  irregular: { label: 'Part-year', ring: 'ring-status-other' },
  occasional: { label: 'Occasional', ring: 'ring-status-other' },
};

export function StatusDot({ status, className }) {
  const s = STATUS[status] ?? STATUS.occasional;
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block w-2 h-2 rounded-full flex-shrink-0', s.dot ?? cn('ring-[1.5px] ring-inset', s.ring), className)}
    />
  );
}

export default function StatusChip({ status, className }) {
  const s = STATUS[status] ?? STATUS.occasional;
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full bg-sunken text-ink-2 t-caption font-medium px-2.5 py-0.5', className)}>
      <StatusDot status={status} />
      {s.label}
    </span>
  );
}
