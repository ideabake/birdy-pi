/**
 * Garden-knowledge questions for Learning: what this garden's own records say about the birds a
 * person has met. Fixed templates on real numbers (the gardenFacts.js rule: no LLM), and a
 * question is only asked when the data makes the answer clear-cut.
 *
 *   winter / summer   which of these is only here in winter (in summer)?  seasonal status
 *   resident          which of these is here all year round?
 *   days              which of these do we hear on the most days?          needs a clear lead
 *   first             who is most often the first voice of the morning?     last 30 days
 *
 * Pure: factQuestion({ birds, firstVoice, rand }) → a "fact" step or null.
 *   birds       [{ scientificName, name, photo, status, days }] (status from services/phenology.js)
 *   firstVoice  Map(sci → mornings it was the first bird heard, of the last 30)
 */

const OPTIONS = 4;
const CLEAR_LEAD = 1.5;
const MIN_FIRST_MORNINGS = 5;

const VISITOR = {
  winter_visitor: { question: 'Which of these is only here in winter?', what: 'a winter visitor here: it arrives in autumn and leaves in spring' },
  summer_visitor: { question: 'Which of these is only here in summer?', what: 'a summer visitor here: it arrives in spring and leaves by autumn' },
};

const pick = (list, rand) => list[Math.floor(rand() * list.length)];
const some = (list, n, rand) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
};
const days = (n) => `${n.toLocaleString('en-GB')} ${n === 1 ? 'day' : 'days'}`;

/** Every question the data supports: [{ type, question, answer, options, explain }] */
export function factCandidates({ birds, firstVoice = new Map(), rand = Math.random }) {
  const out = [];
  const residents = birds.filter((b) => b.status === 'resident');

  for (const [status, text] of Object.entries(VISITOR)) {
    const visitors = birds.filter((b) => b.status === status);
    if (!visitors.length || residents.length < 2) continue;
    const answer = pick(visitors, rand);
    out.push({
      type: status === 'winter_visitor' ? 'winter' : 'summer', question: text.question, answer,
      options: [answer, ...some(residents, OPTIONS - 1, rand)],
      explain: `The ${answer.name} is ${text.what}. It has been heard on ${days(answer.days)}.`,
    });
  }

  const visitors = birds.filter((b) => b.status === 'winter_visitor' || b.status === 'summer_visitor' || b.status === 'passage_migrant');
  if (residents.length && visitors.length >= 2) {
    const answer = pick(residents, rand);
    out.push({
      type: 'resident', question: 'Which of these is here all year round?', answer,
      options: [answer, ...some(visitors, OPTIONS - 1, rand)],
      explain: `The ${answer.name} is a resident: it has been heard here on ${days(answer.days)}, in every season.`,
    });
  }

  // Most days: a leader well clear of the others offered
  const counted = birds.filter((b) => b.days > 0);
  if (counted.length >= 3) {
    const options = some(counted, OPTIONS, rand).sort((a, b) => b.days - a.days);
    if (options[0].days >= options[1].days * CLEAR_LEAD) {
      out.push({
        type: 'days', question: 'Which of these do we hear on the most days?', answer: options[0], options,
        explain: `The ${options[0].name} has been heard on ${days(options[0].days)}; the ${options[1].name}, the next of these, on ${days(options[1].days)}.`,
      });
    }
  }

  // First voice of the morning: the bird most often heard first, if it leads clearly
  const firsts = birds.map((b) => ({ ...b, mornings: firstVoice.get(b.scientificName) ?? 0 })).sort((a, b) => b.mornings - a.mornings);
  if (firsts.length >= 3 && firsts[0].mornings >= MIN_FIRST_MORNINGS && firsts[0].mornings >= firsts[1].mornings * CLEAR_LEAD) {
    const [answer, ...rest] = firsts;
    out.push({
      type: 'first', question: 'Who is most often the first voice of the morning?', answer,
      options: [answer, ...some(rest, OPTIONS - 1, rand)],
      explain: `The ${answer.name} was the first bird heard on ${answer.mornings} of the last 30 mornings.`,
    });
  }
  return out;
}

/** One garden-knowledge step for a round, or null when the data supports none. */
export function factQuestion({ birds, firstVoice, rand = Math.random }) {
  const candidates = factCandidates({ birds, firstVoice, rand });
  if (!candidates.length) return null;
  const q = pick(candidates, rand);
  const bird = (b) => ({ scientificName: b.scientificName, name: b.name, photo: b.photo ?? null });
  return {
    kind: 'fact', skill: 'garden', fact: q.type, scientificName: q.answer.scientificName, question: q.question,
    options: some(q.options, q.options.length, rand).map(bird), answer: q.answer.scientificName, explain: q.explain,
  };
}
