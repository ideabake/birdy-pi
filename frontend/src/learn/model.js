/**
 * Learning (/learn): API calls, who is learning on this device, the round's bookkeeping and every
 * sentence the pages show. Data: /api/learning/* (backend/services/learning). Pure functions
 * apart from the fetches and localStorage; tested in model.test.js.
 */

import { formatTime, formatDate } from '../charts/format';
import { listJoin, nf } from '../overview/model';

const plural = (n, one, many = `${one}s`) => `${nf(n)} ${n === 1 ? one : many}`;

// ---------- API ----------

async function send(path, body) {
  const r = await fetch(`/api/learning${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}),
  });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(json.error || `Request failed (${r.status})`);
  return json;
}

export const overviewUrl = (person) => (person ? `/api/learning/overview?person=${encodeURIComponent(person)}` : null);
/** Start a round from its URL segment: a unit id, or one of MODES */
export const startRound = (person, segment) => send('/round', MODES.includes(segment) ? { person, mode: segment } : { person, unit: segment });
export const finishRound = (person, unit, met, answers) => send('/round/finish', { person, unit: unit ?? undefined, met, answers });
export const flagClip = (clipId, person) => send(`/clip/${clipId}/flag`, { person });
export const flagPhoto = (photoId, person) => send(`/photo/${photoId}/flag`, { person });

// ---------- Who is learning (remembered on this device) ----------

const LEARNER_KEY = 'birdy:learner';
export function loadLearner() {
  try { return window.localStorage.getItem(LEARNER_KEY); } catch { return null; }
}
export function saveLearner(id) {
  try { window.localStorage.setItem(LEARNER_KEY, id); } catch { /* private mode: asked again next time */ }
}

// ---------- The round ----------

/** The path segment for a round: a unit id, or one of the rounds without hearts */
export const REVIEW = 'review';
export const TRICKY = 'tricky';
export const MORNING = 'morning';
export const MODES = [REVIEW, TRICKY, MORNING];

/**
 * What one answer was: { correct, chosen } where `chosen` is the bird picked instead (null for
 * a right answer). `choice` is a scientific name, or 0/1 for an A/B question.
 */
export function judge(step, choice) {
  if (step.kind === 'calltype') return { correct: choice === step.answer, chosen: null };
  if (step.kind === 'spectro') {
    const picked = step.options.find((o) => o.id === choice);
    return { correct: choice === step.answer, chosen: choice === step.answer ? null : picked?.scientificName ?? null };
  }
  if (step.kind === 'ab') return { correct: choice === step.answer, chosen: choice === step.answer ? null : step.other };
  return { correct: choice === step.answer, chosen: choice === step.answer ? null : choice };
}

/** The row the server stores for one answered step */
export function answerRow(step, result) {
  return {
    scientificName: step.scientificName, skill: step.skill, kind: step.kind,
    correct: result.correct, chosen: result.chosen ?? undefined, clipId: step.clip?.id ?? undefined,
  };
}

/** Steps still to do after a wrong answer: the same question comes back once, at the end. */
export function requeue(queue, step) {
  return step.retry ? queue : [...queue, { ...step, retry: true }];
}

// ---------- Sentences ----------

/** The Learning page's headline for one person */
export function overviewTitle(o) {
  if (!o) return 'Loading…';
  const total = o.units.reduce((s, u) => s + u.species.length, 0);
  if (o.met === 0) return `${o.person.name} has ${total} garden birds to meet`;
  if (o.met >= total) return `${o.person.name} has met all ${total} birds`;
  return `${o.person.name} has met ${o.met} of ${total} birds`;
}

/** What the main button offers: { unit, label, line } */
export function nextStep(o) {
  if (!o) return null;
  const unit = o.units.find((u) => u.id === o.next);
  if (unit && o.hearts?.left === 0 && o.met >= 2) {
    return { unit: null, label: 'Review', line: 'Out of hearts: a review round earns one back' };
  }
  if (unit) {
    const line = unit.toMeet > 0
      ? `${unit.title}: ${plural(unit.toMeet, 'new bird')}`
      : `${unit.title}: one more round to pass it`;
    return { unit: unit.id, label: o.met === 0 ? 'Start' : 'Continue', line };
  }
  if (o.met >= 2) return { unit: null, label: 'Practise', line: o.due > 0 ? `${plural(o.due, 'question')} due` : 'Every unit is passed' };
  return null;
}

/** "3 questions due today", or null */
export function dueLine(o) {
  return o && o.due > 0 && o.met >= 2 ? `${plural(o.due, 'question')} due for review` : null;
}

const STATE_LABELS = { locked: 'Locked', open: 'Learning', passed: 'Passed', mastered: 'Mastered', away: 'Away' };
export function unitChip(u) {
  if (u.state === 'open' && u.toMeet === u.species.length) return 'New';
  return STATE_LABELS[u.state] ?? u.state;
}

/** "Locked until Black birds is passed" and friends */
export function unitLine(u) {
  if (u.state === 'locked') return u.after ? `Opens when ${u.after} is passed` : 'Locked';
  if (u.state === 'away') return u.season === 'summer' ? 'Back when the summer birds return' : 'Back when the winter birds return';
  if (u.toMeet > 0) return `${plural(u.toMeet, 'bird')} still to meet`;
  if (u.state === 'mastered') return 'Every bird known by ear and by eye';
  return `${Math.round(u.progress * 100)}% of the way to mastered`;
}

/** "Heard on 262 days, mostly around 06:00" from the garden's own records, or null */
export function gardenLine(garden) {
  if (!garden?.days) return null;
  const days = `Heard here on ${plural(garden.days, 'day')}`;
  return garden.peakHour == null ? days : `${days}, mostly around ${formatTime(`${String(garden.peakHour).padStart(2, '0')}:00`)}`;
}

/** The question above a step */
export function prompt(step, child) {
  switch (step.kind) {
    case 'hear': return child ? 'Who is singing?' : 'Which bird is this?';
    case 'see': return 'Which bird is this?';
    case 'same': return 'Find the same bird';
    case 'ab': return child ? `Which one is the ${step.name}?` : `Which recording is the ${step.name}?`;
    case 'calltype': return `Is this ${step.name} singing or calling?`;
    case 'spectro': return 'Which picture is this sound?';
    case 'fact': return step.question;
    default: return '';
  }
}

/**
 * The feedback after an answer: { title, tip, also }. The tip is the right bird's sound line
 * for a sound question and what to look for for a sight question; `also` says the same about
 * the bird picked by mistake.
 */
export function feedback(step, result, birds) {
  if (step.kind === 'calltype') {
    const what = step.answer === 'song' ? 'its song' : 'a call';
    return { title: result.correct ? `Yes, that is ${what}` : `That was ${what}`, tip: CALLTYPE_TIPS[step.answer], also: null };
  }
  if (step.kind === 'spectro') {
    return {
      title: result.correct ? `Yes, the ${birds[step.scientificName].name}` : `It was the ${birds[step.scientificName].name}'s`,
      tip: 'Time runs left to right and pitch from bottom to top: a high, thin note sits near the top, a trill is a row of stripes.', also: null,
    };
  }
  if (step.kind === 'fact') {
    return { title: result.correct ? `Yes, the ${birds[step.answer].name}` : `It was the ${birds[step.answer].name}`, tip: step.explain, also: null };
  }
  const right = birds[step.scientificName];
  const about = (b) => (step.skill === 'sound' ? b?.sound : b?.features?.join('. '));
  const title = result.correct ? `Yes, ${right.name}` : `It was the ${right.name}`;
  const wrong = result.correct ? null : birds[result.chosen];
  return {
    title,
    tip: about(right) ?? null,
    also: wrong && about(wrong) ? { name: wrong.name, tip: about(wrong) } : null,
  };
}

const CALLTYPE_TIPS = {
  song: 'A song is longer and more musical. It holds a territory and attracts a mate.',
  call: 'Calls are short notes: to keep in touch, to beg, or to raise the alarm.',
};

/** Credit for a reference recording, shown wherever one can be played; null for a garden clip */
export function creditLine(clip) {
  const c = clip?.credit;
  return c ? `Reference recording: ${c.recordist}, xeno-canto ${c.xc}` : null;
}
/** The credit lines for every reference recording in a step */
export function stepCredits(step) {
  return [step.clip, ...(step.clips ?? [])].map(creditLine).filter(Boolean);
}

/** The round-complete headline */
export function resultTitle(r, { outOfHearts = false } = {}) {
  if (outOfHearts) return 'Out of hearts';
  if (!r.questions) return 'Birds met';
  if (r.perfect) return `Perfect: ${r.questions} out of ${r.questions}`;
  return `${r.correct} out of ${r.questions}`;
}

/** Lines under the result: what opened and which stickers were earned */
export function resultLines(r, birds = {}) {
  const lines = [];
  if (r.streak?.extended && r.streak.days > 0) lines.push(r.streak.days === 1 ? 'A streak begins: day 1' : `${r.streak.days} days in a row`);
  for (const u of r.unlocked ?? []) lines.push(`${u.title} is now open`);
  const bySkill = { sound: [], sight: [] };
  for (const s of r.stickers ?? []) bySkill[s.skill]?.push(birds[s.scientificName]?.name ?? s.scientificName);
  if (bySkill.sound.length) lines.push(`Heard sticker: ${listJoin(bySkill.sound)}`);
  if (bySkill.sight.length) lines.push(`Known sticker: ${listJoin(bySkill.sight)}`);
  return lines;
}

// ---------- The game: streak, hearts, league, stickers, quests ----------

/** "4 days in a row", or what it takes to keep the streak */
export function streakLine(streak) {
  if (!streak?.days) return 'No streak yet';
  const run = plural(streak.days, 'day');
  if (streak.playedToday) return streak.days === 1 ? 'Day 1 of a streak' : `${run} in a row`;
  if (streak.frozen) return `${run}, kept by a freeze: play today`;
  return `${run} in a row: play today to keep it`;
}

/** "1 freeze saved", or null */
export function freezeLine(streak) {
  return streak?.freezes ? `${plural(streak.freezes, 'freeze')} saved` : null;
}

/** The league card's headline */
export function leagueTitle(l) {
  const rows = l?.people ?? [];
  const top = rows.filter((r) => r.rank === 1 && r.xp > 0);
  if (!top.length) return 'Nobody has played yet this week';
  if (top.length > 1) return `${listJoin(top.map((r) => r.name))} are level on ${nf(top[0].xp)} XP`;
  return `${top[0].name} leads the week with ${nf(top[0].xp)} XP`;
}

/** "120 XP · 3 rounds · 4-day streak" */
export function leagueLine(r) {
  const parts = [`${nf(r.xp)} XP`, plural(r.rounds, 'round')];
  if (r.streak > 0) parts.push(`${r.streak}-day streak`);
  return parts.join(' · ');
}

/** "24 of 90 stickers" */
export function stickerTitle(o) {
  const s = o.stickers;
  const have = s.heard + s.known + s.seen;
  if (!have) return `${s.of * 3} stickers to collect`;
  return `${have} of ${s.of * 3} stickers collected`;
}

export const STICKERS = [
  { key: 'heard', label: 'Heard', earned: (b) => !!b.sound?.mastered, how: 'known by ear' },
  { key: 'known', label: 'Known', earned: (b) => !!b.sight?.mastered, how: 'known by eye' },
  { key: 'seen', label: 'Seen', earned: (b) => !!b.seen, how: 'seen for real' },
];

/** "Robin: known by ear and seen for real", for a sticker-book entry's label */
export function stickerLabel(bird) {
  const got = STICKERS.filter((s) => s.earned(bird)).map((s) => s.how);
  return got.length ? `${bird.name}: ${listJoin(got)}` : `${bird.name}: no stickers yet`;
}

/** The quests card's headline, and the line under each quest */
export function questsTitle(quests) {
  if (!quests?.length) return null;
  const today = quests.filter((q) => q.heardToday);
  if (today.length) return `${listJoin(today.map((q) => q.name))} ${today.length === 1 ? 'is' : 'are'} about today: go and look`;
  return `${plural(quests.length, 'bird')} to spot with your own eyes`;
}
export function questLine(q) {
  if (q.heardToday) return 'Heard here today';
  return q.lastHeard ? `Last heard here on ${formatDate(q.lastHeard)}` : 'Not heard here lately';
}

/** The Practise card on Today: the one thing most worth saying */
export function practiseTitle(o) {
  if (!o) return "Learn the garden's birds by ear and by eye";
  if (o.streak?.atRisk && o.streak.days > 0) return `One round today keeps the ${o.streak.days}-day streak`;
  if (o.due > 0 && o.met >= 2) return `${plural(o.due, 'question')} due for review`;
  return nextStep(o)?.line ?? `${o.person.name} has met every bird`;
}

// ---------- Rounds without hearts: this morning's garden, tricky pairs ----------

/** "4 birds you know were recorded this morning" */
export function morningTitle(m) {
  if (!m) return null;
  return `${plural(m.birds, 'bird')} you know ${m.birds === 1 ? 'was' : 'were'} recorded ${m.isToday ? 'here today' : 'here yesterday'}`;
}

/** "You mix up the Rook and the Carrion Crow" */
export function trickyTitle(pairs) {
  if (!pairs?.length) return null;
  const [p] = pairs;
  const first = `You mix up the ${p.a.name} and the ${p.b.name}`;
  return pairs.length === 1 ? first : `${first}, and ${plural(pairs.length - 1, 'other pair')}`;
}
