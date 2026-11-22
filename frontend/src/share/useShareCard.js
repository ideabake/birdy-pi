/**
 * Renders a share card on the server and keeps the latest PNG. Requests are debounced while the
 * options change, and a slow response for an old request never replaces a newer one.
 */

import { useEffect, useRef, useState } from 'react';

export function useShareCard(request, { enabled = true, delayMs = 250 } = {}) {
  const [state, setState] = useState({ blob: null, url: null, loading: false, error: null });
  const seq = useRef(0);
  const urlRef = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const key = enabled && request ? JSON.stringify(request) : null;

  useEffect(() => {
    if (!key) return undefined;
    const id = ++seq.current;
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/share/card', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: key, signal: ctrl.signal,
        });
        if (!res.ok || !(res.headers.get('content-type') || '').startsWith('image/png')) {
          const msg = await res.json().then((j) => j.error).catch(() => null);
          throw new Error(msg || `HTTP ${res.status}`);
        }
        const blob = await res.blob();
        if (id !== seq.current) return;
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = URL.createObjectURL(blob);
        setState({ blob, url: urlRef.current, loading: false, error: null });
      } catch (err) {
        if (err.name === 'AbortError' || id !== seq.current) return;
        setState((s) => ({ ...s, loading: false, error: err.message }));
      }
    }, delayMs);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [key, delayMs, attempt]);

  // Free the last image when the sheet goes away
  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
}
