/**
 * The bell in the top bar and its panel: birds of note (backend/services/notifications.js) for
 * the whole household. The badge is the unread count, polled every minute while the tab is
 * visible and mirrored on the home-screen icon where the browser allows (Badging API).
 * Tapping an item marks it read and opens the species; "Mark all read" clears the lot.
 * A summary push opens the app at /?notifications=open, which opens this panel.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MdNotificationsNone, MdNotifications, MdFiberNew, MdAutoAwesome, MdFlightLand, MdNotificationsActive, MdClose,
} from 'react-icons/md';
import AudioPlayer from './AudioPlayer';
import BirdImage from './BirdImage';
import { usePolledJson } from '../hooks/usePolledJson';
import { navigateUrl } from '../router';
import { KIND_LABEL, NOTIFICATIONS_EVENT, relativeTime, groupByDay, bellLabel } from '../notifications/model';
import { cn } from '../utils/cn';

const KIND_ICON = { new: MdFiberNew, unusual: MdAutoAwesome, back: MdFlightLand, watched: MdNotificationsActive };

function setIconBadge(count) {
  try {
    if (count > 0) navigator.setAppBadge?.(count)?.catch?.(() => {});
    else navigator.clearAppBadge?.()?.catch?.(() => {});
  } catch { /* not supported */ }
}

async function postRead(body) {
  const r = await fetch('/api/notifications/read', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${r.status}`);
  window.dispatchEvent(new Event(NOTIFICATIONS_EVENT));
  return r.json();
}

function Item({ n, onOpen }) {
  const Icon = KIND_ICON[n.kind] || MdNotificationsActive;
  return (
    <li className={cn('relative flex items-start gap-3 px-4 py-3', !n.read && 'bg-accent-soft/40')}>
      <button type="button" onClick={() => onOpen(n)} className="flex items-start gap-3 flex-1 min-w-0 text-left">
        <span className="relative w-10 h-10 flex-shrink-0">
          <BirdImage scientificName={n.scientificName} size="fill" />
          <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-surface text-accent flex items-center justify-center shadow-card">
            <Icon className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('block text-[15px] text-ink leading-snug', n.read ? 'font-medium' : 'font-semibold')}>{n.title}</span>
          <span className="block t-small text-ink-2 leading-snug">{n.body}</span>
          <span className="block t-caption text-ink-3 mt-0.5">{KIND_LABEL[n.kind] || n.kind} · {relativeTime(n.createdAt)}</span>
        </span>
      </button>
      <span className="flex items-center gap-1 flex-shrink-0">
        {n.fileName && <AudioPlayer fileName={n.fileName} commonName={n.commonName} scientificName={n.scientificName} />}
        {!n.read && <span className="w-2 h-2 rounded-full bg-accent" aria-label="Unread" />}
      </span>
    </li>
  );
}

function Panel({ onClose, buttonRef, onChanged }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [more, setMore] = useState(false);
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const load = useCallback(async (before = null) => {
    try {
      const r = await fetch(`/api/notifications?limit=30${before ? `&before=${before}` : ''}`);
      if (!r.ok) throw new Error(`${r.status}`);
      const data = await r.json();
      setList((cur) => (before ? [...(cur || []), ...data.notifications] : data.notifications));
      setMore(data.notifications.length === 30);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const onDown = (e) => {
      if (buttonRef.current?.contains(e.target)) return;
      if (panelRef.current && !panelRef.current.contains(e.target)) onCloseRef.current();
    };
    const onKey = (e) => { if (e.key === 'Escape') onCloseRef.current(); };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey); };
  }, [buttonRef]);

  const open = (n) => {
    if (!n.read) {
      setList((cur) => cur.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      postRead({ ids: [n.id] }).then(onChanged).catch(() => {});
    }
    onClose();
    navigateUrl(n.url);
  };
  const readAll = () => {
    setList((cur) => cur.map((x) => ({ ...x, read: true })));
    postRead({ all: true }).then(onChanged).catch(() => load());
  };
  const go = (url) => { onClose(); navigateUrl(url); };

  const unread = list?.some((n) => !n.read);
  return (
    <>
      <div className="fixed inset-0 z-40 sm:hidden bg-black/20" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-label="Notifications"
        className="fixed sm:absolute left-0 right-0 sm:left-auto sm:right-0 top-16 sm:top-auto sm:mt-2 mx-4 sm:mx-0 w-auto sm:w-[26rem] bg-surface rounded-card shadow-elevated border border-line z-50 max-h-[80vh] overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-line">
          <p className="t-title text-ink">Notifications</p>
          <div className="flex items-center gap-1">
            {unread && (
              <button type="button" onClick={readAll} className="t-small font-medium text-accent hover:underline px-2 py-1">Mark all read</button>
            )}
            <button type="button" onClick={onClose} className="p-1.5 rounded-full text-ink-3 hover:text-ink hover:bg-sunken" aria-label="Close notifications">
              <MdClose className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {!list && !error && <div className="p-4 space-y-3"><div className="skeleton h-12 rounded-md" /><div className="skeleton h-12 rounded-md" /></div>}
          {error && !list && (
            <div className="p-4 flex items-center justify-between gap-3" role="alert">
              <p className="t-small text-ink-2">Couldn't load notifications ({error}).</p>
              <button type="button" className="trail-btn trail-btn-outline" onClick={() => load()}>Retry</button>
            </div>
          )}
          {list && list.length === 0 && (
            <div className="px-4 py-10 text-center">
              <MdNotificationsNone className="w-10 h-10 text-ink-3 mx-auto mb-2" aria-hidden="true" />
              <p className="font-medium text-ink">Nothing yet</p>
              <p className="t-small text-ink-2 mt-1 max-w-xs mx-auto">
                Birds back after a while, new or unusual ones, and the birds on your watchlist will show up here.
              </p>
            </div>
          )}
          {list && list.length > 0 && groupByDay(list).map((g) => (
            <section key={g.label}>
              <p className="t-eyebrow text-ink-3 px-4 pt-3 pb-1">{g.label}</p>
              <ul className="divide-y divide-line">
                {g.items.map((n) => <Item key={n.id} n={n} onOpen={open} />)}
              </ul>
            </section>
          ))}
          {more && (
            <div className="p-3 text-center">
              <button type="button" className="trail-btn trail-btn-outline" onClick={() => load(list[list.length - 1].id)}>Show older</button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-line bg-sunken">
          <button type="button" onClick={() => go('/watchlist')} className="t-small font-medium text-ink-2 hover:text-ink">Watchlist</button>
          <button type="button" onClick={() => go('/watchlist#notifications')} className="t-small font-medium text-ink-2 hover:text-ink">Notification settings</button>
        </div>
      </div>
    </>
  );
}

export default function NotificationCentre() {
  const { data, reload } = usePolledJson('/api/notifications/unread', { pollMs: 60_000 });
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const unread = data?.count ?? 0;

  useEffect(() => { if (data) setIconBadge(unread); }, [data, unread]);

  // Another bell (or the service worker, after a tap) changed read state
  useEffect(() => {
    window.addEventListener(NOTIFICATIONS_EVENT, reload);
    return () => window.removeEventListener(NOTIFICATIONS_EVENT, reload);
  }, [reload]);

  // Opened from a summary notification: /?notifications=open
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('notifications') !== 'open') return;
    setOpen(true);
    params.delete('notifications');
    const q = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash}`);
  }, []);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn('relative p-2 rounded-lg transition-colors', open ? 'text-ink bg-sunken' : 'text-ink-2 hover:text-ink hover:bg-sunken')}
        aria-label={bellLabel(unread)}
        aria-expanded={open}
        title="Notifications"
      >
        {unread > 0 ? <MdNotifications className="w-6 h-6" /> : <MdNotificationsNone className="w-6 h-6" />}
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 bg-accent text-on-accent text-xs font-semibold rounded-full min-w-[20px] h-5 px-1 flex items-center justify-center tabular">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && <Panel onClose={() => setOpen(false)} buttonRef={buttonRef} onChanged={reload} />}
    </div>
  );
}
