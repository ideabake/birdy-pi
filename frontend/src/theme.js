/**
 * Theme: 'light' | 'dark' | 'auto' (follow the system), stored per device.
 * Light is the default for now; the plan is to make 'auto' the default once dark mode has
 * been lived with for a while (docs/PLAN.md, phase 5 risks).
 *
 * index.html applies the stored theme before first paint with the same storage key, so there
 * is no flash; keep THEME_KEY in step with the inline script there.
 */

import { useEffect, useState } from 'react';

export const THEME_KEY = 'birdy-theme';
export const THEMES = ['light', 'dark', 'auto'];
const DEFAULT_THEME = 'light';

export function getStoredTheme() {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return THEMES.includes(t) ? t : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** The theme actually showing, resolving 'auto' against the system setting. */
export function resolvedTheme(theme) {
  if (theme !== 'auto') return theme;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function syncThemeColor() {
  // Browser chrome / status bar colour follows the page token
  const page = getComputedStyle(document.documentElement).getPropertyValue('--page').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && page) meta.setAttribute('content', `rgb(${page.split(/\s+/).join(',')})`);
}

const CHANGE_EVENT = 'birdy-theme-change';

export function applyTheme(theme) {
  const changed = document.documentElement.dataset.theme !== theme;
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* private mode: still applies */ }
  syncThemeColor();
  // Keep every theme control (header icon, phone menu) in step
  if (changed) window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: theme }));
}

/** [theme, setTheme] for a theme switch. All instances stay in sync. */
export function useTheme() {
  const [theme, setTheme] = useState(getStoredTheme);
  useEffect(() => {
    const onChange = (e) => setTheme(e.detail);
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, []);
  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'auto') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => syncThemeColor();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [theme]);
  return [theme, setTheme];
}
