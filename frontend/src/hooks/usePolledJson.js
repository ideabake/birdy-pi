/**
 * Fetch JSON, optionally re-fetching every `pollMs` while the tab is visible.
 * Keeps the last good data when a refresh fails (DESIGN_SYSTEM.md, section 6: never replace
 * the page with an error), and exposes `error` and `updatedAt` for a quiet status line.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export function usePolledJson(url, { pollMs = 0 } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const urlRef = useRef(url);
  urlRef.current = url;

  const load = useCallback(async () => {
    if (!urlRef.current) return;
    const requested = urlRef.current;
    try {
      const r = await fetch(requested);
      if (!r.ok) throw new Error(`${r.status}`);
      const json = await r.json();
      if (requested !== urlRef.current) return; // a newer request superseded this one
      setData(json);
      setError(null);
      setUpdatedAt(new Date());
    } catch (e) {
      if (requested === urlRef.current) setError(e.message || 'failed');
    }
  }, []);

  useEffect(() => {
    setData(null);
    setError(null);
    if (!url) return undefined;
    load();
    if (!pollMs) return undefined;
    let timer = null;
    const start = () => { if (!timer) timer = setInterval(load, pollMs); };
    const stop = () => { clearInterval(timer); timer = null; };
    const onVisibility = () => {
      if (document.hidden) stop();
      else { load(); start(); }
    };
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => { stop(); document.removeEventListener('visibilitychange', onVisibility); };
  }, [url, pollMs, load]);

  return { data, error, updatedAt, reload: load };
}
