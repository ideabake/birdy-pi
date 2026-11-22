/**
 * The setup wizard, shown instead of the app until Birdy has settings (see src/site.jsx).
 * Five steps: find BirdNET-Pi, the garden, who's watching, eBird (optional), finish.
 * Talks to /api/setup/* (backend/setupApp.js); when it finishes, the dashboard starts in place.
 */

import { useEffect, useState } from 'react';
import Card from '../components/Card';
import { GardenFields, PeopleFields, EbirdFields } from '../components/setup/fields';
import { cn } from '../utils/cn';

const STEPS = ['BirdNET-Pi', 'Your garden', "Who's watching", 'eBird', 'Finish'];

function Progress({ step }) {
  return (
    <ol className="flex items-center gap-1.5 mb-5" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
      {STEPS.map((s, i) => (
        <li key={s} className={cn('h-1.5 flex-1 rounded-full', i <= step ? 'bg-accent' : 'bg-sunken')} />
      ))}
    </ol>
  );
}

function CheckList({ checks }) {
  return (
    <ul className="mt-3 space-y-2">
      {checks.map((c) => (
        <li key={c.id} className="flex gap-2 t-small">
          <span aria-hidden="true" className={cn('font-bold w-4 flex-shrink-0', c.ok ? 'text-ink-3' : 'text-ink')}>{c.ok ? '✓' : c.level === 'error' ? '✕' : '!'}</span>
          <span className={cn('break-words min-w-0', c.ok ? 'text-ink-2' : 'text-ink font-medium')}>{c.message}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Setup({ onDone }) {
  const [step, setStep] = useState(0);
  const [found, setFound] = useState(null);
  const [detectError, setDetectError] = useState(false);
  const [garden, setGarden] = useState({ siteName: '', lat: '', lng: '' });
  const [people, setPeople] = useState([]);
  const [ebird, setEbird] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const detect = async () => {
    setDetectError(false);
    try {
      const r = await fetch('/api/setup/detect');
      if (!r.ok) throw new Error();
      const d = await r.json();
      setFound(d);
      setGarden((g) => ({ siteName: g.siteName, lat: g.lat || (d.lat ?? ''), lng: g.lng || (d.lng ?? '') }));
    } catch {
      setDetectError(true);
    }
  };
  useEffect(() => { detect(); }, []);

  const lat = Number.parseFloat(garden.lat);
  const lng = Number.parseFloat(garden.lng);
  const locationOk = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
  const peopleOk = people.every((p) => p.name.trim());
  const canNext = [Boolean(found?.ok), locationOk, peopleOk, true, true][step];

  const finish = async () => {
    setSaving(true);
    setError(null);
    try {
      const r = await fetch('/api/setup/finish', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ siteName: garden.siteName, lat, lng, spotters: people, ebird: ebird ?? undefined }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || 'Could not save. Try again.'); setSaving(false); return; }
      // The dashboard takes over the same address a moment later; the gate polls until it answers
      setTimeout(onDone, 1500);
    } catch {
      setError('Could not reach Birdy. Try again.');
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-page px-4 py-8">
      <div className="max-w-xl mx-auto">
        <p className="t-eyebrow text-ink-3 mb-2">Setting up Birdy</p>
        <Progress step={step} />
        <Card>
          {step === 0 && (
            <>
              <Card.Eyebrow>Step 1 of 5</Card.Eyebrow>
              <Card.Takeaway>{!found ? 'Looking for BirdNET-Pi' : found.ok ? 'Found your BirdNET-Pi' : "BirdNET-Pi needs a change first"}</Card.Takeaway>
              {!found && !detectError && <div className="skeleton h-24 rounded-xl mt-3" />}
              {detectError && <p className="t-small text-ink mt-3">Could not reach Birdy on the Pi.</p>}
              {found && <CheckList checks={found.checks} />}
              {found && !found.ok && <p className="t-small text-ink-2 mt-4">Make the change marked ✕, then check again. Birdy only reads from BirdNET-Pi; it never changes it.</p>}
              {(detectError || (found && !found.ok)) && <button type="button" className="trail-btn trail-btn-outline mt-4" onClick={detect}>Check again</button>}
            </>
          )}
          {step === 1 && (
            <>
              <Card.Eyebrow>Step 2 of 5</Card.Eyebrow>
              <Card.Takeaway>Your garden</Card.Takeaway>
              <div className="mt-4"><GardenFields value={garden} onChange={setGarden} /></div>
              {!locationOk && <p className="t-small text-ink mt-3">Enter the garden's latitude and longitude to carry on.</p>}
            </>
          )}
          {step === 2 && (
            <>
              <Card.Eyebrow>Step 3 of 5</Card.Eyebrow>
              <Card.Takeaway>Who's watching?</Card.Takeaway>
              <p className="t-small text-ink-2 mt-2 mb-2">Add the people who will tap Spotted when they see a bird, and play the Learning quizzes. You can skip this and add them later in Settings.</p>
              <PeopleFields value={people} onChange={setPeople} />
            </>
          )}
          {step === 3 && (
            <>
              <Card.Eyebrow>Step 4 of 5 · optional</Card.Eyebrow>
              <Card.Takeaway>Know which birds are likely</Card.Takeaway>
              <p className="t-small text-ink-2 mt-2 mb-4">BirdNET sometimes names a bird that would never be in your garden. With a free eBird key, Birdy checks each one against what birders report near you and holds back the unlikely ones. Without it, everything BirdNET hears is shown. You can add it later.</p>
              <EbirdFields value={ebird} onChange={setEbird} lat={lat} lng={lng} testUrl="/api/setup/ebird-test" />
            </>
          )}
          {step === 4 && (
            <>
              <Card.Eyebrow>Step 5 of 5</Card.Eyebrow>
              <Card.Takeaway>Ready to go</Card.Takeaway>
              <ul className="t-small text-ink-2 mt-3 space-y-1.5">
                <li><b className="text-ink">{garden.siteName.trim() || 'Our garden'}</b> at {lat.toFixed(4)}, {lng.toFixed(4)}</li>
                <li>{found?.detections ? `${found.detections.toLocaleString('en-GB')} detections since ${found.firstDate}` : 'No detections yet'}</li>
                <li>{people.length ? `${people.length} ${people.length === 1 ? 'person' : 'people'}: ${people.map((p) => p.name.trim()).join(', ')}` : 'No people added yet'}</li>
                <li>{ebird?.county ? `eBird on (${ebird.countyName})` : 'eBird off'}</li>
              </ul>
              <p className="t-small text-ink-2 mt-4">Birdy will now read your detections and work out your garden's seasons. That takes a minute or two.{ebird?.county ? ' Fetching four years of eBird history takes a few hours in the background; the likelihood filter sharpens as it arrives.' : ''}</p>
              {error && <p className="t-small text-ink font-medium mt-3" role="alert">{error}</p>}
            </>
          )}

          <div className="flex items-center justify-between mt-6">
            {step > 0 ? <button type="button" className="trail-btn trail-btn-outline" disabled={saving} onClick={() => setStep(step - 1)}>Back</button> : <span />}
            {step < 4
              ? <button type="button" className="trail-btn trail-btn-primary" disabled={!canNext} onClick={() => setStep(step + 1)}>{step === 2 && people.length === 0 ? 'Skip' : step === 3 && !ebird?.county ? 'Skip' : 'Next'}</button>
              : <button type="button" className="trail-btn trail-btn-primary" disabled={saving} onClick={finish}>{saving ? 'Starting Birdy' : 'Start Birdy'}</button>}
          </div>
        </Card>
      </div>
    </div>
  );
}
