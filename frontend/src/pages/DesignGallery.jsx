/**
 * Design gallery: the shared components and chart primitives with real data, for checking
 * both themes at phone and desktop widths. Open /?design. Not linked from the app.
 */

import { useEffect, useState } from 'react';
import Card from '../components/Card';
import StatTile from '../components/ui/StatTile';
import StatusChip, { STATUS } from '../components/ui/StatusChip';
import SpeciesRow from '../components/ui/SpeciesRow';
import DeltaChip from '../components/ui/DeltaChip';
import ThemeToggle from '../components/ThemeToggle';
import { HeatLegend, heatClass } from '../charts/heat';
import { useTooltip } from '../charts/Tooltip';
import { useMeasuredWidth } from '../charts/useMeasuredWidth';
import { timeScale, monthTicks, niceTicks, formatCompact } from '../charts/scales';
import { formatDate } from '../charts/format';
import { useShareCard } from '../share/useShareCard';
import { buildGardenYear } from '../seasons/model';
import { factPayload, gardenYearPayload, todayPayload } from '../share/payloads';

const SWATCHES = ['page', 'surface', 'sunken', 'line', 'grid', 'axis', 'ink', 'ink-2', 'ink-3', 'accent', 'accent-soft', 'sun', 'live'];

function WeeklyChart({ series }) {
  const [ref, width] = useMeasuredWidth();
  const tip = useTooltip();
  const height = 140;
  const pad = { l: 36, r: 8, t: 8, b: 22 };
  if (!series) return <div className="skeleton h-[140px]" />;
  const { weeks, totals } = series;
  const max = Math.max(...totals);
  const ticks = niceTicks(max, 3);
  const top = ticks[ticks.length - 1] || 1;
  const innerW = Math.max(0, width - pad.l - pad.r);
  const scale = timeScale(weeks[0], weeks[weeks.length - 1], innerW);
  const barW = Math.max(1, (innerW / weeks.length) - 2);
  const y = (v) => pad.t + (1 - v / top) * (height - pad.t - pad.b);
  return (
    <div ref={ref}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label="Weekly detections, all species">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-axis' : 'stroke-grid'} />
              <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="fill-ink-3 tabular" fontSize="11">{formatCompact(t)}</text>
            </g>
          ))}
          {weeks.map((w, i) => (
            <rect
              key={w}
              x={pad.l + scale.x(w)}
              y={y(totals[i])}
              width={barW}
              height={Math.max(0, y(0) - y(totals[i]))}
              rx="2"
              className="fill-accent"
              onPointerEnter={(e) => tip.show(e, <><b>Week of {formatDate(w)}</b><br />{totals[i].toLocaleString('en-GB')} detections</>)}
              onPointerLeave={tip.hide}
            />
          ))}
          {monthTicks(weeks[0], weeks[weeks.length - 1], { narrow: width < 560 }).map((t) => (
            <text key={t.date} x={pad.l + scale.x(t.date)} y={height - 6} className="fill-ink-3" fontSize="11">{t.label}</text>
          ))}
        </svg>
      )}
      {tip.element}
    </div>
  );
}

/** One rendered share card (the server draws it; see services/shareCard). */
function SharePreview({ request, label }) {
  const card = useShareCard(request, { delayMs: 0 });
  const ratio = request?.shape === 'story' ? '9 / 16' : '4 / 5';
  return (
    <figure className="min-w-0">
      <div className="bg-sunken rounded-md overflow-hidden" style={{ aspectRatio: ratio }}>
        {card.url ? <img src={card.url} alt={label} className="w-full h-full object-contain" /> : <div className="skeleton w-full h-full" />}
      </div>
      <figcaption className="t-caption text-ink-3 mt-1">{card.error ? `Error: ${card.error}` : label}</figcaption>
    </figure>
  );
}

const SHARE_KINDS = [['fact', 'Garden fact'], ['gardenYear', 'Garden year'], ['today', 'Today']];

/** Every share template in both shapes and both looks, from live data. */
function ShareCards({ pheno, weekly }) {
  const [kind, setKind] = useState('fact');
  const [src, setSrc] = useState({});
  useEffect(() => {
    fetch('/api/insights').then((r) => r.json()).then((ins) => setSrc((s) => ({ ...s, ins }))).catch(() => {});
    fetch('/api/today').then((r) => r.json()).then((today) => setSrc((s) => ({ ...s, today }))).catch(() => {});
  }, []);
  const fact = src.ins?.facts?.shown?.find((f) => f.species && /\d/.test(f.headline));
  const data = {
    fact: fact && factPayload(fact, { range: src.ins.range }),
    gardenYear: pheno && weekly && gardenYearPayload(buildGardenYear(pheno, weekly), pheno.range, { top: 12 }),
    today: src.today && todayPayload(src.today),
  }[kind];
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="t-section text-ink">Share cards</h2>
        <div className="flex flex-wrap gap-2">
          {SHARE_KINDS.map(([k, label]) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={`trail-btn ${k === kind ? 'trail-btn-primary' : 'trail-btn-outline'}`}>{label}</button>
          ))}
        </div>
      </div>
      <p className="t-small text-ink-2">Drawn on the server from live data, as the share button sends them. Field and Paper, post (4:5) and story (9:16).</p>
      {!data ? <div className="skeleton h-96" /> : (
        <div className="grid grid-cols-2 min-[900px]:grid-cols-4 gap-3 items-start">
          {['portrait', 'story'].flatMap((shape) => ['field', 'paper'].map((look) => (
            <SharePreview key={`${kind}-${shape}-${look}`} request={{ kind, shape, look, data }} label={`${shape === 'story' ? 'Story' : 'Post'} · ${look === 'field' ? 'Field' : 'Paper'}`} />
          )))}
        </div>
      )}
    </section>
  );
}

export default function DesignGallery() {
  const [pheno, setPheno] = useState(null);
  const [weekly, setWeekly] = useState(null);
  useEffect(() => {
    fetch('/api/phenology').then((r) => r.json()).then(setPheno).catch(() => {});
    fetch('/api/series/weekly').then((r) => r.json()).then(setWeekly).catch(() => {});
  }, []);

  const total = weekly && {
    weeks: weekly.weeks,
    totals: weekly.weeks.map((_, i) => weekly.species.reduce((t, s) => t + s.totals[i], 0)),
  };
  const sample = pheno?.species.filter((s) => s.status !== 'occasional').slice(0, 6) ?? [];
  const spark = (sci) => weekly?.species.find((s) => s.scientificName === sci)?.totals.slice(-12);

  return (
    <div className="max-w-[1120px] mx-auto px-4 py-8 space-y-section">
      <header className="flex items-center justify-between gap-4">
        <div>
          <p className="t-eyebrow text-ink-3">Birdy</p>
          <h1 className="t-display text-ink">Design gallery</h1>
          <p className="t-small text-ink-2 mt-1">
            Tokens, components and chart primitives. The chart, statuses and sparklines use live data;
            the deltas are examples (real baselines arrive in phase 7).
          </p>
        </div>
        <ThemeToggle />
      </header>

      <section className="space-y-3">
        <h2 className="t-section text-ink">Colour tokens</h2>
        <div className="grid grid-cols-3 min-[700px]:grid-cols-7 gap-3">
          {SWATCHES.map((s) => (
            <div key={s} className="t-caption text-ink-2">
              <div className="h-10 rounded-md border border-line" style={{ background: `rgb(var(--${s}))` }} />
              {s}
            </div>
          ))}
        </div>
        <HeatLegend note="Sequential ramp, square-root steps" />
      </section>

      <section className="space-y-3">
        <h2 className="t-section text-ink">Stat tiles</h2>
        <div className="grid grid-cols-2 min-[700px]:grid-cols-4 gap-3">
          <StatTile label="Detections this week" value={total ? total.totals[total.totals.length - 1] : null} delta={0.12} against="its 8-week norm" />
          <StatTile label="Species this week" value={34} delta={-0.06} against="its 8-week norm" />
          <StatTile label="Dawn chorus" value="06:26" delta={0.01} against="last week" />
          <StatTile label="Species this year" value={pheno?.species.length} note="no second year yet" />
        </div>
      </section>

      <section className="grid grid-cols-1 min-[700px]:grid-cols-2 gap-3">
        <Card>
          <Card.Eyebrow>Chart primitives</Card.Eyebrow>
          <Card.Takeaway>Every week this year, all species together</Card.Takeaway>
          <Card.Note>Detections per week. Hover or tap a bar.</Card.Note>
          <div className="mt-4"><WeeklyChart series={total} /></div>
        </Card>
        <Card>
          <Card.Eyebrow>Species rows</Card.Eyebrow>
          <Card.Takeaway>Six charted species, with status and the last 12 weeks</Card.Takeaway>
          <div className="mt-3 -mx-3 divide-y divide-grid">
            {sample.length === 0 && <div className="skeleton h-14 mx-3" />}
            {sample.map((s, i) => {
              const w = spark(s.scientificName);
              return (
                <SpeciesRow
                  key={s.scientificName}
                  commonName={s.commonName}
                  scientificName={s.scientificName}
                  status={s.status}
                  delta={[0.42, -0.18, 0.01, 1.3, -0.55, 0.07][i]}
                  weekly={w}
                  thisWeek={w?.[w.length - 1]}
                />
              );
            })}
          </div>
        </Card>
      </section>

      <section className="space-y-3">
        <h2 className="t-section text-ink">Chips and deltas</h2>
        <div className="flex flex-wrap gap-2">
          {Object.keys(STATUS).map((k) => <StatusChip key={k} status={k} />)}
        </div>
        <div className="flex flex-wrap gap-4">
          <DeltaChip value={0.31} against="its 8-week norm" />
          <DeltaChip value={-0.22} against="its 8-week norm" />
          <DeltaChip value={0.01} against="last week" />
        </div>
        <div className="flex flex-wrap gap-2">
          {[1, 3, 8, 20, 45, 80, 100].map((v) => (
            <span key={v} className={`w-8 h-8 rounded-sm ${heatClass(v, 100)}`} title={`${v}%`} />
          ))}
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="trail-btn trail-btn-primary">Primary</button>
          <button type="button" className="trail-btn trail-btn-outline">Secondary</button>
        </div>
      </section>

      <ShareCards pheno={pheno} weekly={weekly} />
    </div>
  );
}
