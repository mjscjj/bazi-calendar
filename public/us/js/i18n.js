// Language: English (default), Español, 简体中文 or 繁體中文. Strings in the code are written in English and wrapped in t('…');
// i18n/<lang>.json maps each English string to its line in that language. Content (signs, lots, themes…) has its own
// translated copy, content.<lang>.json, with the same shape as content.json.
// 繁體中文 is generated from 简体中文 (scripts/make-langs.mjs); its i18n file also carries "_s2t", the conversions for the
// few Chinese words written straight into the code or sent by the server, used by hz().
//
// Which language: ?lang= in the link, then the choice saved in this browser, then the account's choice
// (applied after sign-in, see us.js), then the site's default (data-default-lang, set on the Singapore copy), then the phone's language.
export const LANGS = [['en', 'English'], ['es', 'Español'], ['zh', '简体中文'], ['zh-Hant', '繁體中文']];
const CODES = LANGS.map(([c]) => c);
const KEY = 'fd.lang';
const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const save = (l) => { try { localStorage.setItem(KEY, l); } catch {} };

// a phone language tag → one of ours: zh-TW / zh-HK / zh-Hant → 繁體, other zh → 简体, es-* → Español
export const fromTag = (tag) => { const s = String(tag || ''); return /^zh\b.*(hant|tw|hk|mo)/i.test(s) ? 'zh-Hant' : /^zh\b/i.test(s) ? 'zh' : /^es\b/i.test(s) ? 'es' : 'en'; };

export const lang = (() => {
  const sp = new URLSearchParams(location.search), q = sp.get('lang');
  if (sp.has('lang')) {
    // a link's ?lang= is applied once and saved, then taken out of the address, so the account's language and
    // the language list aren't overridden on every reload
    sp.delete('lang'); const rest = sp.toString();
    try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch {}
  }
  if (CODES.includes(q)) { save(q); return q; }
  const s = saved();
  if (CODES.includes(s)) return s;
  if (document.documentElement.dataset.defaultLang === 'zh') return 'zh'; // this copy of the site starts in Chinese
  return fromTag((navigator.languages && navigator.languages[0]) || navigator.language); // the phone's first language
})();
export const zh = lang === 'zh' || lang === 'zh-Hant'; // Chinese script and layout (no spaces, 年/月/日)
export const hant = lang === 'zh-Hant';
export const es = lang === 'es';
export const langName = (l = lang) => (LANGS.find(([c]) => c === l) || LANGS[0])[1];
// true when this browser has a saved choice (a ?lang= link or the language list), not just the phone's default
export const chosen = () => CODES.includes(saved());

let dict = {}, s2t = {};
// a file index.html already started downloading (fdPre), or a plain fetch
export const early = (url) => window.fdPre?.[url] || fetch(url).then((r) => r.json());
export async function loadLang() {
  document.documentElement.lang = { zh: 'zh-CN', 'zh-Hant': 'zh-TW', es: 'es' }[lang] || 'en';
  if (lang === 'en') return;
  try { dict = await early(`i18n/${lang}.json`); } catch { dict = {}; }
  s2t = dict._s2t || {};
  // static text in index.html carries data-i18n (text) or data-i18n-aria (aria-label)
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.innerHTML = t(el.dataset.i18n === '' ? el.innerHTML.trim() : el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-label]').forEach((el) => { const n = [...el.childNodes].reverse().find((x) => x.nodeType === 3 && x.textContent.trim()); if (n) n.textContent = t(n.textContent.trim()); });
  document.title = t(document.title);
}

// t('Hello, {name}', { name }) — the English text is the key; {x} placeholders are filled from vars
export function t(s, vars) {
  let out = (lang !== 'en' && dict[s]) || s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return out;
}
// Chinese written in the code or sent by the server is 简体; in 繁體 each run of Chinese is converted (whole run first, else per character)
export const hz = (s) => (hant && s ? String(s).replace(/[㐀-鿿]+/g, (run) => s2t[run] || [...run].map((c) => s2t[c] || c).join('')) : s);

// switch and reload so every page, cached day and drawn card comes back in the new language
export function setLang(l) { if (!CODES.includes(l)) return; save(l); location.reload(); }
