export type Route = 'home' | 'watch' | 'shorts' | 'subscriptions' | 'history' | 'playlist' | 'playlists' | 'downloads' | 'channel' | 'post' | 'other';

export function routeOf(path: string): Route {
  if (path === '/') return 'home';
  // /live/<id> and /@name/live play a stream in the watch page.
  if (path === '/watch' || path.startsWith('/live/') || /^\/(@|channel\/|c\/|user\/)[^/]+\/live$/.test(path)) return 'watch';
  if (path.startsWith('/shorts/')) return 'shorts'; // the Shorts player (only reachable with `shorts` off)
  if (path === '/feed/subscriptions') return 'subscriptions';
  if (path === '/feed/history') return 'history';
  if (path === '/playlist') return 'playlist';
  if (path === '/feed/playlists') return 'playlists';
  if (path === '/feed/downloads') return 'downloads';
  if (path.startsWith('/post/')) return 'post'; // a channel post with its comments
  if (/^\/(@|channel\/|c\/|user\/)/.test(path)) return 'channel';
  return 'other';
}

export const shortsId = (path: string) => path.match(/^\/shorts\/([\w-]{11})/)?.[1];

/**
 * For features on several routes (the loader keeps them running across those): runs `fn` now and again whenever the
 * route changes, aborting the last run's signal first.
 */
export function eachRoute(signal: AbortSignal, fn: (route: Route, signal: AbortSignal) => void): void {
  let last: Route | undefined;
  let run: AbortController | undefined;
  const start = () => {
    const route = routeOf(location.pathname);
    if (route === last) return;
    last = route;
    run?.abort();
    run = new AbortController();
    fn(route, AbortSignal.any([signal, run.signal]));
  };
  start();
  document.addEventListener('kyt:navigate', start, { signal });
}

export function onRoute(cb: (route: Route) => void): void {
  let last = location.href;
  const fire = () => {
    if (location.href === last) return;
    last = location.href;
    const route = routeOf(location.pathname);
    cb(route);
    document.dispatchEvent(new CustomEvent('kyt:navigate', { detail: { route } }));
  };
  // Back/Forward fire yt-navigate-finish too. No popstate: it fires before YouTube swaps the page, so features would
  // run against the old one and the real finish would be dropped as a repeat.
  document.addEventListener('yt-navigate-finish', fire);
}
