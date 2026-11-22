/**
 * Species page: "Seen with our own eyes", every sighting logged with the Spotted button, newest
 * first, with who saw it. Note and count can be added afterwards; a sighting can be removed.
 * Data: /api/sightings?species= (backend/services/sightings.js). Reloads whenever a Spotted
 * button on the page logs something (SIGHTINGS_EVENT).
 */

import { useEffect, useState } from 'react';
import Card from '../Card';
import SpottedButton from '../SpottedButton';
import SpotterAvatar from '../ui/SpotterAvatar';
import { usePolledJson } from '../../hooks/usePolledJson';
import { formatDate, formatTime } from '../../charts/format';
import {
  SIGHTINGS_EVENT, loadSpotters, logTitle, namesOf, tally, spotterToken, updateSighting, removeSighting,
} from '../../sightings/model';

function SightingRow({ s, spotters }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(s.note ?? '');
  const [count, setCount] = useState(s.count ?? '');
  const [error, setError] = useState(null);

  const save = async (e) => {
    e.preventDefault();
    setError(null);
    const n = count === '' ? null : Number(count);
    if (n != null && !(Number.isInteger(n) && n >= 1)) return setError('Count must be a whole number');
    try {
      await updateSighting(s.id, { note: note.trim() || null, count: n });
      setEditing(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Remove the sighting on ${formatDate(s.date)} at ${formatTime(s.time)}?`)) return;
    try { await removeSighting(s.id); } catch (err) { setError(err.message); }
  };

  return (
    <li className="py-3 border-b border-line last:border-0">
      <div className="flex items-center gap-3">
        <div className="flex -space-x-1.5 flex-shrink-0">
          {s.spotters.map((id) => (
            <SpotterAvatar key={id} spotter={spotters.find((p) => p.id === id) ?? { id, name: id }} token={spotterToken(spotters, id)} size="sm" className="ring-2 ring-surface" />
          ))}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-ink">
            <span className="font-semibold">{formatDate(s.date)}</span>
            <span className="text-ink-2"> · {formatTime(s.time)} · {namesOf(s.spotters, spotters)}</span>
            {s.count > 1 && <span className="text-ink-2"> · {s.count} birds</span>}
          </p>
          {s.note && !editing && <p className="t-small text-ink-2 mt-0.5">{s.note}</p>}
        </div>
        {!editing && (
          <div className="flex gap-3 t-small text-ink-3 flex-shrink-0">
            <button type="button" onClick={() => setEditing(true)} className="hover:text-ink underline-offset-2 hover:underline">
              {s.note || s.count ? 'Edit' : 'Add note'}
            </button>
            <button type="button" onClick={remove} className="hover:text-live underline-offset-2 hover:underline">Remove</button>
          </div>
        )}
      </div>
      {editing && (
        <form onSubmit={save} className="mt-2 flex flex-wrap items-center gap-2 sm:pl-12">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="Note: on the feeder, in the hedge…"
            className="flex-1 min-w-[12rem] rounded-md border border-line bg-surface text-ink px-2.5 py-1.5 t-small"
            aria-label="Note"
          />
          <input
            value={count}
            onChange={(e) => setCount(e.target.value)}
            inputMode="numeric"
            placeholder="How many"
            className="w-24 rounded-md border border-line bg-surface text-ink px-2.5 py-1.5 t-small"
            aria-label="How many"
          />
          <button type="submit" className="trail-btn trail-btn-primary">Save</button>
          <button type="button" onClick={() => setEditing(false)} className="t-small text-ink-3 hover:text-ink">Cancel</button>
          {error && <p className="t-small text-live w-full" role="alert">{error}</p>}
        </form>
      )}
    </li>
  );
}

export default function SightingsLog({ scientificName, commonName }) {
  const { data, reload } = usePolledJson(`/api/sightings?species=${encodeURIComponent(scientificName)}`);
  const [spotters, setSpotters] = useState([]);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => { loadSpotters().then(setSpotters).catch(() => {}); }, []);
  useEffect(() => {
    window.addEventListener(SIGHTINGS_EVENT, reload);
    return () => window.removeEventListener(SIGHTINGS_EVENT, reload);
  }, [reload]);

  const sightings = data?.sightings ?? [];
  const shown = showAll ? sightings : sightings.slice(0, 8);
  const who = tally(sightings, spotters);

  return (
    <Card className="mb-8">
      <Card.Eyebrow action={<SpottedButton scientificName={scientificName} commonName={commonName} tone="surface" />}>
        Seen with our own eyes
      </Card.Eyebrow>
      <Card.Takeaway>{data ? logTitle(data, spotters) : 'Loading sightings…'}</Card.Takeaway>
      {data && (
        <Card.Note>
          {sightings.length
            ? who.map((w) => `${w.name} ${w.count}`).join(' · ')
            : 'Tap Spotted when one of you sees it, here or on the Today card.'}
        </Card.Note>
      )}
      {sightings.length > 0 && (
        <ul className="mt-4">
          {shown.map((s) => <SightingRow key={`${s.id}-${s.note}-${s.count}`} s={s} spotters={spotters} />)}
        </ul>
      )}
      {sightings.length > 8 && (
        <button type="button" onClick={() => setShowAll(!showAll)} className="mt-3 t-small text-accent hover:underline">
          {showAll ? 'Show fewer' : `Show all ${sightings.length}`}
        </button>
      )}
    </Card>
  );
}
