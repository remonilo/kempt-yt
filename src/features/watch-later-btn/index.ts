import type { Feature } from '../../core/feature.ts';
import { el, keep, waitFor } from '../../core/dom.ts';
import { icon, setIcon } from '../../core/icon.ts';
import { S } from '../../core/selectors.ts';
import { local } from '../../core/i18n.ts';

/** YouTube's name for the Watch later playlist. */
export const WATCH_LATER = {
  en: 'Watch later', es: 'Ver más tarde', pt: 'Assistir mais tarde', de: 'Später ansehen', fr: 'À regarder plus tard',
  ru: 'Смотреть позже', ja: '後で見る', ko: '나중에 볼 동영상', hi: 'बाद में देखें', id: 'Tonton nanti', tr: 'Daha sonra izle',
};

export const watchLaterBtn: Feature = {
  id: 'watch-later-btn',
  label: 'Watch later button', group: 'navigation', icon: 'watch-later',
  defaultOn: true,
  routes: ['watch'],
  async run({ signal, call }) {
    if (!(await call('signedIn'))) return console.info('kyt: signed out, watch-later-btn off');

    // Reuse YouTube's own button classes so it matches Share/Save exactly.
    const ico = icon('watch-later');
    const btn = el('button', 'ytSpecButtonShapeNextHost ytSpecButtonShapeNextTonal ytSpecButtonShapeNextMono ytSpecButtonShapeNextSizeM ytSpecButtonShapeNextIconButton kyt-wl', ico);
    btn.title = btn.ariaLabel = local(WATCH_LATER);

    let videoId = '';
    let saved = false;
    const render = () => {
      setIcon(ico, saved ? 'watch-later-selected' : 'watch-later');
      btn.ariaPressed = String(saved);
    };

    const load = async () => {
      const id = new URLSearchParams(location.search).get('v') ?? location.pathname.match(/^\/live\/([\w-]{11})/)?.[1] ?? '';
      videoId = id;
      saved = false;
      render();
      btn.style.display = id ? '' : 'none'; // /@name/live before YouTube adds ?v=
      if (!id) return;
      const state = await call('inWatchLater', id).catch((e) => (console.warn('kyt: watch later status failed', e), false));
      if (id === videoId) {
        saved = state;
        render();
      }
    };

    btn.addEventListener('click', async () => {
      const id = videoId;
      saved = !saved; // optimistic; rolled back on failure
      render();
      try {
        await call('setWatchLater', id, saved);
      } catch (e) {
        saved = !saved;
        render();
        console.warn('kyt: watch later failed', e);
      }
    }, { signal });
    document.addEventListener('kyt:navigate', load, { signal });
    load();
    const meta = await waitFor(S.watchMetadata, { signal });
    if (!meta) return;
    keep(btn, meta, () => {
      const more = meta.querySelector(S.watchMore);
      if (more && btn.nextElementSibling !== more) more.before(btn);
    }, signal);
  },
};
