/**
 * Learning's game rules: hearts, the daily streak with its freezes, and the weekly family league.
 * Pure functions on a person's finished rounds ({ date, unit, questions, correct, xp }, oldest
 * first) and ISO dates (Europe/London days, utils/localDate.js).
 *
 * Hearts (not for a child): five each day. A wrong answer in a unit round costs one; a finished
 *   review round gives one back. With none left only review rounds can be started.
 * Streak: days in a row with at least one finished round. Every seventh day of a run earns a
 *   freeze (two at most), and a freeze covers one missed day by itself.
 * League: XP from Monday to Sunday. A child's rounds are shorter (6 questions against 10), so
 *   their XP is scaled up by the same ratio.
 */

import { addDays } from '../../utils/localDate.js';

export const HEARTS = 5;
export const FREEZE_EVERY = 7;
export const MAX_FREEZES = 2;
export const CHILD_XP_FACTOR = 10 / 6;

/** Hearts left today, replaying today's rounds in order */
export function heartsLeft(rounds, today) {
  let h = HEARTS;
  for (const r of rounds) {
    if (r.date !== today) continue;
    if (r.unit) h = Math.max(0, h - (r.questions - r.correct));
    else if (r.questions > 0) h = Math.min(HEARTS, h + 1);
  }
  return h;
}

const dayNumber = (date) => Math.round(Date.parse(`${date}T12:00:00Z`) / 86_400_000);

/**
 * { days, playedToday, freezes, atRisk, frozen }: the run that is still alive today. `atRisk`
 * means today hasn't been played yet; `frozen` that a freeze is covering yesterday.
 */
export function streakOf(dates, today) {
  const played = [...new Set(dates)].filter((d) => d <= today).sort();
  let run = 0;
  let freezes = 0;
  let previous = null;
  for (const d of played) {
    const gap = previous == null ? null : dayNumber(d) - dayNumber(previous);
    if (gap === 1) run++;
    else if (gap === 2 && freezes > 0) { freezes--; run++; }
    else run = 1;
    if (run % FREEZE_EVERY === 0) freezes = Math.min(MAX_FREEZES, freezes + 1);
    previous = d;
  }
  if (previous == null) return { days: 0, playedToday: false, freezes: 0, atRisk: false, frozen: false };
  const since = dayNumber(today) - dayNumber(previous);
  if (since === 0) return { days: run, playedToday: true, freezes, atRisk: false, frozen: false };
  if (since === 1) return { days: run, playedToday: false, freezes, atRisk: true, frozen: false };
  if (since === 2 && freezes > 0) return { days: run, playedToday: false, freezes: freezes - 1, atRisk: true, frozen: true };
  return { days: 0, playedToday: false, freezes, atRisk: false, frozen: false };
}

/** The Monday of the week a date is in */
export function weekStart(date) {
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, -((dow + 6) % 7));
}

/**
 * The league for the week containing `today`: every person, ranked by XP (ties share a rank),
 * and who won the week before. `people` [{ id, name, avatar, child }], `roundsBy` Map(id → rounds).
 */
export function leagueOf(people, roundsBy, today) {
  const from = weekStart(today);
  const lastFrom = addDays(from, -7);
  const score = (p, a, b) => {
    const rounds = (roundsBy.get(p.id) ?? []).filter((r) => r.date >= a && r.date < b);
    const xp = rounds.reduce((s, r) => s + r.xp, 0);
    return { rounds: rounds.length, xp: Math.round(p.child ? xp * CHILD_XP_FACTOR : xp) };
  };
  const rows = people.map((p) => ({
    id: p.id, name: p.name, avatar: p.avatar, child: !!p.child,
    ...score(p, from, addDays(from, 7)),
    streak: streakOf((roundsBy.get(p.id) ?? []).map((r) => r.date), today).days,
  }));
  rows.sort((a, b) => b.xp - a.xp || b.rounds - a.rounds);
  let rank = 0;
  rows.forEach((r, i) => {
    if (i === 0 || rows[i - 1].xp !== r.xp) rank = i + 1;
    r.rank = rank;
  });
  const last = people.map((p) => ({ id: p.id, name: p.name, ...score(p, lastFrom, from) })).sort((a, b) => b.xp - a.xp);
  const lastWinner = last[0]?.xp > 0 && last[0].xp !== last[1]?.xp ? { id: last[0].id, name: last[0].name, xp: last[0].xp } : null;
  return { from, to: addDays(from, 6), people: rows, lastWinner };
}
