// Choose, don't type: birthday and birth time on wheels (the same wheel as the Chinese edition), birth place by search.
// Each picker opens a sheet and resolves with the value, or null if the sheet was closed.
import { $, $$, esc, openSheet, closeSheet, MONTHS, iso, localDay, fmt, t, zh, es, hz } from './core.js';
import { lang } from './i18n.js';

const ROW = 40;
const itemsHtml = (items) => '<div class="wpad"></div>' + items.map((it) => `<div class="witem" data-v="${esc(it.v)}">${esc(it.label)}</div>`).join('') + '<div class="wpad"></div>';
const wheelsHtml = (cols) => `<div class="wheels">${cols.map((c, i) => `<div class="wcol" data-wcol="${i}" style="flex:${c.flex || 1}" role="listbox" tabindex="0" aria-label="${esc(c.name || '')}">${itemsHtml(c.items)}</div>`).join('')}<i class="wband" aria-hidden="true"></i></div>`;

// cols: [{ items: [{ v, label }], index }]; onChange(column, index)
function mountWheels(root, cols, onChange) {
  const els = $$('.wcol', root), timers = [], last = [];
  const mark = (el, k) => el.querySelectorAll('.witem').forEach((it, i) => it.classList.toggle('on', i === k));
  const count = (el) => el.querySelectorAll('.witem').length;
  els.forEach((el, i) => {
    el.scrollTop = cols[i].index * ROW;
    mark(el, cols[i].index);
    last[i] = cols[i].index;
    el.addEventListener('scroll', () => { clearTimeout(timers[i]); timers[i] = setTimeout(() => settle(i), 90); }, { passive: true });
    // keyboard: up and down arrows move one row
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const k = Math.max(0, Math.min(count(el) - 1, Math.round(el.scrollTop / ROW) + (e.key === 'ArrowDown' ? 1 : -1)));
      el.scrollTop = k * ROW;
    });
    el.addEventListener('click', (e) => {
      const it = e.target.closest('.witem'); if (!it) return;
      el.scrollTo({ top: [...el.querySelectorAll('.witem')].indexOf(it) * ROW, behavior: 'smooth' });
    });
  });
  function settle(i) {
    const el = els[i], k = Math.max(0, Math.min(count(el) - 1, Math.round(el.scrollTop / ROW)));
    clearTimeout(timers[i]); mark(el, k);
    if (k !== last[i]) { last[i] = k; onChange(i, k); }
  }
  return {
    flush() { els.forEach((_, i) => settle(i)); },
    setItems(i, items, index) {
      const el = els[i]; el.innerHTML = itemsHtml(items);
      const k = Math.max(0, Math.min(items.length - 1, index));
      el.scrollTop = k * ROW; mark(el, k); last[i] = k; return k;
    },
  };
}

const sheet = (title, body, note = '') => new Promise((done) => {
  const panel = openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${title}</h2>${note ? `<p class="muted" style="margin:0">${note}</p>` : ''}${body}`, '', () => done(null));
  panel._done = (v) => { panel._done = null; done(v); closeSheet(true); };
});
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();

// ---------- birthday: Month / Day / Year (in Chinese: 年 / 月 / 日) ----------
export async function pickDate(value, { title = t('Your birthday'), note = '' } = {}) {
  const now = new Date(), maxY = now.getFullYear();
  let [y, m, d] = value ? value.split('-').map(Number) : [1995, 1, 1];
  m -= 1;
  const years = Array.from({ length: maxY - 1902 + 1 }, (_, i) => 1902 + i);
  const days = (yy, mm) => Array.from({ length: daysIn(yy, mm) }, (_, i) => ({ v: i + 1, label: zh ? `${i + 1}日` : String(i + 1) }));
  const order = zh ? ['y', 'm', 'd'] : es ? ['d', 'm', 'y'] : ['m', 'd', 'y'], D = order.indexOf('d');
  const col = {
    m: { name: t('Month'), flex: zh ? 1 : 1.6, items: MONTHS.map((x, i) => ({ v: i, label: x })), index: m },
    d: { name: t('Day'), items: days(y, m), index: d - 1 },
    y: { name: t('Year'), flex: zh ? 1.3 : 1.1, items: years.map((x) => ({ v: x, label: zh ? `${x}年` : String(x) })), index: years.indexOf(y) },
  };
  const p = sheet(title, `${wheelsHtml(order.map((k) => col[k]))}<p class="err" id="pdErr"></p><button class="btn block" id="pdOk">${t('Done')}</button>`, note);
  const panel = $('#sheet .panel');
  const w = mountWheels(panel, order.map((k) => ({ index: col[k].index })), (c, k) => {
    const which = order[c];
    if (which === 'm') m = k; else if (which === 'd') d = k + 1; else y = years[k];
    if (which !== 'd') { const n = daysIn(y, m); d = w.setItems(D, days(y, m), Math.min(d, n) - 1) + 1; }
  });
  $('#pdOk').addEventListener('click', () => {
    w.flush();
    const s = iso(new Date(y, m, d));
    if (s > localDay()) { $('#pdErr').textContent = t('That date is in the future.'); return; }
    panel._done?.(s);
  });
  return p;
}

// ---------- birth time: Hour / Minute / AM·PM (in Chinese: 上午·下午 / 点 / 分), or "I don't know" ----------
export async function pickTime(value) {
  let [h, mi] = value ? value.split(':').map(Number) : [8, 0];
  let ap = h >= 12 ? 1 : 0, h12 = h % 12 || 12;
  const hours = Array.from({ length: 12 }, (_, i) => ({ v: i + 1, label: zh ? hz(`${i + 1}点`) : String(i + 1) }));
  const mins = Array.from({ length: 60 }, (_, i) => ({ v: i, label: String(i).padStart(2, '0') + (zh ? '分' : '') }));
  const order = zh ? ['ap', 'h', 'mi'] : ['h', 'mi', 'ap'];
  const col = {
    h: { name: t('Hour'), items: hours, index: h12 - 1 },
    mi: { name: t('Minute'), items: mins, index: mi },
    ap: { name: t('AM or PM'), items: [{ v: 0, label: t('AM') }, { v: 1, label: t('PM') }], index: ap },
  };
  const p = sheet(t('Birth time'), `${wheelsHtml(order.map((k) => col[k]))}
    <div class="btns"><button class="btn block" id="ptOk">${t('Done')}</button><button class="btn ghost block" id="ptNo">${t("I don't know")}</button></div>`,
    t('Even a rough time helps — it sets your fourth pillar, the hour.'));
  const panel = $('#sheet .panel');
  const w = mountWheels(panel, order.map((k) => ({ index: col[k].index })), (c, k) => { const which = order[c]; if (which === 'h') h12 = k + 1; else if (which === 'mi') mi = k; else ap = k; });
  $('#ptOk').addEventListener('click', () => { w.flush(); const hh = (h12 % 12) + (ap ? 12 : 0); panel._done?.(`${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}`); });
  $('#ptNo').addEventListener('click', () => panel._done?.(''));
  return p;
}
export const timeLabel = (v) => { if (!v) return ''; const [h, m] = v.split(':').map(Number), hm = `${h % 12 || 12}:${String(m).padStart(2, '0')}`; return zh ? hz(`${h < 12 ? '上午' : '下午'}${hm}`) : `${hm} ${h < 12 ? 'AM' : 'PM'}`; };

// ---------- birth place: pick the country, then the city (public/us/geo, from GeoNames) ----------
// The stored value is the city's canonical name ("Chicago, IL", "Lyon, France"); older accounts keep the names of the first city list.
const GEO = {};
const geo = (f) => (GEO[f] ||= fetch(`geo/${f}.json`).then((r) => r.json()).catch(() => { delete GEO[f]; return f === 'zh' ? {} : []; }));
const regionNames = (() => { try { return new Intl.DisplayNames([{ zh: 'zh-Hans', 'zh-Hant': 'zh-Hant', es: 'es' }[lang] || 'en'], { type: 'region' }); } catch { return null; } })();
const SHORT = { zh: { HK: '香港', MO: '澳门', TW: '台湾' }, 'zh-Hant': { HK: '香港', MO: '澳門', TW: '台灣' } };
export const countryName = (cc, en) => SHORT[lang]?.[cc] || regionNames?.of(cc) || en || cc;
// which country a stored name belongs to: "City, ST" is the US; otherwise the last part is the country
const AKA = { UK: 'GB', UAE: 'AE', 'South Korea': 'KR', Taiwan: 'TW', Vietnam: 'VN', 'South Africa': 'ZA', 'New Zealand': 'NZ', Netherlands: 'NL', 'Hong Kong': 'HK', Singapore: 'SG' };
const countryOf = (name, list) => {
  if (!name) return null;
  if (/, [A-Z]{2}$/.test(name) && !/, UK$/.test(name)) return 'US';
  const tail = name.split(', ').pop();
  return AKA[tail] || list.find((c) => c.en === tail)?.cc || null;
};
// a city name for people to read: Chinese, Japanese, Hong Kong, Macau and Taiwan cities in Chinese on the Chinese site
let ZHN = null;
export async function loadCityNames() { if (zh && !ZHN) ZHN = await geo('zh'); }
export const cityLabel = (name) => (name && zh && ZHN?.[name] ? ZHN[name] : name || '');
const guessCc = () => { const m = /-([A-Z]{2})\b/.exec(navigator.language || ''); return m ? m[1] : zh ? 'CN' : 'US'; };
const TOP = ['US', 'CN', 'CA', 'GB', 'AU', 'HK', 'TW', 'SG', 'JP', 'KR', 'IN', 'DE', 'FR', 'MX', 'ES', 'BR'];
export async function pickCity(value) {
  const [list] = await Promise.all([geo('countries'), loadCityNames()]);
  let cc = countryOf(value, list);
  const p = sheet(t('Birth place'), '<div id="pcBody"></div>', t('Your local solar time comes from where you were born.'));
  const panel = $('#sheet .panel'), body = $('#pcBody');
  const coll = new Intl.Collator(zh ? 'zh' : lang);
  const row = (c) => `<button data-cc="${c.cc}"><span>${esc(countryName(c.cc, c.en))}</span><small>›</small></button>`;
  const countries = () => {
    body.innerHTML = `<input class="input" id="pcQ" type="search" placeholder="${t('Search a country or region')}" autocomplete="off" style="margin-top:12px">
      <div class="citylist" id="pcList"></div><button class="linkbtn" id="pcNone">${t("I'm not sure — skip this")}</button>`;
    const q = $('#pcQ'), out = $('#pcList'), guess = guessCc();
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      if (s) {
        const hits = list.filter((c) => countryName(c.cc, c.en).toLowerCase().includes(s) || c.en.toLowerCase().includes(s) || c.cc.toLowerCase() === s);
        out.innerHTML = hits.length ? hits.map(row).join('') : `<p>${t('No match.')}</p>`; return;
      }
      const top = [...new Set([guess, ...TOP])].map((k) => list.find((c) => c.cc === k)).filter(Boolean).slice(0, 8);
      const rest = [...list].sort((a, b) => coll.compare(countryName(a.cc, a.en), countryName(b.cc, b.en)));
      out.innerHTML = `<p class="pc-h">${t('Common')}</p>${top.map(row).join('')}<p class="pc-h">${t('All countries and regions')}</p>${rest.map(row).join('')}`;
    };
    draw(); q.addEventListener('input', draw);
    out.addEventListener('click', (e) => { const b = e.target.closest('[data-cc]'); if (b) { cc = b.dataset.cc; cities(); } });
    $('#pcNone').addEventListener('click', () => panel._done?.(''));
    if (matchMedia('(pointer: fine)').matches) q.focus();
  };
  const cities = async () => {
    const c = list.find((x) => x.cc === cc);
    body.innerHTML = `<button class="pc-back" id="pcBack"><span>‹</span>${esc(countryName(cc, c?.en))}<small>${t('Change')}</small></button>
      <input class="input" id="pcQ" type="search" placeholder="${t('Search a city')}" autocomplete="off">
      <div class="citylist" id="pcList"><p>${t('Loading…')}</p></div><p class="pc-note">${t('Not listed? Pick the nearest big city — it’s close enough for the hour.')}</p><button class="linkbtn" id="pcNone">${t("I'm not sure — skip this")}</button>`;
    $('#pcBack').addEventListener('click', countries);
    $('#pcNone').addEventListener('click', () => panel._done?.(''));
    const all = await geo(cc), q = $('#pcQ'), out = $('#pcList');
    if (!out) return;
    const label = (x) => (zh && x.zh) || x.city;
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      const hit = (x) => [label(x), x.city, x.alt || '', x.region].some((v) => v.toLowerCase().includes(s));
      const rank = (x) => (label(x).toLowerCase().startsWith(s) || x.city.toLowerCase().startsWith(s) ? 0 : 1);
      const hits = (s ? all.filter(hit).sort((a, b) => rank(a) - rank(b)) : all).slice(0, 80);
      out.innerHTML = hits.length ? hits.map((x) => `<button data-c="${esc(x.name)}"${x.name === value ? ' class="on"' : ''}><span>${esc(label(x))}${x.region ? `<em>${esc(x.region)}</em>` : ''}</span>${x.name === value ? `<small>${t('Selected')}</small>` : ''}</button>`).join('')
        : `<p>${t('No match. Try the nearest big city.')}</p>`;
    };
    draw(); q.addEventListener('input', draw);
    out.addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) panel._done?.(b.dataset.c); });
    if (matchMedia('(pointer: fine)').matches) q.focus();
  };
  if (cc && list.some((x) => x.cc === cc)) cities(); else countries();
  return p;
}

// a form field that opens the birthday wheel; the value sits in data-v
export function dateField(id, value = '') {
  return `<button type="button" class="input pickfield${value ? '' : ' empty'}" id="${id}" data-v="${esc(value)}">${value ? longDate(value) : t('Select your birthday')}</button>`;
}
export function wireDateField(btn, onPick) {
  btn.addEventListener('click', async () => {
    const v = await pickDate(btn.dataset.v || null);
    if (!v) return;
    btn.dataset.v = v; btn.textContent = longDate(v); btn.classList.remove('empty');
    onPick?.(v);
  });
}
const longDate = (s) => fmt(s, 'long');
