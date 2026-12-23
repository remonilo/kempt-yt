import type { Feature } from '../../core/feature.ts';
import { el, keep, waitFor } from '../../core/dom.ts';
import { icon, setIcon, setIconUrl } from '../../core/icon.ts';
import { S } from '../../core/selectors.ts';
import { local } from '../../core/i18n.ts';
import { buildNav, EXPLORE, isHere, type Entry, type Nav, type Row } from './nav.ts';
import { collectionUrl, COLLECTIONS_URL, loadCollections, onCollectionsChange } from '../subs-tabs/collections.ts';
import { WORDS as COL_WORDS } from '../subs-tabs/collections-view.ts';

// Keys drop YouTube's _CAIRO suffix. Unlisted types use YouTube's own SVG.
const FIGMA: Record<string, string> = {
  TAB_HOME: 'home', EXPLORE: 'explore', TAB_SHORTS: 'shorts', TAB_SUBSCRIPTIONS: 'subs',
  ACCOUNT_CIRCLE: 'you', ACCOUNT_BOX: 'you', WATCH_HISTORY: 'history', PLAYLISTS: 'playlists',
  WATCH_LATER: 'watch-later', LIKES_PLAYLIST: 'liked-videos', OFFLINE_DOWNLOAD: 'download', COURSE: 'learning',
  MUSIC: 'music', GAMING_LOGO: 'games', NEWS: 'news', TROPHY: 'sports', STAR_SHOOTING_OUTLINE: 'trending',
  FASHION: 'fashion', LIVE: 'live', FLAG: 'report', SETTINGS: 'settings', CONTENT_CUT: 'clip',
  // Hugeicons (scripts/fetch-hugeicons.mjs). The signed-in types below CLAPPERBOARD are unverified guesses.
  KYT_COLLECTIONS: 'collections', CLAPPERBOARD: 'movies', SPONSORSHIP_STAR: 'memberships',
  MY_VIDEOS: 'your-videos', PODCAST: 'podcasts', PODCASTS: 'podcasts', BAG: 'shopping', HELP: 'help', FEEDBACK: 'feedback',
};
// YouTube's own words for its Explore section, which its guide data lost in 2026-12.
const EXPLORE_WORDS = {
  en: 'Explore', es: 'Explorar', pt: 'Explorar', de: 'Entdecken', fr: 'Explorer', ru: 'Навигация',
  ja: '探索', ko: '탐색', hi: 'एक्सप्लोर करें', id: 'Eksplorasi', tr: 'Keşfet',
};
/** No filled variant: Figma's download, report, clip and every Hugeicon. */
const NO_SELECTED = new Set(['download', 'report', 'clip', 'movies', 'memberships', 'your-videos', 'podcasts', 'shopping', 'help', 'feedback']);

export const sidebar: Feature = {
  id: 'sidebar',
  label: 'Redesigned sidebar', group: 'navigation', icon: 'menu',
  defaultOn: true,
  options: {
    'hide-you': { type: 'boolean', label: 'Hide "You"', default: true },
    'hide-channel': { type: 'boolean', label: 'Hide "Your channel"', default: true },
    'hide-videos': { type: 'boolean', label: 'Hide "Your videos"', default: true },
    'hide-courses': { type: 'boolean', label: 'Hide "Courses"', default: true },
  },
  async run({ signal, call }) {
    const ytIcons = new Map<string, Promise<string | null>>();
    const ytIcon = (type: string) => {
      if (!ytIcons.has(type)) ytIcons.set(type, call('ytIcon', type).catch(() => null));
      return ytIcons.get(type)!;
    };

    function entryIcon(e: Entry): HTMLElement | undefined {
      if (e.thumb) {
        const img = el('img', 'kyt-nav-avatar');
        img.loading = 'lazy';
        img.alt = '';
        img.src = e.thumb;
        return img;
      }
      if (!e.icon) return undefined;
      const name = FIGMA[e.icon.replace(/_CAIRO$/, '')];
      if (name) {
        const i = icon(name);
        i.dataset.name = name;
        return i;
      }
      const i = el('span', 'kyt-icon');
      i.style.visibility = 'hidden'; // until loaded; an empty mask paints a solid square
      ytIcon(e.icon).then((svg) => {
        if (!svg) return;
        setIconUrl(i, `data:image/svg+xml,${encodeURIComponent(svg)}`);
        i.classList.toggle('kyt-icon-color', svg.includes('fill="#')); // brand logos (Premium, Music, Kids) keep their colours
        i.style.visibility = '';
      });
      return i;
    }

    /** Page links are <a> (middle-click works); entries without a URL are buttons. */
    function link(e: Entry, cls = 'kyt-nav-link', ico = entryIcon(e)) {
      const a = el(e.url.startsWith('kyt:') ? 'button' : 'a', cls, ...(ico ? [ico] : []), el('span', 'kyt-nav-title', e.title));
      if (e.isNew) a.append(el('span', 'kyt-nav-new'));
      if (a instanceof HTMLAnchorElement) a.href = e.url;
      a.dataset.url = e.url;
      return a;
    }

    const open = new Set<string>(); // expanded dropdowns, by URL; survives re-renders
    let playlists: Promise<Entry[]> | undefined;

    async function fill(box: HTMLElement, children: NonNullable<Row['children']>) {
      const cls = 'kyt-nav-link kyt-nav-child';
      if (children === 'playlists') {
        playlists ??= call('playlists').catch((err) => (console.warn('kyt: playlists failed', err), []));
        const list = await playlists;
        if (!list.length) playlists = undefined; // failed or empty: ask again on the next open
        box.replaceChildren(...list.map((c) => link(c, cls, icon('library'))));
      } else if (children === 'collections') {
        const list = await loadCollections();
        box.replaceChildren(...list.map((c) => link({ title: c.name, url: collectionUrl(c.id) }, cls, icon('collection'))));
      } else box.replaceChildren(...children.map((c) => link(c, cls)));
      setActive();
    }

    function item(row: Row) {
      const { entry, children } = row;
      const box = el('div', 'kyt-nav-item');
      if (entry.icon) box.dataset.icon = entry.icon; // shorts/style.css hides TAB_SHORTS
      const head = el('div', 'kyt-nav-row', row.toggle ? el('button', 'kyt-nav-link', ...[entryIcon(entry)!, el('span', 'kyt-nav-title', entry.title)]) : link(entry));
      box.append(head);
      if (!children) return box;

      // A closed Subscriptions dropdown still shows that some channel inside has new uploads.
      if (Array.isArray(children) && children.some((c) => c.isNew)) head.firstElementChild!.append(el('span', 'kyt-nav-new'));
      const arrow = el('button', 'kyt-nav-arrow', icon('arrow-down'));
      arrow.ariaLabel = entry.title;
      const list = el('div', 'kyt-nav-list');
      head.append(el('span', 'kyt-nav-divider'), arrow);
      box.append(el('div', 'kyt-nav-children', list));
      const toggle = async (to: boolean) => {
        arrow.ariaExpanded = String(to);
        if (to) {
          open.add(entry.url);
          if (!list.childElementCount) await fill(list, children); // filled first, so the open animates to full height
        } else open.delete(entry.url);
        box.toggleAttribute('open', open.has(entry.url));
      };
      arrow.addEventListener('click', () => toggle(!box.hasAttribute('open')));
      if (row.toggle) head.firstElementChild!.addEventListener('click', () => toggle(!box.hasAttribute('open')));
      toggle(open.has(entry.url));
      return box;
    }

    // ---- expanded: [main groups] [hidden #sections and #footer] [foot], ordered by CSS ----
    // The foot is a reversed dropdown: the copyright line at the bottom opens "More from YouTube",
    // the settings section and YouTube's footer links above its divider.
    const main = el('div', 'kyt-nav-main');
    const footLinks = el('div', 'kyt-foot-links');
    const more = el('div', 'kyt-nav-list');
    const copyright = el('button', 'kyt-foot-toggle', `\u00a9 ${new Date().getFullYear()} Google LLC`);
    copyright.ariaExpanded = 'false';
    const foot = el('div', 'kyt-foot', el('div', 'kyt-nav-children', more), copyright);
    copyright.addEventListener('click', () => {
      copyright.ariaExpanded = String(foot.toggleAttribute('open'));
    });
    const nav = el('nav', 'kyt-nav', main, foot);

    const mini = el('nav', 'kyt-mini');

    /** Explore has no page: open the full sidebar with Explore expanded. */
    function openExplore() {
      const explore = nav.querySelector('.kyt-nav-item[data-icon="EXPLORE"]');
      if (explore && !explore.hasAttribute('open')) explore.querySelector<HTMLElement>('.kyt-nav-arrow')!.click();
      document.querySelector<HTMLElement>(S.guideButton)?.click();
    }

    function onClick(ev: MouseEvent) {
      const url = (ev.target as Element).closest<HTMLElement>('[data-url]')?.dataset.url;
      if (!url || url.startsWith('http') || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
      ev.preventDefault();
      if (url === EXPLORE) openExplore();
      else call('navigate', url);
    }
    nav.addEventListener('click', onClick, { signal });
    mini.addEventListener('click', onClick, { signal });

    /** The hover light (style.css) follows the pointer, like YouTube's. */
    function moveLight(ev: PointerEvent) {
      const row = (ev.target as Element).closest<HTMLElement>('.kyt-nav-link, .kyt-nav-arrow, .kyt-mini-link');
      if (!row) return;
      const r = row.getBoundingClientRect();
      row.style.setProperty('--kyt-light-x', `${ev.clientX - r.left}px`);
      row.style.setProperty('--kyt-light-y', `${ev.clientY - r.top}px`);
    }
    nav.addEventListener('pointermove', moveLight, { signal });
    mini.addEventListener('pointermove', moveLight, { signal });

    // YouTube's own #footer is hidden.
    function setFooter(footer: Element) {
      footLinks.replaceChildren(...[...footer.querySelectorAll(':scope > [id^="guide-links"]')].map((line) =>
        el('div', 'kyt-foot-line', ...[...line.querySelectorAll('a')].map((a) => {
          const t = el('a', 'kyt-foot-link', a.textContent!.trim());
          t.href = a.href;
          return t;
        }))));
      const text = footer.querySelector('#copyright')?.textContent?.trim();
      if (text) copyright.textContent = text;
    }

    function miniItem({ entry }: Row) {
      const a = link(entry, 'kyt-mini-link');
      a.querySelector(':scope > .kyt-nav-title')?.remove();
      a.title = a.ariaLabel = entry.title;
      const box = el('div', 'kyt-nav-item', a);
      if (entry.icon) box.dataset.icon = entry.icon; // same hide rules as the expanded sidebar
      return box;
    }

    function render(n: Nav) {
      main.replaceChildren(...n.groups.map((g) => el('div', 'kyt-nav-group', ...g.map(item))));
      more.replaceChildren(...n.more.map((g) => el('div', 'kyt-nav-group', ...g.map((entry) => item({ entry })))), footLinks);
      mini.replaceChildren(...n.groups.map((g) => el('div', 'kyt-mini-group', ...g.map(miniItem))));
    }

    let lastUrl = location.href;
    function setActive() {
      // YouTube's pulse on a newly picked row. Not a CSS animation: that would replay each time a sidebar is shown.
      const pulse = location.href !== lastUrl && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      lastUrl = location.href;
      for (const a of [...nav.querySelectorAll<HTMLElement>('[data-url]'), ...mini.querySelectorAll<HTMLElement>('[data-url]')]) {
        const on = isHere(a.dataset.url!, location);
        if (on === (a.ariaCurrent === 'page')) continue;
        a.ariaCurrent = on ? 'page' : null;
        if (on && pulse && !a.matches('.kyt-nav-child')) a.animate({ scale: [1, 1.03, 1] }, { duration: 400, easing: 'ease-in-out' });
        const ico = a.querySelector<HTMLElement>('.kyt-icon[data-name]');
        const name = ico?.dataset.name;
        if (ico && name && !NO_SELECTED.has(name)) setIcon(ico, on ? `${name}-selected` : name);
      }
    }

    let json = '';
    async function refresh() {
      const sections = await call('guide');
      if (!sections || signal.aborted) return;
      const j = JSON.stringify(sections);
      if (j !== json) {
        json = j;
        // Collections live on the Subscriptions page's tabs; without subs-tabs there is nothing to open.
        const cols = document.documentElement.hasAttribute('kyt-subs-tabs')
          ? { title: local(COL_WORDS).collections, url: COLLECTIONS_URL, icon: 'KYT_COLLECTIONS' }
          : null;
        render(buildNav(sections, cols, local(EXPLORE_WORDS)));
      }
      setActive();
    }

    await refresh();
    if (!json || signal.aborted) return; // no data: YouTube's own sidebar stays
    document.addEventListener('kyt:navigate', refresh, { signal });
    addEventListener('hashchange', setActive, { signal });
    // An open Collections dropdown follows edits from the Subscriptions page or another tab.
    onCollectionsChange(() => {
      const box = nav.querySelector<HTMLElement>('.kyt-nav-item[data-icon="KYT_COLLECTIONS"]');
      const list = box?.querySelector<HTMLElement>('.kyt-nav-list');
      if (list) fill(list, 'collections');
    }, signal);

    // Each sidebar mounts when YouTube creates its host: the mini guide on narrow or collapsed layouts,
    // the full guide on wide pages or on the first ☰ click.
    waitFor(S.miniGuide, { signal, timeout: Infinity }).then((host) => {
      if (host) keep(mini, host, () => host.firstElementChild !== mini && host.prepend(mini), signal);
    });
    const drawer = await waitFor(S.guideDrawer, { signal });
    const guide = drawer && (await waitFor(S.guideRenderer, { root: drawer, signal, timeout: Infinity }));
    if (!guide) return;
    const footer = guide.querySelector(':scope > #footer');
    if (footer) setFooter(footer);
    keep(nav, guide, () => {
      const sections = guide.querySelector(':scope > #sections');
      if (sections && nav.nextElementSibling !== sections) sections.before(nav);
    }, signal);
  },
};
