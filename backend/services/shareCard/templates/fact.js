/**
 * One sayable thing, Wrapped-style: a huge number (when there is one), the sentence, its
 * detail and, for a single-species fact, the bird in a ringed circle. Used for Garden facts and
 * stat tiles.
 */

import { html } from '../h.js';
import { Frame, Photo, emphasised } from '../frame.js';

function bigSize(text, s) {
  const n = String(text).length;
  const base = s.h > 1500 ? 1.25 : 1;
  if (n <= 3) return 300 * base;
  if (n <= 5) return 240 * base;
  if (n <= 8) return 180 * base;
  return 132 * base;
}

export function factCard(d, { t, s, footerLine }) {
  const story = s.h > 1500;
  // Without a big number the bird is the picture, so it gets more room
  const size = d.big ? (story ? 380 : 280) : (story ? 560 : 420);
  const photo = Photo({ src: d.photo, size, t, ring: story ? 12 : 10 });
  return Frame({
    t, s, eyebrow: d.eyebrow, footerLine, footerRight: d.footerRight,
    children: html`
      <div style=${{ display: 'flex', flexDirection: 'column', flexGrow: 1, justifyContent: 'flex-end' }}>
        ${photo && html`<div style=${{ display: 'flex', flexGrow: 1, alignItems: 'center', justifyContent: d.big ? 'flex-start' : 'center' }}>${photo}</div>`}
        ${d.big && html`<div style=${{ display: 'flex', alignItems: 'flex-end', fontFamily: 'Serif', fontWeight: 600, color: t.accent, fontSize: bigSize(d.big, s), lineHeight: 0.95, letterSpacing: -4 }}>
          ${d.big}${d.unit && html`<span style=${{ fontSize: s.title * 0.9, color: t.ink2, marginLeft: 20, marginBottom: 20, letterSpacing: 0 }}>${d.unit}</span>`}
        </div>`}
        <div style=${{ display: 'block', marginTop: d.big ? 28 : 0, fontFamily: 'Serif', fontWeight: 600, fontSize: story ? 72 : 60, lineHeight: 1.12, letterSpacing: -0.5 }}>${d.big ? d.headline : emphasised(d.headline, t.accent)}</div>
        ${d.detail && html`<div style=${{ display: 'block', marginTop: 24, fontSize: story ? 38 : 32, lineHeight: 1.38, color: t.ink2 }}>${d.detail}</div>`}
        ${d.support && html`<div style=${{ display: 'block', marginTop: 22, fontFamily: 'Serif', fontStyle: 'italic', fontWeight: 600, fontSize: story ? 32 : 27, lineHeight: 1.4, color: t.ink3 }}>${d.support}</div>`}
      </div>`,
  });
}
