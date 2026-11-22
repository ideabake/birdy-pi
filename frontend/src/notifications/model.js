/**
 * Words for the notification centre (components/NotificationCentre.jsx), from /api/notifications.
 */

import { formatDate } from '../charts/format';
import { localDate } from '../utils/localDate';

export const KIND_LABEL = {
  new: 'New for the garden',
  unusual: 'Unusual',
  back: 'Back',
  watched: 'Watchlist',
};

/** Fired on window when read state changes, so every bell refreshes at once */
export const NOTIFICATIONS_EVENT = 'birdy-notifications-changed';

/** "Just now", "5 min ago", "3 h ago", "Yesterday", "12 Nov" */
export function relativeTime(iso, now = new Date()) {
  const at = new Date(iso);
  const mins = Math.floor((now - at) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const today = localDate(now);
  const day = localDate(at);
  if (day === today) return `${Math.floor(mins / 60)} h ago`;
  const yesterday = localDate(new Date(now.getTime() - 86_400_000));
  if (day === yesterday) return 'Yesterday';
  return formatDate(day, { today });
}

/** [{ label: 'Today' | 'Yesterday' | 'Earlier', items }] by the event's own date, newest first */
export function groupByDay(items, now = new Date()) {
  const today = localDate(now);
  const yesterday = localDate(new Date(now.getTime() - 86_400_000));
  const groups = [];
  for (const n of items) {
    const label = n.date === today ? 'Today' : n.date === yesterday ? 'Yesterday' : 'Earlier';
    const g = groups[groups.length - 1];
    if (g?.label === label) g.items.push(n);
    else groups.push({ label, items: [n] });
  }
  return groups;
}

/** The bell's accessible name */
export function bellLabel(unread) {
  if (!unread) return 'Notifications';
  return `Notifications, ${unread} unread`;
}

/** The VAPID public key (base64url) as the bytes pushManager.subscribe wants */
export function keyToBytes(base64url) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/**
 * Can this browser get pushes, and if not, why: 'ok', 'ios-browser' (iPhone Safari outside the
 * Home Screen app: push only works in the installed app), 'insecure' (plain HTTP), 'unsupported'.
 */
export function pushSupport({ ua = navigator.userAgent, standalone, secure = window.isSecureContext, hasPush } = {}) {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const installed = standalone ?? (navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches);
  const push = hasPush ?? ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
  if (!secure) return 'insecure';
  if (ios && !installed) return 'ios-browser';
  return push ? 'ok' : 'unsupported';
}

export const KIND_OPTIONS = [
  { key: 'watched', label: 'Watchlist birds', hint: 'The first time each day a belled bird is heard' },
  { key: 'back', label: 'Birds back', hint: 'Heard again after a month or more away' },
  { key: 'new', label: 'New for the garden', hint: 'Never detected here before' },
  { key: 'unusual', label: 'Unusual visitors', hint: 'Rarely reported locally at this time of year' },
];
