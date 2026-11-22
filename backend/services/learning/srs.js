/**
 * Spaced repetition for Learning: one Leitner box (1-5) per person, species and skill.
 *
 * - Meeting a bird puts it in box 1, due today.
 * - A right answer on a due item moves it up a box and sets the next due date: 1, 2, 4, then 8
 *   days later; at box 5 it comes back every 16 days.
 * - A right answer on an item that isn't due yet changes nothing (no cramming to the top).
 * - A wrong answer always sends it back to box 1, due today.
 *
 * Pure functions on { box, due } and ISO dates.
 */

import { addDays } from '../../utils/localDate.js';

export const MAX_BOX = 5;
/** Days until an item is due again after reaching each box */
export const GAP_DAYS = { 1: 0, 2: 1, 3: 2, 4: 4, 5: 8 };
export const TOP_BOX_GAP = 16;
/** A unit is passed when everything in it has reached this box; a skill is mastered at MASTERED. */
export const PASSED = 2;
export const MASTERED = 4;

export const isDue = (state, today) => !state || state.due <= today;

/** The state after one answer. `state` is null for an item never met. */
export function review(state, correct, today) {
  if (!correct) return { box: 1, due: today };
  const box = state?.box ?? 1;
  if (state && !isDue(state, today)) return { box, due: state.due };
  if (box >= MAX_BOX) return { box: MAX_BOX, due: addDays(today, TOP_BOX_GAP) };
  const next = box + 1;
  return { box: next, due: addDays(today, GAP_DAYS[next]) };
}

/** The state of a bird just met */
export const met = (today) => ({ box: 1, due: today });
