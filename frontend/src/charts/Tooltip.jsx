/**
 * The one chart tooltip (DESIGN_SYSTEM.md, section 6): ink background, page text, 12px,
 * radius 8, at most 230px wide, kept inside the viewport. Works on hover and tap; a tap
 * elsewhere or a scroll dismisses it. Nothing essential should live only in a tooltip.
 *
 * const tip = useTooltip();
 * <rect onPointerEnter={(e) => tip.show(e, <>…</>)} onPointerLeave={tip.hide} onClick={(e) => tip.show(e, …)} />
 * {tip.element}
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const MAX_WIDTH = 230;
const GAP = 10;

export function useTooltip() {
  const [state, setState] = useState(null); // { x, y, content }
  const boxRef = useRef(null);
  const [pos, setPos] = useState(null);

  const show = useCallback((event, content) => {
    const r = event.currentTarget?.getBoundingClientRect?.();
    const x = r ? r.left + r.width / 2 : event.clientX;
    const y = r ? r.top : event.clientY;
    setState({ x, y, content });
  }, []);
  const hide = useCallback(() => setState(null), []);

  // Place above the mark, flipping below and clamping to the viewport once its size is known
  useEffect(() => {
    if (!state || !boxRef.current) { setPos(null); return; }
    const { width, height } = boxRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    let left = Math.min(Math.max(8, state.x - width / 2), vw - width - 8);
    let top = state.y - height - GAP;
    if (top < 8) top = state.y + GAP + 16;
    setPos({ left, top });
  }, [state]);

  useEffect(() => {
    if (!state) return undefined;
    const close = () => setState(null);
    window.addEventListener('scroll', close, { passive: true, capture: true });
    const onDown = (e) => { if (!boxRef.current?.contains(e.target)) close(); };
    const t = setTimeout(() => window.addEventListener('pointerdown', onDown), 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('pointerdown', onDown);
    };
  }, [state]);

  const element = state
    ? createPortal(
      <div
        ref={boxRef}
        role="tooltip"
        className="fixed z-[60] pointer-events-none rounded-[8px] bg-ink text-page t-caption px-2.5 py-1.5 shadow-md"
        style={{ maxWidth: MAX_WIDTH, left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
      >
        {state.content}
      </div>,
      document.body
    )
    : null;

  return { show, hide, element, open: Boolean(state) };
}
