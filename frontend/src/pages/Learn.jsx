/**
 * Learning (/learn): learn the garden's birds by ear and by eye, a short round at a time.
 *
 * Pick who is learning (remembered on this device), then follow the path of units: each opens
 * when the one before it is passed. Around it, the game: hearts and the daily streak, this week's
 * family league, field quests (birds met but not yet seen for real) and the sticker book. Data: /api/learning/overview?person= (backend
 * services/learning/rounds.js); sentences from src/learn/model.js. Rounds run in pages/LearnRound.
 */

import { useEffect, useState } from 'react';
import { PiSunHorizonFill, PiShuffleBold, PiLockSimpleFill, PiEarFill, PiEyeFill, PiBinocularsFill, PiFireFill, PiHeartFill, PiSnowflakeFill } from 'react-icons/pi';
import PageLayout from '../components/layout/PageLayout';
import Card from '../components/Card';
import SpotterAvatar from '../components/ui/SpotterAvatar';
import StatTile, { StatStrip } from '../components/ui/StatTile';
import { usePolledJson } from '../hooks/usePolledJson';
import { cn } from '../utils/cn';
import { navigate } from '../router';
import { loadSpotters, spotterToken } from '../sightings/model';
import {
  REVIEW, TRICKY, MORNING, morningTitle, trickyTitle, loadLearner, saveLearner, overviewUrl, overviewTitle, nextStep, dueLine, unitChip, unitLine,
  streakLine, freezeLine, leagueTitle, leagueLine, stickerTitle, stickerLabel, STICKERS, questsTitle, questLine,
} from '../learn/model';

const startRound = (unit) => navigate({ view: 'learnRound', unit: unit ?? REVIEW });

function PersonPicker({ people, value, onChange }) {
  return (
    <div role="radiogroup" aria-label="Who is learning" className="flex flex-wrap gap-2">
      {people.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={value === p.id}
          onClick={() => onChange(p.id)}
          className={cn(
            'inline-flex items-center gap-2 rounded-full border pl-1.5 pr-4 min-h-[44px] font-semibold text-sm transition-colors',
            value === p.id ? 'bg-accent-soft border-accent text-ink' : 'bg-surface border-line text-ink-2 hover:border-ink-3',
          )}
        >
          <SpotterAvatar spotter={p} token={spotterToken(people, p.id)} size="md" />
          {p.name}
        </button>
      ))}
    </div>
  );
}

/** A bird in a unit: its photo, dimmed until met, with a mark for each skill mastered */
function BirdDot({ bird, locked }) {
  return (
    <li className="flex flex-col items-center gap-1 w-16">
      <span className="relative">
        {bird.photo
          ? <img src={bird.photo} alt="" loading="lazy" className={cn('w-14 h-14 rounded-full object-cover bg-sunken', (!bird.met || locked) && 'opacity-40 grayscale')} />
          : <span className="block w-14 h-14 rounded-full bg-sunken" />}
        {(bird.sound?.mastered || bird.sight?.mastered) && (
          <span className="absolute -bottom-1 -right-1 inline-flex items-center gap-0.5 rounded-full bg-accent text-on-accent px-1 py-0.5 text-[11px]">
            {bird.sound?.mastered && <PiEarFill aria-label="Known by ear" />}
            {bird.sight?.mastered && <PiEyeFill aria-label="Known by eye" />}
          </span>
        )}
      </span>
      <span className={cn('t-caption text-center leading-tight', bird.met && !locked ? 'text-ink' : 'text-ink-3')}>{bird.name}</span>
    </li>
  );
}

function UnitCard({ unit, number }) {
  const locked = unit.state === 'locked' || unit.state === 'away';
  return (
    <li className={cn('trail-card p-5', locked && 'bg-sunken shadow-none')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="t-eyebrow text-ink-3">{unit.season ? `${unit.season} only` : `Unit ${number}`}</p>
          <h3 className="t-takeaway text-ink">{unit.title}</h3>
          {unit.blurb && <p className="t-small text-ink-2 mt-0.5">{unit.blurb}</p>}
        </div>
        <span className={cn('trail-chip flex-shrink-0', (unit.state === 'passed' || unit.state === 'mastered') && 'trail-chip-easy')}>
          {unit.state === 'locked' && <PiLockSimpleFill aria-hidden="true" />}
          {unitChip(unit)}
        </span>
      </div>

      <ul className="flex flex-wrap gap-x-2 gap-y-3 mt-4">
        {unit.species.map((b) => <BirdDot key={b.scientificName} bird={b} locked={locked} />)}
      </ul>

      <div className="flex items-center gap-4 mt-4">
        <div className="flex-1 min-w-0">
          <div className="h-1.5 rounded-full bg-sunken overflow-hidden" aria-hidden="true">
            <div className="h-full rounded-full bg-accent" style={{ width: `${unit.progress * 100}%` }} />
          </div>
          <p className="t-caption text-ink-3 mt-1.5">{unitLine(unit)}</p>
        </div>
        {!locked && (
          <button type="button" className={cn('trail-btn flex-shrink-0', unit.state === 'open' ? 'trail-btn-primary' : 'trail-btn-outline')} onClick={() => startRound(unit.id)}>
            {unit.state === 'open' ? (unit.toMeet === unit.species.length ? 'Start' : 'Continue') : 'Practise'}
          </button>
        )}
      </div>
    </li>
  );
}

const STICKER_ICONS = { heard: PiEarFill, known: PiEyeFill, seen: PiBinocularsFill };

/** Streak and hearts, beside the person's name */
function Vitals({ data }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-4 t-small font-semibold">
      <span className={cn('inline-flex items-center gap-1.5', data.streak.days ? 'text-sun' : 'text-ink-3')}>
        <PiFireFill aria-hidden="true" className="text-lg" /> {streakLine(data.streak)}
      </span>
      {freezeLine(data.streak) && (
        <span className="inline-flex items-center gap-1.5 text-ink-2"><PiSnowflakeFill aria-hidden="true" className="text-lg" /> {freezeLine(data.streak)}</span>
      )}
      {data.hearts && (
        <span className="inline-flex items-center gap-1.5 text-live" aria-label={`${data.hearts.left} of ${data.hearts.of} hearts left today`}>
          <PiHeartFill aria-hidden="true" className="text-lg" /> {data.hearts.left} of {data.hearts.of}
        </span>
      )}
    </div>
  );
}

function League({ people, me }) {
  const { data } = usePolledJson('/api/learning/league');
  const rows = data?.people ?? [];
  const top = Math.max(1, ...rows.map((r) => r.xp));
  return (
    <Card className="mt-4">
      <Card.Eyebrow info={<p>XP earned in rounds from Monday to Sunday: 10 for each right answer and 5 more for a perfect round. A child's rounds are shorter, so their XP is scaled up to match.</p>}>
        This week's league
      </Card.Eyebrow>
      <Card.Takeaway>{data ? leagueTitle(data) : 'Loading the league…'}</Card.Takeaway>
      {data?.lastWinner && <Card.Note>{data.lastWinner.name} won last week with {data.lastWinner.xp.toLocaleString('en-GB')} XP</Card.Note>}
      <ol className="mt-3">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 py-3 border-b border-line last:border-0">
            <span className={cn('w-6 text-center font-display text-lg font-semibold', r.rank === 1 && r.xp ? 'text-accent' : 'text-ink-3')}>{r.xp ? r.rank : '–'}</span>
            <SpotterAvatar spotter={r} token={spotterToken(people, r.id)} size="md" />
            <div className="flex-1 min-w-0">
              <div className="flex flex-col min-[480px]:flex-row min-[480px]:items-baseline justify-between gap-x-3">
                <p className={cn('truncate text-ink', r.id === me ? 'font-bold' : 'font-semibold')}>{r.name}</p>
                <p className="t-small text-ink-2 whitespace-nowrap">{leagueLine(r)}</p>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-sunken overflow-hidden" aria-hidden="true">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(100 * r.xp) / top}%` }} />
              </div>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function Quests({ quests, onSelectSpecies }) {
  if (!quests.length) return null;
  return (
    <Card className="mt-4">
      <Card.Eyebrow info={<p>Birds you have met in a round but never logged with the Spotted button. See one for real, press Spotted on its page, and it earns the Seen sticker.</p>}>
        Field quests
      </Card.Eyebrow>
      <Card.Takeaway>{questsTitle(quests)}</Card.Takeaway>
      <ul className="mt-3">
        {quests.map((q) => (
          <li key={q.scientificName} className="flex items-center gap-3 py-2.5 border-b border-line last:border-0">
            {q.photo ? <img src={q.photo} alt="" loading="lazy" className="w-12 h-12 rounded-full object-cover bg-sunken flex-shrink-0" /> : <span className="w-12 h-12 rounded-full bg-sunken flex-shrink-0" />}
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-ink truncate">Spot a {q.name}</p>
              <p className={cn('t-small', q.heardToday ? 'text-accent font-semibold' : 'text-ink-2')}>{questLine(q)}</p>
            </div>
            <button type="button" className="trail-btn trail-btn-outline flex-shrink-0" onClick={() => onSelectSpecies?.({ scientificName: q.scientificName, commonName: q.name })}>
              Its page
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function StickerBook({ data }) {
  const birds = data.units.flatMap((u) => u.species);
  return (
    <Card className="mt-4">
      <Card.Eyebrow info={<p>Three stickers a bird. Heard and Known: right four times, days apart, by ear and by eye. Seen: logged with the Spotted button after seeing it for real.</p>}>
        Sticker book
      </Card.Eyebrow>
      <Card.Takeaway>{stickerTitle(data)}</Card.Takeaway>
      <ul className="grid grid-cols-3 min-[480px]:grid-cols-4 min-[700px]:grid-cols-6 gap-x-2 gap-y-4 mt-4">
        {birds.map((b) => {
          const any = STICKERS.some((st) => st.earned(b));
          return (
            <li key={b.scientificName} className="flex flex-col items-center gap-1.5" aria-label={stickerLabel(b)}>
              {b.photo
                ? <img src={b.photo} alt="" loading="lazy" className={cn('w-14 h-14 rounded-full object-cover bg-sunken', !any && 'opacity-40 grayscale')} />
                : <span className="block w-14 h-14 rounded-full bg-sunken" />}
              <span className={cn('t-caption text-center leading-tight', any ? 'text-ink' : 'text-ink-3')}>{b.name}</span>
              <span className="flex gap-1" aria-hidden="true">
                {STICKERS.map((st) => {
                  const Icon = STICKER_ICONS[st.key];
                  return (
                    <span key={st.key} title={st.label} className={cn('w-6 h-6 inline-flex items-center justify-center rounded-full text-[13px]', st.earned(b) ? 'bg-accent text-on-accent' : 'bg-sunken text-ink-3 opacity-60')}>
                      <Icon />
                    </span>
                  );
                })}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The two rounds made from this person's own garden and mistakes; neither costs hearts */
function ExtraRounds({ data }) {
  const morning = morningTitle(data.morning);
  const tricky = trickyTitle(data.tricky);
  if (!morning && !tricky) return null;
  return (
    <div className={cn('grid gap-4 mt-4', morning && tricky && 'min-[700px]:grid-cols-2')}>
      {morning && (
        <Card>
          <Card.Eyebrow info={<p>A short sound round made from clean recordings of birds you have met, taken in the garden {data.morning.isToday ? 'today' : 'yesterday'}. It costs no hearts.</p>}>
            <span className="inline-flex items-center gap-1.5"><PiSunHorizonFill aria-hidden="true" /> This morning's garden</span>
          </Card.Eyebrow>
          <Card.Takeaway>{morning}</Card.Takeaway>
          <button type="button" className="trail-btn trail-btn-outline mt-4" onClick={() => startRound(MORNING)}>Who was it?</button>
        </Card>
      )}
      {tricky && (
        <Card>
          <Card.Eyebrow info={<p>Pairs of birds you have picked for each other at least twice in the last 60 days. The round sets each against the other. It costs no hearts.</p>}>
            <span className="inline-flex items-center gap-1.5"><PiShuffleBold aria-hidden="true" /> Tricky pairs</span>
          </Card.Eyebrow>
          <Card.Takeaway>{tricky}</Card.Takeaway>
          <button type="button" className="trail-btn trail-btn-outline mt-4" onClick={() => startRound(TRICKY)}>Practise the pair</button>
        </Card>
      )}
    </div>
  );
}

function Credits() {
  const [open, setOpen] = useState(false);
  const { data } = usePolledJson(open ? '/api/learning/credits' : null);
  return (
    <details className="mt-8 t-small text-ink-2" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer text-ink-3 hover:text-ink">Photo and recording credits</summary>
      <p className="mt-2">Photos are from iNaturalist under Creative Commons licences. Recordings were made in this garden, except the reference recordings from xeno-canto listed below.</p>
      {(data?.recordings ?? []).length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {data.recordings.map((r) => (
            <li key={r.xc}>
              <span className="font-semibold text-ink">{r.name}:</span>{' '}
              <a href={r.url} target="_blank" rel="noreferrer" className="hover:underline">{r.recordist}, {r.xc}</a>
            </li>
          ))}
        </ul>
      )}
      <ul className="mt-2 space-y-1.5">
        {(data?.photos ?? []).map((s) => (
          <li key={s.scientificName}>
            <span className="font-semibold text-ink">{s.name}:</span>{' '}
            {s.photos.map((p, i) => (
              <span key={p.id}>
                {i > 0 && '; '}
                <a href={p.page} target="_blank" rel="noreferrer" className="hover:underline">{p.attribution}</a>
              </span>
            ))}
          </li>
        ))}
      </ul>
    </details>
  );
}

export default function Learn({ onNavigate, onSelectSpecies, currentView }) {
  const [people, setPeople] = useState([]);
  const [person, setPerson] = useState(loadLearner);
  useEffect(() => { loadSpotters().then(setPeople).catch(() => {}); }, []);

  const known = people.some((p) => p.id === person);
  const { data, error } = usePolledJson(known ? overviewUrl(person) : null);
  const next = nextStep(data);
  const due = dueLine(data);

  function choose(id) {
    saveLearner(id);
    setPerson(id);
  }

  return (
    <PageLayout currentView={currentView} onNavigate={onNavigate} onSelectSpecies={onSelectSpecies} className="max-w-3xl">
      <p className="t-eyebrow text-ink-3">Learning</p>
      <h1 className="t-display text-ink mt-1">{known ? overviewTitle(data) : "Who's learning?"}</h1>
      <div className="mt-4">
        <PersonPicker people={people} value={known ? person : null} onChange={choose} />
      </div>

      {data && <Vitals data={data} />}

      {known && error && !data && <p className="t-small text-ink-2 mt-6">Learning couldn't load ({error}).</p>}
      {known && !data && !error && <div className="skeleton h-40 rounded-2xl mt-6" />}

      {data && (
        <>
          {next && (
            <Card className="mt-6">
              <Card.Eyebrow info={<p>A round is about ten questions and takes three minutes. New birds are introduced first. A bird you get right comes back after 1, 2, 4 and then 8 days; one you miss comes back straight away.</p>}>
                Next round
              </Card.Eyebrow>
              <Card.Takeaway>{next.line}</Card.Takeaway>
              <div className="flex flex-wrap items-center gap-3 mt-4">
                <button type="button" className="trail-btn trail-btn-primary px-8" onClick={() => startRound(next.unit)}>{next.label}</button>
                {due && next.unit && <button type="button" className="trail-btn trail-btn-outline" onClick={() => startRound(null)}>Review: {due}</button>}
              </div>
            </Card>
          )}

          <StatStrip className="mt-4">
            <StatTile bare label="XP" value={data.totals.xp} note={`${data.totals.rounds} ${data.totals.rounds === 1 ? 'round' : 'rounds'} played`} />
            <StatTile bare label="Streak" value={data.streak.days} note={data.streak.playedToday ? 'played today' : data.streak.days ? 'not played today yet' : 'starts with a round'} />
            <StatTile bare label="Birds met" value={data.met} note={`of ${data.stickers.of} in the units`} />
            <StatTile bare label="Stickers" value={data.stickers.heard + data.stickers.known + data.stickers.seen} note={`of ${data.stickers.of * 3}: heard, known, seen`} />
          </StatStrip>

          <ExtraRounds data={data} />
          <Quests quests={data.quests} onSelectSpecies={onSelectSpecies} />
          <League people={people} me={person} />

          <h2 className="t-section text-ink mt-10">The path</h2>
          <ol className="mt-4 space-y-3">
            {data.units.map((u, i) => <UnitCard key={u.id} unit={u} number={i + 1} />)}
          </ol>

          <h2 className="t-section text-ink mt-10">Stickers</h2>
          <StickerBook data={data} />

          <Credits />
        </>
      )}
    </PageLayout>
  );
}
