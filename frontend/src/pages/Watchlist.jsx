/**
 * Watchlist: the species the household wants to hear about. Each row says when it was last
 * heard (with that clip), shows its 12-week sparkline, and has a bell for notifications
 * (services/notifications.js makes one the first time it's heard each day) and Remove.
 * Notification settings for this device sit below (components/watchlist/DeviceNotifications).
 * Data: /api/watchlist/summary; edits go through WatchlistContext so the Species page agrees.
 */

import { useState } from 'react';
import { MdNotificationsActive, MdNotificationsOff, MdClose } from 'react-icons/md';
import { PageLayout } from '../components/layout';
import Card from '../components/Card';
import BirdImage from '../components/BirdImage';
import AudioPlayer from '../components/AudioPlayer';
import SpeciesSearch from '../components/SpeciesSearch';
import Sparkline from '../components/ui/Sparkline';
import StatusChip from '../components/ui/StatusChip';
import DeviceNotifications from '../components/watchlist/DeviceNotifications';
import { usePolledJson } from '../hooks/usePolledJson';
import { useSpeciesContext } from '../hooks/useSpeciesContext';
import { useWatchlist } from '../contexts/WatchlistContext';
import { watchedLine, watchlistTakeaway } from '../watchlist/model';
import { localDate } from '../utils/localDate';
import { cn } from '../utils/cn';

function WatchedRow({ s, today, context, onSelectSpecies, onNotify, onRemove, busy }) {
  const ctx = context?.get(s.scientificName);
  return (
    <li className="flex items-center gap-3 py-2">
      <button
        type="button"
        onClick={() => onSelectSpecies({ scientificName: s.scientificName, commonName: s.commonName })}
        className="flex items-center gap-3 flex-1 min-w-0 text-left rounded-md -mx-1 px-1 py-1 hover:bg-sunken transition-colors"
      >
        <span aria-hidden="true" className="w-10 h-10 flex-shrink-0"><BirdImage scientificName={s.scientificName} size="fill" /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="text-[15px] font-semibold text-ink truncate">{s.commonName}</span>
            {ctx?.status && <StatusChip status={ctx.status} className="px-0 py-0 bg-transparent hidden min-[420px]:inline-flex" />}
          </span>
          <span className="block t-caption text-ink-2 truncate">{watchedLine(s, today)}</span>
        </span>
        {ctx?.weekly?.length > 0 && (
          <span className="hidden sm:block flex-shrink-0">
            <Sparkline values={ctx.weekly} width={56} label={`${s.commonName}, last ${ctx.weekly.length} weeks`} />
          </span>
        )}
      </button>
      <div className="flex items-center gap-1 flex-shrink-0">
        {s.lastHeard?.fileName && (
          <AudioPlayer fileName={s.lastHeard.fileName} commonName={s.commonName} scientificName={s.scientificName} />
        )}
        <button
          type="button"
          aria-pressed={s.notify}
          disabled={busy}
          onClick={() => onNotify(s, !s.notify)}
          className={cn(
            'w-8 h-8 rounded-full flex items-center justify-center transition-colors',
            s.notify ? 'text-accent hover:bg-accent-soft' : 'text-ink-3 hover:text-ink hover:bg-sunken',
          )}
          title={s.notify ? 'Notifications on: tap to mute' : 'Notifications off: tap to turn on'}
          aria-label={`Notifications for ${s.commonName}`}
        >
          {s.notify ? <MdNotificationsActive className="w-5 h-5" /> : <MdNotificationsOff className="w-5 h-5" />}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onRemove(s)}
          className="w-8 h-8 rounded-full flex items-center justify-center text-ink-3 hover:text-ink hover:bg-sunken transition-colors"
          title="Remove from watchlist"
          aria-label={`Remove ${s.commonName} from watchlist`}
        >
          <MdClose className="w-5 h-5" />
        </button>
      </div>
    </li>
  );
}

export default function Watchlist({ onNavigate, onSelectSpecies, currentView }) {
  const { data, error, reload } = usePolledJson('/api/watchlist/summary', { pollMs: 120_000 });
  const { addToWatchlist, removeFromWatchlist, setNotify } = useWatchlist();
  const context = useSpeciesContext();
  const [busy, setBusy] = useState(null);
  const [status, setStatus] = useState(null);
  const today = data?.today || localDate();
  const species = data?.species;

  async function run(key, fn, failMsg) {
    setBusy(key);
    setStatus(null);
    const r = await fn();
    if (!r.success) setStatus(`${failMsg} (${r.error})`);
    await reload();
    setBusy(null);
  }

  const add = (sp) => {
    if (species?.some((s) => s.scientificName === sp.scientificName)) {
      setStatus(`${sp.commonName} is already on the watchlist`);
      return;
    }
    run(sp.scientificName, () => addToWatchlist(sp.scientificName, sp.commonName), `Couldn't add ${sp.commonName}`);
  };
  const notify = (s, on) => run(s.scientificName, () => setNotify(s.scientificName, on), "Couldn't change that");
  const remove = (s) => run(s.scientificName, () => removeFromWatchlist(s.scientificName), `Couldn't remove ${s.commonName}`);

  return (
    <PageLayout currentView={currentView} onNavigate={onNavigate} onSelectSpecies={onSelectSpecies}>
      <div className="mb-8">
        <h1 className="t-display text-ink">Watchlist</h1>
        <p className="t-small text-ink-2 mt-1 max-w-prose">
          The birds you want to hear about. A belled bird sends a notification the first time it's heard each day.
        </p>
      </div>

      <div className="space-y-section">
        <Card>
          <Card.Eyebrow info="Last heard counts only detections shown on the rest of Birdy (not held back). The sparkline is detections per week over the last 12 weeks. A belled bird adds a notification the first time it's heard each day, to the bell at the top and to any device with notifications turned on.">
            Watched birds
          </Card.Eyebrow>
          {!species && !error && <div className="skeleton h-32 rounded-xl mt-2" />}
          {error && !species && (
            <div className="flex items-center justify-between gap-4 mt-2" role="alert">
              <p className="t-small text-ink-2">Couldn't load the watchlist ({error}).</p>
              <button type="button" className="trail-btn trail-btn-outline" onClick={reload}>Retry</button>
            </div>
          )}
          {species && (
            <>
              <Card.Takeaway>{watchlistTakeaway(species, today)}</Card.Takeaway>
              {species.length > 0 && (
                <ul className="divide-y divide-line mt-3">
                  {species.map((s) => (
                    <WatchedRow
                      key={s.scientificName}
                      s={s}
                      today={today}
                      context={context}
                      onSelectSpecies={onSelectSpecies}
                      onNotify={notify}
                      onRemove={remove}
                      busy={busy === s.scientificName}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
          <div className="mt-4">
            <SpeciesSearch onSelectSpecies={add} placeholder="Add a species…" />
          </div>
          {status && <p className="t-caption text-ink-2 mt-2" role="status">{status}</p>}
        </Card>

        <DeviceNotifications />
      </div>
    </PageLayout>
  );
}
