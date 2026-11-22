import { describe, it, expect } from 'vitest';
import {
  judge, answerRow, requeue, overviewTitle, nextStep, dueLine, unitChip, unitLine, gardenLine, prompt, feedback, resultTitle, resultLines,
  streakLine, freezeLine, leagueTitle, leagueLine, stickerTitle, stickerLabel, questsTitle, questLine, practiseTitle, creditLine, stepCredits, morningTitle, trickyTitle,
} from './model';

const bird = (name, met, box = 0) => ({
  scientificName: name, name, met, sound: { box, mastered: box >= 4 }, sight: { box, mastered: box >= 4 },
});
const unit = (id, state, toMeet, species, progress = 0) => ({ id, title: id === 'everyday' ? 'The everyday five' : 'Pigeons and doves', state, toMeet, species, progress });
const overview = (over = {}) => ({
  person: { id: 'alex', name: 'Alex', child: false },
  units: [
    unit('everyday', 'open', 5, ['Robin', 'Blue Tit', 'Magpie', 'Goldfinch', 'Jackdaw'].map((n) => bird(n, false))),
    unit('doves', 'locked', 3, ['Woodpigeon', 'Collared Dove', 'Stock Dove'].map((n) => bird(n, false))),
  ],
  next: 'everyday', due: 0, met: 0, stickers: { heard: 0, known: 0, of: 8 }, totals: { xp: 0, rounds: 0 },
  ...over,
});

const birds = {
  robin: { name: 'Robin', sound: 'A sweet, wistful warble.', features: ['Orange-red face and breast', 'Plump and upright'] },
  dunnock: { name: 'Dunnock', sound: 'A quick, thin warble.', features: ['Grey head and breast', 'Thin bill'] },
};

describe('the round', () => {
  const hear = { kind: 'hear', skill: 'sound', scientificName: 'robin', answer: 'robin', clip: { id: 'abcdef012345' } };
  const ab = { kind: 'ab', skill: 'sound', scientificName: 'robin', answer: 1, other: 'dunnock' };

  it('judges a choice, and names the bird picked by mistake', () => {
    expect(judge(hear, 'robin')).toEqual({ correct: true, chosen: null });
    expect(judge(hear, 'dunnock')).toEqual({ correct: false, chosen: 'dunnock' });
    expect(judge(ab, 1)).toEqual({ correct: true, chosen: null });
    expect(judge(ab, 0)).toEqual({ correct: false, chosen: 'dunnock' });
  });
  it('builds the row the server stores', () => {
    expect(answerRow(hear, judge(hear, 'dunnock'))).toEqual({
      scientificName: 'robin', skill: 'sound', kind: 'hear', correct: false, chosen: 'dunnock', clipId: 'abcdef012345',
    });
    expect(answerRow(ab, judge(ab, 1)).chosen).toBeUndefined();
  });
  it('brings a missed question back once', () => {
    const again = requeue([{ n: 2 }], { n: 1 });
    expect(again).toEqual([{ n: 2 }, { n: 1, retry: true }]);
    expect(requeue([], again[1])).toEqual([]);
  });
  it('asks a child without needing the name read out, except for A/B', () => {
    expect(prompt(hear, true)).toBe('Who is singing?');
    expect(prompt({ kind: 'same' }, true)).toBe('Find the same bird');
    expect(prompt({ kind: 'ab', name: 'Robin' }, false)).toBe('Which recording is the Robin?');
  });
  it('teaches in the feedback: the sound for a sound question, the look for a sight one', () => {
    expect(feedback(hear, judge(hear, 'robin'), birds)).toEqual({ title: 'Yes, Robin', tip: 'A sweet, wistful warble.', also: null });
    const missed = feedback({ ...hear, kind: 'see', skill: 'sight' }, { correct: false, chosen: 'dunnock' }, birds);
    expect(missed.title).toBe('It was the Robin');
    expect(missed.tip).toBe('Orange-red face and breast. Plump and upright');
    expect(missed.also).toEqual({ name: 'Dunnock', tip: 'Grey head and breast. Thin bill' });
  });
  it('sums the round up', () => {
    expect(resultTitle({ questions: 10, correct: 10, perfect: true })).toBe('Perfect: 10 out of 10');
    expect(resultTitle({ questions: 10, correct: 7, perfect: false })).toBe('7 out of 10');
    expect(resultTitle({ questions: 0, correct: 0 })).toBe('Birds met');
    expect(resultLines({
      unlocked: [{ id: 'doves', title: 'Pigeons and doves' }],
      stickers: [{ scientificName: 'robin', skill: 'sound' }, { scientificName: 'dunnock', skill: 'sound' }, { scientificName: 'robin', skill: 'sight' }],
    }, birds)).toEqual(['Pigeons and doves is now open', 'Heard sticker: Robin and Dunnock', 'Known sticker: Robin']);
    expect(resultLines({})).toEqual([]);
  });
});

describe('the Learning page', () => {
  it('says how far the person has got', () => {
    expect(overviewTitle(null)).toBe('Loading…');
    expect(overviewTitle(overview())).toBe('Alex has 8 garden birds to meet');
    expect(overviewTitle(overview({ met: 3 }))).toBe('Alex has met 3 of 8 birds');
    expect(overviewTitle(overview({ met: 8 }))).toBe('Alex has met all 8 birds');
  });
  it('offers the next round', () => {
    expect(nextStep(overview())).toEqual({ unit: 'everyday', label: 'Start', line: 'The everyday five: 5 new birds' });
    const part = overview({ met: 3 });
    part.units[0].toMeet = 2;
    expect(nextStep(part)).toEqual({ unit: 'everyday', label: 'Continue', line: 'The everyday five: 2 new birds' });
    part.units[0].toMeet = 0;
    expect(nextStep(part).line).toBe('The everyday five: one more round to pass it');
    expect(nextStep(overview({ next: null, met: 8, due: 1 }))).toEqual({ unit: null, label: 'Practise', line: '1 question due' });
    expect(nextStep(overview({ next: null, met: 8 })).line).toBe('Every unit is passed');
    expect(nextStep(overview({ next: null, met: 0 }))).toBeNull();
  });
  it('mentions what is due only once there is something to review', () => {
    expect(dueLine(overview({ due: 4, met: 3 }))).toBe('4 questions due for review');
    expect(dueLine(overview({ due: 0, met: 3 }))).toBeNull();
    expect(dueLine(overview({ due: 2, met: 1 }))).toBeNull();
  });
  it('labels each unit', () => {
    const [first, second] = overview().units;
    expect(unitChip(first)).toBe('New');
    expect(unitChip({ ...first, toMeet: 2 })).toBe('Learning');
    expect(unitChip(second)).toBe('Locked');
    expect(unitLine({ ...second, after: 'The everyday five' })).toBe('Opens when The everyday five is passed');
    expect(unitChip({ ...second, state: 'away' })).toBe('Away');
    expect(unitLine({ ...second, state: 'away', season: 'summer' })).toBe('Back when the summer birds return');
    expect(unitLine(first)).toBe('5 birds still to meet');
    expect(unitLine({ ...first, toMeet: 0, state: 'passed', progress: 0.5 })).toBe('50% of the way to mastered');
    expect(unitLine({ ...first, toMeet: 0, state: 'mastered', progress: 1 })).toBe('Every bird known by ear and by eye');
  });
  it("quotes the garden's own records for a new bird", () => {
    expect(gardenLine({ days: 321, peakHour: 6 })).toBe('Heard here on 321 days, mostly around 06:00');
    expect(gardenLine({ days: 1, peakHour: null })).toBe('Heard here on 1 day');
    expect(gardenLine(null)).toBeNull();
  });
});

describe('the game', () => {
  it('says where the streak stands', () => {
    expect(streakLine({ days: 0 })).toBe('No streak yet');
    expect(streakLine({ days: 1, playedToday: true })).toBe('Day 1 of a streak');
    expect(streakLine({ days: 4, playedToday: true })).toBe('4 days in a row');
    expect(streakLine({ days: 4, playedToday: false })).toBe('4 days in a row: play today to keep it');
    expect(streakLine({ days: 7, playedToday: false, frozen: true })).toBe('7 days, kept by a freeze: play today');
    expect(freezeLine({ freezes: 1 })).toBe('1 freeze saved');
    expect(freezeLine({ freezes: 0 })).toBeNull();
  });
  it('sends you to a review when the hearts run out', () => {
    expect(nextStep(overview({ met: 3, hearts: { left: 0, of: 5 } }))).toEqual({ unit: null, label: 'Review', line: 'Out of hearts: a review round earns one back' });
    expect(nextStep(overview({ met: 3, hearts: { left: 1, of: 5 } })).unit).toBe('everyday');
    expect(resultTitle({ questions: 4, correct: 0 }, { outOfHearts: true })).toBe('Out of hearts');
    expect(resultLines({ streak: { days: 3, extended: true } })).toEqual(['3 days in a row']);
    expect(resultLines({ streak: { days: 1, extended: true } })).toEqual(['A streak begins: day 1']);
    expect(resultLines({ streak: { days: 3, extended: false } })).toEqual([]);
  });
  it('heads the league', () => {
    const row = (name, xp, rank, rounds = 1, streak = 0) => ({ name, xp, rank, rounds, streak });
    expect(leagueTitle({ people: [row('Alex', 0, 1), row('Sam', 0, 1)] })).toBe('Nobody has played yet this week');
    expect(leagueTitle({ people: [row('Kit', 1200, 1), row('Sam', 90, 2)] })).toBe('Kit leads the week with 1,200 XP');
    expect(leagueTitle({ people: [row('Alex', 90, 1), row('Sam', 90, 1)] })).toBe('Alex and Sam are level on 90 XP');
    expect(leagueLine(row('Alex', 120, 1, 3, 4))).toBe('120 XP · 3 rounds · 4-day streak');
    expect(leagueLine(row('Sam', 0, 2, 0, 0))).toBe('0 XP · 0 rounds');
  });
  it('picks one thing to say on Today', () => {
    expect(practiseTitle(null)).toBe("Learn the garden's birds by ear and by eye");
    expect(practiseTitle(overview({ met: 3, due: 2, streak: { days: 4, atRisk: true } }))).toBe('One round today keeps the 4-day streak');
    expect(practiseTitle(overview({ met: 3, due: 2, streak: { days: 4, atRisk: false } }))).toBe('2 questions due for review');
    expect(practiseTitle(overview({ streak: { days: 0 } }))).toBe('The everyday five: 5 new birds');
  });
  it('counts the stickers and names the quests', () => {
    expect(stickerTitle({ stickers: { heard: 0, known: 0, seen: 0, of: 30 } })).toBe('90 stickers to collect');
    expect(stickerTitle({ stickers: { heard: 2, known: 1, seen: 4, of: 30 } })).toBe('7 of 90 stickers collected');
    expect(stickerLabel({ name: 'Robin', sound: { mastered: true }, sight: { mastered: false }, seen: true })).toBe('Robin: known by ear and seen for real');
    expect(stickerLabel({ name: 'Wren', seen: false })).toBe('Wren: no stickers yet');
    const quests = [{ name: 'Robin', heardToday: true, lastHeard: '2026-11-22' }, { name: 'Wren', heardToday: false, lastHeard: null }];
    expect(questsTitle(quests)).toBe('Robin is about today: go and look');
    expect(questsTitle([quests[1], quests[1]])).toBe('2 birds to spot with your own eyes');
    expect(questsTitle([])).toBeNull();
    expect(questLine(quests[0])).toBe('Heard here today');
    expect(questLine(quests[1])).toBe('Not heard here lately');
  });
});

describe('the later question kinds and rounds', () => {
  it('judges song or call, a spectrogram and a garden fact', () => {
    const calltype = { kind: 'calltype', skill: 'sound', scientificName: 'robin', name: 'Robin', answer: 'song' };
    expect(judge(calltype, 'song')).toEqual({ correct: true, chosen: null });
    expect(judge(calltype, 'call')).toEqual({ correct: false, chosen: null });
    expect(prompt(calltype)).toBe('Is this Robin singing or calling?');
    expect(feedback(calltype, { correct: false }, birds).title).toBe('That was its song');

    const spectro = { kind: 'spectro', skill: 'sound', scientificName: 'robin', answer: 'aaa', options: [{ id: 'aaa', scientificName: 'robin' }, { id: 'bbb', scientificName: 'dunnock' }] };
    expect(judge(spectro, 'aaa')).toEqual({ correct: true, chosen: null });
    expect(judge(spectro, 'bbb')).toEqual({ correct: false, chosen: 'dunnock' });
    expect(feedback(spectro, { correct: true }, birds).title).toBe('Yes, the Robin');

    const fact = { kind: 'fact', skill: 'garden', scientificName: 'robin', answer: 'robin', question: 'Which of these is here all year round?', explain: 'The Robin is a resident.' };
    expect(prompt(fact)).toBe('Which of these is here all year round?');
    expect(answerRow(fact, judge(fact, 'dunnock'))).toMatchObject({ skill: 'garden', kind: 'fact', correct: false, chosen: 'dunnock' });
    expect(feedback(fact, { correct: false, chosen: 'dunnock' }, birds)).toEqual({ title: 'It was the Robin', tip: 'The Robin is a resident.', also: null });
  });
  it('credits a reference recording, and only those', () => {
    const ref = { id: 'x', credit: { recordist: 'A. Birder', xc: 'XC123' } };
    expect(creditLine(ref)).toBe('Reference recording: A. Birder, xeno-canto XC123');
    expect(creditLine({ id: 'y' })).toBeNull();
    expect(stepCredits({ clips: [ref, { id: 'y' }] })).toEqual(['Reference recording: A. Birder, xeno-canto XC123']);
    expect(stepCredits({})).toEqual([]);
  });
  it('heads the morning and tricky-pairs cards', () => {
    expect(morningTitle({ birds: 4, isToday: true })).toBe('4 birds you know were recorded here today');
    expect(morningTitle({ birds: 3, isToday: false })).toBe('3 birds you know were recorded here yesterday');
    expect(morningTitle(null)).toBeNull();
    const pair = (a, b) => ({ a: { name: a }, b: { name: b }, misses: 2 });
    expect(trickyTitle([pair('Rook', 'Carrion Crow')])).toBe('You mix up the Rook and the Carrion Crow');
    expect(trickyTitle([pair('Rook', 'Carrion Crow'), pair('Wren', 'Dunnock'), pair('A', 'B')])).toBe('You mix up the Rook and the Carrion Crow, and 2 other pairs');
    expect(trickyTitle([])).toBeNull();
  });
});
