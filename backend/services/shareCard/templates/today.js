/**
 * A day in the garden: the day's takeaway, species and detections against usual, the day by
 * hour against a typical day (bars against median ticks), and the five commonest birds.
 */

import { html } from '../h.js';
import { Frame, Photo } from '../frame.js';

const nf = (n) => Math.round(n).toLocaleString('en-GB');

export function todayCard(d, { t, s, footerLine }) {
  const story = s.h > 1500;
  const chartH = story ? 270 : 170;
  const peak = Math.max(1, ...d.hours.map((h) => Math.max(h.today ?? 0, h.median ?? 0)));
  const topMax = Math.max(1, ...d.top.map((b) => b.count));
  const avatar = story ? 76 : 56;

  return Frame({
    t, s, eyebrow: d.eyebrow, title: d.title, footerLine, footerRight: d.footerRight,
    titleScale: d.title.length > 80 ? 0.72 : 0.82,
    children: html`
      <div style=${{ display: 'flex', flexDirection: 'column', flexGrow: 1, justifyContent: 'space-between' }}>
        <div style=${{ display: 'flex', gap: 56 }}>
          ${d.stats.map((st, i) => html`
            <div key=${i} style=${{ display: 'flex', flexDirection: 'column' }}>
              <div style=${{ display: 'flex', fontFamily: 'Serif', fontWeight: 600, fontSize: story ? 112 : 84, lineHeight: 1, color: t.accent }}>${st.value}</div>
              <div style=${{ display: 'flex', marginTop: 8, fontSize: story ? 30 : 25, color: t.ink2 }}>${st.label}</div>
              ${st.note && html`<div style=${{ display: 'flex', marginTop: 4, fontSize: story ? 26 : 22, color: t.ink3 }}>${st.note}</div>`}
            </div>`)}
        </div>

        <div style=${{ display: 'flex', flexDirection: 'column' }}>
          <div style=${{ display: 'flex', alignItems: 'flex-end', height: chartH, gap: 5 }}>
            ${d.hours.map((h) => html`
              <div key=${h.hour} style=${{ display: 'flex', flexGrow: 1, flexBasis: 0, height: chartH, position: 'relative', alignItems: 'flex-end' }}>
                <div style=${{ display: 'flex', width: '100%', height: Math.max(h.today ? 3 : 0, (h.today ?? 0) / peak * chartH), backgroundColor: h.today == null ? 'transparent' : t.accent, borderRadius: 4 }} />
                ${h.median > 0 && html`<div style=${{ position: 'absolute', left: -2, right: -2, bottom: h.median / peak * chartH - 2, height: 4, borderRadius: 2, backgroundColor: t.ink }} />`}
              </div>`)}
          </div>
          <div style=${{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: story ? 24 : 20, color: t.ink3 }}>
            <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
          </div>
          <div style=${{ display: 'flex', alignItems: 'center', marginTop: 8, fontSize: story ? 24 : 20, color: t.ink3 }}>
            <div style=${{ width: 22, height: 14, borderRadius: 3, backgroundColor: t.accent, marginRight: 8 }} />${d.isToday ? 'Today' : 'That day'}
            <div style=${{ width: 22, height: 4, borderRadius: 2, backgroundColor: t.ink, marginLeft: 24, marginRight: 8 }} />A typical day
          </div>
        </div>

        <div style=${{ display: 'flex', flexDirection: 'column', gap: story ? 20 : 12 }}>
          ${d.top.map((b, i) => html`
            <div key=${i} style=${{ display: 'flex', alignItems: 'center' }}>
              ${b.photo ? Photo({ src: b.photo, size: avatar, t, ring: 3 }) : html`<div style=${{ width: avatar, height: avatar, borderRadius: avatar, backgroundColor: t.panel }} />`}
              <div style=${{ display: 'flex', flexDirection: 'column', flexGrow: 1, marginLeft: 20 }}>
                <div style=${{ display: 'flex', justifyContent: 'space-between', fontSize: story ? 34 : 28 }}>
                  <span style=${{ fontWeight: 600 }}>${b.name}</span>
                  <span style=${{ color: t.ink2 }}>${nf(b.count)}</span>
                </div>
                <div style=${{ display: 'flex', height: 8, marginTop: 8, borderRadius: 4, backgroundColor: t.panel }}>
                  <div style=${{ display: 'flex', width: `${Math.max(2, b.count / topMax * 100)}%`, height: 8, borderRadius: 4, backgroundColor: t.accent }} />
                </div>
              </div>
            </div>`)}
        </div>
      </div>`,
  });
}
