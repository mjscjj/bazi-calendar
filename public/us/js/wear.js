// What to wear today: a photographed outfit whose quiet colors come from your own two lucky elements,
// with one piece in today's lucky color. Each photo (art/wear/<look>.webp) has that piece in plain grey and
// <look>.m.webp says where it is, so any of the lucky colors can be dyed in here.
import { shareWear } from './share.js';
import { $, $$, esc, S, t, store, buzz, track, openSheet, localDay, closeSheet, api, toast, zh, es, you, art, fmt, shareLink } from './core.js';

const LOOKS = ['work', 'easy', 'date'], LABEL = { work: 'Work', easy: 'Casual', date: 'Get-together' };
const EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
// your style, by your two strongest lucky elements: its name and its three quiet colors
const STYLE = {
  sm: ['Cool forest', ['navy', '#2B3450'], ['black', '#2A2A2E'], ['forest green', '#30503F']],
  mh: ['Vintage film', ['forest green', '#30503F'], ['burgundy', '#6E2632'], ['cream', '#EFE6D6']],
  hs: ['Maillard', ['caramel', '#9A6237'], ['chocolate', '#4E3226'], ['cream', '#EFE6D6']],
  jt: ['Quiet luxury', ['camel', '#B78C5E'], ['cream', '#EFE6D6'], ['chocolate', '#4E3226']],
  js: ['City minimal', ['light grey', '#C3C6CB'], ['white', '#F7F7F5'], ['black', '#2A2A2E']],
  mt: ['Old woodland', ['olive', '#66683F'], ['khaki', '#B49B74'], ['chocolate', '#4E3226']],
  hj: ['White and wine', ['ivory', '#F1EADD'], ['light grey', '#C3C6CB'], ['burgundy', '#6E2632']],
  jm: ['Fresh air', ['light grey', '#C3C6CB'], ['white', '#F7F7F5'], ['forest green', '#30503F']],
  ts: ['Campus classic', ['camel', '#B78C5E'], ['navy', '#2B3450'], ['chocolate', '#4E3226']],
  sh: ['Modern contrast', ['navy', '#2B3450'], ['black', '#2A2A2E'], ['burgundy', '#6E2632']],
};
const PAIR = { '4,0': 'sm', '0,1': 'mh', '1,2': 'hs', '3,2': 'jt', '3,4': 'js', '0,2': 'mt', '1,3': 'hj', '3,0': 'jm', '2,4': 'ts', '4,1': 'sh' };
// for each occasion and weather: [the piece in today's color, what it goes with, in the style's first color]
const W = {
  'work-cold2': ['scarf', 'blazer'],
  'easy-cold2': ['hoodie', 'parka'],
  'date-cold2': ['satin skirt', 'short jacket'],
  'work-cool': ['shirt', 'trench coat'],
  'work-cool2': ['knit vest', 'trousers'],
  'easy-cool': ['sweatshirt', 'bomber jacket'],
  'easy-cool2': ['cardigan', 'trousers'],
  'date-cool': ['knit top', 'long skirt'],
  'date-cool2': ['slip dress', 'blazer'],
  'work-hot': ['silk top', 'trousers'],
  'work-hot2': ['midi skirt', 'tote bag'],
  'easy-hot': ['T-shirt', 'shorts'],
  'easy-hot2': ['linen shirt', 'linen trousers'],
  'date-hot': ['linen dress', 'light knit'],
  'date-hot2': ['satin camisole', 'long skirt'],
};
const M = {
  'work-cold': ['sweater', 'overcoat'],
  'work-cold2': ['scarf', 'blazer'],
  'easy-cold': ['sweatshirt', 'parka'],
  'easy-cold2': ['cable knit', 'puffer jacket'],
  'date-cold': ['turtleneck', 'wool jacket'],
  'date-cold2': ['scarf', 'overcoat'],
  'work-cool': ['shirt', 'trench coat'],
  'work-cool2': ['knit polo', 'blazer'],
  'easy-cool': ['sweatshirt', 'bomber jacket'],
  'easy-cool2': ['overshirt', 'trousers'],
  'date-cool': ['fine knit', 'suede jacket'],
  'date-cool2': ['shirt', 'blazer'],
  'work-hot': ['linen shirt', 'trousers'],
  'work-hot2': ['knit polo', 'trousers'],
  'easy-hot': ['T-shirt', 'shorts'],
  'easy-hot2': ['overshirt', 'shorts'],
  'date-hot': ['open-collar shirt', 'linen trousers'],
  'date-hot2': ['linen shirt', 'trousers'],
};
// the first cold-weather look of every style has its own pieces
const OWN = {
  'sm-work-cold': ['turtleneck', 'navy coat'],
  'sm-easy-cold': ['sweater', 'navy puffer'],
  'sm-date-cold': ['satin dress', 'forest green coat'],
  'mh-work-cold': ['turtleneck', 'forest green coat'],
  'mh-easy-cold': ['sweater', 'army jacket'],
  'mh-date-cold': ['satin skirt', 'burgundy jacket'],
  'hs-work-cold': ['tote bag', 'caramel blazer'],
  'hs-easy-cold': ['scarf', 'suede jacket'],
  'hs-date-cold': ['knit dress', 'camel coat'],
  'jt-work-cold': ['sweater', 'camel coat'],
  'jt-easy-cold': ['sweater', 'cream puffer'],
  'jt-date-cold': ['shoulder bag', 'ivory coat'],
  'js-work-cold': ['sweater', 'light grey coat'],
  'js-easy-cold': ['scarf', 'silver puffer'],
  'js-date-cold': ['shoulder bag', 'charcoal coat'],
  'mt-work-cold': ['sweater', 'olive coat'],
  'mt-easy-cold': ['cable knit', 'canvas jacket'],
  'mt-date-cold': ['pleated skirt', 'suede jacket'],
  'hj-work-cold': ['silk top', 'ivory suit'],
  'hj-easy-cold': ['sweater', 'white puffer'],
  'hj-date-cold': ['satin dress', 'ivory coat'],
  'jm-work-cold': ['shirt', 'light grey blazer'],
  'jm-easy-cold': ['cardigan', 'white short coat'],
  'jm-date-cold': ['chiffon skirt', 'light grey coat'],
  'ts-work-cold': ['silk scarf', 'camel coat'],
  'ts-easy-cold': ['cable knit', 'navy pea coat'],
  'ts-date-cold': ['wool skirt', 'plaid blazer'],
  'sh-work-cold': ['silk top', 'navy suit'],
  'sh-easy-cold': ['sweatshirt', 'black denim jacket'],
  'sh-date-cold': ['knit dress', 'black coat'],
};
const LESS = ['large areas of green', 'bright red and purple', 'yellow and brown', 'white and silver', 'black and navy'];

const FEEDS = [4, 0, 1, 2, 3]; // the element that feeds each one, for a chart with a single lucky element
export const pairOf = (xi) => { const a = xi[0], b = xi[1] ?? FEEDS[a]; return PAIR[`${a},${b}`] || PAIR[`${b},${a}`]; };
// two versions of every look, turning day by day; "another look" goes through both, then through both again in the day's second color
export function lookOf(kind, { xi, luck, day, band, men, roll = 0 }) {
  const pair = pairOf(xi), n = Math.round(Date.parse(day + 'T12:00:00Z') / 864e5) + roll;
  return { kind, id: `${pair}-${kind}-${band}${n % 2 ? '2' : ''}${men ? '-m' : ''}`, hex: luck[Math.floor(roll / 2) % luck.length].hex };
}
const parts = (id) => { const [pair, kind, band, m] = id.split('-'); return { pair, kind, own: OWN[m ? '' : id], two: (m ? M : W)[`${kind}-${band}`] }; };

// ---------- dyeing the piece ----------
const pic = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
const dyed = {};
function dye(id, hex, w) {
  return (dyed[id + hex + w] ||= (async () => {
    const [a, m] = await Promise.all([pic(`art/wear/${id}.webp`), pic(`art/wear/${id}.m.webp`)]), c = document.createElement('canvas'), h = Math.round(w * a.height / a.width); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(m, 0, 0, w, h); const q = x.getImageData(0, 0, w, h).data; x.clearRect(0, 0, w, h); x.drawImage(a, 0, 0, w, h);
    const I = x.getImageData(0, 0, w, h), d = I.data, rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), Y = rgb[0] * .3 + rgb[1] * .59 + rgb[2] * .11, T = rgb.map((v) => (v + (Y - v) * .08) * .98); // cloth is never as loud as a screen color
    let sx = 0, sy = 0, sn = 0;
    for (let i = 0; i < d.length; i += 4) {
      const k = q[i + 3] / 255; if (k < .01) continue;
      const r = (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 150, e = r > 1 ? 1 + (r - 1) * .5 : r ** .95, hi = Math.max(0, r - 1) * (1 - Y / 255) * 50;
      for (let j = 0; j < 3; j++) d[i + j] += (Math.min(250, T[j] * e + hi) - d[i + j]) * k;
      if (k > .9) { const p = i / 4; sx += p % w; sy += Math.floor(p / w); sn++; }
    }
    x.putImageData(I, 0, 0);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', .9)); return { url: URL.createObjectURL(blob), x: sn ? sx / sn / w : .5, y: sn ? sy / sn / h : .3 };
  })().catch((e) => { delete dyed[id + hex + w]; throw e; }));
}
const photo = (l, cls = '', in2 = '') => `<span class="wr-ph ${cls}" data-id="${l.id}" data-hex="${l.hex}"><img alt="">${in2}</span>`;
async function paint(root) {
  const all = $$('.wr-ph', root), first = (el) => (el.closest('[data-c]') && el.closest('[data-c]').dataset.c !== root.dataset.at ? 1 : 0);
  for (const el of all.sort((a, b) => first(a) - first(b))) { // what you see first is dyed first
    if (!el.isConnected) return;
    const img = $('img', el), src = `art/wear/${el.dataset.id}.webp`;
    try { const r = await dye(el.dataset.id, el.dataset.hex, el.clientWidth < 140 ? 300 : 800), pin = $('.wr-pin', el); img.src = r.url; if (pin) { pin.style.left = `${r.x * 100}%`; pin.style.top = `${r.y * 100}%`; } } catch { img.src = src; }
    await img.decode?.().catch(() => {}); el.classList.add('on');
  }
}
// the same photos of single things, for the chat's "does it suit me?" (fit.js)
export const itemPhoto = (id, hex, cls, in2) => photo({ id, hex }, cls, in2), paintItems = paint;
const colorName = (hex) => S.C.luckyColors[hex.toUpperCase()] || t('lucky color');
const title = (l) => { const { own, two, pair } = parts(l.id), [a, b] = own || two; const x = t('{a} with {b}', { a: t('{color} {piece}', { color: colorName(l.hex), piece: t(a) }), b: own ? t(b) : t('{color} {piece}', { color: t(STYLE[pair][1][0]), piece: t(b) }) }); return x[0].toUpperCase() + x.slice(1); };

// ---------- the weather where you are: one request a day ----------
let wx = null, wxDay = ''; // asked again on a new day or in a new time zone
const load = () => { const d = localDay() + Intl.DateTimeFormat().resolvedOptions().timeZone; if (!wx || wxDay !== d) { wxDay = d; const p = api('GET', 'wear').then((r) => { p.v = r; return r; }).catch(() => { if (wx === p) wx = null; return null; }); wx = p; } return wx; };
const now = () => wx?.v, mine = () => store.get('wearBand'); // the weather can be set by hand for today
const band = () => (mine()?.day === localDay() ? mine().band : now()?.band || 'cool');
const CLOUD = '<path d="M7 18.5a4 4 0 0 1-.3-8 5.5 5.5 0 0 1 10.6 1.1A3.5 3.5 0 0 1 17 18.5z" fill="#B9C6D6"/>';
const svg = (x) => `<svg class="wr-sky" viewBox="0 0 24 24" aria-hidden="true">${x}</svg>`, SUN = '<circle cx="12" cy="12" r="4.6" fill="#F2B63C"/><g stroke="#F2B63C" stroke-width="2" stroke-linecap="round"><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></g>';
const SKY = { sun: svg(SUN), cloud: svg(`<circle cx="16.5" cy="8" r="4" fill="#F2B63C"/>${CLOUD}`), rain: svg(`<g transform="translate(0 -3)">${CLOUD}</g><path d="M8 18l-1 3M12.5 18l-1 3M17 18l-1 3" stroke="#4C8DAE" stroke-width="2" stroke-linecap="round"/>`) };
const wxLine = () => { // the city is a button, to change it
  const w = now(); if (!w?.city) return ''; const c = (zh && w.city.zh) || (es && w.city.es) || w.city.n, live = w.real && mine()?.day !== localDay();
  return `${live ? SKY[w.sky] : ''}<button type="button" class="wr-city" aria-label="${esc(t('{city}. Change city', { city: c }))}">${esc(c)}</button>${live ? ` ${w.lo === w.hi ? w.lo : `${w.lo}–${w.hi}`}°` : ''} · `;
};
async function changeCity(kind) {
  const { findCity } = await import('./map.js');
const moved = now()?.moved;
  findCity(moved ? t('Somewhere new? Pick your city') : t('Where are you today?'), moved ? t('Your phone changed time zones. We’ll dress you for the weather there.') : t('For the weather and what to wear. Change it whenever you travel.'), async (id) => { await api('PUT', 'wear/city', { id }); store.set('wearBand', null); wx = null; track('us_wear_city', { moved: moved ? 1 : 0 }); wearSheet(kind); }, now()?.cities);
}
const advice = () => (now()?.rain && mine()?.day !== localDay() ? t('Rain later, take the umbrella') : { cold: t('Cold out, don’t skip the coat'), cool: t('Cool in the evening, bring a layer'), hot: t('Hot out, keep it light') }[band()]);
const men = () => (store.get('wearFor') || (S.me?.user?.birth?.gender === '男' ? 'm' : 'w')) === 'm';
let roll = {};
const xiNow = () => (S.today.chart.xi.length ? S.today.chart.xi : ['甲乙', '丙丁', '戊己', '庚辛', '壬癸'].map((x, i) => (x.includes(S.today.chart.dm) ? i : -1)).filter((i) => i >= 0));
const luckNow = () => S.today.outfit?.colors || S.today.strip.days.find((d) => d.date === S.today.date).luck;
const get = (kind) => lookOf(kind, { xi: xiNow(), luck: luckNow(), day: S.today.date, band: band(), men: men(), roll: roll[kind] || 0 });

// ---------- small things in the day's color ----------
const EXTRA = { cold: ['scarf', 'gloves', 'beanie', 'socks', 'nails', 'phone', 'bracelet', 'pouch'], cool: ['scarf', 'socks', 'cap', 'clip', 'earrings', 'nails', 'phone', 'pouch'], hot: ['clip', 'earrings', 'cap', 'scarf', 'nails', 'phone', 'bracelet', 'pouch'] };
const EXTRA_M = { cold: ['beanie', 'gloves', 'socks', 'tie', 'watch', 'phone', 'bracelet'], cool: ['socks', 'cap', 'tie', 'watch', 'phone', 'bracelet'], hot: ['cap', 'socks', 'watch', 'phone', 'bracelet', 'tie'] };
const ITEM = { scarf: 'Silk scarf', gloves: 'Gloves', beanie: 'Beanie', socks: 'Socks', nails: 'Nail polish', phone: 'Phone case', bracelet: 'Bracelet', pouch: 'Small bag', cap: 'Cap', clip: 'Hair clip', earrings: 'Earrings', tie: 'Tie', watch: 'Watch strap', umbrella: 'Umbrella' };
function extras() {
  const luck = luckNow(), rain = now()?.rain && mine()?.day !== localDay(), list = [...(rain ? ['umbrella'] : []), ...(men() ? EXTRA_M : EXTRA)[band()]];
  return `<div class="wr-extra"><h3>${t('Add a little more of today’s color')}</h3><p>${t('Any one of these is enough, even if the clothes are plain.')}</p><div>${list.map((k, i) => { const c = luck[i % luck.length]; return `<span>${photo({ id: `x-${k}`, hex: c.hex }, 'wr-sq')}<b>${t(ITEM[k])}</b><small><i style="background:${c.hex}"></i>${esc(colorName(c.hex))}</small></span>`; }).join('')}</div></div>`;
}

// ---------- the way in: the lucky color on the day card ----------
const seen = () => store.get('wearSeen') === localDay();
const HANGER = '<svg class="wr-hg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 9V7.6a2.2 2.2 0 1 0-2.2-2.2M12 9l8.4 6.3c1.2.9.6 2.7-.9 2.7h-15c-1.5 0-2.1-1.8-.9-2.7z"/></svg>';
// dresses up the color chip of today: a hanger on it, and until it was opened today a dot and a bubble that point the way
export function wearChip(chip) {
  if (!S.today?.chart || !luckNow()) return false;
  load(); chip.classList.add('wr-chip'); chip.insertAdjacentHTML('beforeend', HANGER); chip.setAttribute('aria-label', t('What to wear today'));
  const open = () => { store.set('wearSeen', localDay()); chip.classList.remove('wr-new'); $('.wr-tipoff')?.remove(); track('us_wear_open'); wearSheet(); };
  if (!seen()) { chip.classList.add('wr-new'); chip.insertAdjacentHTML('beforebegin', `<button type="button" class="wr-tipoff" tabindex="-1">${t('What to wear today')}</button>`); $('.wr-tipoff').addEventListener('click', open); }
  chip.addEventListener('click', open); return true;
}

function recipe(l) {
  const [, ...base] = STYLE[parts(l.id).pair], xi = xiNow().slice(0, 2), day = S.today.outfit?.element;
  return `<div class="wr-mix"><div><small>${t('Your own colors')} · ${xi.map((e) => t(EL[e])).join(t(' and '))}</small><p>${base.map(([n, h]) => `<span><i style="background:${h}"></i>${t(n)}</span>`).join('')}</p></div><b>+</b><div class="wr-day"><small>${t('Today’s lucky color')}${day ? ` · ${t(EL['木火土金水'.indexOf(day)])}` : ''}</small><p><span><i style="background:${l.hex}"></i>${esc(colorName(l.hex))}</span></p></div></div>`;
}
// the picture to share: made for me, my lucky color of the day and why it is mine
function shareLook(l) {
  const [name, ...base] = STYLE[parts(l.id).pair], me = you(), color = colorName(l.hex), el = t(EL['木火土金水'.indexOf(S.today.outfit.element)]), names = base.map(([n]) => t(n));
  shareWear(async () => ({ photo: (await dye(l.id, l.hex, 800)).url, art: art(me), hex: l.hex, color, base: base.map(([n, h]) => [t(n), h]), style: t(name), date: fmt(S.today.date, 'md'),
    made: t('Designed just for {name}', { name: me.name }), look: title(l), title: t('My lucky color today: {color}', { color }), today: t('Today’s lucky color'), baseLabel: t('My own colors'),
    why: t('{color} belongs to {el}, one of my lucky elements. My everyday colors are {a}, {b} and {c}.', { color, el, a: names[0], b: names[1], c: names[2] }), cta: t('What’s your lucky color today?'), qr: `s/${me.slug}` }),
  { link: shareLink(`s/${me.slug}`, 'wear'), slug: me.slug, text: t('My lucky color today is {color}, and Flow Day picked my outfit. What’s yours?', { color }), onClose: null });
}
export const openWear = () => { load(); track('us_wear_open'); return wearSheet(); };
async function wearSheet(kind) {
  if (!now()) { openSheet(`<button class="x" aria-label="${t('Close')}">×</button><div class="wr-head"><h2 class="h2">${t('What to wear today')}</h2></div><div class="wr-wait"></div>`, 'wr-panel'); const w = $('.wr-wait'); await Promise.race([load(), new Promise((r) => setTimeout(r, 5000))]); if (!w.isConnected) return; if (!now()) { closeSheet(); toast(t("Couldn't do that. Try again.")); return; } }
  if (now() && !now().city) return changeCity(kind); // never guessed: first you say where you are
  const ch = S.today.chart, less = (ch.ji || []).find((e) => !xiNow().includes(e)); kind ||= 'work';
  const p = openSheet(`<button class="x" aria-label="${t('Close')}">×</button><div class="wr-head"><h2 class="h2">${t('What to wear today')}</h2><p>${wxLine()}${advice()}</p></div>
    <div class="wr-tabs" role="tablist">${LOOKS.map((k) => `<button type="button" role="tab" data-k="${k}" aria-selected="${k === kind}">${t(LABEL[k])}</button>`).join('')}</div>
    <div class="wr-rail">${LOOKS.map((k) => { const l = get(k);
      return `<section class="wr-card" data-c="${k}">${photo(l, 'wr-big', `<span class="wr-style">${t(STYLE[parts(l.id).pair][0])}</span><span class="wr-pin"><i></i><b>${esc(colorName(l.hex))}</b></span>`)}
        <h3>${esc(title(l))}</h3>${recipe(l)}
        <div class="wr-go"><button type="button" class="wr-roll" data-roll="${k}">↻ ${t('Another look')}</button><button type="button" class="btn" data-share="${k}">${t('Share this look')}</button></div></section>`; }).join('')}</div>
    ${extras()}${less == null ? '' : `<p class="wr-less">${t('Go lighter on {colors} today. A small piece is fine.', { colors: t(LESS[less]) })}</p>`}
    <div class="wr-set"><p>${[['cold', 'Cold'], ['cool', 'Mild'], ['hot', 'Hot']].map(([b, n]) => `<button type="button" data-band="${b}" aria-pressed="${b === band()}">${t(n)}</button>`).join('')}</p><p>${[['w', 'Women’s'], ['m', 'Men’s']].map(([b, n]) => `<button type="button" data-for="${b}" aria-pressed="${men() === (b === 'm')}">${t(n)}</button>`).join('')}</p></div>
    ${now()?.real ? `<p class="wr-credit">${t('Weather data from {who}', { who: '<a href="https://www.met.no/en" target="_blank" rel="noopener">MET Norway</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>' })}</p>` : ''}`, 'wr-panel');
  const rail = $('.wr-rail', p), tabs = $$('[data-k]', p), to = (k, smooth) => { const c = $(`[data-c=${k}]`, p); rail.scrollTo({ left: c.offsetLeft - (rail.clientWidth - c.offsetWidth) / 2, behavior: smooth ? 'smooth' : 'instant' }); };
  p.dataset.at = kind; paint(p); to(kind); tabs.forEach((b) => b.addEventListener('click', () => { buzz(5); to(b.dataset.k, true); }));
  const at = () => { const mid = rail.scrollLeft + rail.clientWidth / 2; let best = LOOKS[0], d = 1e9; $$('[data-c]', p).forEach((c) => { const x = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid); if (x < d) { d = x; best = c.dataset.c; } }); return best; };
  rail.addEventListener('scroll', () => { const k = at(); tabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.k === k))); }, { passive: true });
  const again = async (k) => { const y = p.scrollTop; await wearSheet(k); const q = $('.wr-panel'); if (q) q.scrollTop = y; };
  $$('[data-roll]', p).forEach((b) => b.addEventListener('click', () => { const k = b.dataset.roll; roll[k] = (roll[k] || 0) + 1; buzz(8); track('us_wear_roll', { k }); again(k); }));
  $$('[data-share]', p).forEach((b) => b.addEventListener('click', () => shareLook(get(b.dataset.share))));
  $$('[data-for]', p).forEach((b) => b.addEventListener('click', () => { store.set('wearFor', b.dataset.for); again(at()); }));
  $('.wr-city', p)?.addEventListener('click', () => changeCity(at()));
  $$('[data-band]', p).forEach((b) => b.addEventListener('click', () => { store.set('wearBand', { day: localDay(), band: b.dataset.band }); again(at()); }));
}
