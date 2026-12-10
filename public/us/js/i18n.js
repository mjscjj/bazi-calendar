// Language: English (default) or 中文. Strings in the code are written in English and wrapped in t('…');
// i18n/zh.json maps each English string to its Chinese line. Content (signs, lots, themes…) has its own
// translated copy, content.zh.json, with the same shape as content.json.
//
// Which language: ?lang= in the link, then the choice saved in this browser, then the account's choice
// (applied after sign-in, see us.js), then the site's default (data-default-lang, set on the Singapore copy), then the phone's language.
export const LANGS = ['en', 'zh'];
const KEY = 'fd.lang';
const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const save = (l) => { try { localStorage.setItem(KEY, l); } catch {} };

export const lang = (() => {
  const sp = new URLSearchParams(location.search), q = sp.get('lang');
  if (sp.has('lang')) {
    // a link's ?lang= is applied once and saved, then taken out of the address, so the account's language and
    // the Settings switch aren't overridden on every reload
    sp.delete('lang'); const rest = sp.toString();
    try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch {}
  }
  if (LANGS.includes(q)) { save(q); return q; }
  const s = saved();
  if (LANGS.includes(s)) return s;
  if (document.documentElement.dataset.defaultLang === 'zh') return 'zh'; // this copy of the site starts in Chinese
  return /^zh\b/i.test((navigator.languages && navigator.languages[0]) || navigator.language || '') ? 'zh' : 'en'; // the phone's first language
})();
export const zh = lang === 'zh';
// true when this browser has a saved choice (a ?lang= link or the Settings switch), not just the phone's default
export const chosen = () => LANGS.includes(saved());

let dict = {};
export async function loadLang() {
  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  if (!zh) return;
  try { dict = await fetch('i18n/zh.json').then((r) => r.json()); } catch { dict = {}; }
  // static text in index.html carries data-i18n (text) or data-i18n-aria (aria-label)
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.innerHTML = t(el.dataset.i18n === '' ? el.innerHTML.trim() : el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-label]').forEach((el) => { const n = [...el.childNodes].reverse().find((x) => x.nodeType === 3 && x.textContent.trim()); if (n) n.textContent = t(n.textContent.trim()); });
  document.title = t(document.title);
}

// t('Hello, {name}', { name }) — the English text is the key; {x} placeholders are filled from vars
export function t(s, vars) {
  let out = (zh && dict[s]) || s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return out;
}

// switch and reload so every page, cached day and drawn card comes back in the new language
export function setLang(l) { if (!LANGS.includes(l)) return; save(l); location.reload(); }
