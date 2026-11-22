/**
 * The ⓘ at the top right of a card: how to read it, what it compares, caveats. Hidden until you
 * tap it, so cards lead with the finding, not the method. The note floats over the page (a
 * portal) and closes on a tap outside or Escape. Use through `Card.Eyebrow info={...}`.
 */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../utils/cn';

const WIDTH = 320;
const GAP = 8;

function InfoIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" strokeWidth={1.8} />
      <path strokeLinecap="round" strokeWidth={2} d="M12 11v5" />
      <circle cx="12" cy="7.75" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Right-aligned under the button (above it if there's no room), kept inside the window. */
function place(button, note) {
  const r = button.getBoundingClientRect();
  const w = Math.min(WIDTH, window.innerWidth - 2 * GAP);
  const h = note?.offsetHeight ?? 160;
  const left = Math.min(Math.max(GAP, r.right - w), window.innerWidth - w - GAP);
  const below = r.bottom + GAP;
  const top = below + h > window.innerHeight - GAP && r.top - GAP - h > GAP ? r.top - GAP - h : below;
  return { top, left, width: w };
}

export default function InfoTip({ children, label = 'About this', className }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const buttonRef = useRef(null);
  const noteRef = useRef(null);
  const id = useId();

  const reposition = useCallback(() => {
    if (buttonRef.current) setPos(place(buttonRef.current, noteRef.current));
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    reposition();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, reposition]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (noteRef.current?.contains(e.target) || buttonRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        title={label}
        className={cn(
          'inline-flex items-center justify-center w-7 h-7 -my-1 rounded-full transition-colors',
          open ? 'text-ink bg-sunken' : 'text-ink-3 hover:text-ink hover:bg-sunken',
          className,
        )}
      >
        <InfoIcon className="w-[18px] h-[18px]" />
      </button>
      {open && createPortal(
        <div
          ref={noteRef}
          id={id}
          role="note"
          style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: pos?.width ?? WIDTH }}
          className="z-50 rounded-xl bg-surface text-ink-2 border border-line shadow-lg p-4 t-small space-y-2 normal-case tracking-normal"
        >
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}
