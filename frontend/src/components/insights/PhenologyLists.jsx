/**
 * Just arrived, gone quiet, due back: from phenology (sustained presence and main seasons),
 * not from "absent last period", so a single stray never counts as an arrival.
 */

import { formatDate } from '../../charts/format';
import { nf, shortName } from '../../overview/model';
import { StatusDot } from '../ui/StatusChip';

function List({ title, items, render, onSelectSpecies, empty }) {
  return (
    <div className="min-w-0">
      <h3 className="t-title text-ink">{title}</h3>
      <ul className="mt-2 divide-y divide-grid">
        {items.length === 0 && <li className="py-2 t-small text-ink-3">{empty}</li>}
        {items.map((s) => (
          <li key={s.scientificName}>
            <button
              type="button"
              onClick={() => onSelectSpecies?.({ scientificName: s.scientificName, commonName: s.commonName })}
              className="w-full flex items-baseline justify-between gap-3 py-2 text-left hover:bg-sunken rounded-sm px-1 -mx-1"
            >
              <span className="flex items-center gap-2 min-w-0 t-small text-ink font-medium">
                <StatusDot status={s.status} />
                <span className="truncate">{shortName(s.commonName)}</span>
              </span>
              <span className="t-caption text-ink-3 tabular text-right">{render(s)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function PhenologyLists({ lists, onSelectSpecies }) {
  return (
    <div className="grid grid-cols-1 min-[700px]:grid-cols-3 gap-6">
      <List
        title="Just arrived"
        items={lists.justArrived}
        empty="No new arrivals"
        onSelectSpecies={onSelectSpecies}
        render={(s) => `${s.kind === 'main' ? 'main season' : 'sustained'} from ${formatDate(s.date)}`}
      />
      <List
        title="Gone quiet"
        items={lists.goneQuiet}
        empty="No residents have gone quiet"
        onSelectSpecies={onSelectSpecies}
        render={(s) => (s.kind === 'silent' ? `silent ${s.daysSilent} days, since ${formatDate(s.lastRecord)}` : `${nf(s.base)} → ${nf(s.recent)} a week`)}
      />
      <List
        title="Due back"
        items={lists.dueBack}
        empty="Nothing outstanding"
        onSelectSpecies={onSelectSpecies}
        render={(s) => `regular ${formatDate(s.from)} to ${formatDate(s.to)}`}
      />
    </div>
  );
}

/** The card's ⓘ: what puts a species on each list */
export function PhenologyInfo() {
  return (
    <>
      <p><b className="text-ink">Just arrived:</b> Sustained presence or main season began in the last 45 days.</p>
      <p><b className="text-ink">Gone quiet:</b> Residents silent for 2 weeks, or at under half their 8-week norm.</p>
      <p><b className="text-ink">Due back:</b> Here in winter or early spring last time, not back yet. One year of evidence only.</p>
    </>
  );
}
