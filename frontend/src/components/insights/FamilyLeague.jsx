/**
 * Insights: the family league of birds spotted with your own eyes (Spotted button), ranked by
 * species, then spots, then firsts (species you were first in the family to see).
 * Data: /api/sightings/league?period= (backend/services/sightings.js leagueOf).
 */

import { useEffect, useState } from 'react';
import Card from '../Card';
import SpotterAvatar from '../ui/SpotterAvatar';
import { usePolledJson } from '../../hooks/usePolledJson';
import { formatDate } from '../../charts/format';
import { cn } from '../../utils/cn';
import { shortName } from '../../overview/model';
import { LEAGUE_PERIODS, SIGHTINGS_EVENT, loadSpotters, leagueTitle, leagueLine, spotterToken } from '../../sightings/model';

function PeriodTabs({ value, onChange }) {
  return (
    <div role="tablist" aria-label="Period" className="inline-flex rounded-full bg-sunken p-0.5 t-caption">
      {LEAGUE_PERIODS.map((p) => (
        <button
          key={p.key}
          type="button"
          role="tab"
          aria-selected={value === p.key}
          onClick={() => onChange(p.key)}
          className={cn('rounded-full px-3 py-1 whitespace-nowrap transition-colors', value === p.key ? 'bg-surface text-ink font-semibold shadow-sm' : 'text-ink-2 hover:text-ink')}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
}

export default function FamilyLeague({ onSelectSpecies }) {
  const [period, setPeriod] = useState('all');
  const { data, reload } = usePolledJson(`/api/sightings/league?period=${period}`);
  const [people, setPeople] = useState([]);
  useEffect(() => { loadSpotters().then(setPeople).catch(() => {}); }, []);

  useEffect(() => {
    window.addEventListener(SIGHTINGS_EVENT, reload);
    return () => window.removeEventListener(SIGHTINGS_EVENT, reload);
  }, [reload]);

  const rows = data?.spotters ?? [];
  const top = Math.max(1, ...rows.map((r) => r.species));

  return (
    <Card>
      <Card.Eyebrow
        action={<PeriodTabs value={period} onChange={setPeriod} />}
        info={<p>Birds seen with your own eyes, logged with Spotted. Ranked by species, then spots. A first is a species nobody else in the family had spotted yet.</p>}
      >
        Family league
      </Card.Eyebrow>
      <Card.Takeaway>{data ? leagueTitle(data) : 'Loading the league…'}</Card.Takeaway>

      {data && (
        <ol className="mt-4">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-3 border-b border-line last:border-0">
              <span className={cn('w-6 text-center font-display text-lg font-semibold', r.rank === 1 && r.sightings ? 'text-accent' : 'text-ink-3')}>
                {r.sightings ? r.rank : '–'}
              </span>
              <SpotterAvatar spotter={r} token={spotterToken(people, r.id)} size="md" />
              <div className="flex-1 min-w-0">
                <div className="flex flex-col min-[480px]:flex-row min-[480px]:items-baseline justify-between gap-x-3">
                  <p className="font-semibold text-ink truncate">{r.name}</p>
                  <p className="t-small text-ink-2 whitespace-nowrap">{leagueLine(r)}</p>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-sunken overflow-hidden" aria-hidden="true">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${(100 * r.species) / top}%` }} />
                </div>
                {r.latest && (
                  <p className="t-caption text-ink-3 mt-1.5 truncate">
                    Latest:{' '}
                    <button type="button" className="hover:text-ink hover:underline" onClick={() => onSelectSpecies?.({ scientificName: r.latest.scientificName, commonName: r.latest.commonName })}>
                      {shortName(r.latest.commonName || r.latest.scientificName)}
                    </button>
                    , {formatDate(r.latest.date)}
                    {r.firstSpecies?.length > 0 && ` · first to spot ${r.firstSpecies.map((f) => shortName(f.commonName || f.scientificName)).join(', ')}`}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
