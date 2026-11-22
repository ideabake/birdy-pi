/**
 * The sums behind the Garden facts card stack (GardenFacts.jsx), kept apart from React so they
 * can be tested.
 */

/** How many cards show: the top one and the edges of the two under it. */
export const VISIBLE = 3;

/** A drag further than this (px), or a flick faster than FLICK (px/ms), sends the card away. */
export const THRESHOLD = 90;
export const FLICK = 0.5;

/** Below this (px) a press is a tap, so the photo and share buttons on the card still work. */
export const DRAG_START = 8;

/** Position of card i in the stack when card `top` is on top: 0 is the top, n-1 the bottom. */
export const depthOf = (i, top, n) => (((i - top) % n) + n) % n;

/** Index of the card `step` places on from `top`, going round at either end. */
export const step = (top, by, n) => (n ? (((top + by) % n) + n) % n : 0);

/** Should a drag of dx px, moving at vx px/ms when let go, send the card away? -1 left, 1 right, 0 no. */
export function verdict(dx, vx) {
  if (Math.abs(dx) > THRESHOLD || (Math.abs(vx) > FLICK && Math.abs(dx) > DRAG_START * 2 && Math.sign(vx) === Math.sign(dx))) {
    return Math.sign(dx);
  }
  return 0;
}

/** Resting place of a card `depth` deep: each one lower and a little smaller than the one above. */
export function restingTransform(depth) {
  const d = Math.min(depth, VISIBLE - 1);
  return `translateY(${d * 10}px) scale(${1 - d * 0.04})`;
}

/** Each card further down the stack is darker, as if in the shadow of the ones above it. */
export function restingShade(depth) {
  return 1 - Math.min(depth, VISIBLE - 1) * 0.07;
}

/** How long a card takes to lift off and fade, or to come back (ms). Slower than other motion, so it can be followed. */
export const AWAY_MS = 600;

/** Where the top card is while held: it follows the finger and leans as it goes. */
export function dragTransform(dx, dy = 0) {
  return `translateX(${dx}px) translateY(${dy * 0.15}px) rotate(${Math.max(-12, Math.min(12, dx / 20))}deg)`;
}

/** Lifted up off the stack as it fades, from wherever it was let go (dx px across; 0 from the arrows). */
export const awayTransform = (dx = 0) => `translateX(${dx}px) translateY(-48px) scale(1.02)`;
