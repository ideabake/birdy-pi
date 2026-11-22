/**
 * Species rows (one component for Today and Insights): status, the last complete week against
 * the species' own 8-week norm, a 12-week sparkline, and a count on the right.
 */

import SpeciesRow from '../ui/SpeciesRow';
import { useSpeciesContext } from '../../hooks/useSpeciesContext';

/** items: [{ scientificName, commonName, count }] in display order */
export default function SpeciesList({ items, onSelectSpecies, countLabel, limit = 12 }) {
  const ctx = useSpeciesContext();
  if (!items.length) return <p className="t-small text-ink-3">No species yet.</p>;
  return (
    <div className="-mx-3 divide-y divide-grid">
      {items.slice(0, limit).map((s) => {
        const c = ctx?.get(s.scientificName);
        return (
          <SpeciesRow
            key={s.scientificName}
            commonName={s.commonName}
            scientificName={s.scientificName}
            status={c?.status}
            delta={c?.delta}
            against="its 8-week norm, last week"
            weekly={c?.weekly}
            thisWeek={s.count}
            onSelect={() => onSelectSpecies?.({ scientificName: s.scientificName, commonName: s.commonName })}
          />
        );
      })}
      {countLabel && <p className="px-3 pt-2 t-caption text-ink-3">{countLabel}</p>}
    </div>
  );
}
