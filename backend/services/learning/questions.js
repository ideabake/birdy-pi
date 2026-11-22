/**
 * Builds one Learning round. Pure: the same inputs and seed always give the same round.
 *
 * A round teaches items, an item being one species in one skill ('sound' or 'sight'):
 *   - birds in the unit that the person hasn't met get a "meet" card first (up to MAX_NEW a round);
 *   - then questions, new birds first, then what is due, then the weakest of the rest.
 *
 * Question kinds:
 *   meet   the bird's photos, a recording, what to listen and look for. Not scored.
 *   hear   a recording; pick the bird (photos, with names unless it's a child's round)
 *   see    a photo; pick the name
 *   same   a photo; pick the other photo of the same bird (the child's sight question: no reading)
 *   ab     two recordings and one bird; pick the recording of that bird
 *   calltype  a recording of a named bird: is it singing or calling? (species with both kinds of
 *             clip, from box 2; not for a child)
 *   spectro   a recording; pick its spectrogram from two or three (from box 3; not for a child)
 * A "fact" step (garden knowledge) is added by rounds.js from facts.js.
 *
 * Wrong answers come from the birds the person already knows plus this unit's. Early on they are
 * the easy ones; from box 3 the species' confusion birds come first.
 *
 * Input:
 *   scope     [sci] the species this round is about (a unit's, or everything met for a review)
 *   species   Map(sci → { name, sound, features, confusedWith }) from the curriculum
 *   progress  Map("sci|skill" → { box, due })
 *   known     [sci] other species already met (extra wrong answers)
 *   clips     Map(sci → [{ id, png }]), photos Map(sci → [{ id }])
 *   garden    Map(sci → { days, peakHour })
 *   skills    limit the round to these skills (This morning's garden is sound only)
 *   forced    Map(sci → [sci]): wrong answers that must come first (a tricky-pairs round)
 */

import { isDue } from './srs.js';

export const ROUND_SIZE = 10;
export const CHILD_ROUND_SIZE = 6;
export const MAX_NEW = 3;
const CHILD_MAX_NEW = 2;
const CONFUSION_FROM_BOX = 3;
const TYPICAL_PHOTOS = 3;
const CALLTYPE_FROM_BOX = 2;
const EXTRA_CHANCE = 0.3;

/** Small seeded generator (mulberry32) */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const shuffled = (list, rand) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const clipUrl = (id) => `/api/learning/clip/${id}`;
export const spectrogramUrl = (id) => `/api/learning/spectrogram/${id}`;
export const photoUrl = (id) => `/api/learning/photo/${id}`;
const key = (sci, skill) => `${sci}|${skill}`;

/** The skills a species can be taught in, given its media. A child's sight question needs two photos. */
export function skillsOf(sci, { clips, photos, child = false }) {
  const out = [];
  if ((clips.get(sci)?.length ?? 0) >= 1) out.push('sound');
  if ((photos.get(sci)?.length ?? 0) >= (child ? 2 : 1)) out.push('sight');
  return out;
}

export function buildRound({
  scope, species, progress = new Map(), known = [], clips = new Map(), photos = new Map(), garden = new Map(),
  today, seed = 1, child = false, size = child ? CHILD_ROUND_SIZE : ROUND_SIZE, skills = null, forced = new Map(),
}) {
  const rand = rng(seed);
  const media = { clips, photos, child };
  const usedClips = new Set();
  const lastPhoto = new Map();

  const pickClip = (sci, where = () => true) => {
    const list = (clips.get(sci) ?? []).filter(where);
    if (!list.length) return null;
    const fresh = list.filter((c) => !usedClips.has(c.id));
    const from = fresh.length ? fresh : list;
    const c = from[Math.floor(rand() * from.length)];
    usedClips.add(c.id);
    return c;
  };
  // The first photos are iNaturalist's own choice for the species, so the most typical views.
  // Only those are used until a bird is well known; the rest (young birds, odd angles) come later.
  const pickPhoto = (sci, { not = null, all = false } = {}) => {
    const every = photos.get(sci) ?? [];
    const list = (all ? every : every.slice(0, TYPICAL_PHOTOS)).filter((p) => p.id !== not);
    if (!list.length) return null;
    const fresh = list.filter((p) => p.id !== lastPhoto.get(sci));
    const from = fresh.length ? fresh : list;
    const p = from[Math.floor(rand() * from.length)];
    lastPhoto.set(sci, p.id);
    return p;
  };

  // Who is new, and who gets met this round
  const teachable = scope.filter((sci) => species.has(sci) && skillsOf(sci, media).length > 0);
  const isNew = (sci) => skillsOf(sci, media).every((skill) => !progress.has(key(sci, skill)));
  const fresh = teachable.filter(isNew).slice(0, child ? CHILD_MAX_NEW : MAX_NEW);
  const freshSet = new Set(fresh);
  const inPlay = teachable.filter((sci) => !isNew(sci) || freshSet.has(sci));

  // Items, most in need first
  const items = [];
  for (const sci of inPlay) {
    for (const skill of skillsOf(sci, media)) {
      if (skills && !skills.includes(skill)) continue;
      const state = progress.get(key(sci, skill)) ?? null;
      const rank = freshSet.has(sci) ? 0 : isDue(state, today) ? 1 : 2;
      items.push({ sci, skill, box: state?.box ?? 1, rank, tie: rand() });
    }
  }
  items.sort((a, b) => a.rank - b.rank || a.box - b.box || a.tie - b.tie);

  // Wrong answers for one item: known birds, easy first or confusion birds first
  const pool = [...new Set([...inPlay, ...known])].filter((sci) => species.has(sci));
  const distractors = (item, n, need, allowed) => {
    const confused = new Set(species.get(item.sci).confusedWith);
    const usable = shuffled(pool.filter((sci) => sci !== item.sci && allowed.has(sci) && need(sci)), rand);
    const hardFirst = item.box >= CONFUSION_FROM_BOX;
    usable.sort((a, b) => (confused.has(a) === confused.has(b) ? 0 : (confused.has(a) === hardFirst ? -1 : 1)));
    const must = new Set(forced.get(item.sci) ?? []);
    if (must.size) usable.sort((a, b) => Number(must.has(b)) - Number(must.has(a)));
    return usable.slice(0, n);
  };

  const bird = (sci) => ({ scientificName: sci, name: species.get(sci).name });
  const withPhoto = (sci) => ({ ...bird(sci), photo: photoUrl(pickPhoto(sci).id) });
  const hasPhoto = (sci) => (photos.get(sci)?.length ?? 0) >= 1;
  const hasClip = (sci) => (clips.get(sci)?.length ?? 0) >= 1;
  const clipOut = (c) => ({
    id: c.id, url: clipUrl(c.id), spectrogram: c.png ? spectrogramUrl(c.id) : null, source: c.source ?? 'garden',
    ...(c.credit ? { credit: c.credit } : {}),
  });
  const typesOf = (sci) => new Set((clips.get(sci) ?? []).map((c) => c.type).filter(Boolean));
  const hasPicture = (sci) => (clips.get(sci) ?? []).some((c) => c.png);

  const asked = new Map();
  function question(item, allowed) {
    const turn = asked.get(key(item.sci, item.skill)) ?? 0;
    asked.set(key(item.sci, item.skill), turn + 1);
    const options = child ? (item.box >= 2 ? 3 : 2) : 4;

    if (item.skill === 'sound') {
      // Song or call: only where the garden has clips of both for this bird
      if (!child && item.box >= CALLTYPE_FROM_BOX && hasPhoto(item.sci) && typesOf(item.sci).size === 2 && rand() < EXTRA_CHANCE) {
        const answer = rand() < 0.5 ? 'song' : 'call';
        return {
          kind: 'calltype', skill: 'sound', ...withPhoto(item.sci), clip: clipOut(pickClip(item.sci, (c) => c.type === answer)),
          options: [{ key: 'song', label: 'Song' }, { key: 'call', label: 'Call' }], answer,
        };
      }
      // The shape of the sound: which spectrogram is this recording?
      if (!child && item.box >= CONFUSION_FROM_BOX && hasPicture(item.sci)) {
        const others = distractors(item, 2, hasPicture, allowed);
        if (others.length && rand() < EXTRA_CHANCE) {
          const right = pickClip(item.sci, (c) => c.png);
          const picture = (c) => ({ id: c.id, scientificName: c.scientificName ?? null, spectrogram: spectrogramUrl(c.id) });
          const wrong = others.map((sci) => ({ ...picture(pickClip(sci, (c) => c.png)), scientificName: sci }));
          return {
            kind: 'spectro', skill: 'sound', scientificName: item.sci, clip: { ...clipOut(right), spectrogram: null },
            options: shuffled([{ ...picture(right), scientificName: item.sci }, ...wrong], rand), answer: right.id,
          };
        }
      }
      const wantAb = forced.has(item.sci) || (child ? turn % 2 === 1 : (item.box >= CONFUSION_FROM_BOX ? rand() < 0.5 : turn % 2 === 1));
      if (wantAb && hasPhoto(item.sci)) {
        const [other] = distractors(item, 1, hasClip, allowed);
        if (other) {
          const right = pickClip(item.sci);
          const wrong = pickClip(other);
          const first = rand() < 0.5;
          return {
            kind: 'ab', skill: 'sound', ...withPhoto(item.sci), other,
            clips: (first ? [right, wrong] : [wrong, right]).map(clipOut), answer: first ? 0 : 1,
          };
        }
      }
      const wrong = distractors(item, options - 1, child ? hasPhoto : () => true, allowed);
      if (!wrong.length || (child && !hasPhoto(item.sci))) return null;
      return {
        kind: 'hear', skill: 'sound', scientificName: item.sci, clip: clipOut(pickClip(item.sci)),
        options: shuffled([item.sci, ...wrong], rand).map((sci) => (hasPhoto(sci) ? withPhoto(sci) : { ...bird(sci), photo: null })),
        answer: item.sci,
      };
    }

    if (child) {
      const wrong = distractors(item, options - 1, hasPhoto, allowed);
      if (!wrong.length) return null;
      const shown = pickPhoto(item.sci);
      const match = pickPhoto(item.sci, { not: shown.id });
      return {
        kind: 'same', skill: 'sight', scientificName: item.sci, photo: photoUrl(shown.id),
        options: shuffled([{ ...bird(item.sci), photo: photoUrl(match.id) }, ...wrong.map(withPhoto)], rand),
        answer: item.sci,
      };
    }
    const wrong = distractors(item, options - 1, () => true, allowed);
    if (!wrong.length) return null;
    const seen = pickPhoto(item.sci, { all: item.box >= CONFUSION_FROM_BOX });
    return {
      kind: 'see', skill: 'sight', scientificName: item.sci, photoId: seen.id, photo: photoUrl(seen.id),
      options: shuffled([item.sci, ...wrong], rand).map(bird), answer: item.sci,
    };
  }

  function meet(sci) {
    const s = species.get(sci);
    const clip = pickClip(sci);
    return {
      kind: 'meet', ...bird(sci),
      // The first photos are iNaturalist's own choice for the species: the most typical views
      photos: (photos.get(sci) ?? []).slice(0, 2).map((p) => photoUrl(p.id)),
      clip: clip ? clipOut(clip) : null,
      sound: s.sound, features: s.features, garden: garden.get(sci) ?? null,
    };
  }

  // Meet two birds, ask a few questions about what is known so far, meet the third, ask the rest
  const steps = [];
  const metSoFar = new Set(inPlay.filter((sci) => !freshSet.has(sci)));
  const firstMeets = fresh.slice(0, 2);
  const laterMeets = fresh.slice(2);
  for (const sci of firstMeets) { steps.push(meet(sci)); metSoFar.add(sci); }
  const earlyQuestions = laterMeets.length ? 3 : 0;

  let count = 0;
  let previous = null;
  const perItem = new Map();
  const take = (allowed) => {
    // Next item in need whose bird has been met, not the bird just asked, at most twice each
    const ready = items.filter((it) => allowed.has(it.sci) && (perItem.get(key(it.sci, it.skill)) ?? 0) < 2);
    if (!ready.length) return null;
    const least = Math.min(...ready.map((it) => perItem.get(key(it.sci, it.skill)) ?? 0));
    const round = ready.filter((it) => (perItem.get(key(it.sci, it.skill)) ?? 0) === least);
    const item = round.find((it) => it.sci !== previous) ?? round[0];
    perItem.set(key(item.sci, item.skill), (perItem.get(key(item.sci, item.skill)) ?? 0) + 1);
    return item;
  };
  const ask = (limit) => {
    let misses = 0;
    while (count < limit && misses < items.length * 2) {
      const allowed = new Set([...metSoFar, ...known]);
      const item = take(metSoFar);
      if (!item) break;
      const q = question(item, allowed);
      if (!q) { misses++; continue; }
      steps.push(q);
      previous = item.sci;
      count++;
    }
  };
  ask(Math.min(earlyQuestions, size));
  for (const sci of laterMeets) { steps.push(meet(sci)); metSoFar.add(sci); }
  ask(size);

  // What the feedback screen says about each bird in the round
  const birds = {};
  const mention = (sci) => {
    if (!sci || birds[sci] || !species.has(sci)) return;
    const s = species.get(sci);
    const p = (photos.get(sci) ?? [])[0];
    birds[sci] = { name: s.name, sound: s.sound, features: s.features, photo: p ? photoUrl(p.id) : null };
  };
  for (const s of steps) {
    mention(s.scientificName);
    mention(s.other);
    for (const o of s.options ?? []) mention(o.scientificName);
  }

  return { steps: steps.map((s, i) => ({ n: i, ...s })), questions: count, met: fresh, birds };
}
