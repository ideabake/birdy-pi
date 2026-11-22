/**
 * "Spotted": log that one of you saw this bird with your own eyes. Tap it and a drop-down menu
 * asks who saw it; picking a person logs straight away (time now, or `date`/`time` for a past
 * day). Picking more people adds them to the same sighting; picking a ticked one takes them off.
 * Undo in the menu removes the sighting. The menu floats over the page (a portal), so it never
 * moves the chips around it or gets clipped by the hero card. `tone="field"` is for the dark heroes.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../utils/cn';
import SpotterAvatar from './ui/SpotterAvatar';
import { formatTime } from '../charts/format';
import { loadSpotters, logSighting, updateSighting, removeSighting, namesOf, toggleSpotter, spotterToken } from '../sightings/model';

const MENU_WIDTH = 224;
const GAP = 8;

function EyeIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" />
      <circle cx="12" cy="12" r="3" strokeWidth={2} />
    </svg>
  );
}

function CheckIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
    </svg>
  );
}

/** Where the menu goes: under the button (above it if there's no room), kept inside the window. */
function placeMenu(button, menu) {
  const r = button.getBoundingClientRect();
  const h = menu?.offsetHeight ?? 200;
  const left = Math.min(Math.max(GAP, r.left), window.innerWidth - MENU_WIDTH - GAP);
  const below = r.bottom + GAP;
  const top = below + h > window.innerHeight - GAP && r.top - GAP - h > GAP ? r.top - GAP - h : below;
  return { top, left };
}

export default function SpottedButton({ scientificName, commonName, date, time, tone = 'field', className }) {
  const [open, setOpen] = useState(false);
  const [spotters, setSpotters] = useState([]);
  const [sighting, setSighting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [pos, setPos] = useState(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  // A different bird on the hero card: start afresh
  useEffect(() => {
    setOpen(false);
    setSighting(null);
    setError(null);
  }, [scientificName, date]);

  useEffect(() => { loadSpotters().then(setSpotters).catch(() => {}); }, []);

  const reposition = useCallback(() => {
    if (buttonRef.current) setPos(placeMenu(buttonRef.current, menuRef.current));
  }, []);

  // Place the menu once it has rendered (its height decides above or below), and follow scrolling
  useLayoutEffect(() => {
    if (!open) return undefined;
    reposition();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, reposition, spotters.length, !!sighting, !!error]);

  // Close on a tap outside or Escape
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (menuRef.current?.contains(e.target) || buttonRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggleOpen = async () => {
    setError(null);
    if (open) return setOpen(false);
    setOpen(true);
    if (!spotters.length) {
      try { setSpotters(await loadSpotters()); } catch { setError("Couldn't load who's spotting"); }
    }
  };

  const pick = async (id) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!sighting) {
        const body = { scientificName, commonName, spotters: [id] };
        if (date) body.date = date;
        if (time) body.time = formatTime(time);
        setSighting(await logSighting(body));
      } else {
        const next = toggleSpotter(sighting.spotters, id);
        if (next) setSighting(await updateSighting(sighting.id, { spotters: next }));
        else {
          await removeSighting(sighting.id);
          setSighting(null);
        }
      }
    } catch (e) {
      setError(e.message || "Couldn't save");
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    if (!sighting || busy) return;
    setBusy(true);
    try {
      await removeSighting(sighting.id);
      setSighting(null);
      setOpen(false);
    } catch (e) {
      setError(e.message || "Couldn't undo");
    } finally {
      setBusy(false);
    }
  };

  const field = tone === 'field';
  const logged = !!sighting;
  const pill = cn(
    'inline-flex items-center gap-2 rounded-full font-semibold transition-colors px-3 py-1.5 text-sm',
    field ? 'bg-white text-field hover:bg-white/90' : 'bg-accent text-on-accent hover:bg-accent-strong',
  );

  const menu = open && createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label="Who saw it?"
      style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: MENU_WIDTH }}
      className="z-50 rounded-xl bg-surface text-ink border border-line shadow-lg p-1.5 text-sm"
    >
      <p className="t-eyebrow text-ink-3 px-2.5 pt-1.5 pb-1">{logged ? `Spotted at ${formatTime(sighting.time)}` : 'Who saw it?'}</p>
      {spotters.map((s) => {
        const chosen = sighting?.spotters.includes(s.id);
        return (
          <button
            key={s.id}
            type="button"
            role="menuitemcheckbox"
            aria-checked={!!chosen}
            onClick={() => pick(s.id)}
            disabled={busy}
            className={cn(
              'w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-sunken',
              chosen && 'font-semibold',
              busy && 'opacity-60',
            )}
          >
            <SpotterAvatar spotter={s} token={spotterToken(spotters, s.id)} size="sm" />
            <span className="flex-1">{s.name}</span>
            {chosen && <CheckIcon className="w-4 h-4 text-accent" />}
          </button>
        );
      })}
      {error && <p className="px-2.5 py-1.5 text-live" role="alert">{error}</p>}
      {logged && (
        <div className="flex items-center justify-between border-t border-line mt-1.5 pt-1.5 px-1">
          <button type="button" onClick={undo} disabled={busy} className="rounded-lg px-1.5 py-1.5 text-ink-2 hover:text-live">Undo</button>
          <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-2.5 py-1.5 font-semibold text-accent hover:bg-sunken">Done</button>
        </div>
      )}
    </div>,
    document.body,
  );

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggleOpen}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(pill, className)}
        title={logged ? `Spotted by ${namesOf(sighting.spotters, spotters)} at ${formatTime(sighting.time)}` : 'Log that you saw it'}
      >
        <EyeIcon className="w-4 h-4" />
        {logged ? 'Spotted' : 'Spotted?'}
        {logged && (
          <span className="flex -space-x-1.5 -mr-1">
            {sighting.spotters.map((id) => (
              <SpotterAvatar
                key={id}
                spotter={spotters.find((s) => s.id === id) ?? { id, name: id }}
                token={spotterToken(spotters, id)}
                size="xs"
                className={cn('ring-2', field ? 'ring-white' : 'ring-accent')}
              />
            ))}
          </span>
        )}
      </button>
      {menu}
    </>
  );
}
