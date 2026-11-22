/**
 * Garden facts: short, sayable things about this garden for family and neighbours, as a stack of
 * cards to sift through. The facts are built on the server (backend/services/gardenFacts.js); this
 * only lays them out.
 *
 * One fact per card, the edges of the next two showing underneath. Drag or flick the top card
 * sideways and it lifts off and fades, showing the next; the arrows go back and forward, and so do the arrow keys
 * once the stack has focus. It goes round at the end. Numbers in a headline are in the accent
 * colour; a species fact shows the bird's photo, which opens its page. The sums are in factStack.js.
 */

import { useEffect, useRef, useState } from 'react';
import { PiCaretLeftBold, PiCaretRightBold } from 'react-icons/pi';
import Card from '../Card';
import BirdImage from '../BirdImage';
import ShareButton from '../share/ShareButton';
import { factPayload } from '../../share/payloads';
import {
  VISIBLE, THRESHOLD, DRAG_START, AWAY_MS, depthOf, step, verdict, restingTransform, restingShade, dragTransform, awayTransform,
} from './factStack';

/** Split a headline so its numbers can be emphasised: "Swifts stayed 109 days" → [text, number, text] */
export function emphasiseNumbers(text) {
  return text.split(/(\d[\d,.:]*)/).filter(Boolean).map((part) => ({ part, number: /^\d/.test(part) }));
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const awayMs = () => (reducedMotion() ? 0 : AWAY_MS);
// the cards below settle at the usual slow pace; the one lifting off or coming back takes longer
const SLOW = 'var(--motion-slow) cubic-bezier(.2,.8,.2,1)';
// it rises quickly at first and slows as it goes, fading evenly the whole way
const away = () => `${awayMs()}ms cubic-bezier(.2,.7,.3,1)`;
const awayFade = () => `${awayMs()}ms linear`;

function FactCard({ fact, onSelectSpecies, all, index, range }) {
  const sp = fact.species;
  return (
    <>
      <Card.Eyebrow
        info={<p>From the garden's own recordings since they began. Birds heard only once or twice are left out, in case they were misidentified.</p>}
        action={(
          <ShareButton
            kind="fact"
            label="Share this fact as image"
            filename={`birdy-${fact.id}`}
            variantMode="stepper"
            initialVariant={index}
            build={() => all.map((f) => ({ label: f.headline, alt: `${f.headline}. ${f.detail ?? ''}`, data: factPayload(f, { range }) }))}
          />
        )}
      >
        Garden facts
      </Card.Eyebrow>
      <div className="flex gap-4 mt-3">
        {sp && (
          <button
            type="button"
            onClick={() => onSelectSpecies?.(sp)}
            className="flex-shrink-0 self-start rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            aria-label={`Open ${sp.commonName}`}
          >
            <span className="block w-14 h-14 pointer-events-none"><BirdImage scientificName={sp.scientificName} size="fill" /></span>
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="t-section text-ink">
            {emphasiseNumbers(fact.headline).map(({ part, number }, i) => (
              number ? <span key={i} className="text-accent tabular">{part}</span> : <span key={i}>{part}</span>
            ))}
          </p>
          <p className="t-small text-ink-2 mt-2">{fact.detail}</p>
          {fact.support && (
            <p className="t-caption text-ink-3 mt-3"><span className="font-semibold">That fits: </span>{fact.support}</p>
          )}
        </div>
      </div>
    </>
  );
}

export default function GardenFacts({ facts, range, onSelectSpecies }) {
  const all = [...(facts?.shown ?? []), ...(facts?.more ?? [])];
  const n = all.length;
  const [top, setTop] = useState(0);
  const [drag, setDrag] = useState(null);   // { dx, dy } while the top card is held
  const [gone, setGone] = useState(null);   // { i, dx } while a card lifts off and fades
  const [back, setBack] = useState(null);   // { i } for the frame before a card comes back
  const press = useRef(null);
  const swallowClick = useRef(false);
  const timer = useRef(0);

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (top >= n) setTop(0); }, [n, top]);
  // a card coming back starts above the stack, faded, with no transition, then settles in on the next frame
  useEffect(() => {
    if (!back) return undefined;
    let raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => setBack(null)); });
    return () => cancelAnimationFrame(raf);
  }, [back]);

  if (!n) return null;

  const next = (dx = 0) => {
    clearTimeout(timer.current);
    setGone({ i: top, dx });
    setBack(null);
    setDrag(null);
    setTop(step(top, 1, n));
    timer.current = setTimeout(() => setGone(null), awayMs());
  };
  const previous = () => {
    clearTimeout(timer.current);
    setGone(null);
    setDrag(null);
    const i = step(top, -1, n);
    setTop(i);
    setBack({ i });
  };

  // A press becomes a drag only once it has moved sideways, so taps and vertical scrolling still work
  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    press.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, vx: 0, held: false, id: e.pointerId };
  };
  const onPointerMove = (e) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!p.held) {
      if (Math.abs(dy) > DRAG_START && Math.abs(dy) > Math.abs(dx)) { press.current = null; return; }
      if (Math.abs(dx) < DRAG_START) return;
      p.held = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    const dt = Math.max(1, e.timeStamp - p.t);
    p.vx = (dx - (p.dx ?? 0)) / dt;
    p.dx = dx;
    p.t = e.timeStamp;
    setDrag({ dx, dy });
  };
  const onPointerUp = (e) => {
    const p = press.current;
    press.current = null;
    if (!p?.held) return;
    // the click that may follow the end of a drag isn't a tap; browsers don't always send one,
    // so the flag lasts only until the current events have run
    swallowClick.current = true;
    setTimeout(() => { swallowClick.current = false; }, 0);
    const dir = e.type === 'pointerup' ? verdict(p.dx ?? 0, p.vx) : 0;
    if (dir) next(p.dx); else setDrag(null);
  };
  const onClickCapture = (e) => {
    if (swallowClick.current) { e.preventDefault(); e.stopPropagation(); }
  };
  const onKeyDown = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); previous(); }
  };

  const reveal = drag ? Math.min(1, Math.abs(drag.dx) / THRESHOLD) : 0;

  return (
    <section aria-label="Garden facts">
      <div
        className="grid pb-5 rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        tabIndex={0}
        aria-roledescription="card stack"
        aria-label={`Garden facts, ${top + 1} of ${n}. Left and right arrow keys move through them.`}
        onKeyDown={onKeyDown}
      >
        {all.map((fact, i) => {
          const depth = depthOf(i, top, n);
          const isTop = depth === 0 && gone?.i !== i;
          let transform = restingTransform(depth);
          const pace = depth === 0 ? away() : SLOW;
          let transition = depth < VISIBLE ? `transform ${pace}, opacity ${pace}, filter ${SLOW}` : 'none';
          let opacity = depth < VISIBLE ? 1 : 0;
          let shade = restingShade(depth);
          let z = n - depth;
          if (gone?.i === i) { transform = awayTransform(gone.dx); opacity = 0; shade = 1; z = n + 1; transition = `transform ${away()}, opacity ${awayFade()}`; }
          else if (back?.i === i) { transform = awayTransform(); opacity = 0; shade = 1; z = n + 1; transition = 'none'; }
          else if (isTop && drag) { transform = dragTransform(drag.dx, drag.dy); transition = 'none'; }
          // only the top card's words show; the next one's fade in as the top card is pulled away
          const content = isTop ? 1 : depth === 1 ? reveal : 0;
          return (
            <div
              key={fact.id}
              className={`trail-card p-4 pb-6 min-[700px]:p-5 min-[700px]:pb-7 select-none ${isTop ? 'cursor-grab active:cursor-grabbing' : ''} ${isTop && drag ? 'shadow-md' : ''}`}
              style={{ gridArea: '1 / 1', transform, transition, opacity, filter: shade < 1 ? `brightness(${shade})` : 'none', zIndex: z, transformOrigin: '50% 100%', touchAction: 'pan-y' }}
              aria-hidden={!isTop}
              inert={isTop ? undefined : ''}
              {...(isTop ? { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onClickCapture } : {})}
            >
              <div style={{ opacity: content, transition: drag ? 'none' : 'opacity var(--motion-base) ease-out' }}>
                <FactCard fact={fact} onSelectSpecies={onSelectSpecies} all={all} index={i} range={range} />
              </div>
            </div>
          );
        })}
      </div>
      {n > 1 && (
        <div className="flex items-center justify-center gap-4 mt-3">
          <button type="button" onClick={previous} aria-label="Previous fact"
            className="w-11 h-11 rounded-full border border-line bg-surface text-ink-2 hover:text-ink hover:border-ink-3 inline-flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            <PiCaretLeftBold className="w-4 h-4" aria-hidden="true" />
          </button>
          <p className="t-small text-ink-2 tabular min-w-[4.5rem] text-center" aria-live="polite">{top + 1} of {n}</p>
          <button type="button" onClick={() => next()} aria-label="Next fact"
            className="w-11 h-11 rounded-full border border-line bg-surface text-ink-2 hover:text-ink hover:border-ink-3 inline-flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            <PiCaretRightBold className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}
