/**
 * Share the recording that's in the player, as a file: friends and family can't reach Birdy
 * (it's on the home network), so a link would be no use to them.
 *
 * Opening the menu fetches the MP3 (a clip is ~100 KB), so by the time
 * "Send" is tapped the file is in hand: iOS drops the tap's permission to share across an await.
 * "Send…" opens the system share sheet (Messages, WhatsApp, Mail, AirDrop) wherever the browser
 * can share files (needs HTTPS: Tailscale or the PWA); "Download" works everywhere.
 */

import { useEffect, useRef, useState } from 'react';
import { describeRecording, recordingUrl } from '../../share/recording';

export default function RecordingShareMenu({ track, onClose }) {
  const info = describeRecording(track);
  const url = recordingUrl(track);
  const [file, setFile] = useState(null);
  const [blobUrl, setBlobUrl] = useState(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState(null);
  const ref = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!url || !info) return undefined;
    const ctrl = new AbortController();
    let made = null;
    setFile(null);
    setError(null);
    fetch(url, { signal: ctrl.signal })
      .then((res) => {
        if (!res.ok) throw new Error(res.status === 404 ? 'the recording has gone' : `HTTP ${res.status}`);
        const type = res.headers.get('content-type') || '';
        if (!type.startsWith('audio/')) throw new Error('not an audio file');
        return res.blob();
      })
      .then((blob) => {
        const f = new File([blob], info.filename, { type: 'audio/mpeg' });
        made = URL.createObjectURL(f);
        setFile(f);
        setBlobUrl(made);
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message); });
    return () => {
      ctrl.abort();
      if (made) URL.revokeObjectURL(made);
    };
    // info.filename stands for info; url for the track
  }, [url, info?.filename]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close on Escape or a tap outside the menu
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current(); };
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, []);

  if (!info) return null;

  const canSend = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] });

  // Called straight from the tap, with the file already fetched
  const send = () => {
    navigator.share({ files: [file], title: info.title })
      .then(() => onClose())
      .catch((err) => { if (err.name !== 'AbortError') setStatus(`Couldn't share (${err.message})`); });
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Share recording"
      className="absolute bottom-full right-0 mb-2 w-72 max-w-full bg-surface text-ink rounded-card shadow-elevated ring-1 ring-line p-3 animate-fade-in z-20"
      onClick={(e) => e.stopPropagation()}
    >
      <p className="t-small font-medium text-ink truncate">Share recording</p>
      <p className="t-caption text-ink-3 truncate" title={info.filename}>{info.filename}</p>
      {file && <p className="t-caption text-ink-3">MP3 · {formatSize(file.size)}</p>}

      {error ? (
        <p className="t-small text-ink-2 mt-3" role="status">Couldn't get the file ({error}).</p>
      ) : (
        <div className="flex gap-2 mt-3">
          {canSend && (
            <button type="button" className="trail-btn trail-btn-primary flex-1 justify-center" onClick={send}>Send…</button>
          )}
          <a
            href={blobUrl || undefined}
            download={info.filename}
            onClick={() => setStatus('Downloaded')}
            className={`trail-btn flex-1 justify-center ${canSend ? 'trail-btn-outline' : 'trail-btn-primary'} ${!blobUrl ? 'pointer-events-none opacity-50' : ''}`}
            aria-disabled={!blobUrl}
          >
            {blobUrl ? 'Download' : 'Getting file…'}
          </a>
        </div>
      )}
      {status && <p className="t-caption text-ink-3 mt-2" role="status">{status}</p>}
    </div>
  );
}

function formatSize(bytes) {
  return bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}
