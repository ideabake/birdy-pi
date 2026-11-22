/**
 * The shared share-card layout: eyebrow, serif takeaway, optional subtitle, the template's
 * visual, and a footer with the Birdy mark. Sizes come from the shape, so a story card gets
 * bigger type and room for the platform's own UI at top and bottom, not just empty space.
 */

import { html } from './h.js';

export const SHAPES = {
  // 4:5, for messages and feed posts
  portrait: { w: 1080, h: 1350, padX: 84, padTop: 84, padBottom: 64, eyebrow: 24, title: 70, subtitle: 31, footer: 26, mark: 40 },
  // 9:16, for stories; Instagram and WhatsApp cover roughly the top 220 and bottom 200 px
  story: { w: 1080, h: 1920, padX: 92, padTop: 210, padBottom: 190, eyebrow: 28, title: 86, subtitle: 36, footer: 30, mark: 46 },
};

// Phosphor "Bird" (fill): the app icon and header mark
const BIRD = 'M236.44,73.34,213.21,57.86A60,60,0,0,0,156,16h-.29C122.79,16.16,96,43.47,96,76.89V96.63L11.63,197.88l-.1.12A16,16,0,0,0,24,224h88A104.11,104.11,0,0,0,216,120V100.28l20.44-13.62a8,8,0,0,0,0-13.32ZM126.15,133.12l-60,72a8,8,0,1,1-12.29-10.24l60-72a8,8,0,1,1,12.29,10.24ZM164,80a12,12,0,1,1,12-12A12,12,0,0,1,164,80Z';

export function BirdMark(size, color) {
  return html`<svg width=${size} height=${size} viewBox="0 0 256 256"><path fill=${color} d=${BIRD} /></svg>`;
}

/** Text with its numbers picked out in the accent colour, as GardenFacts does on the page. */
export function emphasised(text, accent) {
  return String(text).split(/(\d(?:[\d,.:]*\d)?)/).filter(Boolean)
    .map((part) => (/^\d/.test(part) ? html`<span style=${{ color: accent }}>${part}</span>` : part));
}

export function Frame({ t, s, eyebrow, title, subtitle, footerLine, footerRight, children, titleScale = 1 }) {
  return html`
    <div style=${{ width: s.w, height: s.h, display: 'flex', overflow: 'hidden', backgroundColor: t.bg, backgroundImage: t.bgImage || undefined }}>
    <div style=${{
      // satori adds padding outside a box's width, so the padding lives on an inner box of the content size
      width: s.w - s.padX * 2, height: s.h - s.padTop - s.padBottom, marginTop: s.padTop, marginLeft: s.padX,
      display: 'flex', flexDirection: 'column', color: t.ink, fontFamily: 'Figtree',
    }}>
      ${eyebrow && html`<div style=${{ display: 'flex', fontSize: s.eyebrow, fontWeight: 600, letterSpacing: s.eyebrow * 0.14, textTransform: 'uppercase', color: t.ink3 }}>${eyebrow}</div>`}
      ${title && html`<div style=${{ display: 'block', marginTop: s.eyebrow * 1.1, fontFamily: 'Serif', fontWeight: 600, fontSize: Math.round(s.title * titleScale), lineHeight: 1.1, letterSpacing: -0.5 }}>${emphasised(title, t.accent)}</div>`}
      ${subtitle && html`<div style=${{ display: 'block', marginTop: s.subtitle * 0.8, fontSize: s.subtitle, lineHeight: 1.35, color: t.ink2 }}>${subtitle}</div>`}
      <div style=${{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, marginTop: title || subtitle ? s.title * 0.6 : 0 }}>${children}</div>
      <div style=${{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: `2px solid ${t.line}`, paddingTop: s.footer * 1.1, marginTop: s.footer * 1.2, fontSize: s.footer, color: t.ink3 }}>
        <div style=${{ display: 'flex', alignItems: 'center' }}>
          ${BirdMark(s.mark, t.ink)}
          <span style=${{ marginLeft: 14, fontWeight: 700, color: t.ink, fontSize: s.footer * 1.15 }}>Birdy</span>
          ${footerLine && html`<span style=${{ marginLeft: 16 }}>${footerLine}</span>`}
        </div>
        ${footerRight && html`<div style=${{ display: 'flex' }}>${footerRight}</div>`}
      </div>
    </div>
    </div>`;
}

/** A round bird photo with a ring, like the species hero. */
export function Photo({ src, size, t, ring = 8 }) {
  if (!src) return null;
  const inner = size - ring * 2;
  // The ring is a filled circle behind the photo (satori draws borders outside a box's size)
  return html`<div style=${{ display: 'flex', width: size, height: size, borderRadius: size, backgroundColor: t.ring, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
    <img src=${src} width=${inner} height=${inner} style=${{ width: inner, height: inner, borderRadius: inner, objectFit: 'cover' }} />
  </div>`;
}
