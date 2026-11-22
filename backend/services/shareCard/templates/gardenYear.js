/**
 * The garden year as a poster: one row per species, one cell per week, shaded by how busy that
 * week was against the species' own busiest week (the page's square-root steps, sent as 0-7;
 * -1 is a week with isolated records only). Month initials on top, status and shade legends below.
 */

import { html } from '../h.js';
import { Frame } from '../frame.js';

const MONTHS = 'JFMAMJJASOND';
const STATUS_LABELS = [
  ['resident', 'Resident'], ['summer_visitor', 'Summer'], ['winter_visitor', 'Winter'], ['passage_migrant', 'Passage'],
];

/** For each week, the month initial if a month starts in it (or it is the first week). */
function monthMarks(weeks) {
  return weeks.map((w, i) => {
    const d = new Date(`${w}T00:00:00Z`);
    const end = new Date(d.getTime() + 6 * 86_400_000);
    if (d.getUTCDate() === 1) return MONTHS[d.getUTCMonth()];
    return end.getUTCMonth() !== d.getUTCMonth() ? MONTHS[end.getUTCMonth()] : null;
  }).map((m, i, all) => {
    // The first week gets its own month's initial unless the next month starts within two weeks
    if (i !== 0 || m) return m;
    return all[1] || all[2] ? null : MONTHS[new Date(`${weeks[0]}T00:00:00Z`).getUTCMonth()];
  });
}

export function gardenYearCard(d, { t, s, footerLine }) {
  const story = s.h > 1500;
  const labelW = story ? 250 : 220;
  const gap = d.weeks.length > 40 ? 2 : 3;
  // Labels fit the height each row actually gets: estimate the space left under the title
  const titleScale = d.title.length > 90 ? 0.78 : 0.9;
  const width = s.w - s.padX * 2;
  const lines = (text, size, charW) => (text ? Math.ceil((text.length * size * charW) / width) : 0);
  const titleSize = s.title * titleScale;
  const used = s.eyebrow * 2.2
    + lines(d.title, titleSize, 0.5) * titleSize * 1.1 + titleSize * 0.6
    + lines(d.subtitle, s.subtitle, 0.48) * s.subtitle * 1.35 + s.subtitle * 0.8
    + s.footer * 3.6 + 40 + 60;
  const pitch = Math.max(10, (s.h - s.padTop - s.padBottom - used) / d.rows.length);
  const baseSize = story ? 27 : 23;
  const labelSize = Math.max(15, Math.min(baseSize, Math.floor(pitch * 0.85)));
  const rowGap = pitch < 24 ? 3 : story ? 8 : 6;
  const marks = monthMarks(d.weeks);
  const present = new Set(d.rows.map((r) => r.status));

  const cell = (step, key) => {
    if (step === -1) {
      return html`<div key=${key} style=${{ display: 'flex', flexGrow: 1, flexBasis: 0, alignItems: 'center', justifyContent: 'center' }}>
        <div style=${{ width: 7, height: 7, borderRadius: 7, border: `1.5px solid ${t.ink3}` }} />
      </div>`;
    }
    return html`<div key=${key} style=${{ display: 'flex', flexGrow: 1, flexBasis: 0, backgroundColor: t.heat[step] ?? t.heat[0], borderRadius: 2 }} />`;
  };

  return Frame({
    t, s, eyebrow: d.eyebrow, title: d.title, subtitle: d.subtitle, footerLine, footerRight: d.footerRight,
    titleScale,
    children: html`
      <div style=${{ display: 'flex', flexDirection: 'column', flexGrow: 1 }}>
        <div style=${{ display: 'flex', paddingLeft: labelW, marginBottom: 10 }}>
          <div style=${{ display: 'flex', flexGrow: 1, gap }}>
            ${marks.map((m, i) => html`<div key=${i} style=${{ display: 'flex', flexGrow: 1, flexBasis: 0, fontSize: baseSize * 0.8, fontWeight: 600, color: t.ink3, overflow: 'visible', whiteSpace: 'nowrap' }}>${m || ''}</div>`)}
          </div>
        </div>
        <div style=${{ display: 'flex', flexDirection: 'column', flexGrow: 1, flexBasis: 0, minHeight: 0, overflow: 'hidden', gap: rowGap }}>
          ${d.rows.map((r, ri) => html`
            <div key=${ri} style=${{ display: 'flex', flexGrow: 1, flexBasis: 0, minHeight: 0, maxHeight: story ? 62 : 46, alignItems: 'stretch' }}>
              <div style=${{ display: 'flex', alignItems: 'center', width: labelW, paddingRight: 16, flexShrink: 0 }}>
                <div style=${{ width: 12, height: 12, borderRadius: 12, backgroundColor: t.status(r.status), marginRight: 12, flexShrink: 0 }} />
                <div style=${{ display: 'flex', fontSize: labelSize, lineHeight: 1, color: t.ink2, overflow: 'hidden', whiteSpace: 'nowrap' }}>${r.name}</div>
              </div>
              <div style=${{ display: 'flex', flexGrow: 1, gap }}>${r.steps.map((st, i) => cell(st, i))}</div>
            </div>`)}
        </div>
        <div style=${{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 26, fontSize: baseSize * 0.9, color: t.ink3 }}>
          <div style=${{ display: 'flex', gap: 22 }}>
            ${STATUS_LABELS.filter(([k]) => present.has(k)).map(([k, label]) => html`
              <div key=${k} style=${{ display: 'flex', alignItems: 'center' }}>
                <div style=${{ width: 12, height: 12, borderRadius: 12, backgroundColor: t.status(k), marginRight: 8 }} />${label}
              </div>`)}
          </div>
          <div style=${{ display: 'flex', alignItems: 'center' }}>
            Quiet
            <div style=${{ display: 'flex', gap: 3, margin: '0 10px' }}>
              ${t.heat.slice(1).map((c, i) => html`<div key=${i} style=${{ width: 16, height: 16, borderRadius: 3, backgroundColor: c }} />`)}
            </div>
            Busy
          </div>
        </div>
      </div>`,
  });
}
