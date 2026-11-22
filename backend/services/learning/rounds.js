/**
 * Learning, put together: a person's path through the units, starting a round and storing a
 * finished one. The pieces are curriculum.js (what to teach), media.js (recordings and photos),
 * questions.js (the round builder), srs.js (the boxes) and store.js (app.db).
 *
 * A unit is open when it is the first, or the unit before it is passed (every item at box 2 or
 * more, which one good round does). A seasonal unit stands outside that chain: it opens once the
 * first unit is passed, while its birds are about, and is 'away' otherwise. Besides unit rounds
 * there are three without hearts: a review of everything met, tricky pairs (the birds this
 * person mixes up) and this morning's garden (today's own recordings). A round is stateless: the client gets the steps with their
 * answers, and posts what happened when the round ends.
 */

import { getSpotters, listSightings } from '../sightings.js';
import { getAppDatabase } from '../appDb.js';
import { localDate, addDays } from '../../utils/localDate.js';
import { getPhenology } from '../phenology.js';
import { loadCurriculum, unitsFor, gardenStats, SKILLS } from './curriculum.js';
import { clipIndex, photoIndex, dayClips } from './media.js';
import { buildRound, skillsOf, photoUrl, rng } from './questions.js';
import { factQuestion } from './facts.js';
import { isDue, PASSED, MASTERED } from './srs.js';
import { getProgress, saveRound, totalsFor, roundsFor, confusions } from './store.js';
import { heartsLeft, streakOf, leagueOf, HEARTS } from './game.js';

export const KINDS = ['hear', 'see', 'same', 'ab', 'calltype', 'spectro', 'fact'];
export const MODES = ['review', 'tricky', 'morning'];
const MAX_ANSWERS = 40;
const MAX_QUESTS = 3;
const SEASON_DAYS = 30;
const SEASON_BIRDS = 2;
const TRICKY_DAYS = 60;
const TRICKY_PAIRS = 3;
const MORNING_MIN_BIRDS = 3;
const MORNING_SIZE = 8;
const FACT_MIN_BIRDS = 4;

export class LearningError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function personOf(id) {
  const p = getSpotters().find((s) => s.id === id);
  if (!p) throw new LearningError('Unknown person');
  return p;
}

function context(person, app) {
  const curriculum = loadCurriculum();
  const garden = gardenStats(app);
  const media = { clips: clipIndex().bySpecies, photos: photoIndex().bySpecies, child: !!person.child };
  // Birds this person has seen for real (the Spotted button): the third sticker
  const seen = new Set(listSightings(null, { limit: 100_000 }, app).filter((s) => s.spotters.includes(person.id)).map((s) => s.scientificName));
  return { curriculum, garden, media, seen, units: unitsFor({ child: !!person.child }, garden, curriculum), progress: getProgress(person.id, app) };
}

/** The units with their state for one person: locked | open | passed | mastered | away */
function path({ units, media, progress, curriculum, seen, garden }, today) {
  let previousPassed = true;
  let firstPassed = null;
  const since = addDays(today, -SEASON_DAYS);
  // A seasonal unit's birds are about when a couple of them have been heard lately
  const about = (u) => !garden.size || u.species.filter((sci) => (garden.get(sci)?.last ?? '') >= since).length >= SEASON_BIRDS;
  return units.map((u, i) => {
    const species = u.species.map((sci) => {
      const skills = skillsOf(sci, media);
      const state = Object.fromEntries(SKILLS.map((skill) => {
        if (!skills.includes(skill)) return [skill, null];
        const p = progress.get(`${sci}|${skill}`);
        return [skill, { box: p?.box ?? 0, mastered: (p?.box ?? 0) >= MASTERED }];
      }));
      const photo = (media.photos.get(sci) ?? [])[0];
      return {
        scientificName: sci, name: curriculum.species.get(sci).name, photo: photo ? photoUrl(photo.id) : null,
        met: skills.some((skill) => progress.has(`${sci}|${skill}`)), seen: seen.has(sci), ...state,
      };
    });
    const boxes = species.flatMap((s) => SKILLS.filter((k) => s[k]).map((k) => s[k].box));
    const passed = boxes.every((b) => b >= PASSED);
    const mastered = boxes.length > 0 && boxes.every((b) => b >= MASTERED);
    const reached = mastered ? 'mastered' : passed && boxes.length ? 'passed' : 'open';
    let state;
    let after = null;
    if (u.season) {
      state = !firstPassed ? 'locked' : about(u) ? reached : 'away';
      if (state === 'locked') after = units[0].title;
    } else {
      state = previousPassed ? reached : 'locked';
      if (state === 'locked') after = units.slice(0, i).filter((x) => !x.season).at(-1)?.title ?? null;
      previousPassed = previousPassed && passed;
      if (firstPassed == null) firstPassed = passed;
    }
    return {
      id: u.id, title: u.title, blurb: u.blurb, season: u.season ?? null, state, after,
      progress: boxes.length ? Math.round((boxes.reduce((s, b) => s + Math.min(b, MASTERED), 0) / (boxes.length * MASTERED)) * 100) / 100 : 0,
      toMeet: species.filter((s) => !s.met && (s.sound || s.sight)).length,
      species,
    };
  });
}

const metSpeciesOf = (ctx) => [...new Set([...ctx.progress.keys()].map((k) => k.split('|')[0]))].filter((sci) => ctx.curriculum.species.has(sci));

/** The pairs this person mixes up, both birds met: [{ a, b, misses }] with names */
function trickyPairs(person, ctx, today, app) {
  const met = new Set(metSpeciesOf(ctx));
  const name = (sci) => ({ scientificName: sci, name: ctx.curriculum.species.get(sci).name });
  return confusions(person.id, { since: addDays(today, -TRICKY_DAYS) }, app)
    .filter((p) => met.has(p.a) && met.has(p.b))
    .slice(0, TRICKY_PAIRS)
    .map((p) => ({ a: name(p.a), b: name(p.b), misses: p.misses }));
}

/**
 * This morning's garden: clean recordings from today (or, before enough birds have been heard,
 * yesterday) of birds this person has met. { date, clips: Map(sci → clips) } or null.
 */
function morningOf(ctx, today) {
  const met = metSpeciesOf(ctx).filter((sci) => (ctx.media.photos.get(sci)?.length ?? 0) >= 1);
  for (const date of [today, addDays(today, -1)]) {
    let day;
    try { day = dayClips(date); } catch { return null; }
    const clips = new Map(met.filter((sci) => day.has(sci)).map((sci) => [sci, day.get(sci)]));
    if (clips.size >= MORNING_MIN_BIRDS) return { date, clips };
  }
  return null;
}

/** What the garden's records say about the birds met, for a garden-knowledge question */
function factsFor(ctx, units, today, app) {
  let status = new Map();
  try { status = new Map(getPhenology().species.map((s) => [s.scientificName, s.status])); } catch { /* no phenology yet */ }
  const birds = units.flatMap((u) => u.species).filter((b) => b.met)
    .map((b) => ({ ...b, status: status.get(b.scientificName) ?? null, days: ctx.garden.get(b.scientificName)?.days ?? 0 }));
  const firstVoice = new Map();
  try {
    for (const r of app.prepare('SELECT first_voice_sci AS sci, COUNT(*) AS n FROM day_summary WHERE date >= ? AND first_voice_sci IS NOT NULL GROUP BY 1').all(addDays(today, -30))) {
      firstVoice.set(r.sci, r.n);
    }
  } catch { /* no derived tables yet */ }
  return { birds, firstVoice };
}

/** Everything the Learning page shows for one person */
export function overview(personId, { today = localDate() } = {}, app = getAppDatabase()) {
  const person = personOf(personId);
  const ctx = context(person, app);
  const units = path(ctx, today);
  let due = 0;
  for (const state of ctx.progress.values()) if (isDue(state, today)) due++;
  const birds = units.flatMap((u) => u.species);
  const rounds = roundsFor(person.id, app);

  // Field quests: birds met but never seen for real, the ones heard most recently first
  const quests = birds.filter((b) => b.met && !b.seen)
    .map((b) => ({ scientificName: b.scientificName, name: b.name, photo: b.photo, lastHeard: ctx.garden.get(b.scientificName)?.last ?? null }))
    .sort((a, b) => (b.lastHeard ?? '').localeCompare(a.lastHeard ?? ''))
    .slice(0, MAX_QUESTS)
    .map((q) => ({ ...q, heardToday: q.lastHeard === today }));

  return {
    person: { id: person.id, name: person.name, avatar: person.avatar, child: !!person.child },
    today,
    units,
    next: (units.find((u) => u.state === 'open' && !u.season) ?? units.find((u) => u.state === 'open'))?.id ?? null,
    due,
    met: birds.filter((b) => b.met).length,
    hearts: person.child ? null : { left: heartsLeft(rounds, today), of: HEARTS },
    streak: streakOf(rounds.map((r) => r.date), today),
    stickers: {
      heard: birds.filter((b) => b.sound?.mastered).length,
      known: birds.filter((b) => b.sight?.mastered).length,
      seen: birds.filter((b) => b.seen).length,
      of: birds.length,
    },
    quests,
    tricky: person.child ? [] : trickyPairs(person, ctx, today, app),
    morning: (() => { const m = morningOf(ctx, today); return m ? { date: m.date, isToday: m.date === today, birds: m.clips.size } : null; })(),
    totals: totalsFor(person.id, app),
  };
}

/** This week's family league (services/learning/game.js) */
export function league({ today = localDate() } = {}, app = getAppDatabase()) {
  const people = getSpotters();
  return leagueOf(people, new Map(people.map((p) => [p.id, roundsFor(p.id, app)])), today);
}

/**
 * Start a round: on one unit, or a mode without hearts: 'review' (everything met so far, the
 * default), 'tricky' (the pairs this person mixes up) or 'morning' (today's own recordings).
 */
export function startRound(personId, { unit = null, mode = null, seed = Math.floor(Math.random() * 2 ** 31), today = localDate() } = {}, app = getAppDatabase()) {
  const person = personOf(personId);
  const ctx = context(person, app);
  const metSpecies = metSpeciesOf(ctx);
  const units = path(ctx, today);
  const build = { species: ctx.curriculum.species, progress: ctx.progress, clips: ctx.media.clips, photos: ctx.media.photos, garden: ctx.garden, today, seed, child: !!person.child };

  let scope;
  if (unit) {
    const u = units.find((x) => x.id === unit);
    if (!u) throw new LearningError('No such unit', 404);
    if (u.state === 'locked') throw new LearningError('That unit is still locked', 409);
    if (u.state === 'away') throw new LearningError('Those birds are away for now', 409);
    if (!person.child && metSpecies.length >= 2 && heartsLeft(roundsFor(person.id, app), today) === 0) {
      throw new LearningError('Out of hearts: a review round earns one back', 409);
    }
    scope = u.species.map((s) => s.scientificName);
  } else if (mode === 'tricky') {
    const pairs = trickyPairs(person, ctx, today, app);
    if (!pairs.length) throw new LearningError('No tricky pairs yet', 409);
    build.forced = new Map();
    for (const { a, b } of pairs) {
      build.forced.set(a.scientificName, [...(build.forced.get(a.scientificName) ?? []), b.scientificName]);
      build.forced.set(b.scientificName, [...(build.forced.get(b.scientificName) ?? []), a.scientificName]);
    }
    scope = [...build.forced.keys()];
  } else if (mode === 'morning') {
    const morning = morningOf(ctx, today);
    if (!morning) throw new LearningError('Not enough of your birds have been recorded yet today', 409);
    scope = [...morning.clips.keys()];
    build.clips = morning.clips;
    build.skills = ['sound'];
    build.size = person.child ? undefined : Math.min(MORNING_SIZE, scope.length * 2);
  } else {
    if (metSpecies.length < 2) throw new LearningError('Nothing to review yet', 409);
    scope = metSpecies;
  }
  if (build.size === undefined) delete build.size;

  const round = buildRound({ ...build, scope, known: metSpecies.filter((sci) => !scope.includes(sci)) });
  if (!round.steps.length) throw new LearningError('No recordings or photos for these birds yet', 409);

  // One garden-knowledge question in the middle of an adult's round, when the records support one
  if (!person.child && mode !== 'tricky' && metSpecies.length >= FACT_MIN_BIRDS) {
    const fact = factQuestion({ ...factsFor(ctx, units, today, app), rand: rng(seed + 1) });
    const questions = round.steps.filter((s) => s.kind !== 'meet').length;
    if (fact && questions >= 4) {
      let seenQuestions = 0;
      const at = round.steps.findIndex((s) => s.kind !== 'meet' && ++seenQuestions > questions / 2);
      round.steps.splice(at, 0, fact);
      round.steps = round.steps.map((s, n) => ({ ...s, n }));
      round.questions++;
      for (const o of fact.options) {
        const s = ctx.curriculum.species.get(o.scientificName);
        round.birds[o.scientificName] ??= { name: s.name, sound: s.sound, features: s.features, photo: o.photo };
      }
    }
  }
  return {
    person: person.id, unit, mode: unit ? null : mode ?? 'review', child: !!person.child, seed,
    hearts: person.child || !unit ? null : heartsLeft(roundsFor(person.id, app), today),
    ...round,
  };
}

/** Checks a finished round's body; returns the cleaned { met, answers } or throws LearningError. */
export function checkRound(body, curriculum = loadCurriculum()) {
  const known = (sci) => typeof sci === 'string' && curriculum.species.has(sci);
  const metList = body.met ?? [];
  const answers = body.answers ?? [];
  if (!Array.isArray(metList) || metList.length > MAX_ANSWERS || !metList.every(known)) throw new LearningError('Invalid met list');
  if (!Array.isArray(answers) || answers.length > MAX_ANSWERS) throw new LearningError('Invalid answers');
  if (!metList.length && !answers.length) throw new LearningError('Nothing to save');
  return {
    met: [...new Set(metList)],
    answers: answers.map((a) => {
      if (!a || !known(a.scientificName)) throw new LearningError('Unknown species in answers');
      if (!KINDS.includes(a.kind)) throw new LearningError('Invalid question kind');
      if (a.kind === 'fact' ? a.skill !== 'garden' : !SKILLS.includes(a.skill)) throw new LearningError('Invalid skill');
      if (typeof a.correct !== 'boolean') throw new LearningError('correct must be true or false');
      if (a.chosen != null && !known(a.chosen)) throw new LearningError('Unknown chosen species');
      if (a.clipId != null && !/^[0-9a-f]{12}$/.test(a.clipId)) throw new LearningError('Invalid clip id');
      return { sci: a.scientificName, skill: a.skill, kind: a.kind, correct: a.correct, chosen: a.chosen ?? null, clipId: a.clipId ?? null };
    }),
  };
}

/** Store a finished round and say what it changed. */
export function finishRound(personId, body, { today = localDate(), now = new Date() } = {}, app = getAppDatabase()) {
  const person = personOf(personId);
  const { met, answers } = checkRound(body);
  const before = overview(person.id, { today }, app);
  const media = { clips: clipIndex().bySpecies, photos: photoIndex().bySpecies, child: !!person.child };
  const saved = saveRound({
    person: person.id, unit: typeof body.unit === 'string' ? body.unit.slice(0, 40) : null,
    met: met.map((sci) => ({ sci, skills: skillsOf(sci, media) })), answers, today, now,
  }, app);
  const after = overview(person.id, { today }, app);

  const stateBefore = new Map(before.units.map((u) => [u.id, u.state]));
  const mastered = (o) => new Set(o.units.flatMap((u) => u.species.flatMap((s) => SKILLS.filter((k) => s[k]?.mastered).map((k) => `${s.scientificName}|${k}`))));
  const had = mastered(before);
  return {
    ok: true,
    ...saved,
    unlocked: after.units.filter((u) => u.state !== 'locked' && u.state !== 'away' && stateBefore.get(u.id) === 'locked').map((u) => ({ id: u.id, title: u.title })),
    streak: { ...after.streak, extended: !before.streak.playedToday },
    stickers: [...mastered(after)].filter((k) => !had.has(k)).map((k) => {
      const [scientificName, skill] = k.split('|');
      return { scientificName, skill };
    }),
    overview: after,
  };
}
