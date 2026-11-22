/**
 * Seasons: the garden year (every charted species by week), who arrives first and stays
 * longest, and how the garden's seasons line up with the county's eBird reports.
 * Reads /api/phenology, /api/series/weekly and /api/phenology/county.
 */

import { useEffect, useState } from 'react';
import { PageLayout } from '../components/layout';
import Card from '../components/Card';
import GardenYear from '../components/seasons/GardenYear';
import ArrivalsTimeline from '../components/seasons/ArrivalsTimeline';
import CountyCompare from '../components/seasons/CountyCompare';
import { buildGardenYear } from '../seasons/model';
import { formatDate } from '../charts/format';
import { useSite } from '../site';
import ShareButton from '../components/share/ShareButton';
import { gardenYearPayload, GARDEN_YEAR_SIZES } from '../share/payloads';

function Seasons({ onNavigate, onSelectSpecies, currentView }) {
  const site = useSite();
  const [pheno, setPheno] = useState(null);
  const [weekly, setWeekly] = useState(null);
  const [county, setCounty] = useState(null);
  const [error, setError] = useState(null);

  async function load() {
    setError(null);
    // Optional: the page works without it (no eBird history yet, or the request fails)
    fetch('/api/phenology/county')
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => setCounty(c?.species?.length ? c : null))
      .catch(() => setCounty(null));
    try {
      const [p, w] = await Promise.all([
        fetch('/api/phenology').then((r) => { if (!r.ok) throw new Error(`phenology ${r.status}`); return r.json(); }),
        fetch('/api/series/weekly').then((r) => { if (!r.ok) throw new Error(`weekly ${r.status}`); return r.json(); }),
      ]);
      setPheno(p);
      setWeekly(w);
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => { load(); }, []);

  const year = pheno && weekly ? buildGardenYear(pheno, weekly) : null;
  const P = pheno?.params;

  return (
    <PageLayout currentView={currentView} onNavigate={onNavigate} onSelectSpecies={onSelectSpecies}>
      <div className="mb-8">
        <h1 className="t-display text-ink">Seasons</h1>
        <p className="t-small text-ink-2 mt-1">
          {pheno
            ? `Who is here when, from ${pheno.species.reduce((t, s) => t + s.detections, 0).toLocaleString('en-GB')} detections between ${formatDate(pheno.range.start)} and ${formatDate(pheno.range.end)}.`
            : 'Who is here when, through the year.'}
        </p>
      </div>

      {error && !pheno && (
        <div className="trail-card p-4 flex items-center justify-between gap-4" role="alert">
          <p className="t-small text-ink-2">Couldn't load the seasons ({error}).</p>
          <button type="button" className="trail-btn trail-btn-outline" onClick={load}>Retry</button>
        </div>
      )}

      <div className="space-y-section">
        <Card>
          <Card.Eyebrow action={year && (
            <ShareButton
              kind="gardenYear"
              label="Share the garden year as image"
              filename={`birdy-garden-year-${pheno.range.end.slice(0, 4)}`}
              build={() => {
                const n = year.groups.reduce((t, g) => t + g.rows.length, 0);
                const sizes = GARDEN_YEAR_SIZES.filter((k) => k < n);
                return [...sizes.map((k) => ({ label: `Top ${k}`, k })), { label: `All ${n}`, k: n }]
                  .filter((v) => v.k <= 40)
                  .map(({ label, k }) => ({ label, alt: year.title, data: gardenYearPayload(year, pheno.range, { top: k }) }));
              }}
            />
          )}
            info={P && (
              <>
                <p><b className="text-ink">A blank week means not heard, which is not the same as not there.</b> A bird that stops singing or calling drops out of the data even if it stays: the Wood-Pigeon's gradual fade through September looks like the end of cooing, not departure.</p>
                <p>Rows near the bottom of each group rest on tens of detections, so their shape is suggestive, not established. Statuses come from one year so far.</p>
                <p>Thresholds: confidence ≥ {P.MIN_CONF}, sustained = {P.MIN_DAYS} days in {P.WINDOW}, a spell needs {P.MIN_SPELL_QDAYS} qualifying days.</p>
              </>
            )}
          >
            The garden year
          </Card.Eyebrow>
          {year ? (
            <>
              <Card.Takeaway>{year.title}</Card.Takeaway>
              <Card.Note>{year.subtitle}</Card.Note>
              <div className="mt-4">
                <GardenYear pheno={pheno} weekly={weekly} params={P} onSelectSpecies={onSelectSpecies} />
              </div>
            </>
          ) : !error && (
            <div className="mt-2 space-y-2"><div className="skeleton h-7 w-3/4" /><div className="skeleton h-4 w-1/2" /><div className="skeleton h-[600px] mt-4" /></div>
          )}
        </Card>

        <Card>
          <Card.Eyebrow
            info={pheno && (
              <>
                <p>Sustained presence (line) and main season (bar) for each seasonal species, ordered by arrival.</p>
                <p>Recording began on {formatDate(pheno.range.start)} with the winter visitors already here, so last winter's arrivals weren't observed; this autumn's are the first. "Earlier or later than usual" needs a second year.</p>
              </>
            )}
          >
            Arrivals and departures
          </Card.Eyebrow>
          {pheno ? (
            <>
              <div className="mt-1"><ArrivalsTimeline pheno={pheno} onSelectSpecies={onSelectSpecies} /></div>
            </>
          ) : !error && <div className="skeleton h-[480px] mt-2" />}
        </Card>

        {county && (
          <Card>
            <Card.Eyebrow
              info={(
                <>
                  <p><b className="text-ink">Pale band: the county. Coloured bar: the garden.</b> Both use the same rule, over the same dates ({formatDate(county.range.start)} to {formatDate(county.range.end)}): a species is settled when it turns up on at least {pheno?.params.MIN_DAYS ?? 3} days in {pheno?.params.WINDOW ?? 7}, with short gaps bridged. In the garden a day counts if BirdNET heard it; in the county, if anyone reported it to eBird anywhere in {site.county?.name ?? 'the county'}.</p>
                  <p>The numbers on the right compare when each settled here and when it left with the county: +12 means 12 days later in the garden, a dash means one side began or ended at the edge of the data. A county season covering several garden spells (spring and autumn passage) is compared on its first arrival and last departure only.</p>
                  <p>Birders report early migrants at the lakes and reservoirs first, so a garden that is later than the county is normal for swallows and martins; a garden that is earlier often means birds heard calling overhead at night. &quot;All year in the county&quot; often means wetland birds the garden only hears flying over.</p>
                  <p>eBird history covers {county.effortDays} of these {county.days} days for the county.</p>
                </>
              )}
            >
              Garden vs the county
            </Card.Eyebrow>
            <div className="mt-1"><CountyCompare data={county} onSelectSpecies={onSelectSpecies} /></div>
          </Card>
        )}
      </div>
    </PageLayout>
  );
}

export default Seasons;
