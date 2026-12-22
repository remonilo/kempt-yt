// Pure, so it's unit-tested.
// Sections are told apart by renderer type and icon type, never by title: titles are localized.

export interface Entry {
  title: string;
  /** Path or absolute URL; `kyt:<icon>` for entries without one. */
  url: string;
  icon?: string;
  thumb?: string;
  header?: boolean;
  isNew?: boolean;
}

export interface Section {
  type: string;
  title: string;
  entries: Entry[];
}

export interface Row {
  entry: Entry;
  /** 'playlists' and 'collections' = read on first open. */
  children?: Entry[] | 'playlists' | 'collections';
  toggle?: boolean;
}

export interface Nav {
  groups: Row[][];
  more: Entry[][];
}

export const EXPLORE = 'kyt:EXPLORE';

/** A sub-page of a channel counts as the channel. Hashes (Collections) must match. */
export function isHere(url: string, { pathname: here, search, hash }: { pathname: string; search: string; hash: string }): boolean {
  if (!url.startsWith('/')) return false;
  const [page, want = ''] = url.split('#');
  if ((want && `#${want}`) !== hash) return false;
  const [path, query] = page.split('?');
  if (path !== here && (path === '/' || !here.startsWith(path.endsWith('/') ? path : `${path}/`))) return false; // Shorts: /shorts/
  const params = new URLSearchParams(search);
  return [...new URLSearchParams(query)].every(([k, v]) => params.get(k) === v);
}

const is = (e: Entry | undefined, type: string) => !!e?.icon?.startsWith(type);

// Types not listed keep YouTube's order after these.
const LIBRARY = ['ACCOUNT_CIRCLE', 'WATCH_HISTORY', 'LIKES_PLAYLIST', 'OFFLINE_DOWNLOAD', 'WATCH_LATER', 'PLAYLISTS'];
const rank = (e: Entry) => {
  const i = LIBRARY.findIndex((t) => is(e, t));
  return i < 0 ? LIBRARY.length : i;
};
const rows = (...r: (Row | false | null | undefined)[]) => r.filter((x): x is Row => !!x);

// 2026-12: YouTube sends one section, split only by header entries (You, Subscriptions, More), and More mixes the
// Explore links with the YOUTUBE_* ones. Cut it back into the older shape, where each was its own section.
function split(sections: Section[], exploreTitle: string): Section[] {
  return sections.flatMap((s) => {
    const parts: Section[] = [{ ...s, entries: [] }];
    for (const e of s.entries) {
      if (e.header) parts.push({ type: is(e, 'TAB_SUBSCRIPTIONS') ? 'guideSubscriptionsSectionRenderer' : 'guideSectionRenderer', title: '', entries: [] });
      parts.at(-1)!.entries.push(e);
    }
    return parts.flatMap((p) => {
      const [head, ...links] = p.entries;
      if (!head?.header || !is(head, 'MORE_HORIZ')) return p.entries.length ? [p] : [];
      return [
        { ...p, title: exploreTitle, entries: links.filter((e) => !is(e, 'YOUTUBE_')) },
        { ...p, entries: links.filter((e) => is(e, 'YOUTUBE_')) },
      ].filter((x) => x.entries.length);
    });
  });
}

/** `collections`: the Collections row under Subscriptions (signed in, subs-tabs on), else null.
 *  `exploreTitle` names the Explore row when YouTube's data has no Explore section. */
export function buildNav(data: Section[], collections: Entry | null = null, exploreTitle = 'Explore'): Nav {
  const sections = split(data, exploreTitle);
  const moreAt = sections.findIndex((s) => s.entries.some((e) => is(e, 'YOUTUBE_')));
  const top = moreAt < 0 ? sections : sections.slice(0, moreAt);
  const tail = moreAt < 0 ? [] : sections.slice(moreAt);

  const subs = top.find((s) => s.type === 'guideSubscriptionsSectionRenderer');
  // Titled plain sections after the first, without a collapsible header: Explore (signed in or out).
  const explore = top.filter((s, i) => i > 0 && s.type === 'guideSectionRenderer' && s.title && !s.entries.some((e) => e.header));
  const rest = top.filter((s) => s !== subs && !explore.includes(s)).flatMap((s) => s.entries);

  const home = rest.find((e) => is(e, 'TAB_HOME'));
  const shorts = rest.find((e) => is(e, 'TAB_SHORTS'));
  const subsHead = subs?.entries.find((e) => e.header) ?? rest.find((e) => is(e, 'TAB_SUBSCRIPTIONS'));
  const channels = subs?.entries.filter((e) => !e.header && e.thumb) ?? [];
  // A collapsible's header can repeat as its own item (Courses): one row per URL.
  const library = rest
    .filter((e, i) => e !== home && e !== shorts && e !== subsHead && rest.findIndex((x) => x.url === e.url) === i)
    .sort((a, b) => rank(a) - rank(b)); // stable: unlisted types keep their order

  const groups = [
    rows(
      home && { entry: home },
      shorts && { entry: shorts },
      explore.length > 0 && {
        entry: { title: explore[0].title, url: EXPLORE, icon: 'EXPLORE' },
        children: explore.flatMap((s) => s.entries),
        toggle: true,
      },
    ),
    library.map((entry) => ({ entry, children: is(entry, 'PLAYLISTS') ? ('playlists' as const) : undefined })),
    rows(
      subsHead && { entry: subsHead, children: channels.length ? channels : undefined },
      collections && channels.length > 0 && { entry: collections, children: 'collections' },
    ),
  ].filter((g) => g.length);

  return { groups, more: tail.map((s) => s.entries).filter((g) => g.length) };
}
