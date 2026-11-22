/**
 * The share sheet: a preview of the card as an image, the shape (post or story), the look
 * (Field or Paper), any per-card choice (how many species, which fact), and Share / Save / Copy.
 * Share hands the PNG to the phone's share sheet; it needs HTTPS (Tailscale or the PWA),
 * so on plain-HTTP LAN only Save and Copy show.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MdClose, MdChevronLeft, MdChevronRight } from 'react-icons/md';
import { useShareCard } from '../../share/useShareCard';
import { cn } from '../../utils/cn';

const PREFS_KEY = 'birdy-share-prefs';
const SHAPES = [['portrait', 'Post 4:5'], ['story', 'Story 9:16']];
const LOOKS = [['field', 'Field'], ['paper', 'Paper']];

function readPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return { shape: p.shape === 'story' ? 'story' : 'portrait', look: p.look === 'paper' ? 'paper' : 'field' };
  } catch {
    return { shape: 'portrait', look: 'field' };
  }
}

function Segmented({ label, options, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex bg-sunken rounded-md p-1 gap-1">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            'flex-1 rounded-[6px] px-3 py-1.5 t-small font-medium transition-colors',
            value === v ? 'bg-surface text-ink shadow-card' : 'text-ink-2 hover:text-ink',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

export default function ShareSheet({ kind, variants, variantMode = 'segmented', initialVariant = 0, filename = 'birdy', heading = 'Share as image', onClose }) {
  const [prefs, setPrefs] = useState(readPrefs);
  const [variant, setVariant] = useState(Math.min(initialVariant, variants.length - 1));
  const [status, setStatus] = useState(null);
  const closeRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const data = variants[variant]?.data;
  const request = useMemo(() => (data ? { kind, shape: prefs.shape, look: prefs.look, data } : null), [kind, prefs, data]);
  const card = useShareCard(request);

  const file = useMemo(() => (card.blob ? new File([card.blob], `${filename}.png`, { type: 'image/png' }) : null), [card.blob, filename]);
  const canShare = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] });
  const canCopy = typeof window !== 'undefined' && 'ClipboardItem' in window && !!navigator.clipboard?.write;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, []);

  const update = (patch) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setStatus(null);
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* private mode: not remembered */ }
  };

  // Called straight from the tap with the image already in hand: iOS drops the gesture after an await
  const share = () => {
    navigator.share({ files: [file] }).catch((err) => {
      if (err.name !== 'AbortError') setStatus(`Couldn't share (${err.message})`);
    });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': card.blob })]);
      setStatus('Copied');
    } catch (err) {
      setStatus(`Couldn't copy (${err.message})`);
    }
  };

  const ratio = prefs.shape === 'story' ? '9 / 16' : '4 / 5';

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/40 animate-fade-in" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        className="relative w-full sm:max-w-md bg-surface rounded-t-card sm:rounded-card shadow-elevated animate-slide-up max-h-[100dvh] overflow-y-auto"
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
      >
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          <p className="t-title text-ink">{heading}</p>
          <button ref={closeRef} type="button" onClick={onClose} className="p-2 -mr-2 rounded-full text-ink-2 hover:text-ink hover:bg-sunken" aria-label="Close">
            <MdClose className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4">
          <div className="relative mx-auto bg-sunken rounded-md overflow-hidden" style={{ aspectRatio: ratio, maxHeight: '52dvh' }}>
            {card.url && (
              <img
                src={card.url}
                alt={variants[variant]?.alt || 'Share card preview'}
                className={cn('w-full h-full object-contain transition-opacity', card.loading && 'opacity-60')}
              />
            )}
            {!card.url && !card.error && <div className="skeleton absolute inset-0" />}
            {card.error && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
                <p className="t-small text-ink-2">Couldn't draw the card ({card.error}).</p>
                <button type="button" className="trail-btn trail-btn-outline" onClick={card.retry}>Retry</button>
              </div>
            )}
          </div>

          {variants.length > 1 && variantMode === 'stepper' && (
            <div className="flex items-center justify-between mt-3">
              <button type="button" className="p-2 rounded-full text-ink-2 hover:bg-sunken disabled:opacity-40" disabled={variant === 0} onClick={() => setVariant((v) => v - 1)} aria-label="Previous">
                <MdChevronLeft className="w-6 h-6" />
              </button>
              <p className="t-small text-ink-2 text-center truncate px-2">{variants[variant].label} <span className="text-ink-3">· {variant + 1} of {variants.length}</span></p>
              <button type="button" className="p-2 rounded-full text-ink-2 hover:bg-sunken disabled:opacity-40" disabled={variant === variants.length - 1} onClick={() => setVariant((v) => v + 1)} aria-label="Next">
                <MdChevronRight className="w-6 h-6" />
              </button>
            </div>
          )}

          <div className="space-y-2 mt-3">
            {variants.length > 1 && variantMode === 'segmented' && (
              <Segmented label="Content" options={variants.map((v, i) => [i, v.label])} value={variant} onChange={setVariant} />
            )}
            <Segmented label="Shape" options={SHAPES} value={prefs.shape} onChange={(shape) => update({ shape })} />
            <Segmented label="Look" options={LOOKS} value={prefs.look} onChange={(look) => update({ look })} />
          </div>

          <div className="flex gap-2 mt-4">
            {canShare && (
              <button type="button" className="trail-btn trail-btn-primary flex-1 justify-center" onClick={share} disabled={card.loading}>Share</button>
            )}
            <a
              href={card.url || undefined}
              download={`${filename}.png`}
              className={cn('trail-btn flex-1 justify-center', canShare ? 'trail-btn-outline' : 'trail-btn-primary', !card.url && 'pointer-events-none opacity-50')}
              aria-disabled={!card.url}
            >
              Save image
            </a>
            {canCopy && (
              <button type="button" className="trail-btn trail-btn-outline flex-1 justify-center" onClick={copy} disabled={!card.blob}>Copy</button>
            )}
          </div>
          <p className="t-caption text-ink-3 mt-2 min-h-[1rem]" role="status">{status}</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
