---
title: YouTube quirks
description: Behaviour of YouTube's page that shaped how Kempt's features are built.
---

Short comments in the source point here. Each entry is a constraint YouTube imposes, found by breaking something. Read this before you "fix" something that looks odd, and add an entry when a bug takes a real debugging round.

## Page and scripts

- A content script can't read Polymer's `.data` on YouTube's elements (Firefox Xray wrappers). Stamping, guide data and the comment count run in the page world. See [Page bridge](/kempt-yt/docs/internals/page-bridge/).
- Trusted Types blocks `innerHTML`. Build nodes with `el()` from `src/core/dom.ts`.
- `ytcfg` exists at `document_start`, but `LOGGED_IN` is set later. `signedIn` waits for a value; reading it early makes signed-in features skip without an error.
- `--yt-spec-*` variables are not defined at the page root. Feature CSS uses Kempt's `--kyt-*` tokens.
- Feature-local CSS variables must not reuse a theme token name. A popup rule read `var(--kyt-bg, transparent)`, but `--kyt-bg` is the theme background inherited from `<html>`, so every unmapped menu row drew a black square.
- YouTube's newer lockup classes are camelCase (`ytBadgeShapeThumbnailLive`). A BEM-style `[class*="thumbnail-live"]` matches nothing.
- Firefox 128 has no iterator helpers (they arrived in 131). Use arrays.
- `setTimeout(fn, Infinity)` fires at once. `waitFor` has its own no-timeout path for `timeout: Infinity`.

## Re-renders and flicker

- Signed in, YouTube redraws the masthead `#buttons` (when Notifications arrives) and the watch action row (when Ask arrives, and on the Subscribe animation), and drops nodes it didn't create. Anything Kempt inserts there goes through `keep()` in `src/core/dom.ts`.
- `keep` and `stamp` run synchronously in the observer callback, before paint. A `requestAnimationFrame` delay paints the re-rendered element unstamped for one frame.
- YouTube's `ytd-mini-guide-renderer[no-labels] #items` rule ties with `html[kyt-x] .class ~ #id` in specificity. Chromium lets YouTube's rule win a tie and Firefox lets the extension's win, so a tie looks fine in a Firefox-only check.
- Stamp channel tabs by URL slug, never by title. The mini guide's root exists early, but its entries render later.
- Opening another playlist swaps the row list element: the old list (`ytd-playlist-video-list-renderer`) and the lockup section (`yt-item-section-renderer`) trade places, and the previous one lingers for a moment after `yt-navigate-finish`. A `waitFor` right after navigation can return the outgoing list. `playlists` rebinds whenever the live list changes. The lockup section's `.data` can also land without any DOM change, so don't wait on it.
- YouTube keeps painting the previous page for up to 0.6s after `yt-navigate-finish`, and reuses one `ytd-browse` for several feeds (Library, History, Downloads), switching it by toggling `hidden` and `page-subtype` only. Removing a page's styling on the route abort flashes YouTube's own look, so `playlists` undoes Library's only once the browse is hidden, re-marked or re-rendered. A `waitFor` for such a page must pass `attributes: ['hidden', 'page-subtype']`, or it waits for an unrelated DOM change. `scripts/playlist-flash-dump.js` logs what each frame shows.

- A view-model ⋯ menu (`tp-yt-iron-dropdown` in `ytd-popup-container`) keeps its previous rows after it closes, only `aria-hidden` and `display: none`. Waiting for `yt-list-item-view-model` matches those stale rows at once, so a click lands on a closed menu or on the last menu's row. Wait for the dropdown with `[focused]:not([aria-hidden="true"])`: YouTube sets `focused` a few ms after the new rows render.

## Masthead and search

- YouTube stacks its own hover layers: 10% white on the guide's `#endpoint`, a 1px rim on active rows, 20% white on the notifications button. Clear each on its own element. A broad `#buttons > *:hover` rule also kills Kempt's own Settings hover.
- Old `yt-icon-button` hovers through `yt-interaction`; button-shape components hover differently. Cover both.
- The search box gains a second magnifier on focus (Kempt hides it). The grey mic circle is the `#voice-search-button` wrapper.
- YouTube focuses ☰ by script on page load and after a search. Firefox counts that focus as `:focus-visible`, so a ring drawn on `:focus-visible` shows without any Tab press. `selected-bg` draws its masthead ring only after a Tab keydown, until the next pointerdown.
- Setting `input.value` doesn't open search suggestions. Only real key events do (`ext.mjs --type`).

## Sidebar

- The selected background goes on `ytd-guide-entry-renderer[active]` itself (YouTube's squircle), not on the inner `tp-yt-paper-item`.
- `ytd-guide-renderer` doesn't exist on watch pages, or when the sidebar starts collapsed (under about 1312px), until the drawer opens. `guide()` then falls back to one guide request per page load.
- Signed-in guide data links only to `/feed/playlists`, so the Playlists dropdown fetches the list on first open. The guide data has no Settings, Help or Send feedback entries.
- Since December 2026 the guide is one `guideSectionRenderer`. Header entries (You, Subscriptions, More) split it, and More mixes the Explore links with the `YOUTUBE_*` ones. There is no Explore title any more, so Kempt draws its own. `split()` in `sidebar/nav.ts` cuts it back into the older sections; both shapes are supported.
- Entries behind YouTube's "Show more" (Memberships, for example) have no drawn icon. `ytIcon` waits up to about 5 s for the hidden `yt-icon` to render.
- Masking flattens multicolour brand icons (Premium, Music, Kids). Kempt detects a fill other than `currentColor` and draws those as `<img>`.
- `grid-template-rows: 0fr` to `1fr` on an empty list animates to the wrong height. Fill the list before opening it.
- The Shorts entry has a `serviceEndpoint` (seedless `reelWatchEndpoint`, url `/shorts/`), not a `navigationEndpoint`. Sent through `yt-navigate` it opens `/shorts/` with no sequence: nothing plays and scrolling does nothing. YouTube's guide entry `onTap` starts it (the URL becomes `/shorts/<id>`), so `navigate` borrows that handler from a detached `ytd-guide-entry-renderer`.

## Icons

- Inlining icons in `content.js` broke: esbuild's `dataurl` loader mangled `"` and `#` (icons drew as squares), and base64 grew the bundle. Icons are copied to `dist/icons` and loaded as `web_accessible_resources` through CSS `mask-image`.
- Masks use alpha only, so rewriting SVG `fill` to `currentColor` does nothing useful, and it fills shapes meant to stay empty.
- Card menu icon types, signed in: Not interested is `HIDE`, Don't recommend channel is `REMOVE`.

## Watch tabs

- YouTube's `updatePanelsLocation` (theater, fullscreen, column changes) expects `#panels`, `#chat-container`, `#playlist` and `#inline-panels` (plus `#shopping-timely-shelf` and `#persistent-panel-container` in `#below`) to be the first children of their parent, in order. Anything inserted inside that run makes it re-insert every panel on each call, which re-renders comments and reloads the chat. Kempt's nodes go after that run (`YT_PANELS`), and `style.css` restores the visual order with flex `order`.
- Fullscreen with live chat expanded moves that panel run out of `#secondary-inner` into `#panels-full-bleed-container` beside the player. Anything anchored after the run (the watch tabs) moves with it, so `watch-tabs` hides its bar and boxes under `ytd-watch-flexy[fullscreen]` and lets the chat show whatever tab is selected.
- YouTube reuses `#panels`' children by position for the next video's engagement panels. A panel moved out of `#panels` is never cleaned up: it stays with the old video's data while YouTube stamps a fresh one. `watch-tabs` moves the Shop product panel into Info only while it is expanded and puts it back on `yt-navigate-start`.
- `#panels` moves between `#secondary-inner` and `#below` with the layout, so every anchor goes through `#panels`. That makes the one-column layout work the same.
- Videos (`#related`) and Live chat (`#chat-container`) are only shown or hidden, so the chat iframe never reloads. The description and comments move into boxes that go back on abort.
- Hidden tabs are `display: none`. Comments and related videos load lazily when their tab is first shown. YouTube's continuation loaders use an `IntersectionObserver` with a null root, so infinite scroll still works inside Kempt's scroll boxes; add `overscroll-behavior: contain`.
- Re-inserting the comments box re-renders every loaded comment, so Kempt moves nothing that is already in place.
- The comment count comes from the comments engagement panel's `contextualInfo` (short form, "2.4M"). It is stale for about a second after an in-page navigation. No panel means comments are off, so the tab shows its icon only.
- The description carries an inline `min-width` (about 381px) that Kempt overrides. On streams, `#teaser-carousel` and `#comment-teaser` are hidden while Watch tabs is on.
- Theater toggles often leave `#primary`'s width unchanged, so a `ResizeObserver` won't fire. Re-align after the `theater` attribute changes, inside `requestAnimationFrame`.
- Theater with live chat: `updateChatLocation` moves `#chat-container` into `#columns` and sets `[fixed-panels]` (chat `position: fixed` under the masthead, `#columns` padded by the sidebar width). Logged-out live chat to test with: `/@LofiGirl/live`.
- Ask (AI) is a flexible item of the action row. The row drops flexible items from the end into the ⋯ menu as it narrows, so `front` moves it first (dropped last), `off` removes it from the row and the menu, and `restore` puts YouTube's data back. Reassigning `data` re-stamps the row. Ask's item has `panelIdentifier: 'PAyouchat'` or the `SPARK` icon. Since December 2026 the button's icon is `YTICON_FILL_SPARK_S24`; `iconName` in `src/page/core.ts` stamps both as `SPARK`.
- HTML lowercases attribute names: observe `kyt-watch-tabs-aias`, not `-aiAs`.
- Live chat's close button sits inside its same-origin iframe, out of reach of CSS. The iframe reloads with each stream, so the handler re-runs on every `load` (which does not bubble: use capture).
- Signed in, YouTube keeps a 6px right margin after the Share and Save icons, so Kempt's `margin: 0` needs `!important`.

## Comment sort

The hidden `#sort-menu` items still work when clicked. Find them by index, because the list re-renders, and sync the chips from `aria-selected`.

## Captions

Auto-captions use a rollup window (`.ytp-caption-window-rollup`, permanent). `.ytp-rollup-mode` is only on during the scroll transition. YouTube sets the rollup width to the largest of a measured line of dashes, the previous width and the text width, so it only grows. Its height is the rendered height of the last lines, and lines past that stay in the DOM, moved up with `transform` and hidden by the window's `overflow: hidden`. Caption drag (`g.hX` in base.js) listens for `mousedown` on the window, then `mousemove`/`mouseup` on the document. It moves the window on the first `mousemove`, so the browser's native drag can start from the video container now under the press point (YouTube only cancels `dragstart` on the window). That drag eats the `mouseup` and the caption keeps following the cursor. Headless Firefox never requests captions; `scripts/captions-chrome.mjs` gets real caption windows in headless Helium by answering timedtext with a fake track.

## Progress bar

`#movie_player` can hold two `.ytp-progress-bar`: the real one in `.ytp-chrome-bottom`, and a hidden 0x0 spare that comes first in DOM order. A bare `.ytp-progress-bar` selector matches the spare. Scope to `#movie_player .ytp-chrome-bottom .ytp-progress-bar`. The Home hover preview (`#inline-preview-player`) is a second player with no bar.

YouTube squashes `.ytp-progress-list` to `scaleY(0.667)` (fullscreen `.ytp-big-mode`: 0.625) and lifts it on `.ytp-progress-bar-container:hover`, `.ytp-drag` and `.ytp-touch-mode`. The container also holds the heat map above the bar, so `.ytp-progress-bar:hover` misses part of that. Anything that counters the squash must use the same triggers.

## Timeline

- YouTube matches the Subscriptions grid's children to its data by index whenever the row count changes (sidebar toggle, resize). Any Kempt node between YouTube's items shifts every index, and YouTube then moves every card in the feed (a freeze of about a second). Kempt's toolbar and headers sit after all of YouTube's children and flex `order` draws them in place.
- Hiding items with CSS never shrinks YouTube's work: infinite scroll keys off the loading row's visibility. While filtering, most items are hidden, so the loading row never leaves the screen and the feed would load to its end. `style.css` hides that row unless more matches are wanted.
- YouTube orders streams by end time but labels them by start time ("Streamed 21 hr ago" between 14 and 15 hr). Grouping therefore only moves back in time: an item that looks newer stays in the current group, and so does one Kempt can't read.
- Seconds to days give the upload day (YouTube rounds down, so "13 days ago" is still one day). Weeks, months and years only give a range, so they group by YouTube's own wording.
- Feed ages are compact in the text ("hace 11 m" is months) and long in the `aria-label`, so Kempt parses the label. The age regex is built from `Intl`'s words, which match YouTube's long form in the ten languages checked: "vor 2 Wochen", "hace 2 semanas", "2 週間前", "2주 전".

## Collections

- YouTube's router drops a URL's hash, so Kempt pushes `#collection=<id>` entries itself (`navigate` in `src/page/core.ts`, `setHash` in `subs-tabs/page.ts`). A pushState with `history.state` kept is safe.
- Back or forward between two entries that differ only in the hash makes YouTube reload the whole page from its `popstate` handler. A capture-phase `popstate` listener on `window` (`collectionPops`) stops those pops when either hash is a Collections one, and `hashchange` still fires, so Kempt switches the view itself.
- A hash survives a full load of `/feed/subscriptions#collection=…`.

## Grid

Home's Shorts shelf draws only `elementsPerRow` of its items (one row, no Show more). YouTube resets that count on every width change and reflects it to the `elements-per-row` attribute, so Kempt sets it again on each change and on shelves the grid adds later.

Resizing a long rich grid is slow on plain YouTube too: each width change rewrites `items-per-row`, `is-in-first-column` and `is-link-card-full-width` on every loaded item, which caused frames of up to 2 s with about 900 Subscriptions items (`scripts/resize-diag.js`). Layout itself is cheap (a forced relayout of 450 items took 1 to 3 ms), so the cost is in YouTube's own scripts, and CSS cannot reduce it. Rule out YouTube with the extension disabled before blaming a feature.

## Popup

Firefox sizes the toolbar popup on its first layout. Rows render synchronously with defaults, so the panel gets its full height; input waits for `storage.sync`, and the list is inert until it answers. A popup that waited for storage opened near-empty and closed.
