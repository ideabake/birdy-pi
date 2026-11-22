/**
 * Sparkline for species rows: shape, not precision. A 2px ink-3 line with only the last
 * point marked in accent (DESIGN_SYSTEM.md, section 5). Draws at real pixel size.
 */

export default function Sparkline({ values, width = 72, height = 24, label }) {
  if (!values?.length) return null;
  const max = Math.max(...values, 1);
  const pad = 4;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const pts = values.map((v, i) => [pad + i * step, height - pad - (v / max) * (height - pad * 2)]);
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg width={width} height={height} role="img" aria-label={label} className="flex-shrink-0 overflow-visible">
      <polyline
        points={pts.map((p) => p.join(',')).join(' ')}
        fill="none"
        className="stroke-ink-3"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={lx} cy={ly} r="3.5" className="fill-accent stroke-surface" strokeWidth="2" />
    </svg>
  );
}
