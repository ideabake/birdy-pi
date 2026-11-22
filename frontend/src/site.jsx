/**
 * What the whole app needs to know about this household's Birdy, from GET /api/config:
 * the garden's name, who's watching, the eBird county and which optional features are on.
 *
 * SiteGate decides what to show before any page loads: the setup wizard when Birdy has no
 * settings yet, a "getting ready" screen while the first copy of BirdNET-Pi's detections is made,
 * otherwise the app with the config in context (useSite()).
 */

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import Setup from './pages/Setup';

const FALLBACK = { configured: true, ready: true, siteName: 'Birdy', spotters: [], features: {}, county: null };
const SiteContext = createContext({ ...FALLBACK, reload: () => {} });

export function useSite() {
  return useContext(SiteContext);
}

function Shell({ children }) {
  return (
    <div className="min-h-screen bg-page flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md text-center">{children}</div>
    </div>
  );
}

/** Shown after setup, and after a restart, until the detections copy and first build are done. */
function GettingReady({ sync }) {
  const total = sync?.total ?? null;
  const copied = sync?.copied ?? 0;
  const pct = total ? Math.min(100, Math.round((copied / total) * 100)) : null;
  return (
    <Shell>
      <p className="t-eyebrow text-ink-3">Birdy</p>
      <h1 className="t-takeaway text-ink mt-2">Getting your garden ready</h1>
      <p className="t-small text-ink-2 mt-3">
        {total === null ? 'Starting up.' : copied < total
          ? `Reading BirdNET-Pi's detections: ${copied.toLocaleString('en-GB')} of ${total.toLocaleString('en-GB')}.`
          : 'Working out seasons, arrivals and what is usual here. This takes a minute the first time.'}
      </p>
      <div className="mt-5 h-2 rounded-full bg-sunken overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
        <div className="h-full bg-accent transition-all" style={{ width: `${pct ?? 5}%` }} />
      </div>
      {sync?.lastError && <p className="t-caption text-ink-3 mt-4">BirdNET-Pi's database was busy; trying again shortly.</p>}
    </Shell>
  );
}

export function SiteGate({ children }) {
  const [config, setConfig] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/config');
      if (!r.ok) throw new Error(String(r.status));
      setConfig(await r.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Poll while there is nothing to show yet (server restarting, or the first copy running)
  const waiting = failed || (config?.configured && !config.ready);
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [waiting, load]);

  if (!config) {
    return (
      <Shell>
        {failed
          ? <><h1 className="t-takeaway text-ink">Waiting for Birdy</h1><p className="t-small text-ink-2 mt-3">The server isn't answering yet. This page will carry on by itself when it does.</p></>
          : <div className="skeleton h-24 rounded-2xl" />}
      </Shell>
    );
  }
  if (!config.configured) return <Setup onDone={load} />;
  if (!config.ready) return <GettingReady sync={config.sync} />;
  return <SiteContext.Provider value={{ ...FALLBACK, ...config, reload: load }}>{children}</SiteContext.Provider>;
}
