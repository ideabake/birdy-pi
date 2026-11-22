/**
 * Learning (services/learning/*, routes/learning.js): the boxes, the round builder, the clip
 * chooser, and the routes on a throwaway express app with fixture media in a temp directory.
 */

import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import express from 'express';
import Database from 'better-sqlite3';
import { setupFixtures } from './fixtures.js';
import { localDate, addDays } from '../utils/localDate.js';

const today = localDate();
const fx = setupFixtures({ detectionDates: [addDays(today, -3)] });
process.env.LEARNING_DIR = join(fx.dir, 'learning');
process.env.LEARNING_PHOTOS_DIR = join(fx.dir, 'photos');
process.env.AUDIO_BASE = join(fx.dir, 'mirror');
process.env.CALLTYPES_DATA_DIR = join(fx.dir, 'no-call-types');

const { review, met, GAP_DAYS, TOP_BOX_GAP } = await import('../services/learning/srs.js');
const { buildRound, skillsOf } = await import('../services/learning/questions.js');
const { loadCurriculum } = await import('../services/learning/curriculum.js');
const { chooseClips, clipId, folderOf, clipIndex } = await import('../services/learning/media.js');
const { overview, startRound, league } = await import('../services/learning/rounds.js');
const { heartsLeft, streakOf, weekStart, leagueOf } = await import('../services/learning/game.js');
const { addSighting } = await import('../services/sightings.js');
const { factCandidates, factQuestion } = await import('../services/learning/facts.js');
const { confusions } = await import('../services/learning/store.js');
const { rng } = await import('../services/learning/questions.js');
const { default: router } = await import('../routes/learning.js');

const curriculum = loadCurriculum();
const UNIT = curriculum.units[0].species;
const ROBIN = 'Erithacus rubecula';

// Fixture media: two recordings and two photos for each bird of the first two units
const fileOf = (sci, i) => `${folderOf(sci)}-9${i}-2026-11-0${i + 1}-birdnet-07:00:0${i}.mp3`;
const taught = [...curriculum.units[0].species, ...curriculum.units[1].species];
const manifest = { species: {}, rejected: [] };
const credits = { species: {} };
taught.forEach((sci, n) => {
  mkdirSync(join(process.env.LEARNING_DIR, folderOf(sci)), { recursive: true });
  mkdirSync(join(process.env.LEARNING_PHOTOS_DIR, folderOf(sci)), { recursive: true });
  manifest.species[sci] = [0, 1].map((i) => {
    writeFileSync(join(process.env.LEARNING_DIR, folderOf(sci), fileOf(sci, i)), `mp3 ${sci} ${i}`);
    return { id: clipId(fileOf(sci, i)), fileName: fileOf(sci, i), date: `2026-11-0${i + 1}`, time: `07:00:0${i}`, confidence: 0.95, png: false, source: 'garden' };
  });
  credits.species[sci] = [0, 1].map((i) => {
    const id = 1000 + n * 10 + i;
    writeFileSync(join(process.env.LEARNING_PHOTOS_DIR, folderOf(sci), `${id}.jpg`), `jpg ${sci} ${i}`);
    return { id, file: `${id}.jpg`, licence: 'cc-by', attribution: '(c) someone', page: `https://www.inaturalist.org/photos/${id}` };
  });
});
writeFileSync(join(process.env.LEARNING_DIR, 'manifest.json'), JSON.stringify(manifest));
writeFileSync(join(process.env.LEARNING_PHOTOS_DIR, 'credits.json'), JSON.stringify(credits));

const media = () => ({
  clips: new Map(Object.entries(manifest.species)),
  photos: new Map(Object.entries(credits.species).map(([sci, list]) => [sci, list.map((p) => ({ ...p, id: String(p.id) }))])),
});

let server;
let base;
before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/learning', router);
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}/api/learning`;
});
after(() => {
  server?.close();
  rmSync(fx.dir, { recursive: true, force: true });
});
const post = (path, body) => fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('the boxes: right answers climb when due, wrong ones start again', () => {
  const start = met(today);
  assert.deepEqual(start, { box: 1, due: today });
  const two = review(start, true, today);
  assert.deepEqual(two, { box: 2, due: addDays(today, GAP_DAYS[2]) });
  assert.deepEqual(review(two, true, today), two, 'not due yet: no promotion');
  const three = review(two, true, two.due);
  assert.deepEqual(three, { box: 3, due: addDays(two.due, GAP_DAYS[3]) });
  assert.deepEqual(review(three, false, today), { box: 1, due: today });
  assert.deepEqual(review({ box: 5, due: today }, true, today), { box: 5, due: addDays(today, TOP_BOX_GAP) });
  assert.deepEqual(review(null, true, today), { box: 2, due: addDays(today, 1) });
});

test('the curriculum: every unit species is described, and confusion birds exist', () => {
  for (const u of [...curriculum.units, ...curriculum.childUnits]) {
    assert.ok(u.species.length >= 2, u.id);
    for (const sci of u.species) {
      const s = curriculum.species.get(sci);
      assert.ok(s?.name && s.sound && s.features.length === 2, sci);
      for (const c of s.confusedWith) assert.ok(curriculum.species.has(c), `${sci} → ${c}`);
    }
  }
  const inUnits = curriculum.units.flatMap((u) => u.species);
  assert.equal(new Set(inUnits).size, inUnits.length, 'no species in two units');
});

test('a first round meets up to three birds, then only asks about birds already met', () => {
  const round = buildRound({ scope: UNIT, species: curriculum.species, ...media(), today, seed: 7 });
  const meets = round.steps.filter((s) => s.kind === 'meet');
  assert.equal(meets.length, 3);
  assert.deepEqual(round.met, meets.map((m) => m.scientificName));
  assert.equal(round.questions, 10);
  const seen = new Set();
  for (const s of round.steps) {
    if (s.kind === 'meet') { seen.add(s.scientificName); continue; }
    assert.ok(seen.has(s.scientificName), `asked about ${s.scientificName} before meeting it`);
    for (const o of s.options ?? []) assert.ok(seen.has(o.scientificName), 'a wrong answer is a bird not met yet');
    if (s.kind === 'ab') {
      assert.ok(seen.has(s.other));
      assert.notEqual(s.clips[0].id, s.clips[1].id);
    } else {
      assert.equal(s.options.filter((o) => o.scientificName === s.answer).length, 1);
      assert.equal(new Set(s.options.map((o) => o.scientificName)).size, s.options.length);
    }
  }
  assert.deepEqual(round, buildRound({ scope: UNIT, species: curriculum.species, ...media(), today, seed: 7 }), 'same seed, same round');
  // Nothing in a media URL names the bird
  assert.doesNotMatch(JSON.stringify(round.steps.flatMap((s) => [s.clip?.url, s.photo, ...(s.clips ?? []).map((c) => c.url)])), /Erithacus|Robin|rubecula/i);
});

test('known birds: due items come first and confusion birds are the wrong answers from box 3', () => {
  const progress = new Map();
  for (const sci of UNIT) for (const skill of ['sound', 'sight']) progress.set(`${sci}|${skill}`, { box: 3, due: addDays(today, 5) });
  progress.set(`${ROBIN}|sight`, { box: 1, due: today });
  const round = buildRound({ scope: UNIT, species: curriculum.species, progress, ...media(), today, seed: 3 });
  assert.equal(round.steps.filter((s) => s.kind === 'meet').length, 0);
  assert.equal(round.steps[0].scientificName, ROBIN);
  assert.equal(round.steps[0].skill, 'sight');
  assert.ok(round.steps.every((s, i) => i === 0 || s.scientificName !== round.steps[i - 1].scientificName), 'never the same bird twice running');
});

test("a child's round: fewer questions, pictures only, two or three choices", () => {
  const scope = curriculum.childUnits[0].species;
  const round = buildRound({ scope, species: curriculum.species, ...media(), today, seed: 11, child: true });
  assert.equal(round.steps.filter((s) => s.kind === 'meet').length, 2);
  assert.equal(round.questions, 6);
  for (const s of round.steps.filter((x) => x.kind !== 'meet')) {
    assert.ok(['hear', 'same', 'ab'].includes(s.kind), s.kind);
    if (s.options) {
      assert.ok(s.options.length >= 2 && s.options.length <= 3);
      assert.ok(s.options.every((o) => o.photo), 'every choice is a picture');
    }
    if (s.kind === 'same') assert.notEqual(s.photo, s.options.find((o) => o.scientificName === s.answer).photo);
  }
  assert.deepEqual(skillsOf(ROBIN, { clips: new Map(), photos: new Map([[ROBIN, [{ id: '1' }]]]), child: true }), []);
});

test('choosing recordings: best first, two a day, never a duet or a flagged one', () => {
  const c = (n, date, confidence, extra = {}) => ({ fileName: `f${n}.mp3`, date, time: `07:00:0${n}`, confidence, ...extra });
  const candidates = [c(1, '2026-11-01', 0.99), c(2, '2026-11-01', 0.98), c(3, '2026-11-01', 0.97), c(4, '2026-11-02', 0.95, { duet: true }),
    c(5, '2026-11-02', 0.92), c(6, '2026-11-03', 0.85), c(7, '2026-11-03', 0.96)];
  const chosen = chooseClips([], candidates, { alone: (x) => !x.duet, rejected: new Set(['f7.mp3']) });
  assert.deepEqual(chosen.map((x) => x.fileName), ['f1.mp3', 'f2.mp3', 'f5.mp3']);
  // Fewer than three at 90%: 80% will do
  assert.deepEqual(chooseClips([], [c(1, '2026-11-01', 0.95), c(6, '2026-11-03', 0.85)]).map((x) => x.fileName), ['f1.mp3', 'f6.mp3']);
  // A full species takes nothing more
  const kept = Array.from({ length: 8 }, (_, i) => c(i + 10, `2026-10-${10 + i}`, 0.9));
  assert.deepEqual(chooseClips(kept, candidates), []);
});

test('hearts: unit mistakes cost one each, a review round gives one back', () => {
  const r = (unit, questions, correct, date = today) => ({ date, unit, questions, correct, xp: correct * 10 });
  assert.equal(heartsLeft([], today), 5);
  assert.equal(heartsLeft([r('everyday', 10, 7)], today), 2);
  assert.equal(heartsLeft([r('everyday', 10, 2)], today), 0);
  assert.equal(heartsLeft([r('everyday', 10, 2), r(null, 10, 4), r(null, 10, 10)], today), 2, 'review mistakes are free');
  assert.equal(heartsLeft([r(null, 10, 10), r('everyday', 10, 9)], today), 4, 'never more than five');
  assert.equal(heartsLeft([r('everyday', 10, 0, addDays(today, -1))], today), 5, 'a new day, five again');
});

test('streak: days in a row, a freeze every seventh day covers one missed day', () => {
  const day = (n) => addDays('2026-11-01', n);
  const run = (...ns) => ns.map(day);
  assert.deepEqual(streakOf([], day(0)), { days: 0, playedToday: false, freezes: 0, atRisk: false, frozen: false });
  assert.deepEqual(streakOf(run(0, 1, 2), day(2)), { days: 3, playedToday: true, freezes: 0, atRisk: false, frozen: false });
  assert.equal(streakOf(run(0, 1, 2), day(3)).atRisk, true);
  assert.equal(streakOf(run(0, 1, 2), day(3)).days, 3);
  assert.equal(streakOf(run(0, 1, 2), day(4)).days, 0, 'two days missed, no freeze');
  assert.equal(streakOf(run(0, 0, 1), day(1)).days, 2, 'two rounds in a day count once');
  const week = run(0, 1, 2, 3, 4, 5, 6);
  assert.equal(streakOf(week, day(6)).freezes, 1);
  assert.deepEqual(streakOf(week, day(8)), { days: 7, playedToday: false, freezes: 0, atRisk: true, frozen: true });
  assert.equal(streakOf([...week, day(8)], day(8)).days, 8, 'the freeze bridged day 7');
  assert.equal(streakOf([...week, day(8), day(10)], day(10)).days, 1, 'the freeze is spent');
});

test('league: XP from Monday, the child scaled up, last week\'s winner', () => {
  assert.equal(weekStart('2026-11-22'), '2026-11-16', 'Sunday belongs to the week before it ends');
  assert.equal(weekStart('2026-11-16'), '2026-11-16');
  const people = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C', child: true }];
  const r = (date, xp) => ({ date, unit: 'x', questions: 10, correct: 10, xp });
  const l = leagueOf(people, new Map([
    ['a', [r('2026-11-10', 300), r('2026-11-17', 90)]],
    ['b', [r('2026-11-12', 100), r('2026-11-16', 50), r('2026-11-22', 40)]],
    ['c', [r('2026-11-18', 60)]],
  ]), '2026-11-22');
  assert.deepEqual([l.from, l.to], ['2026-11-16', '2026-11-22']);
  assert.deepEqual(l.people.map((p) => [p.id, p.xp, p.rank]), [['c', 100, 1], ['b', 90, 2], ['a', 90, 2]]);
  assert.deepEqual(l.lastWinner, { id: 'a', name: 'A', xp: 300 });
  assert.equal(leagueOf(people, new Map(), '2026-11-22').lastWinner, null);
});

test('routes: overview, a round, finishing it, and what it unlocks', async () => {
  assert.equal((await fetch(`${base}/overview?person=nobody`)).status, 400);
  const o = await (await fetch(`${base}/overview?person=alex`)).json();
  assert.equal(o.units[0].state, 'open');
  assert.equal(o.units[1].state, 'locked');
  assert.equal(o.next, 'everyday');
  assert.equal(o.units[0].toMeet, 5);
  assert.equal(o.due, 0);

  assert.equal((await post('/round', { person: 'alex', unit: 'doves' })).status, 409, 'locked');
  assert.equal((await post('/round', { person: 'alex' })).status, 409, 'nothing to review');
  assert.equal((await post('/round', { person: 'alex', unit: 'nope' })).status, 404);

  const round = await (await post('/round', { person: 'alex', unit: 'everyday' })).json();
  assert.equal(round.met.length, 3);
  const answers = round.steps.filter((s) => s.kind !== 'meet').map((s) => ({
    scientificName: s.scientificName, skill: s.skill, kind: s.kind, correct: true, clipId: s.clip?.id ?? null,
  }));
  answers[0] = { ...answers[0], correct: false, chosen: round.met.find((sci) => sci !== answers[0].scientificName) };

  assert.equal((await post('/round/finish', { person: 'alex', answers: [{ ...answers[0], skill: 'smell' }] })).status, 400);
  assert.equal((await post('/round/finish', { person: 'alex', answers: [{ ...answers[0], scientificName: 'Dodo dodo' }] })).status, 400);
  assert.equal((await post('/round/finish', { person: 'alex', met: [], answers: [] })).status, 400);

  const done = await post('/round/finish', { person: 'alex', unit: 'everyday', met: round.met, answers });
  assert.equal(done.status, 201);
  const result = await done.json();
  assert.equal(result.questions, 10);
  assert.equal(result.correct, 9);
  assert.equal(result.xp, 90);
  assert.equal(result.perfect, false);
  assert.equal(result.overview.met, 3);
  assert.equal(result.overview.totals.xp, 90);
  assert.deepEqual(result.unlocked, []);
  assert.deepEqual(result.overview.hearts, { left: 4, of: 5 });
  assert.equal(result.streak.days, 1);
  assert.equal(result.streak.extended, true);

  // Finish the unit: meet the last two and get everything right, twice if need be
  for (let i = 0; i < 4 && overview('alex').units[1].state === 'locked'; i++) {
    const r = startRound('alex', { unit: 'everyday', seed: i + 1 });
    const res = await (await post('/round/finish', {
      person: 'alex', unit: 'everyday', met: r.met,
      answers: r.steps.filter((s) => s.kind !== 'meet').map((s) => ({ scientificName: s.scientificName, skill: s.skill, kind: s.kind, correct: true })),
    })).json();
    // The next unit opens, and so do the seasonal units, which only wait for the first unit
    if (res.unlocked.length) assert.deepEqual(res.unlocked.map((u) => u.id), ['doves', 'winter', 'summer']);
  }
  const after = overview('alex');
  assert.equal(after.units[0].state, 'passed');
  assert.equal(after.units[1].state, 'open');
  assert.equal(after.next, 'doves');
  // Another person starts from nothing
  assert.equal(overview('sam').met, 0);
  // Seen for real: the third sticker, and no longer a quest
  assert.equal(after.stickers.seen, 0);
  assert.ok(after.quests.length > 0 && after.quests.length <= 3);
  const quest = after.quests[0].scientificName;
  addSighting({ scientificName: quest, commonName: 'x', spotters: ['alex', 'sam'] });
  const seenNow = overview('alex');
  assert.equal(seenNow.stickers.seen, 1);
  assert.ok(!seenNow.quests.some((q) => q.scientificName === quest));
  assert.equal(seenNow.units.flatMap((u) => u.species).find((b) => b.scientificName === quest).seen, true);

  // Out of hearts: units are closed until a review round earns one back
  const wrongRound = (unit) => post('/round/finish', {
    person: 'alex', unit,
    answers: Array.from({ length: 5 }, () => ({ scientificName: ROBIN, skill: 'sight', kind: 'see', correct: false })),
  });
  await wrongRound('everyday');
  assert.equal(overview('alex').hearts.left, 0);
  const refused = await post('/round', { person: 'alex', unit: 'everyday' });
  assert.equal(refused.status, 409);
  assert.match((await refused.json()).error, /hearts/);
  const review = await (await post('/round', { person: 'alex' })).json();
  assert.equal(review.hearts, null, 'a review round has no hearts to lose');
  await post('/round/finish', { person: 'alex', answers: [{ scientificName: ROBIN, skill: 'sight', kind: 'see', correct: true }] });
  assert.equal(overview('alex').hearts.left, 1);
  assert.equal((await post('/round', { person: 'alex', unit: 'everyday' })).status, 200);

  const table = await (await fetch(`${base}/league`)).json();
  assert.equal(table.people[0].id, 'alex');
  assert.equal(table.people[0].rank, 1);
  assert.equal(table.people.length, 3);
  assert.deepEqual(league().people.map((p) => p.id).sort(), ['alex', 'kit', 'sam']);

  // A review now works, and Kit gets his own short path
  assert.equal((await post('/round', { person: 'alex' })).status, 200);
  const kit = await (await fetch(`${base}/overview?person=kit`)).json();
  assert.equal(kit.person.child, true);
  assert.equal(kit.hearts, null, 'no hearts for a child');
  assert.equal(kit.units[0].id, 'child-1');
});

test('song or call, and the spectrogram question, for birds known well enough', () => {
  const m = media();
  const typed = (sci) => m.clips.get(sci).map((c, i) => ({ ...c, scientificName: sci, png: true, type: i === 0 ? 'song' : 'call' }));
  for (const sci of UNIT) m.clips.set(sci, typed(sci));
  const progress = new Map();
  for (const sci of UNIT) for (const skill of ['sound', 'sight']) progress.set(`${sci}|${skill}`, { box: 3, due: today });
  const kinds = new Set();
  for (let seed = 1; seed <= 30; seed++) {
    const round = buildRound({ scope: UNIT, species: curriculum.species, progress, ...m, today, seed });
    for (const s of round.steps) {
      kinds.add(s.kind);
      if (s.kind === 'calltype') {
        assert.deepEqual(s.options.map((o) => o.key), ['song', 'call']);
        assert.equal(m.clips.get(s.scientificName).find((c) => c.id === s.clip.id).type, s.answer);
      }
      if (s.kind === 'spectro') {
        assert.equal(s.clip.spectrogram, null, 'the recording does not show its own picture');
        assert.equal(s.options.filter((o) => o.id === s.answer).length, 1);
        assert.equal(s.options.find((o) => o.id === s.answer).scientificName, s.scientificName);
        assert.ok(s.options.length >= 2 && new Set(s.options.map((o) => o.scientificName)).size === s.options.length);
      }
    }
  }
  assert.ok(kinds.has('calltype') && kinds.has('spectro'), [...kinds].join());
  // Never for a child, and never before the bird is known
  const child = buildRound({ scope: UNIT, species: curriculum.species, progress, ...m, today, seed: 2, child: true });
  assert.ok(child.steps.every((s) => ['hear', 'same', 'ab'].includes(s.kind)));
  const fresh = buildRound({ scope: UNIT, species: curriculum.species, ...m, today, seed: 2 });
  assert.ok(fresh.steps.every((s) => ['meet', 'hear', 'see', 'ab'].includes(s.kind)));
});

test('a tricky-pairs round offers the partner as the wrong answer; a sound-only round has no sight', () => {
  const [a, b] = UNIT;
  const progress = new Map();
  for (const sci of UNIT) for (const skill of ['sound', 'sight']) progress.set(`${sci}|${skill}`, { box: 1, due: today });
  const forced = new Map([[a, [b]], [b, [a]]]);
  const round = buildRound({ scope: [a, b], known: UNIT.slice(2), species: curriculum.species, progress, forced, ...media(), today, seed: 5 });
  assert.ok(round.questions >= 4);
  for (const s of round.steps) {
    const partner = s.scientificName === a ? b : a;
    if (s.kind === 'ab') assert.equal(s.other, partner);
    else assert.ok(s.options.some((o) => o.scientificName === partner), 'the partner is always among the choices');
  }
  const soundOnly = buildRound({ scope: UNIT, species: curriculum.species, progress, skills: ['sound'], size: 6, ...media(), today, seed: 5 });
  assert.equal(soundOnly.questions, 6);
  assert.ok(soundOnly.steps.every((s) => s.skill === 'sound'));
});

test('garden knowledge: only questions the records make clear-cut', () => {
  const b = (name, status, days) => ({ scientificName: name, name, photo: null, status, days });
  const birds = [b('Robin', 'resident', 320), b('Magpie', 'resident', 331), b('Redwing', 'winter_visitor', 169), b('Siskin', 'winter_visitor', 115), b('Wren', 'resident', 269)];
  const all = factCandidates({ birds, firstVoice: new Map([['Redwing', 14], ['Robin', 8]]), rand: rng(1) });
  const winter = all.find((q) => q.type === 'winter');
  assert.equal(winter.answer.status, 'winter_visitor');
  assert.ok(winter.options.slice(1).every((o) => o.status === 'resident'));
  assert.match(winter.explain, /winter visitor here.*heard on 1(69|15) days/);
  assert.equal(all.find((q) => q.type === 'resident').answer.status, 'resident');
  assert.equal(all.find((q) => q.type === 'first').answer.name, 'Redwing');
  assert.match(all.find((q) => q.type === 'first').explain, /first bird heard on 14 of the last 30 mornings/);
  assert.ok(!all.some((q) => q.type === 'summer'));
  // No clear leader, no status: nothing to ask
  const flat = [b('A', null, 100), b('B', null, 101), b('C', null, 99)];
  assert.deepEqual(factCandidates({ birds: flat, firstVoice: new Map([['A', 6], ['B', 5]]), rand: rng(1) }), []);
  assert.equal(factQuestion({ birds: flat, rand: rng(1) }), null);
  const clear = factCandidates({ birds: [b('A', null, 300), b('B', null, 40), b('C', null, 30)], rand: rng(1) });
  assert.equal(clear[0].type, 'days');
  assert.equal(clear[0].answer.name, 'A');
  const step = factQuestion({ birds, firstVoice: new Map(), rand: rng(3) });
  assert.equal(step.kind, 'fact');
  assert.equal(step.skill, 'garden');
  assert.equal(step.options.filter((o) => o.scientificName === step.answer).length, 1);
});

test('routes: tricky pairs from the mistakes made, and this morning\u2019s garden from today\u2019s clips', async () => {
  // Sam meets the first unit, then mixes up two of its birds twice
  const [a, b, c] = UNIT;
  const sight = (sci, correct, chosen) => ({ scientificName: sci, skill: 'sight', kind: 'see', correct, chosen });
  await post('/round/finish', { person: 'sam', unit: 'everyday', met: UNIT, answers: [sight(a, false, b), sight(b, false, a), sight(c, false, a), sight(c, true)] });
  assert.deepEqual(confusions('sam', { since: addDays(today, -60) }), [{ a: [a, b].sort()[0], b: [a, b].sort()[1], misses: 2 }]);
  const o = overview('sam');
  assert.equal(o.tricky.length, 1);
  assert.equal(o.tricky[0].misses, 2);
  const tricky = await post('/round', { person: 'sam', mode: 'tricky' });
  assert.equal(tricky.status, 200);
  const t = await tricky.json();
  assert.equal(t.mode, 'tricky');
  assert.equal(t.hearts, null);
  assert.ok(t.steps.every((s) => [a, b].includes(s.scientificName)));
  assert.equal((await post('/round', { person: 'kit', mode: 'tricky' })).status, 409);
  assert.equal((await post('/round', { person: 'sam', mode: 'sideways' })).status, 400);

  // A garden answer is stored without a box of its own
  const fact = await post('/round/finish', { person: 'sam', answers: [{ scientificName: a, skill: 'garden', kind: 'fact', correct: true }] });
  assert.equal(fact.status, 201);
  assert.equal((await post('/round/finish', { person: 'sam', answers: [{ scientificName: a, skill: 'sound', kind: 'fact', correct: true }] })).status, 400);
  assert.equal(overview('sam').units[0].species.find((s) => s.scientificName === a).sight.box, 1);

  // Nothing recorded today yet
  assert.equal(overview('sam').morning, null);
  assert.equal((await post('/round', { person: 'sam', mode: 'morning' })).status, 409);
  // Three of her birds are recorded today, one of them at the same moment as another species
  const birds = new Database(fx.birdsPath);
  const ins = birds.prepare('INSERT INTO detections (Date, Time, Sci_Name, Com_Name, Confidence, File_Name) VALUES (?, ?, ?, ?, ?, ?)');
  UNIT.slice(0, 4).forEach((sci, i) => {
    const file = `${folderOf(sci)}-95-${today}-birdnet-07:0${i}:00.mp3`;
    ins.run(today, `07:0${i}:00`, sci, sci, 0.95, file);
    mkdirSync(join(process.env.AUDIO_BASE, today, folderOf(sci)), { recursive: true });
    writeFileSync(join(process.env.AUDIO_BASE, today, folderOf(sci), file), `today ${sci}`);
  });
  ins.run(today, '07:03:02', 'Strix aluco', 'Tawny Owl', 0.6, 'x.mp3');
  birds.close();
  const { dayClips } = await import('../services/learning/media.js');
  assert.deepEqual([...dayClips(today, { fresh: true }).keys()].sort(), UNIT.slice(0, 3).sort(), 'the duet is left out');
  const withMorning = overview('sam');
  assert.deepEqual(withMorning.morning, { date: today, isToday: true, birds: 3 });
  const m = await (await post('/round', { person: 'sam', mode: 'morning' })).json();
  assert.equal(m.mode, 'morning');
  assert.ok(m.steps.every((s) => s.skill === 'sound' || s.kind === 'fact'));
  const clip = m.steps.find((s) => s.clip)?.clip ?? m.steps.find((s) => s.clips).clips[0];
  assert.match(await (await fetch(`${base}${clip.url.replace('/api/learning', '')}`)).text(), /^(today|mp3) /);
});

test('routes: media by opaque id, Range, and flagging a bad recording', async () => {
  const clip = clipIndex().bySpecies.get(ROBIN)[0];
  const res = await fetch(`${base}/clip/${clip.id}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'audio/mpeg');
  assert.match(await res.text(), /^mp3 Erithacus/);
  assert.equal((await fetch(`${base}/clip/${clip.id}`, { headers: { Range: 'bytes=0-2' } })).status, 206);
  assert.equal((await fetch(`${base}/clip/000000000000`)).status, 404);
  assert.equal((await fetch(`${base}/clip/..%2F..%2Fetc`)).status, 400);
  assert.equal((await fetch(`${base}/spectrogram/${clip.id}`)).status, 404, 'no spectrogram for this one');
  const photo = credits.species[ROBIN][0].id;
  assert.equal((await fetch(`${base}/photo/${photo}`)).headers.get('content-type'), 'image/jpeg');
  assert.equal((await fetch(`${base}/photo/abc`)).status, 400);

  // A bad photo goes the same way as a bad recording
  const spare = credits.species[ROBIN][1].id;
  assert.equal((await post(`/photo/${spare}/flag`, { person: 'sam' })).status, 200);
  assert.equal((await fetch(`${base}/photo/${spare}`)).status, 404);
  assert.equal((await post(`/photo/${spare}/flag`, {})).status, 404);

  const creditList = await (await fetch(`${base}/credits`)).json();
  assert.equal(creditList.photos.find((p) => p.scientificName === ROBIN).name, 'Robin');

  assert.equal((await post(`/clip/${clip.id}/flag`, { person: 'nobody' })).status, 400);
  assert.equal((await post(`/clip/${clip.id}/flag`, { person: 'sam' })).status, 200);
  assert.equal(existsSync(clip.path), false);
  assert.equal((await fetch(`${base}/clip/${clip.id}`)).status, 404);
  assert.equal((await post(`/clip/${clip.id}/flag`, {})).status, 404);
  assert.equal(clipIndex().bySpecies.get(ROBIN).length, 1);
});
