/**
 * One Learning round (/learn/round/<unit>, or /learn/round/review), full screen.
 *
 * The server builds the round (POST /api/learning/round); this page walks its steps, shows what
 * was right after each answer, brings a missed question back once at the end, and posts the
 * first-time answers when the round is done (POST /api/learning/round/finish). Leaving early
 * saves nothing. In a unit round an adult has hearts: a first-time miss costs one, and the round
 * stops (and is saved) when the last one goes. The end of a round is the one place Birdy
 * celebrates (docs/DESIGN_SYSTEM.md, section 7). Sound is the round's own (components/learn/ClipPlayer), never the player bar.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { PiX, PiCheckCircleFill, PiXCircleFill, PiFlagBold, PiSealCheckFill, PiHeartFill, PiHeartBreakFill, PiEarFill, PiEyeFill } from 'react-icons/pi';
import { cn } from '../utils/cn';
import { navigate } from '../router';
import { useAudio } from '../contexts/AudioContext';
import { useRoundAudio } from '../components/learn/ClipPlayer';
import { MeetStep, ChoiceStep, AbStep, CalltypeStep, SpectroStep } from '../components/learn/Steps';
import {
  REVIEW, MODES, loadLearner, startRound, finishRound, flagClip, flagPhoto, stepCredits, judge, answerRow, requeue, feedback, resultTitle, resultLines,
} from '../learn/model';

const backToLearning = () => navigate({ view: 'learn' });

function Shell({ progress, hearts = null, children, footer }) {
  return (
    <div className="fixed inset-0 z-[60] bg-page flex flex-col" role="dialog" aria-modal="true" aria-label="Learning round">
      <header className="flex items-center gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 max-w-2xl w-full mx-auto">
        <button type="button" onClick={backToLearning} aria-label="Leave the round" className="w-11 h-11 -ml-2 inline-flex items-center justify-center rounded-full text-ink-2 hover:bg-sunken text-xl">
          <PiX aria-hidden="true" />
        </button>
        <div className="flex-1 h-2.5 rounded-full bg-sunken overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Round progress">
          <div className="h-full rounded-full bg-accent transition-[width] duration-base ease-out" style={{ width: `${progress * 100}%` }} />
        </div>
        {hearts != null && (
          <span className="inline-flex items-center gap-1 font-semibold text-live tabular" aria-label={`${hearts} ${hearts === 1 ? 'heart' : 'hearts'} left`}>
            <PiHeartFill aria-hidden="true" className="text-xl" /> {hearts}
          </span>
        )}
      </header>
      <main className="flex-1 overflow-y-auto px-4 pb-6">
        <div className="max-w-2xl mx-auto">{children}</div>
      </main>
      {footer}
    </div>
  );
}

/** A burst of paper for a perfect round, a new sticker or a new unit: transform and opacity only */
const CONFETTI = ['accent', 'sun', 'live', 'status-passage', 'above-2', 'status-summer'];
function Confetti() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-0" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <span
          key={i}
          className="learn-confetti absolute left-1/2 top-24 block w-2 h-3 rounded-[2px]"
          style={{
            background: `rgb(var(--${CONFETTI[i % CONFETTI.length]}))`,
            '--dx': `${Math.round(Math.cos((i / 18) * Math.PI * 2) * (90 + (i % 3) * 40))}px`,
            '--dy': `${Math.round(Math.sin((i / 18) * Math.PI * 2) * (70 + (i % 4) * 25)) - 40}px`,
            '--spin': `${(i % 2 ? 1 : -1) * (180 + i * 20)}deg`,
            animationDelay: `${(i % 6) * 25}ms`,
          }}
        />
      ))}
    </div>
  );
}

function Footer({ tone, children }) {
  return (
    <footer className={cn('border-t px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]', tone === 'right' ? 'bg-accent-soft border-accent/30' : tone === 'wrong' ? 'bg-sunken border-live/40' : 'bg-surface border-line')}>
      <div className="max-w-2xl mx-auto">{children}</div>
    </footer>
  );
}

function Round({ unit, onAgain }) {
  const person = loadLearner();
  const unitId = MODES.includes(unit) ? null : unit;
  const audio = useRoundAudio();
  const { closePlayer } = useAudio();

  const [round, setRound] = useState(null);
  const [error, setError] = useState(null);
  const [queue, setQueue] = useState([]);
  const [done, setDone] = useState(0);
  const [answered, setAnswered] = useState(null);
  const [flagged, setFlagged] = useState(false);
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [hearts, setHearts] = useState(null);
  const [outOfHearts, setOutOfHearts] = useState(false);
  const answers = useRef([]);

  // The app's player would talk over the round
  useEffect(() => { closePlayer?.(); }, [closePlayer]);

  useEffect(() => {
    if (!person) { backToLearning(); return undefined; }
    let cancelled = false;
    startRound(person, unit)
      .then((r) => { if (!cancelled) { setRound(r); setQueue(r.steps); setHearts(r.hearts ?? null); } })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [person, unit]);

  const step = queue[0] ?? null;
  const total = round ? done + queue.length : 1;

  // A question that starts with a recording plays it as the question appears
  useEffect(() => {
    if (step?.kind === 'hear' || step?.kind === 'calltype' || step?.kind === 'spectro') audio.play(step.clip.url, { toggle: false });
    else audio.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step?.n, step?.retry]);

  const save = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      setResult(await finishRound(person, unitId, round.met, answers.current));
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }, [person, unitId, round]);

  function answer(choice) {
    if (answered) return;
    const verdict = judge(step, choice);
    if (!step.retry) {
      answers.current.push(answerRow(step, verdict));
      if (!verdict.correct && hearts != null) setHearts((h) => Math.max(0, h - 1));
    }
    audio.stop();
    setFlagged(false);
    setAnswered({ choice, ...verdict });
  }

  function next() {
    const rest = queue.slice(1);
    // The last heart gone: the round stops here, and what was answered is saved
    const spent = hearts === 0 && rest.length > 0;
    if (spent) setOutOfHearts(true);
    const upcoming = spent ? [] : answered && !answered.correct ? requeue(rest, step) : rest;
    setAnswered(null);
    setDone((d) => d + 1);
    setQueue(upcoming);
    audio.stop();
    if (!upcoming.length) save();
  }

  if (error && !round) {
    return (
      <Shell progress={0} footer={<Footer><button type="button" className="trail-btn trail-btn-primary w-full" onClick={backToLearning}>Back to Learning</button></Footer>}>
        <h2 className="t-section text-ink mt-6">This round can't start</h2>
        <p className="text-ink-2 mt-2">{error}</p>
      </Shell>
    );
  }
  if (!round) return <Shell progress={0}><div className="skeleton h-64 rounded-2xl mt-6" /></Shell>;

  if (!step) {
    const lines = result ? resultLines(result, round.birds) : [];
    const party = result && !outOfHearts && (result.perfect || result.stickers.length > 0 || result.unlocked.length > 0);
    return (
      <Shell
        progress={1}
        hearts={hearts}
        footer={(
          <Footer>
            {result ? (
              <div className="flex gap-3">
                <button type="button" className="trail-btn trail-btn-outline flex-1" onClick={backToLearning}>Done</button>
                {outOfHearts
                  ? <button type="button" className="trail-btn trail-btn-primary flex-1" onClick={() => navigate({ view: 'learnRound', unit: REVIEW })}>Review round</button>
                  : <button type="button" className="trail-btn trail-btn-primary flex-1" onClick={onAgain}>Another round</button>}
              </div>
            ) : (
              <button type="button" className="trail-btn trail-btn-primary w-full" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Try saving again'}</button>
            )}
          </Footer>
        )}
      >
        {result ? (
          <div className="relative text-center pt-10 animate-fade-in">
            {party && <Confetti />}
            {outOfHearts
              ? <PiHeartBreakFill className="mx-auto text-live text-[112px] learn-stamp" aria-hidden="true" />
              : <PiSealCheckFill className="mx-auto text-accent text-[112px] learn-stamp" aria-hidden="true" />}
            <p className="t-eyebrow text-ink-3 mt-4">{outOfHearts ? 'Round stopped' : 'Round complete'}</p>
            <h2 className="t-display text-ink mt-1">{resultTitle(result, { outOfHearts })}</h2>
            {outOfHearts && <p className="text-ink-2 mt-2">A review round earns a heart back.</p>}
            {result.questions > 0 && <p className="t-figure text-accent mt-4">+{result.xp} <span className="t-title text-ink-2">XP</span></p>}
            {result.stickers.length > 0 && (
              <ul className="flex flex-wrap justify-center gap-4 mt-6" aria-label="New stickers">
                {result.stickers.map((st, i) => (
                  <li key={`${st.scientificName}|${st.skill}`} className="learn-stamp relative" style={{ animationDelay: `${200 + i * 120}ms` }}>
                    <img src={round.birds[st.scientificName]?.photo} alt={round.birds[st.scientificName]?.name ?? ''} className="w-20 h-20 rounded-full object-cover bg-sunken ring-4 ring-accent" />
                    <span className="absolute -bottom-1 -right-1 w-8 h-8 inline-flex items-center justify-center rounded-full bg-accent text-on-accent">
                      {st.skill === 'sound' ? <PiEarFill aria-hidden="true" /> : <PiEyeFill aria-hidden="true" />}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {lines.length > 0 && (
              <ul className="mt-6 space-y-2">
                {lines.map((l) => <li key={l} className="trail-card px-4 py-3 text-ink font-semibold">{l}</li>)}
              </ul>
            )}
          </div>
        ) : (
          <div className="pt-10 text-center">
            <h2 className="t-section text-ink">{saving ? 'Saving the round…' : "The round didn't save"}</h2>
            {error && <p className="text-ink-2 mt-2">{error}</p>}
          </div>
        )}
      </Shell>
    );
  }

  const fb = answered ? feedback(step, answered, round.birds) : null;
  // A bad recording or photo can be thrown out from the question it spoiled (not by a child)
  const flag = round.child ? null
    : step.kind === 'hear' ? { label: 'Bad recording', done: 'Recording removed', send: () => flagClip(step.clip.id, person) }
      : step.kind === 'see' ? { label: 'Bad photo', done: 'Photo removed', send: () => flagPhoto(step.photoId, person) }
        : null;

  return (
    <Shell
      progress={done / total}
      hearts={hearts}
      footer={step.kind === 'meet' ? (
        <Footer><button type="button" className="trail-btn trail-btn-primary w-full" onClick={next}>Got it</button></Footer>
      ) : answered && (
        <Footer tone={answered.correct ? 'right' : 'wrong'}>
          <div className="animate-fade-in" aria-live="polite">
            <p className={cn('t-title flex items-center gap-2', answered.correct ? 'text-accent' : 'text-live')}>
              {answered.correct ? <PiCheckCircleFill aria-hidden="true" /> : <PiXCircleFill aria-hidden="true" />}
              {fb.title}
            </p>
            {!round.child && fb.tip && <p className="t-small text-ink mt-1.5">{fb.tip}</p>}
            {!round.child && fb.also && <p className="t-small text-ink-2 mt-1.5"><span className="font-semibold">{fb.also.name}:</span> {fb.also.tip}</p>}
            {stepCredits(step).map((c) => <p key={c} className="t-caption text-ink-3 mt-1.5">{c}</p>)}
            <div className="flex items-center gap-3 mt-3">
              {flag && (
                <button
                  type="button" disabled={flagged}
                  onClick={() => { setFlagged(true); flag.send().catch(() => setFlagged(false)); }}
                  className="inline-flex items-center gap-1.5 t-caption text-ink-3 hover:text-ink min-h-[44px]"
                >
                  <PiFlagBold aria-hidden="true" /> {flagged ? flag.done : flag.label}
                </button>
              )}
              <button type="button" autoFocus className="trail-btn trail-btn-primary flex-1 ml-auto" onClick={next}>Continue</button>
            </div>
          </div>
        </Footer>
      )}
    >
      {step.retry && !answered && <p className="t-eyebrow text-sun mb-2">One more try</p>}
      {step.kind === 'meet' && <MeetStep key={step.n} step={step} audio={audio} />}
      {step.kind === 'calltype' && <CalltypeStep key={`${step.n}${step.retry ? 'r' : ''}`} step={step} audio={audio} answered={answered} onAnswer={answer} />}
      {step.kind === 'spectro' && <SpectroStep key={`${step.n}${step.retry ? 'r' : ''}`} step={step} audio={audio} answered={answered} onAnswer={answer} />}
      {(step.kind === 'hear' || step.kind === 'see' || step.kind === 'same' || step.kind === 'fact') && (
        <ChoiceStep key={`${step.n}${step.retry ? 'r' : ''}`} step={step} audio={audio} child={round.child} answered={answered} onAnswer={answer} />
      )}
      {step.kind === 'ab' && (
        <AbStep key={`${step.n}${step.retry ? 'r' : ''}`} step={step} audio={audio} child={round.child} answered={answered} onAnswer={answer} />
      )}
    </Shell>
  );
}

/** Remounts the round for "Another round", so every piece of its state starts again. */
export default function LearnRound({ unit }) {
  const [turn, setTurn] = useState(0);
  return <Round key={`${unit}:${turn}`} unit={unit} onAgain={() => setTurn((t) => t + 1)} />;
}
