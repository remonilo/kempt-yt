// Paste into the DevTools console on Home with the Watch again shelf on screen (English UI; change HEADING otherwise).
// Copies JSON comparing the shelf's first card with a plain grid card: ancestor chain, attributes, sizes, trimmed HTML.
(() => {
  const HEADING = /^watch again$/i;
  const CARD = 'ytd-rich-item-renderer, yt-lockup-view-model, ytd-video-renderer, ytd-grid-video-renderer, ytd-rich-grid-media';
  const trim = (el) => el.outerHTML
    .replace(/<path[^>]*>/g, '').replace(/\s(src|srcset|href|d)="[^"]*"/g, '')
    .replace(/<!--[\s\S]*?-->/g, '').slice(0, 15000);
  const attrs = (el) => el && Object.fromEntries([...el.attributes].map((a) => [a.name, a.value.slice(0, 200)]));
  const box = (el) => {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return { x: r.x, w: r.width, display: cs.display, ml: cs.marginLeft, mr: cs.marginRight, pl: cs.paddingLeft,
      pr: cs.paddingRight, gap: cs.columnGap, gtc: cs.gridTemplateColumns,
      ipr: cs.getPropertyValue('--ytd-rich-grid-items-per-row'), margin: cs.getPropertyValue('--ytd-rich-grid-item-margin') };
  };
  const chain = (el, stop) => {
    const out = [];
    for (let e = el; e && e !== stop; e = e.parentElement)
      out.push({ tag: e.localName, id: e.id, cls: String(e.className), box: box(e), attrs: attrs(e) });
    return out;
  };
  // Shadow roots too: a view-model shelf may draw its heading inside one.
  const all = [];
  const walk = (root) => root.querySelectorAll('*').forEach((e) => { all.push(e); if (e.shadowRoot) walk(e.shadowRoot); });
  walk(document);
  const heads = all.filter((e) => !e.children.length && HEADING.test(e.textContent.trim()));
  const shelves = heads.map((h) => {
    let s = h;
    while (s && s.querySelectorAll(CARD).length < 2) s = s.parentElement || s.getRootNode().host;
    const card = s?.querySelector(CARD);
    return { heading: chain(h, s), shelf: s && chain(s, document.querySelector('ytd-browse')), card: card && chain(card, s),
      cardHtml: card && trim(card) };
  });
  // A normal card to compare with: a search result, else a Home grid item.
  const grid = document.querySelector('ytd-search ytd-item-section-renderer > #contents > :is(ytd-video-renderer, yt-lockup-view-model)')
    || document.querySelector('ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer');
  const json = (JSON.stringify({ url: location.href, width: innerWidth, kyt: [...document.documentElement.attributes].map((a) => a.name).filter((n) => n.startsWith('kyt')),
    grid: grid && { chain: chain(grid, grid.closest('ytd-search, ytd-rich-grid-renderer')), html: trim(grid) }, heads: heads.length, shelves }, null, 1));
  // Download as well: Firefox's copy() can silently drop a large string.
  const a = Object.assign(document.createElement('a'), { download: 'shelf-dump.json',
    href: URL.createObjectURL(new Blob([json], { type: 'application/json' })) });
  a.click();
  copy(json);
  console.log('Downloaded shelf-dump.json:', heads.length, 'headings,', json.length, 'chars');
})();
