/**
 * URLs for every page, on the History API (no router library).
 *
 *   /                      today        /seasons               seasons
 *   /insights              trends (Insights)
 *   /watchlist             watchlist    /species/Turdus_merula species page
 *   /held-back             heldback     (species the likelihood check left out)
 *   /learn                 learn        /learn/round/doves     learnRound (unit id, or "review")
 *   /settings              settings     (the garden, who's watching, eBird)
 *
 * The backend serves index.html for any non-API path, so deep links and refresh work.
 * Back and Forward use the browser's own history.
 */

import { useEffect, useState } from 'react';

const VIEW_PATHS = { today: '/', trends: '/insights', seasons: '/seasons', heldback: '/held-back', watchlist: '/watchlist', learn: '/learn', settings: '/settings' };
const PATH_VIEWS = Object.fromEntries(Object.entries(VIEW_PATHS).map(([v, p]) => [p, v]));

/** Path for a route: { view }, { view: 'species', scientificName } or { view: 'learnRound', unit }. */
export function pathFor({ view, scientificName, unit }) {
  if (view === 'learnRound' && unit) return `/learn/round/${encodeURIComponent(unit)}`;
  if (view === 'species' && scientificName) return `/species/${encodeURIComponent(scientificName.replace(/ /g, '_'))}`;
  return VIEW_PATHS[view] ?? '/';
}

/** Route for a path. Unknown paths fall back to Today. */
export function routeFor(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  const m = path.match(/^\/species\/([^/]+)$/);
  if (m) {
    let sci;
    try { sci = decodeURIComponent(m[1]).replace(/_/g, ' '); } catch { sci = null; }
    if (sci) return { view: 'species', scientificName: sci };
  }
  const round = path.match(/^\/learn\/round\/([a-z0-9-]{1,40})$/);
  if (round) return { view: 'learnRound', unit: round[1] };
  return { view: PATH_VIEWS[path] ?? 'today' };
}

const EVENT = 'birdy-navigate';

/**
 * Go to a route. `state` rides along in history (e.g. a species' common name, so the page can
 * show it before its data arrives). Scrolls to the top of the new page.
 */
export function navigate(route, { replace = false, state = {} } = {}) {
  const path = pathFor(route);
  const same = path === window.location.pathname;
  if (replace || same) window.history.replaceState({ ...state, inApp: true }, '', path);
  else window.history.pushState({ ...state, inApp: true }, '', path);
  window.dispatchEvent(new Event(EVENT));
  if (!same) window.scrollTo(0, 0);
}

/**
 * Go to an in-app URL such as a notification's "/species/Turdus_merula" or "/watchlist#notifications".
 * A #hash scrolls to the element with that id once the page has rendered.
 */
export function navigateUrl(url) {
  let u;
  try { u = new URL(url, window.location.origin); } catch { return; }
  if (u.origin !== window.location.origin) return;
  navigate(routeFor(u.pathname));
  if (u.hash) {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${u.hash}`);
    setTimeout(() => document.getElementById(u.hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
  }
}

/** Back within the app if there is somewhere to go back to, else to `fallback`. */
export function goBack(fallback = { view: 'today' }) {
  if (window.history.state?.inApp && window.history.length > 1) window.history.back();
  else navigate(fallback, { replace: true });
}

/** The current route and its history state; re-renders on navigation and Back/Forward. */
export function useRoute() {
  const read = () => ({ ...routeFor(window.location.pathname), state: window.history.state ?? {} });
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => setRoute(read());
    window.addEventListener('popstate', update);
    window.addEventListener(EVENT, update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener(EVENT, update);
    };
  }, []);
  return route;
}
