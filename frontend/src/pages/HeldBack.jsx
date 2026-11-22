/**
 * Held back: species the likelihood check left out (backend/services/likelihood.js), with why,
 * a clip to listen to, and Accept / Reject. A verdict applies to every day, past ones included:
 * accept a genuine rarity and it appears on every page; reject one and it never shows.
 * Reads /api/likelihood/held and /api/likelihood/overrides.
 */

import { useEffect, useState } from 'react';
import { PageLayout } from '../components/layout';
import Card from '../components/Card';
import BirdImage from '../components/BirdImage';
import AudioPlayer from '../components/AudioPlayer';
import LikelihoodChip from '../components/ui/LikelihoodChip';
import { formatDate } from '../charts/format';
import { heldSummary, heldFacts, VERDICT_LABEL } from '../likelihood/model';
import { cn } from '../utils/cn';
import { useSite } from '../site';

const PERIODS = [7, 30, 90, 365];

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}

function HeldBack({ onNavigate, onSelectSpecies, currentView }) {
  const { county } = useSite();
  const [days, setDays] = useState(30);
  const [held, setHeld] = useState(null);
  const [overrides, setOverrides] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

  async function load() {
    setError(null);
    try {
      const [h, o] = await Promise.all([getJson(`/api/likelihood/held?days=${days}`), getJson('/api/likelihood/overrides')]);
      setHeld(h);
      setOverrides(o.overrides ?? []);
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => { load(); }, [days]); // eslint-disable-line react-hooks/exhaustive-deps

  async function setVerdict(species, verdict) {
    setBusy(species.scientificName);
    try {
      const r = await fetch('/api/likelihood/override', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scientificName: species.scientificName, commonName: species.commonName, verdict }),
      });
      if (!r.ok) throw new Error(`${r.status}`);
      await load();
    } catch (e) {
      setError(`Couldn't save that (${e.message})`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <PageLayout currentView={currentView} onNavigate={onNavigate} onSelectSpecies={onSelectSpecies}>
      <div className="mb-8">
        <h1 className="t-display text-ink">Held back</h1>
        <p className="t-small text-ink-2 mt-1 max-w-prose">{heldSummary(held)}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-6" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={days === p}
            onClick={() => setDays(p)}
            className={cn('trail-btn', days === p ? 'trail-btn-primary' : 'trail-btn-outline')}
          >
            {p === 365 ? 'Year' : `${p} days`}
          </button>
        ))}
      </div>

      {error && (
        <div className="trail-card p-4 mb-6 flex items-center justify-between gap-4" role="alert">
          <p className="t-small text-ink-2">{held ? error : `Couldn't load the held-back list (${error}).`}</p>
          <button type="button" className="trail-btn trail-btn-outline" onClick={load}>Retry</button>
        </div>
      )}

      <div className="space-y-section">
        <Card padding="none">
          {!held && !error && <div className="skeleton h-48 rounded-2xl" />}
          {held && held.species.length === 0 && (
            <p className="t-small text-ink-2 p-4 min-[700px]:p-5">Nothing held back in this period.</p>
          )}
          {held && held.species.length > 0 && (
            <ul className="divide-y divide-line">
              {held.species.map((s) => (
                <li key={s.scientificName} className="p-4 min-[700px]:p-5 flex flex-col min-[700px]:flex-row gap-3 min-[700px]:items-center">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <BirdImage scientificName={s.scientificName} size="small" />
                    <div className="min-w-0">
                      <p className="font-medium text-ink truncate">{s.commonName}</p>
                      <p className="t-caption text-ink-3 italic truncate">{s.scientificName}</p>
                      <p className="t-small text-ink-2 mt-1">{s.reason}</p>
                      <p className="t-caption text-ink-3 mt-0.5">{heldFacts(s, formatDate)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <LikelihoodChip score={s.likelihood} band={s.likelihoodBand} />
                    {s.clip && (
                      <AudioPlayer fileName={s.clip.fileName} commonName={s.commonName} scientificName={s.scientificName} size="small" />
                    )}
                    {s.verdict ? (
                      <span className="t-caption text-ink-2">{VERDICT_LABEL[s.verdict]}</span>
                    ) : (
                      <>
                        <button type="button" disabled={busy === s.scientificName} onClick={() => setVerdict(s, 'accept')} className="trail-btn trail-btn-outline">
                          Accept
                        </button>
                        <button type="button" disabled={busy === s.scientificName} onClick={() => setVerdict(s, 'reject')} className="trail-btn trail-btn-outline">
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <Card.Eyebrow>Your verdicts</Card.Eyebrow>
          {overrides.length === 0 ? (
            <p className="t-small text-ink-2">
              None yet. Accept a species to show it on every day, past ones included; reject one to hide it for good.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {overrides.map((o) => (
                <li key={o.scientificName} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-ink truncate">{o.commonName ?? o.scientificName}</p>
                    <p className="t-caption text-ink-3">{VERDICT_LABEL[o.verdict]} {formatDate(o.updatedAt.slice(0, 10))}</p>
                  </div>
                  <button type="button" disabled={busy === o.scientificName} onClick={() => setVerdict(o, 'clear')} className="trail-btn trail-btn-outline">
                    Undo
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <Card.Eyebrow>How likelihood works</Card.Eyebrow>
          <div className="t-small text-ink-2 space-y-2 max-w-prose">
            <p>
              Confidence is BirdNET's: how sure it is about the sound. Likelihood asks whether that bird is one you would
              expect here at this time of year, from 0 to 100.
            </p>
            <p>
              {county
                ? `It comes from how often eBird birders report the species around that date, at the birdwatching sites within ${county.radiusKm ?? 15} km and across ${county.name}, over the last four years; from the garden's own record; and from a short list of birds that are rare in Britain or found only on the coast.`
                : "It comes from the garden's own record and from a short list of birds that are rare in Britain or found only on the coast. Add a free eBird key in Settings and it also uses how often birders report each species near you."} A bird scoring 30 or more is shown. From 10 to 29 it is shown if that day backs it up
              (two detections, or one at 85% confidence or more). Anything lower is held back here.
            </p>
          </div>
        </Card>
      </div>
    </PageLayout>
  );
}

export default HeldBack;
