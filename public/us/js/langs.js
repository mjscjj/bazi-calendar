// The language list: opened from the globe at the top right of every page and from Settings.
// The language lives in this browser and, when signed in, on the account (so other devices follow).
import { $$, S, api, track, toast, openSheet, closeSheet, esc, t } from './core.js';
import { LANGS, lang, setLang } from './i18n.js';

export function langSheet() {
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Language')}</h2>
    <div class="card linklist langlist" style="margin-top:12px">${LANGS.map(([c, n]) => `<button data-l="${c}" aria-pressed="${c === lang}" lang="${c}"><span>${esc(n)}</span>${c === lang ? '<small aria-hidden="true">✓</small>' : ''}</button>`).join('')}</div>`);
  $$('[data-l]').forEach((x) => x.addEventListener('click', async () => {
    const l = x.dataset.l; if (l === lang) { closeSheet(); return; }
    track('us_lang', { lang: l });
    if (S.me) {
      // signed in: the account keeps the language; if saving fails, don't switch (it would flip back on reload)
      try { await api('PUT', 'me/settings', { lang: l }); } catch (e) { toast(e.message || t("Couldn't save that. Try again.")); return; }
    }
    setLang(l);
  }));
}
// the globe button's label: EN / ES / 简 / 繁
export const langShort = () => ({ zh: '简', 'zh-Hant': '繁' })[lang] || lang.toUpperCase();
