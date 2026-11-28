/**
 * "Birdy version" on Settings: this version, whether a newer one is out, and a button that
 * installs it (backend/services/updates.js). The words come from src/updates/model.js.
 * It sits low on the page while there is nothing to do, and first when there is.
 * While an update runs the card polls every two seconds; the server restarts at the end, and
 * when it answers with a different version the page reloads to pick up the new frontend.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { MdCheck, MdContentCopy } from 'react-icons/md';
import Card from '../Card';
import { updateView } from '../../updates/model';

const OWN_PAGE = { 'X-Birdy': '1' };

export default function UpdateCard() {
  const [status, setStatus] = useState(null);
  const [starting, setStarting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState(null);
  const firstVersion = useRef(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/updates');
      if (!r.ok) return;
      const s = await r.json();
      if (typeof s?.enabled !== 'boolean') return; // an older server answering with the page
      setStatus(s);
    } catch { /* restarting: keep what is on screen and ask again */ }
  }, []);

  useEffect(() => { load(); }, [load]);

  const busy = starting || status?.state === 'installing' || status?.state === 'restarting';
  useEffect(() => {
    if (!busy) return undefined;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [busy, load]);

  // The server came back as another version: load its frontend
  useEffect(() => {
    if (!status?.current) return;
    if (firstVersion.current === null) firstVersion.current = status.current;
    else if (status.current !== firstVersion.current) window.location.reload();
  }, [status]);

  useEffect(() => {
    if (starting && status && status.state !== 'idle') setStarting(false);
  }, [starting, status]);

  const install = async () => {
    setNote(null);
    setStarting(true);
    try {
      const r = await fetch('/api/updates/install', { method: 'POST', headers: OWN_PAGE });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setNote(d.error || 'Could not start the update.'); setStarting(false); return; }
      setStatus(d);
    } catch { setNote('Could not start the update. Try again.'); setStarting(false); }
  };

  const check = async () => {
    setNote(null);
    setChecking(true);
    try {
      const r = await fetch('/api/updates/check', { method: 'POST', headers: OWN_PAGE });
      if (r.ok) setStatus(await r.json());
    } catch { setNote('Could not check. Try again.'); } finally { setChecking(false); }
  };

  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); setNote('Copied'); } catch { setNote('Select the command to copy it.'); }
  };

  const v = updateView(status);
  if (v.kind === 'hidden') return null;
  const lastStep = (v.steps?.length ?? 0) - 1;

  return (
    <Card className={v.kind === 'current' ? '' : 'order-first'}>
      <Card.Eyebrow info="Birdy looks for a newer version a few times a day. Updating keeps your settings, sightings, learning progress and kept recordings. If a new version won't start, Birdy goes back to the one before by itself.">Birdy version</Card.Eyebrow>
      <h3 className="t-takeaway text-ink">{v.title}</h3>
      {v.notice && <p className="t-small text-ink bg-sunken rounded-md px-3 py-2 mt-2" role="status">{v.notice}</p>}
      {v.body && <p className="t-small text-ink-2 mt-1">{v.body}</p>}

      {v.notes?.length > 0 && (
        <ul className="t-small text-ink-2 mt-2 list-disc pl-5 space-y-0.5">
          {v.notes.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}

      {v.kind === 'installing' && (
        <ol className="mt-3 space-y-1" aria-live="polite">
          {v.steps.map((step, i) => (
            <li key={`${i}-${step}`} className={`flex items-center gap-2 t-small ${i === lastStep ? 'text-ink font-medium' : 'text-ink-2'}`}>
              {i === lastStep
                ? <span className="w-4 h-4 flex items-center justify-center" aria-hidden="true"><span className="w-2 h-2 rounded-full bg-accent animate-pulse" /></span>
                : <MdCheck className="w-4 h-4 text-accent" aria-hidden="true" />}
              {step}
            </li>
          ))}
          {v.steps.length === 0 && <li className="t-small text-ink-2">Starting…</li>}
        </ol>
      )}

      {v.command && (
        <div className="flex items-center justify-between gap-2 bg-sunken rounded-md px-3 py-2 mt-2">
          <code className="t-small text-ink break-all">{v.command}</code>
          <button type="button" className="p-1.5 rounded-full text-ink-2 hover:text-ink" onClick={() => copy(v.command)} aria-label="Copy the command">
            <MdContentCopy className="w-4 h-4" />
          </button>
        </div>
      )}

      {(v.action || v.kind === 'current' || note) && (
        <div className="flex flex-wrap items-center gap-3 mt-4">
          {v.action && <button type="button" className="trail-btn trail-btn-primary" disabled={busy} onClick={install}>{v.action}</button>}
          {v.kind === 'current' && (
            <>
              <button type="button" className="trail-btn trail-btn-outline" disabled={checking} onClick={check}>{checking ? 'Checking…' : 'Check now'}</button>
              <span className="t-caption text-ink-3">{v.checked}</span>
            </>
          )}
          {note && <span className="t-small text-ink-2" role="status">{note}</span>}
        </div>
      )}
    </Card>
  );
}
