/**
 * The screens of a Learning round, one per step kind (backend/services/learning/questions.js):
 *   MeetStep    a new bird: photos, recording, what to listen and look for
 *   ChoiceStep  hear / see / same: pick one of the options
 *   AbStep      two recordings, pick the one that is the bird shown
 *   CalltypeStep  a recording of a named bird: song or call?
 *   SpectroStep   a recording, pick its spectrogram
 * A garden-knowledge "fact" is a ChoiceStep with pictures and no recording or photo above it.
 * Each calls onAnswer(choice) once; `answered` ({ choice, correct }) then locks it and marks the
 * right and wrong options with a word and an icon as well as a colour.
 */

import { PiCheckCircleFill, PiXCircleFill, PiEarFill, PiEyeFill } from 'react-icons/pi';
import { cn } from '../../utils/cn';
import { gardenLine, prompt, creditLine } from '../../learn/model';
import { PlayButton, Spectrogram } from './ClipPlayer';

function Photo({ src, alt = '', className }) {
  return src
    ? <img src={src} alt={alt} className={cn('object-cover bg-sunken', className)} draggable="false" />
    : <div className={cn('bg-sunken', className)} aria-hidden="true" />;
}

export function MeetStep({ step, audio }) {
  const garden = gardenLine(step.garden);
  return (
    <div className="animate-fade-in">
      <p className="t-eyebrow text-ink-3">New bird</p>
      <h2 className="t-display text-ink mt-1">{step.name}</h2>
      <p className="t-small text-ink-3 italic">{step.scientificName}</p>

      <div className={cn('grid gap-2 mt-4', step.photos.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
        {step.photos.map((src) => <Photo key={src} src={src} alt={step.name} className="w-full aspect-[4/3] rounded-2xl" />)}
      </div>

      {step.clip && (
        <div className="trail-card p-4 mt-4">
          <div className="flex items-center gap-4">
            <PlayButton audio={audio} url={step.clip.url} size="md" label={`Play the ${step.name}`} />
            <div className="min-w-0">
              <p className="t-eyebrow text-ink-3 flex items-center gap-1.5"><PiEarFill aria-hidden="true" /> Listen for</p>
              <p className="text-ink mt-1">{step.sound}</p>
            </div>
          </div>
          <Spectrogram src={step.clip.spectrogram} className="mt-4" />
          {creditLine(step.clip) && <p className="t-caption text-ink-3 mt-3">{creditLine(step.clip)}</p>}
        </div>
      )}

      <div className="trail-card p-4 mt-3">
        <p className="t-eyebrow text-ink-3 flex items-center gap-1.5"><PiEyeFill aria-hidden="true" /> Look for</p>
        <ul className="mt-1 space-y-1 text-ink">
          {step.features.map((f) => <li key={f}>{f}</li>)}
        </ul>
        {!step.clip && step.sound && <p className="t-small text-ink-2 mt-3">{step.sound}</p>}
      </div>

      {garden && <p className="t-small text-ink-2 mt-3">{garden}</p>}
    </div>
  );
}

/** The mark on an option once the question is answered */
function Verdict({ right }) {
  return (
    <span className={cn('absolute top-2 right-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 t-caption font-semibold bg-surface shadow-sm', right ? 'text-accent' : 'text-live')}>
      {right ? <PiCheckCircleFill aria-hidden="true" /> : <PiXCircleFill aria-hidden="true" />}
      {right ? 'Right' : 'Not this'}
    </span>
  );
}

const optionState = (answered, isAnswer, isChosen) => {
  if (!answered) return 'border-line hover:border-ink-3';
  if (isAnswer) return 'border-accent ring-2 ring-accent';
  if (isChosen) return 'border-live ring-2 ring-live';
  return 'border-line opacity-50';
};

export function ChoiceStep({ step, audio, child, answered, onAnswer }) {
  const pictures = step.kind !== 'see';
  const columns = pictures ? (step.options.length === 3 && child ? 'grid-cols-3' : 'grid-cols-2') : 'grid-cols-1 min-[480px]:grid-cols-2';
  return (
    <div className="animate-fade-in">
      <h2 className={cn('text-ink', child ? 't-display' : 't-section')}>{prompt(step, child)}</h2>

      {step.kind === 'hear' && (
        <div className="flex justify-center my-6">
          <PlayButton audio={audio} url={step.clip.url} size={child ? 'xl' : 'lg'} />
        </div>
      )}
      {(step.kind === 'see' || step.kind === 'same') && (
        <Photo src={step.photo} alt="The bird to name" className={cn('w-full rounded-2xl my-4', child ? 'aspect-[4/3]' : 'aspect-[3/2] max-h-[42vh]')} />
      )}

      <div className={cn('grid gap-3', columns, step.kind === 'fact' && 'mt-4')} role="group" aria-label="Answers">
        {step.options.map((o) => {
          const isAnswer = o.scientificName === step.answer;
          const isChosen = answered?.choice === o.scientificName;
          return (
            <button
              key={o.scientificName}
              type="button"
              disabled={!!answered}
              onClick={() => onAnswer(o.scientificName)}
              className={cn(
                'relative overflow-hidden rounded-2xl border-2 bg-surface text-left transition active:scale-[0.98]',
                'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                optionState(answered, isAnswer, isChosen),
              )}
            >
              {pictures && <Photo src={o.photo} alt={child ? o.name : ''} className={cn('w-full', child ? 'aspect-square' : 'aspect-[4/3]')} />}
              {/* A child's "find the same bird" has no names: the name would do the matching */}
              {!(child && step.kind === 'same' && !answered) && (
                <span className={cn('block font-semibold text-ink', pictures ? 'px-3 py-2 t-small' : 'px-4 py-3.5')}>{o.name}</span>
              )}
              {answered && (isAnswer || isChosen) && <Verdict right={isAnswer} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AbStep({ step, audio, child, answered, onAnswer }) {
  return (
    <div className="animate-fade-in">
      <h2 className={cn('text-ink', child ? 't-display' : 't-section')}>{prompt(step, child)}</h2>
      <div className="flex items-center gap-4 my-4">
        <Photo src={step.photo} alt={step.name} className={cn('rounded-2xl flex-shrink-0', child ? 'w-40 h-40' : 'w-28 h-28')} />
        {!child && <p className="t-small text-ink-2">Play both, then choose the one that is the {step.name}.</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {step.clips.map((clip, i) => {
          const isAnswer = i === step.answer;
          const isChosen = answered?.choice === i;
          const letter = i === 0 ? 'A' : 'B';
          return (
            <div key={clip.id} className={cn('relative rounded-2xl border-2 bg-surface p-4 flex flex-col items-center gap-3', optionState(answered, isAnswer, isChosen))}>
              <span className="font-display text-2xl font-semibold text-ink-2" aria-hidden="true">{letter}</span>
              <PlayButton audio={audio} url={clip.url} size={child ? 'lg' : 'md'} label={`Play recording ${letter}`} />
              <button type="button" disabled={!!answered} onClick={() => onAnswer(i)} className="trail-btn trail-btn-outline w-full">
                {child ? 'This one' : `Choose ${letter}`}
              </button>
              {answered && (isAnswer || isChosen) && <Verdict right={isAnswer} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CalltypeStep({ step, audio, answered, onAnswer }) {
  return (
    <div className="animate-fade-in">
      <h2 className="t-section text-ink">{prompt(step)}</h2>
      <div className="flex items-center gap-5 my-6">
        <Photo src={step.photo} alt={step.name} className="w-28 h-28 rounded-2xl flex-shrink-0" />
        <PlayButton audio={audio} url={step.clip.url} size="lg" label={`Play the ${step.name}`} />
      </div>
      <div className="grid grid-cols-2 gap-3" role="group" aria-label="Answers">
        {step.options.map((o) => {
          const isAnswer = o.key === step.answer;
          const isChosen = answered?.choice === o.key;
          return (
            <button
              key={o.key} type="button" disabled={!!answered} onClick={() => onAnswer(o.key)}
              className={cn('relative rounded-2xl border-2 bg-surface px-4 py-6 text-center font-semibold text-ink t-title transition active:scale-[0.98]', optionState(answered, isAnswer, isChosen))}
            >
              {o.label}
              {answered && (isAnswer || isChosen) && <Verdict right={isAnswer} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SpectroStep({ step, audio, answered, onAnswer }) {
  return (
    <div className="animate-fade-in">
      <h2 className="t-section text-ink">{prompt(step)}</h2>
      <div className="flex justify-center my-5">
        <PlayButton audio={audio} url={step.clip.url} size="lg" />
      </div>
      <div className="grid gap-3" role="group" aria-label="Answers">
        {step.options.map((o, i) => {
          const isAnswer = o.id === step.answer;
          const isChosen = answered?.choice === o.id;
          return (
            <button
              key={o.id} type="button" disabled={!!answered} onClick={() => onAnswer(o.id)} aria-label={`Picture ${i + 1}`}
              className={cn('relative overflow-hidden rounded-2xl border-2 bg-surface transition active:scale-[0.99]', optionState(answered, isAnswer, isChosen))}
            >
              <Spectrogram src={o.spectrogram} className="rounded-none" />
              {answered && (isAnswer || isChosen) && <Verdict right={isAnswer} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
