/**
 * The form pieces shared by the setup wizard (pages/Setup.jsx) and Settings (pages/Settings.jsx):
 * the garden's name and location, who's watching, and the optional eBird key.
 * Each takes its slice of the form and an onChange for that slice.
 */

import { useRef, useState } from 'react';
import { cn } from '../../utils/cn';
import SpotterAvatar from '../ui/SpotterAvatar';

export const inputClass = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none';

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="t-small font-semibold text-ink">{label}</span>
      {hint && <span className="block t-caption text-ink-3 mt-0.5">{hint}</span>}
      <span className="block mt-1.5">{children}</span>
    </label>
  );
}

export function GardenFields({ value, onChange }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  return (
    <div className="space-y-4">
      <Field label="What shall we call it?" hint="Shown at the top of share cards. For example: The Old Orchard.">
        <input className={inputClass} value={value.siteName} onChange={set('siteName')} maxLength={40} placeholder="Our garden" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Latitude"><input className={inputClass} inputMode="decimal" value={value.lat} onChange={set('lat')} placeholder="51.5074" /></Field>
        <Field label="Longitude"><input className={inputClass} inputMode="decimal" value={value.lng} onChange={set('lng')} placeholder="-0.1278" /></Field>
      </div>
      <p className="t-caption text-ink-3">
        The location sets sunrise, the weather and which birds are likely. Four decimal places is plenty. To find yours, press and hold
        your garden in a maps app and copy the two numbers.
      </p>
    </div>
  );
}

/** Shrink a chosen photo to a small square JPEG so it stores and loads quickly. */
function toAvatarDataUrl(file, size = 256) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a picture')); };
    img.src = url;
  });
}

function PersonRow({ person, onChange, onRemove }) {
  const fileRef = useRef(null);
  const [error, setError] = useState(null);
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { onChange({ ...person, avatar: await toAvatarDataUrl(file) }); setError(null); } catch (err) { setError(err.message); }
  };
  return (
    <li className="py-3 border-b border-line last:border-0">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => fileRef.current?.click()} aria-label={`Choose a photo for ${person.name || 'this person'}`} className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-ink">
          <SpotterAvatar spotter={{ name: person.name || '?', avatar: person.avatar }} size="lg" />
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pick} />
        <input className={cn(inputClass, 'flex-1 min-w-0')} value={person.name} maxLength={30} placeholder="Name" aria-label="Name"
          onChange={(e) => onChange({ ...person, name: e.target.value })} />
        <button type="button" onClick={onRemove} className="t-small text-ink-3 hover:text-ink px-1" aria-label={`Remove ${person.name || 'this person'}`}>Remove</button>
      </div>
      <label className="flex items-center gap-2 mt-2 ml-14 t-small text-ink-2">
        <input type="checkbox" checked={person.child === true} onChange={(e) => onChange({ ...person, child: e.target.checked })} />
        A child (picture quizzes in Learning, no hearts)
      </label>
      {error && <p className="t-caption text-ink-3 ml-14 mt-1">{error}</p>}
    </li>
  );
}

export function PeopleFields({ value, onChange }) {
  const update = (i, p) => onChange(value.map((x, j) => (j === i ? p : x)));
  return (
    <div>
      {value.length > 0 && (
        <ul>
          {value.map((p, i) => (
            <PersonRow key={p.id ?? `new-${i}`} person={p} onChange={(np) => update(i, np)} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
          ))}
        </ul>
      )}
      <button type="button" className="trail-btn trail-btn-outline mt-3" disabled={value.length >= 12} onClick={() => onChange([...value, { name: '', child: false }])}>
        Add a person
      </button>
      <p className="t-caption text-ink-3 mt-3">Tap a circle to add a photo. Photos stay on your Pi.</p>
    </div>
  );
}

/**
 * eBird: `value` is null (off) or { apiKey, county, countyName, localRegion, hasKey }.
 * `testUrl` is the endpoint that checks a key and finds the county for (lat, lng).
 */
export function EbirdFields({ value, onChange, lat, lng, testUrl }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const test = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await fetch(testUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apiKey: key.trim() || undefined, lat: Number(lat), lng: Number(lng) }) });
      const d = await r.json();
      if (!r.ok || !d.ok) { setMessage(d.error || 'That did not work. Try again.'); return; }
      if (!d.county) { setMessage('The key works, but eBird has no hotspots within 15 km of that location. Check the latitude and longitude.'); return; }
      onChange({ apiKey: key.trim() || undefined, hasKey: true, county: d.county, countyName: d.countyName, localRegion: d.localRegion });
      setMessage(null);
    } catch {
      setMessage('Could not reach Birdy. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {value?.county ? (
        <div className="rounded-xl bg-sunken p-3">
          <p className="t-small text-ink"><b>eBird is on.</b> Your county is {value.countyName}.</p>
          <button type="button" className="t-small text-ink-3 hover:text-ink underline mt-1" onClick={() => { onChange(null); setKey(''); }}>Turn eBird off</button>
        </div>
      ) : (
        <>
          <ol className="t-small text-ink-2 list-decimal ml-5 space-y-1">
            <li>Open <a className="underline text-ink" href="https://ebird.org/api/keygen" target="_blank" rel="noreferrer">ebird.org/api/keygen</a> and sign in (a free eBird account).</li>
            <li>Fill in the short form. For "how will you use it", say a personal garden bird dashboard.</li>
            <li>Copy the key it gives you and paste it here.</li>
          </ol>
          <Field label="eBird key">
            <input className={inputClass} value={key} onChange={(e) => setKey(e.target.value)} placeholder={value?.hasKey ? 'Saved. Paste a new key to replace it.' : 'A dozen letters and numbers'} autoComplete="off" spellCheck={false} />
          </Field>
          <button type="button" className="trail-btn trail-btn-outline" disabled={busy || (!key.trim() && !value?.hasKey)} onClick={test}>
            {busy ? 'Checking' : 'Check the key'}
          </button>
        </>
      )}
      {message && <p className="t-small text-ink" role="alert">{message}</p>}
    </div>
  );
}
