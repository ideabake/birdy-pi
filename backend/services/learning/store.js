/**
 * Learning's own state in app.db:
 *   learning_progress    one Leitner box per person, species and skill (services/learning/srs.js)
 *   learning_answers     every answer, with the bird chosen instead when it was wrong
 *   learning_rounds      every finished round, with its XP
 *   learning_clip_flags  who flagged which recording as bad
 * `person` is a spotter id from spotters.json.
 */

import { getAppDatabase } from '../appDb.js';
import { review, met } from './srs.js';

export const XP_PER_CORRECT = 10;
export const XP_PERFECT = 5;

export function ensureLearningSchema(app = getAppDatabase()) {
  app.exec(`CREATE TABLE IF NOT EXISTS learning_progress (
      person TEXT NOT NULL, sci_name TEXT NOT NULL, skill TEXT NOT NULL,
      box INTEGER NOT NULL, due TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0, correct INTEGER NOT NULL DEFAULT 0,
      last_at TEXT, PRIMARY KEY (person, sci_name, skill)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS learning_answers (
      id INTEGER PRIMARY KEY, person TEXT NOT NULL, at TEXT NOT NULL, date TEXT NOT NULL,
      sci_name TEXT NOT NULL, skill TEXT NOT NULL, kind TEXT NOT NULL, chosen_sci TEXT,
      correct INTEGER NOT NULL, clip_id TEXT, round_id INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_learning_answers_person ON learning_answers (person, date);
    CREATE TABLE IF NOT EXISTS learning_rounds (
      id INTEGER PRIMARY KEY, person TEXT NOT NULL, at TEXT NOT NULL, date TEXT NOT NULL,
      unit TEXT, questions INTEGER NOT NULL, correct INTEGER NOT NULL, xp INTEGER NOT NULL, perfect INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_learning_rounds_person ON learning_rounds (person, date);
    CREATE TABLE IF NOT EXISTS learning_clip_flags (
      clip_id TEXT PRIMARY KEY, file_name TEXT NOT NULL, sci_name TEXT NOT NULL, person TEXT, at TEXT NOT NULL
    );`);
}

/** Map("sci|skill" → { box, due, seen, correct }) for one person */
export function getProgress(person, app = getAppDatabase()) {
  ensureLearningSchema(app);
  const out = new Map();
  for (const r of app.prepare('SELECT sci_name, skill, box, due, seen, correct FROM learning_progress WHERE person = ?').all(person)) {
    out.set(`${r.sci_name}|${r.skill}`, { box: r.box, due: r.due, seen: r.seen, correct: r.correct });
  }
  return out;
}

/**
 * Store a finished round in one transaction: birds met go into box 1, each answer moves its item,
 * and the round is logged with its XP. `met` is [{ sci, skills }], `answers`
 * [{ sci, skill, kind, correct, chosen, clipId }] in the order given. Returns { roundId, xp, correct, questions, perfect }.
 */
export function saveRound({ person, unit = null, met: metBirds = [], answers = [], today, now = new Date() }, app = getAppDatabase()) {
  ensureLearningSchema(app);
  const at = now.toISOString();
  const get = app.prepare('SELECT box, due FROM learning_progress WHERE person = ? AND sci_name = ? AND skill = ?');
  const put = app.prepare(`INSERT INTO learning_progress (person, sci_name, skill, box, due, seen, correct, last_at)
    VALUES (@person, @sci, @skill, @box, @due, @seen, @correct, @at)
    ON CONFLICT (person, sci_name, skill) DO UPDATE SET box = @box, due = @due,
      seen = seen + @seen, correct = correct + @correct, last_at = @at`);
  const log = app.prepare(`INSERT INTO learning_answers (person, at, date, sci_name, skill, kind, chosen_sci, correct, clip_id, round_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  const right = answers.filter((a) => a.correct).length;
  const perfect = answers.length > 0 && right === answers.length;
  const xp = right * XP_PER_CORRECT + (perfect ? XP_PERFECT : 0);

  return app.transaction(() => {
    const roundId = app.prepare(`INSERT INTO learning_rounds (person, at, date, unit, questions, correct, xp, perfect)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(person, at, today, unit, answers.length, right, xp, perfect ? 1 : 0).lastInsertRowid;
    for (const b of metBirds) {
      for (const skill of b.skills) {
        if (!get.get(person, b.sci, skill)) put.run({ person, sci: b.sci, skill, ...met(today), seen: 0, correct: 0, at });
      }
    }
    for (const a of answers) {
      // A garden-knowledge answer is logged and scored but has no box of its own
      if (a.skill !== 'garden') {
        const next = review(get.get(person, a.sci, a.skill) ?? null, a.correct, today);
        put.run({ person, sci: a.sci, skill: a.skill, ...next, seen: 1, correct: a.correct ? 1 : 0, at });
      }
      log.run(person, at, today, a.sci, a.skill, a.kind, a.correct ? null : a.chosen ?? null, a.correct ? 1 : 0, a.clipId ?? null, roundId);
    }
    return { roundId: Number(roundId), xp, correct: right, questions: answers.length, perfect };
  })();
}

/** { xp, rounds, lastDate } for one person */
export function totalsFor(person, app = getAppDatabase()) {
  ensureLearningSchema(app);
  const r = app.prepare('SELECT COALESCE(SUM(xp), 0) AS xp, COUNT(*) AS rounds, MAX(date) AS lastDate FROM learning_rounds WHERE person = ?').get(person);
  return { xp: r.xp, rounds: r.rounds, lastDate: r.lastDate };
}

/** A person's finished rounds, oldest first: [{ date, unit, questions, correct, xp }] */
export function roundsFor(person, app = getAppDatabase()) {
  ensureLearningSchema(app);
  return app.prepare('SELECT date, unit, questions, correct, xp FROM learning_rounds WHERE person = ? ORDER BY id').all(person);
}

/**
 * The pairs of birds a person mixes up: wrong answers since `since`, counted per unordered pair,
 * most missed first. [{ a, b, misses }] with at least `min` misses.
 */
export function confusions(person, { since, min = 2 } = {}, app = getAppDatabase()) {
  ensureLearningSchema(app);
  const pairs = new Map();
  for (const r of app.prepare(`SELECT sci_name AS sci, chosen_sci AS chosen FROM learning_answers
      WHERE person = ? AND correct = 0 AND chosen_sci IS NOT NULL AND chosen_sci != sci_name AND date >= ?`).iterate(person, since ?? '')) {
    const [a, b] = [r.sci, r.chosen].sort();
    const k = `${a}|${b}`;
    pairs.set(k, (pairs.get(k) ?? 0) + 1);
  }
  return [...pairs].filter(([, n]) => n >= min).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
    .map(([k, misses]) => { const [a, b] = k.split('|'); return { a, b, misses }; });
}

export function logClipFlag({ clipId, fileName, sci, person = null, now = new Date() }, app = getAppDatabase()) {
  ensureLearningSchema(app);
  app.prepare('INSERT OR REPLACE INTO learning_clip_flags (clip_id, file_name, sci_name, person, at) VALUES (?, ?, ?, ?, ?)')
    .run(clipId, fileName, sci, person, now.toISOString());
}
