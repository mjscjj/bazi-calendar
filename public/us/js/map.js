// Lucky Map: where to travel from the city you live in, by your lucky directions; whether a city suits you (its own
// elements against yours); and when to set off. Every city is shown as a boarding pass (the pieces are in mapname.js). Everyone sees their direction, one place on the map, the city that suits them best and how their own city sits with them; all the cities and the best days to set off are for members.
// The map is a Mercator one on purpose: on it a compass direction is a straight line, so "east" is simply to the right,
// and the beam drawn for a direction frames exactly the places the server picked for it (server/lucky-map.js).
// The land outline is public/us/geo/land.json (scripts/make-map.mjs).
import { $, $$, esc, S, api, t, zh, hz, lang, you, art, elOf, elStyle, loading, fmt, parse, hourRange, WEEK_LONG, LOCALE, track, openSheet, closeSheet, toast, reduced, countUp, plusHidden, sigEyebrow, upsell } from './core.js';
import { needAccount } from './onboard.js';
import { BRAND, elName } from './plus.js';
import { elColor } from './songname.js';
import { dirName, dirsText, placeName, passStub, passRoute, passTear, barcode, topEl, PLANE } from './mapname.js';

const view = () => $('#view');
const W = 360, H = 420; // the map's own units; it scales with the card
const RAD = Math.PI / 180, HALF = 22.5, GLYPH = '木火土金水';
const my = (lat) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * RAD) / 2)) / RAD;
const turn = (d) => ((d + 540) % 360) - 180;
const BAND_NAMES = () => [t('Nearby'), t('Short trip'), t('Far away')];
const COMPASS = () => [t('North'), t('Northeast'), t('East'), t('Southeast'), t('South'), t('Southwest'), t('West'), t('Northwest')];
const MILES = lang === 'en';
const num = (n) => n.toLocaleString(LOCALE);
const far = (km) => { const v = MILES ? km * 0.6214 : km, r = v < 100 ? Math.round(v / 5) * 5 : Math.round(v / 10) * 10; return MILES ? t('{n} mi', { n: num(r) }) : t('{n} km', { n: num(r) }); };
const high = (m) => (MILES ? t('{n} ft', { n: num(Math.round((m * 3.281) / 10) * 10) }) : t('{n} m', { n: num(m) }));
const nameOf = placeName;
const regionOf = (p) => (zh ? hz(p.rz) : null) || p.r || '';
let REGIONS; const country = (cc) => { try { REGIONS ||= new Intl.DisplayNames([LOCALE], { type: 'region' }); return REGIONS.of(cc) || cc; } catch { return cc; } };
// what goes under a place's name: its state or province when it's in your own country, its country otherwise
const whereOf = (p, home) => (p.cc === home.cc ? regionOf(p) || country(p.cc) : country(p.cc));
const monthShort = (ym) => new Intl.DateTimeFormat(LOCALE, { month: 'short' }).format(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1, 1));
const glyph = (e) => (zh ? hz(GLYPH[e]) : GLYPH[e]);
const LOCK = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const PIN = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.3" fill="currentColor"/></svg>';
const FIND = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

// ---------- a city's elements and how it suits you ----------
const lead = (els) => els.map((v, e) => [v, e]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[1]);
const VERDICTS = () => [[82, t('A great match'), t('Good for long stays, and for the big moments.')], [68, t('A good match'), t('Easy to be in. Good for holidays and work trips.')], [52, t('An even match'), t('It neither lifts nor drains you. Go for what the trip itself offers.')], [0, t('Takes more out of you'), t('It can wear you down. Keep trips short and plan in some rest.')]];
const verdict = (score) => VERDICTS().find((v) => score >= v[0]);
// ---------- a city's boarding pass ----------
const dir8 = (deg) => COMPASS()[Math.round(deg / 45) % 8];
// the line across the top of a pass: from home, which way and how far. Where words run long, the way and the distance alone
const wayTo = (a, home) => { const to = `${esc(dir8(a.deg))} · ${esc(far(a.km))}`; return zh ? passRoute(esc(nameOf(home)), to) : `<span class="bp-rt one">${PLANE}<span>${to}</span></span>`; };
const hue = (a) => elColor(topEl(a.els));
// the city's strongest elements in a line, each in its own colour, over the barcode that draws the same shares
const mixLine = (els, k) => `<span class="bp-mx">${lead(els).filter((e) => els[e]).slice(0, k).map((e) => `<i style="--c:${elColor(e)}"><b>${glyph(e)}</b>${els[e]}</i>`).join('')}</span>`;
const tear = (a) => (a.locked ? passTear(null, t('match'), t('For members')) : passTear(a.score, t('match'), esc(verdict(a.score)[1]), hue(a)));
// the name a pass prints small beside the city's: in Chinese its name in Latin letters, like a real pass; otherwise where it is
const subOf = (a, home) => (zh ? a.n : whereOf(a, home));
const CLIMATES = () => ({
  rain: t('Hot and wet all year'), savanna: t('Hot, with a dry season'), hotdesert: t('A hot desert climate'), colddesert: t('Dry, with cold winters'),
  hotsteppe: t('Hot and dry'), coldsteppe: t('Dry and cool'), med: t('Dry sunny summers, mild winters'), monsoon: t('Hot wet summers, dry winters'),
  spring: t('Mild like spring all year'), humid: t('Hot humid summers, mild winters'), oceanic: t('Mild and green, with rain all year'),
  conthot: t('Hot summers, freezing winters'), cont: t('Cold winters, mild summers'), subarctic: t('Long, bitter winters'), polar: t('Cold all year'),
});
// what life in a well-known city is like now (server/city-life.json), which counts for more than its climate
const LIVES = () => ({ finance: t('A financial centre'), trade: t('A port and trading city'), tech: t('A technology hub'), industry: t('A city that makes things'), energy: t('Built on oil and energy'), culture: t('A city of arts and learning'),
  capital: t('A seat of government'), heritage: t('An old city, steeped in history'), green: t('A green, easy-going city'), show: t('Entertainment, fashion and nightlife'), resort: t('A place people come to rest'), faith: t('A holy city') });
const WATERS = () => ({ sea: t('By the sea'), nearsea: t('Not far from the sea'), lake: t('On a great lake'), river: t('On a great river') });
// one line per reason: what kind it is, what it says, and which elements it adds
function reasonRow([kind, key, els, n]) {
  const label = { life: t('City life'), climate: t('Climate'), green: t('Greenery'), sun: t('Sunshine'), land: t('Land'), water: t('Waters') }[kind];
  const h = kind === 'land' && n ? high(n) : ''; // a plain has no height
  const text = kind === 'life' ? LIVES()[key] : kind === 'climate' ? CLIMATES()[key]
    : kind === 'green' ? { lush: t('Lush and green all year'), leafy: t('Plenty of trees and green'), some: t('Green in season') }[key]
    : kind === 'sun' ? (key === 'tropic' ? t('In the tropics, with strong sun all year') : t('Low latitude, with plenty of sun'))
    : kind === 'land' ? { plateau: t('A high plateau, {h} up', { h }), highland: t('Up in the highlands, at {h}', { h }), hills: t('Among hills, at {h}', { h }), plain: t('An inland plain') }[key]
    : key.split('+').map((k) => WATERS()[k]).join(' · ');
  return `<li><small>${label}</small><span>${esc(text)}</span><em>${els.map((e) => `<i style="--c:${elColor(e)}">${glyph(e)}</i>`).join('')}</em></li>`;
}
// the city's five elements, one labelled bar each, always in the same order (the colour never has to carry the name alone)
const meters = (els) => `<ul class="mc-meters">${els.map((v, e) => `<li style="--c:${elColor(e)};--i:${e}"><b>${glyph(e)}</b><small>${elName(e)}</small><span><i style="--w:${v}%"></i></span><em>${v}%</em></li>`).join('')}</ul>`;
// the city's elements and what each does for this person, in one table: share, which kind of element it is for them, and the points it adds or takes; then the direction, and the total over where everyone starts
function matchTable(a) {
  const s = a.sum, signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : '0');
  const kind = (rank) => [t('your first lucky element'), t('your second lucky element'), t('your third lucky element')][rank] || (rank > 2 ? t('a lucky element') : t('drains you a little'));
  const pts = (e) => s.parts.find((r) => r[0] === e)?.[3] || 0;
  // what adds comes first (the most first), then the direction, then what does nothing, then what takes away
  const order = a.els.map((v, e) => [v, e]).sort((x, y) => pts(y[1]) - pts(x[1]) || y[0] - x[0]), ups = order.filter((x) => pts(x[1]) > 0), rest = order.filter((x) => pts(x[1]) <= 0);
  const row = ([v, e], i) => { const part = s.parts.find((r) => r[0] === e), n = part ? part[3] : 0; return `<li class="${n > 0 ? 'up' : n < 0 ? 'down' : 'flat'}" style="--c:${elColor(e)};--i:${i}"><b>${glyph(e)}</b><div><p><strong>${elName(e)} ${v}%</strong><small>${part ? kind(part[2]) : t('neither lifts nor drains you')}</small></p><span><i style="--w:${v}%"></i></span></div><em>${part ? signed(n) : '\u2013'}</em></li>`; };
  return `<ul class="mc-meters mc-match" id="mcSum">${ups.map(row).join('')}
    ${s.dir ? `<li class="up line"><p>${a.dir.rank ? t('In your second lucky direction') : t('In your main lucky direction')}</p><em>${signed(s.dir)}</em></li>` : ''}
    ${rest.map((x, i) => row(x, i + ups.length)).join('')}
    <li class="total"><p>${t('match')}<small>${t('Where everyone starts')} ${s.base}${s.total > 99 ? ` \u00b7 ${t('Scores stop at 99.')}` : s.total < 18 ? ` \u00b7 ${t('Scores stop at 18.')}` : ''}</small></p><em>${a.score}</em></li></ul>`;
}
// a city's sheet: its pass writ large, how it sits with you, and its elements with the reasons. `on`: { home, saved, save, drop }
function citySheet(a, on) {
  const home = on.home, mine = a.id === home.id, v = a.locked ? null : verdict(a.score);
  const panel = openSheet(`<div class="mc-head" style="--c:${hue(a)}"><button class="x" aria-label="${t('Close')}">×</button>
      <span class="mc-mark" aria-hidden="true">${passStub(a)}</span>
      ${mine ? `<span class="bp-rt"><span>${t('Where you live')}</span></span>` : wayTo(a, home)}
      <h2>${esc(nameOf(a))}</h2><p>${esc(mine ? whereOf(a, { cc: '' }) : whereOf(a, home))}</p>
      ${a.locked ? `<div class="mc-score"><small>${t('match')}</small><b class="q">${LOCK}</b></div>` : `<button type="button" class="mc-score" id="mcScore" aria-label="${t('How the score adds up')}"><small>${t('match')}<u aria-hidden="true">?</u></small><b>${a.score}</b><i>${esc(v[1])}</i></button>`}</div>
    <div class="mc-tear">${barcode(a, 64)}</div>
    <div class="mc-body">
      ${a.locked ? `<p class="mc-advice">${t('How well it suits you is for members')}</p><a class="btn block" href="#/plus" id="mcUnlock">${t('Unlock {brand} to see your match', { brand: BRAND() })}</a>` : `<p class="mc-advice">${esc(v[2])}</p>`}
      <h3>${a.sum ? t('This city’s elements, and what they do for you') : t('This city’s elements')}</h3>${a.sum ? matchTable(a) : meters(a.els)}
      <ul class="mc-why">${a.why.map(reasonRow).join('')}</ul>
      ${mine ? '' : `<button type="button" class="btn ghost block" id="mcKeep">${on.saved ? t('Remove from my cities') : t('Keep in my cities')}</button>`}
    </div>`, 'mc-sheet');
  if (!a.locked) countUp($('.mc-score b', panel), a.score, 1000);
  $('#mcScore', panel)?.addEventListener('click', () => { track('us_map_sum', { from: 'score' }); $('#mcSum', panel)?.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); });
  $('#mcUnlock', panel)?.addEventListener('click', () => { track('us_map_unlock', { from: 'city' }); closeSheet(); });
  $('#mcKeep', panel)?.addEventListener('click', async (e) => { e.target.disabled = true; try { await (on.saved ? on.drop(a) : on.save(a)); closeSheet(); } catch (x) { e.target.disabled = false; toast(x.message); } });
}

// ---------- the land ----------
let LAND = null; // each outline: { x: longitudes, y: Mercator heights, box: [west, east, low, high], lake }
function land() {
  return (LAND ||= fetch('geo/land.json').then((r) => r.json()).then((j) => ['land', 'lakes'].flatMap((k) => j[k].map((a) => {
    const n = a.length / 2, x = new Float32Array(n), y = new Float32Array(n), box = [999, -999, 999, -999];
    for (let i = 0, px = 0, py = 0; i < n; i++) {
      px += a[2 * i]; py += a[2 * i + 1]; x[i] = px / 100; y[i] = my(py / 100);
      if (x[i] < box[0]) box[0] = x[i]; if (x[i] > box[1]) box[1] = x[i]; if (y[i] < box[2]) box[2] = y[i]; if (y[i] > box[3]) box[3] = y[i];
    }
    return { x, y, box, lake: k === 'lakes' };
  }))).catch(() => { LAND = null; return []; }));
}

// ---------- one band's map ----------
// the places a band shows: for a member all of them; for anyone else the one example
const inBand = (m, bi, p) => p && p.km >= m.bands[bi].min && p.km < m.bands[bi].max;
const shown = (m, bi) => (m.full ? m.bands[bi].places : inBand(m, bi, m.sample) ? [m.sample] : []);
const countOf = (m, bi) => (m.full ? m.bands[bi].places.length : m.bands[bi].count);
// a point `km` away from `a` along the great circle that leaves towards `deg`: for the distance rings
function reach(a, deg, km) {
  const d = km / 6371, f = a.lat * RAD, th = deg * RAD, f2 = Math.asin(Math.sin(f) * Math.cos(d) + Math.cos(f) * Math.sin(d) * Math.cos(th));
  return { lat: f2 / RAD, lng: a.lng + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(f), Math.cos(d) - Math.sin(f) * Math.sin(f2)) / RAD };
}
const textWidth = (s, size) => [...s].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e80 ? size : size * 0.58), 0);

// `kept`: the boxes (in map units) of what lies over the map, the headline first and the "from" chip second. Names keep clear of them
function mapSvg(m, bi, rings, kept) {
  const home = m.home, hy = my(home.lat), pts = shown(m, bi).map((p) => ({ p, x: turn(p.lng - home.lng), y: hy - my(p.lat) }));
  // frame the home city and the band's places inside what the headline and the chip leave free; with nothing to show, the band's own reach
  const TOP = Math.max(80, Math.min(190, kept[0][3])), BOT = Math.max(40, Math.min(90, H - kept[1][1])), CY = (TOP + H - BOT) / 2;
  const perKm = 1 / (111.32 * Math.cos(home.lat * RAD)), reachDeg = [400, 2000, 9000][bi] * perKm;
  let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  for (const q of pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
  if (!pts.length) for (const d of m.dirs.filter((d) => d.rank === 0)) { const r = Math.min(reachDeg, 110) * 0.8; x0 = Math.min(x0, Math.sin(d.deg * RAD) * r); x1 = Math.max(x1, Math.sin(d.deg * RAD) * r); y0 = Math.min(y0, -Math.cos(d.deg * RAD) * r); y1 = Math.max(y1, -Math.cos(d.deg * RAD) * r); }
  let k = Math.min((W - 124) / Math.max(x1 - x0, 1e-6), (H - TOP - BOT - 44) / Math.max(y1 - y0, 1e-6), W / (reachDeg * [0.5, 0.45, 0.2][bi]));
  // never show past the top or the bottom of the world
  const north = hy - my(82), south = hy - my(-60);
  k = Math.max(k, H / (south - north));
  const cx = (x0 + x1) / 2, cy = Math.max(north + CY / k, Math.min(south - (H - CY) / k, (y0 + y1) / 2));
  const sx = (x) => W / 2 + (x - cx) * k, sy = (y) => CY + (y - cy) * k, f1 = (v) => Math.round(v * 10) / 10;
  // the land that falls inside the frame (the world repeats sideways, so try it one turn to each side too)
  const west = cx - W / 2 / k, east = cx + W / 2 / k, top = cy - CY / k, bottom = cy + (H - CY) / k;
  let landD = '', lakeD = '';
  for (const r of rings) for (const shift of [-360, 0, 360]) {
    const off = shift - home.lng;
    if (r.box[1] + off < west || r.box[0] + off > east || hy - r.box[3] > bottom || hy - r.box[2] < top) continue;
    let d = '', lx = 1e9, ly = 1e9;
    for (let i = 0; i < r.x.length; i++) {
      const X = sx(r.x[i] + off), Y = sy(hy - r.y[i]);
      if (i && i < r.x.length - 1 && Math.abs(X - lx) < 0.6 && Math.abs(Y - ly) < 0.6) continue; // closer than a pixel to the last point: skip
      d += `${d ? 'L' : 'M'}${f1(X)} ${f1(Y)}`; lx = X; ly = Y;
    }
    if (r.lake) lakeD += d + 'Z'; else landD += d + 'Z';
  }
  // a faint grid of meridians and parallels, coarser the further out the map looks
  const step = [2, 10, 30][bi]; let grid = '';
  for (let g = Math.ceil((west + home.lng) / step) * step; g <= east + home.lng; g += step) grid += `M${f1(sx(g - home.lng))} 0V${H}`;
  for (let g = -80; g <= 80; g += step) { const Y = sy(hy - my(g)); if (Y > 0 && Y < H) grid += `M0 ${f1(Y)}H${W}`; }
  const hx = sx(0), hY = sy(0), R = Math.hypot(W, H);
  // names must not sit on each other, on the headline or on the chip: every box that gets used is remembered. A place's own light doesn't count against its name
  const taken = [[hx - 33, hY - 33, hx + 33, hY + 33]], spots = pts.map((q) => [sx(q.x) - 9, sy(q.y) - 8, sx(q.x) + 9, sy(q.y) + 8]);
  const hits = (b, o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1];
  const free = (b, own = -1) => b[0] >= 3 && b[2] <= W - 3 && b[1] >= 3 && b[3] <= H - 3 && ![...kept, ...taken].some((o) => hits(b, o)) && !spots.some((o, i) => i !== own && hits(b, o));
  // the beams, with light running out along the main ones, and each one's name where its middle line leaves the map
  let fans = '', tags = '', arcs = '';
  m.dirs.forEach((d, i) => {
    const ray = (deg, len) => [hx + Math.sin(deg * RAD) * len, hY - Math.cos(deg * RAD) * len], a = ray(d.deg - HALF, R), b = ray(d.deg + HALF, R), c = elColor(d.el), main = d.rank === 0;
    const flow = main ? [-14, -5, 5, 14].map((o, j) => { const p1 = ray(d.deg + o, 34), p2 = ray(d.deg + o, R); return `<path class="mp-flow" style="--j:${j}" d="M${f1(p1[0])} ${f1(p1[1])}L${f1(p2[0])} ${f1(p2[1])}"/>`; }).join('') : '';
    fans += `<g class="mp-fan${main ? '' : ' second'}" style="--c:${c};--i:${i};transform-origin:${f1(hx)}px ${f1(hY)}px"><path d="M${f1(hx)} ${f1(hY)}L${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}Z" class="mp-wedge"/><path class="mp-edge" d="M${f1(a[0])} ${f1(a[1])}L${f1(hx)} ${f1(hY)}L${f1(b[0])} ${f1(b[1])}"/>${flow}</g>`;
    const a1 = ray(d.deg - HALF, 29), a2 = ray(d.deg + HALF, 29);
    arcs += `<path class="mp-arc${main ? '' : ' second'}" style="--c:${c}" d="M${f1(a1[0])} ${f1(a1[1])}A29 29 0 0 1 ${f1(a2[0])} ${f1(a2[1])}"/>`;
    // walk out along the middle line to just inside the frame, then back in until the name is clear of the headline and the chip
    const ux = Math.sin(d.deg * RAD), uy = -Math.cos(d.deg * RAD), label = dirName(d.deg), w = textWidth(label, 12) + 22;
    let len = Math.min(ux > 0.01 ? (W - 8 - w / 2 - hx) / ux : ux < -0.01 ? (8 + w / 2 - hx) / ux : 1e9, uy > 0.01 ? (H - 18 - hY) / uy : uy < -0.01 ? (18 - hY) / uy : 1e9);
    const boxAt = (l) => [hx + ux * l - w / 2, hY + uy * l - 11, hx + ux * l + w / 2, hY + uy * l + 11];
    while (len > 56 && [...kept, ...spots].some((o) => hits(boxAt(len), o))) len -= 6;
    const tx = hx + ux * len, ty = hY + uy * len;
    taken.push(boxAt(len));
    tags += `<g class="mp-tag${main ? '' : ' second'}" style="--c:${c}"><rect x="${f1(tx - w / 2)}" y="${f1(ty - 10.5)}" width="${f1(w)}" height="21" rx="10.5"/><text x="${f1(tx)}" y="${f1(ty + 4.2)}" text-anchor="middle">${esc(label)}</text></g>`;
  });
  // each place: a dotted route out to it, its dot, and its name on whichever side is free (beside it first, then above or below, then the corners)
  let routes = '';
  const dots = pts.map((q, i) => {
    const X = sx(q.x), Y = sy(q.y), c = elColor(q.p.el);
    { const bow = 0.16 * (X < hx ? -1 : 1); routes += `<path class="mp-route${q.p.rank ? ' second' : ''}" style="--c:${c};--i:${i}" d="M${f1(hx)} ${f1(hY)}Q${f1((hx + X) / 2 + (Y - hY) * bow)} ${f1((hY + Y) / 2 - (X - hx) * bow)} ${f1(X)} ${f1(Y)}"/>`; }
    const name = nameOf(q.p), w = textWidth(name, 12);
    const box = [[X + 9, Y - 8, X + 9 + w, Y + 8], [X - 9 - w, Y - 8, X - 9, Y + 8], [X - w / 2, Y - 24, X + w / 2, Y - 9], [X - w / 2, Y + 9, X + w / 2, Y + 24], [X + 7, Y - 22, X + 7 + w, Y - 7], [X - 7 - w, Y - 22, X - 7, Y - 7], [X + 7, Y + 7, X + 7 + w, Y + 22], [X - 7 - w, Y + 7, X - 7, Y + 22]].find((b) => free(b, i));
    if (box) taken.push(box);
    return `<g class="mp-dot${q.p.rank ? ' second' : ''}" data-id="${q.p.id}" style="--c:${c};--i:${i}"><circle class="glow" cx="${f1(X)}" cy="${f1(Y)}" r="11"/><circle class="core" cx="${f1(X)}" cy="${f1(Y)}" r="4.5"/>${box ? `<text x="${f1(box[0])}" y="${f1(box[1] + 12)}">${esc(name)}</text>` : ''}</g>`;
  }).join('');
  // the home city: a compass dial around your picture, and its name wherever there's room
  const homeName = nameOf(home), hw = textWidth(homeName, 12);
  const homeSpots = [[hx - hw / 2, hY + 35, hx + hw / 2, hY + 50], [hx - hw / 2, hY - 50, hx + hw / 2, hY - 35], [hx - 37 - hw, hY - 8, hx - 37, hY + 8], [hx + 37, hY - 8, hx + 37 + hw, hY + 8]], homeBox = homeSpots.find((b) => free(b)) || homeSpots[0];
  taken.push(homeBox);
  const ticks = Array.from({ length: 24 }, (_, i) => { const a = i * 15 * RAD, r1 = i % 6 === 0 ? 19.5 : i % 3 === 0 ? 22 : 23.5; return `M${f1(hx + Math.sin(a) * r1)} ${f1(hY - Math.cos(a) * r1)}L${f1(hx + Math.sin(a) * 25.5)} ${f1(hY - Math.cos(a) * 25.5)}`; }).join('');
  // distance rings, where they stay honest (far away a circle on this map is no circle at all). Each one's label sits clear of the beams
  const ringKm = [[200, 400], [1000, 2000], []][bi], away = (deg) => Math.min(...m.dirs.map((d) => Math.abs(turn(deg - d.deg))));
  const ringsSvg = ringKm.map((km) => {
    const pt = (deg) => { const q = reach(home, deg, km); return [sx(turn(q.lng - home.lng)), sy(hy - my(q.lat))]; };
    let d = ''; for (let a = 0; a <= 360; a += 5) { const [X, Y] = pt(a); d += `${a ? 'L' : 'M'}${f1(X)} ${f1(Y)}`; }
    const label = far(km), lw = textWidth(label, 9.5) + 4;
    const at = Array.from({ length: 24 }, (_, i) => i * 15).sort((a, b) => away(b) - away(a)).map(pt).map(([X, Y]) => [X - lw / 2, Y - 7, X + lw / 2, Y + 7]).find((b) => free(b));
    if (at) taken.push(at);
    return [`<path class="mp-ring" d="${d}Z"/>`, at ? `<text class="mp-ringt" x="${f1((at[0] + at[2]) / 2)}" y="${f1(at[1] + 10.5)}" text-anchor="middle">${esc(label)}</text>` : ''];
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" style="--hx:${f1((hx / W) * 100)}%;--hy:${f1((hY / H) * 100)}%" aria-label="${esc(t('A map of your lucky directions from {city}', { city: homeName }))}">
    <defs><clipPath id="mpMe${bi}"><circle cx="${f1(hx)}" cy="${f1(hY)}" r="13"/></clipPath></defs>
    <rect class="mp-sea" width="${W}" height="${H}"/>
    <path class="mp-grid" d="${grid}"/><path class="mp-land" d="${landD}"/>${lakeD ? `<path class="mp-lake" d="${lakeD}"/>` : ''}
    ${ringsSvg.map((r) => r[0]).join('')}<g class="mp-fans">${fans}</g>${ringsSvg.map((r) => r[1]).join('')}${routes}
    <g class="mp-home"><circle class="mp-pulse" cx="${f1(hx)}" cy="${f1(hY)}" r="29"/><circle class="mp-dial" cx="${f1(hx)}" cy="${f1(hY)}" r="29"/><path class="mp-ticks" d="${ticks}"/>${arcs}<circle class="mp-halo" cx="${f1(hx)}" cy="${f1(hY)}" r="15"/><image href="${art(you())}" x="${f1(hx - 13)}" y="${f1(hY - 13)}" width="26" height="26" preserveAspectRatio="xMidYMid slice" clip-path="url(#mpMe${bi})"/>
      <text x="${f1((homeBox[0] + homeBox[2]) / 2)}" y="${f1(homeBox[1] + 12)}" text-anchor="middle">${esc(homeName)}</text></g>
    ${dots}${tags}
  </svg>`;
}

// ---------- a band's places, as a strip of small passes under the map ----------
function stripHtml(m, bi) {
  const b = m.bands[bi], none = `<p class="mp-none">${bi === 2 ? t('No big cities that way from here.') : t('No big cities that way within {d} of here. Try a longer trip.', { d: far(b.max) })}</p>`;
  const card = (p, i) => `<button type="button" class="bp mini mp-tile" data-id="${p.id}" style="--i:${i}">${passStub(p)}<span class="bp-mn"><b class="bp-nm"><span>${esc(nameOf(p))}</span></b><small>${esc(whereOf(p, m.home))}</small><i>${esc(dirName(p.dir))} · ${esc(far(p.km))}</i></span>${passTear(p.score, t('match'), '', hue(p))}</button>`;
  // a member's places: the main direction first, and within a direction the ones that suit you best
  if (m.full) return b.places.length ? b.places.slice().sort((x, y) => x.rank - y.rank || y.score - x.score).map(card).join('') : none;
  // not a member: the one example, and the way in to the rest beside it (the app with nothing for sale shows the example alone)
  const mine = inBand(m, bi, m.sample) ? m.sample : null, total = m.bands.reduce((n, x) => n + x.count, 0) - (m.sample ? 1 : 0);
  return `${mine ? card(mine, 0) : ''}${plusHidden() ? '' : `<a class="mp-tile more" href="#/plus" id="mpUnlock" style="--i:1"><span class="mp-locks" aria-hidden="true">${LOCK}${LOCK}${LOCK}</span><b>${total === 1 ? t('1 place is waiting') : t('{n} places are waiting', { n: total })}</b><small>${t('Unlock {brand} to see them all', { brand: BRAND() })}</small></a>`}`;
}

// ---------- the next trip: the pass at the top ----------
// The nearest good days to set off, each with a far city that suits you. A day keeps its city (picked by the date), so the
// pass stays put until that day has gone by, and then the next day and another city take its place.
const dayNo = (d) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 864e5);
function trips(m) {
  const all = ([2, 1, 0].map((i) => m.bands[i].places).find((l) => l.length) || []).slice().sort((x, y) => y.w - x.w), fit = all.filter((p) => p.score >= 60 && p.w >= 180).slice(0, 6), pool = fit.length ? fit : all.slice(0, 1), used = new Set(); // well known, and a fair match or better
  return m.soon.map((d) => { let k = pool.length ? dayNo(d.date) % pool.length : 0; while (pool.length > used.size && used.has(k)) k = (k + 1) % pool.length; used.add(k); return { ...d, place: pool[k] || null, left: dayNo(d.date) - dayNo(m.today) }; });
}
const leftWord = (n) => (n === 0 ? t('Today') : n === 1 ? t('Tomorrow') : t('In {n} days', { n }));
const tripPass = (m, x) => `<${x.place ? 'button type="button"' : 'div'} class="tp-pass" id="tpPass"${x.place ? ` data-id="${x.place.id}"` : ''} style="--c:${x.place ? hue(x.place) : 'var(--el)'}">
    ${x.place ? `<span class="tp-mark" aria-hidden="true">${passStub(x.place)}</span>` : ''}
    <small>${t('Your next good day to travel')}</small>
    <b class="tp-day">${esc(fmt(x.date, 'md'))}<i>${esc(WEEK_LONG[parse(x.date).getDay()])}</i></b><em class="tp-left">${leftWord(x.left)}</em>
    <span class="tp-foot">${x.place ? `<span class="tp-way"><span>${esc(nameOf(m.home))}</span>${PLANE}<strong>${esc(nameOf(x.place))}</strong></span>` : ''}${x.hours[0] != null ? `<span class="tp-h">${t('Best to leave {hours}', { hours: esc(hourRange(x.hours[0])) })}</span>` : ''}</span></${x.place ? 'button' : 'div'}>`;
function tripHtml(m) {
  if (m.full) { const l = trips(m); return l.length ? `<section class="tp"><div id="tpBox">${tripPass(m, l[0])}</div>${l.length > 1 ? `<div class="tp-tabs">${l.map((x, i) => `<button type="button" data-t="${i}" aria-pressed="${i === 0}"><b>${esc(fmt(x.date, 'md'))}</b><small>${esc(x.place ? nameOf(x.place) : leftWord(x.left))}</small></button>`).join('')}</div>` : ''}${whenHtml(m)}</section>` : whenHtml(m); }
  if (plusHidden() || !m.sample) return '';
  return `<section class="tp"><a class="tp-pass locked" id="tpLock" href="#/plus" style="--c:${hue(m.sample)}"><span class="tp-mark" aria-hidden="true">${passStub(m.sample)}</span>
    <small>${t('Your next good day to travel')}</small><b class="tp-day">${LOCK}<i>${t('For members')}</i></b>
    <span class="tp-foot"><span class="tp-way"><span>${esc(nameOf(m.home))}</span>${PLANE}<strong>${esc(nameOf(m.sample))}</strong></span><span class="tp-h">${t('See the day and the hour')} ›</span></span></a></section>`;
}

// ---------- when to set off ----------
function whenHtml(m) {
  const most = Math.max(1, ...m.months.map((x) => x.days.length)), top = m.months.map((x) => x.days.length).sort((a, b) => b - a)[2] || 1;
  const bars = m.months.map((x, i) => { const n = x.days.length, hot = n >= top && n > 0; return `<button type="button" class="mp-mo${hot ? ' hot' : ''}" data-i="${i}" aria-pressed="false" aria-label="${esc(`${monthShort(x.month)}: ${n}`)}"><em>${hot ? n : ''}</em><i style="--h:${Math.round((n / most) * 100)}%"></i><small>${esc(monthShort(x.month))}</small></button>`; }).join('');
  return `<div class="card mp-when">
    <p class="mp-cap">${t('Good days to set off, month by month')}</p>
    <div class="mp-months" id="mpMonths">${bars}</div>
    <div class="mp-days" id="mpDays"></div></div>`;
}
// a month's good days; the best three of the next three months carry a star
function daysHtml(mo, best) {
  if (!mo.days.length) return `<p class="muted">${t('No stand-out days this month. Go when it suits you.')}</p>`;
  const days = mo.days.map((d) => `${mo.month}-${String(d).padStart(2, '0')}`), star = days.some((d) => best.has(d));
  return `<p class="mp-daysh">${esc(new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' }).format(new Date(Number(mo.month.slice(0, 4)), Number(mo.month.slice(5)) - 1, 1)))}</p><ul>${days.map((d) => `<li${best.has(d) ? ' class="top"' : ''}>${best.has(d) ? '✦ ' : ''}${esc(fmt(d))}</li>`).join('')}</ul>${star ? `<p class="mp-star">${t('✦ Among the best three in the next three months')}</p>` : ''}`;
}

// ---------- finding a city: for where you set off from, and for the cities you want to look at ----------
export function findCity(title, note, pick, first = []) { // first: cities to show before anything is typed
  const panel = openSheet(`<button class="x" aria-label="${t('Close')}">×</button><div class="mp-pick"><h2 class="h3">${title}</h2><p class="muted">${note}</p>
    <input id="mpQ" type="search" inputmode="search" autocomplete="off" placeholder="${t('Search a city')}" aria-label="${t('Search a city')}"><ul class="mp-hits" id="mpHits"></ul></div>`, 'mp-sheet');
  const q = $('#mpQ', panel), hits = $('#mpHits', panel); let timer, seq = 0;
  const rows = (list) => list.map((p) => `<li><button type="button" data-id="${p.id}"><b>${esc(nameOf(p))}</b><small>${esc([regionOf(p), country(p.cc)].filter((x) => x && x !== nameOf(p)).join(' · '))}</small></button></li>`).join('');
  hits.innerHTML = rows(first);
  q.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const mine = ++seq, text = q.value.trim();
      if (!text) { hits.innerHTML = rows(first); return; }
      let list = []; try { list = (await api('GET', 'places?q=' + encodeURIComponent(text))).list; } catch {}
      if (mine !== seq) return;
      hits.innerHTML = list.length ? rows(list) : `<li class="muted">${t('No city by that name. Try the nearest big one.')}</li>`;
    }, 220);
  });
  hits.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-id]'); if (!b) return;
    b.disabled = true;
    try { await pick(Number(b.dataset.id)); } catch (x) { b.disabled = false; toast(x.message); }
  });
  setTimeout(() => q.focus({ preventScroll: true }), 60);
}

// ---------- the guide: the cities that suit you best, and the ones to take care in ----------
const CARE_TIPS = () => [t('Windy and restless for you. Keep a steady routine and sleep early.'), t('Hot and bright for you. Drink plenty, rest at midday, and don’t overfill your days.'), t('Heavy and damp for you. Eat light and keep moving.'), t('Dry and sharp for you. Keep warm drinks close, and go easy on yourself.'), t('Cold and damp for you. Dress warm and get into the sun when you can.')];
function guideRow(a, i, good) {
  const why = good ? (a.el !== undefined ? t('Rich in {el}, which lifts you', { el: elName(a.el) }) : a.good?.[0] ? t('Rich in {el}, which lifts you', { el: elName(a.good[0][0]) }) : verdict(a.score)[2]) : (a.bad?.[0] ? CARE_TIPS()[a.bad[0][0]] : verdict(a.score)[2]);
  return `<li style="--i:${i}"><button type="button" class="bp sm" data-id="${a.id}">${passStub(a, elName(topEl(a.els)))}<span class="bp-mn"><span class="bp-rt"><span>${esc([country(a.cc), a.km >= 40 ? `${dir8(a.deg)} · ${far(a.km)}` : ''].filter(Boolean).join(' · '))}</span></span><b class="bp-nm"><span>${esc(nameOf(a))}</span></b><small>${esc(why)}</small></span>${tear(a)}</button></li>`;
}

// a list in the guide shows its first city; the rest open on a tap
const guideList = (list, good) => `<ul class="gd-list${list.length > 1 ? ' fold' : ''}">${list.map((a, i) => guideRow(a, i, good)).join('')}</ul>${list.length > 1 ? `<button type="button" class="gd-more" aria-expanded="false" data-n="${list.length - 1}">${moreWord(list.length - 1)}</button>` : ''}`;
const moreWord = (n) => (n === 1 ? t('Show 1 more city') : t('Show {n} more cities', { n }));

// ---------- the page ----------
export async function pageMap() {
  const p = you();
  view().innerHTML = `<div class="page split lmap" style="${elStyle(elOf(p))}"><div class="phead">${sigEyebrow()}<h1 class="h1">${t('Lucky Cities')}</h1></div><div id="mpBody">${S.me ? loading(560) : ''}</div></div>`;
  if (!S.me) {
    $('#mpBody').innerHTML = `<div class="card sg-sign"><p>${t('Your map is drawn from your birthday. Sign in to see it.')}</p><button class="btn" id="mpIn">${t('Sign in')}</button></div>`;
    $('#mpIn').addEventListener('click', () => needAccount(t('Your map is drawn from your birthday. Sign in to see it.'), 'map'));
    return;
  }
  let m;
  try { m = await api('GET', 'map'); } catch (x) { $('#mpBody').innerHTML = `<p class="muted">${esc(x.message)}</p>`; return; }
  if (!$('#mpBody')) return;
  const main = m.dirs.filter((d) => d.rank === 0), second = m.dirs.filter((d) => d.rank === 1), el = m.lucky[0];
  const both = (ds) => dirsText(ds, ds[0]?.rank);
  const solo = !m.full && plusHidden(); // the app with nothing for sale: the one place on the map, the best city and your own, with no mention of the rest
  const st = { band: (m.full ? null : [2, 1, 0].find((i) => inBand(m, i, m.sample))) ?? [2, 1, 0].find((i) => countOf(m, i) > 0) ?? 2 }; // far away first
  $('.lmap').style.setProperty('--c', elColor(el)); // the page wears the colour of your first lucky element
  const reachOf = (i) => [t('within {d}', { d: far(400) }), t('{a}–{b}', { a: num(MILES ? 250 : 400), b: far(2000) }), t('over {d}', { d: far(2000) })][i];
  $('#mpBody').innerHTML = `<div class="mp-cols"><div class="mp-left">${tripHtml(m)}
    <div class="mp-hero" style="--c:${elColor(el)}">
      <div class="mp-stage">
        <div class="mp-map" id="mpMap"></div>
        <button type="button" class="mp-headline" id="mpWhy" aria-label="${t('Why this direction')}"><p>${t('Your lucky direction')}</p><h2${both(main).length > 9 ? ' class="long"' : ''}>${esc(both(main))}</h2>
          <span class="mp-el"><b>${glyph(el)}</b>${t('{el}, your first lucky element', { el: elName(el) })}<i aria-hidden="true">?</i></span></button>
        <button type="button" class="mp-from" id="mpFrom">${PIN}<span>${t('From {city}', { city: `<b>${esc(nameOf(m.home))}</b>` })}</span><i>${t('Change')}</i></button>
      </div>
      <div class="mp-bands"${solo ? ' style="display:none"' : ''} role="tablist" aria-label="${t('How far')}">${BAND_NAMES().map((n, i) => `<button type="button" role="tab" data-b="${i}" aria-selected="${i === st.band}"><b>${n}</b><small>${reachOf(i)}</small></button>`).join('')}</div>
      <div class="mp-strip" id="mpStrip"></div>
    </div>
    ${m.home.guessed ? `<p class="mp-guess">${t('We guessed {city} from your time zone.', { city: esc(nameOf(m.home)) })} <button type="button" class="mp-link" id="mpFrom2">${t('Not where you live? Change it')}</button></p>` : ''}
    </div><div class="mp-right">
    <div class="sec gd-sec"${m.guide.live.length + m.guide.care.length ? '' : ' style="display:none"'}><div class="sec-h"><h2 class="h3">${t('Where life flows for you')}</h2></div>
      ${m.guide.live.length ? `<p class="gd-h good"><i>♥</i>${t('Good to live in, good to visit')}</p>${guideList(m.guide.live, true)}` : ''}
      ${m.guide.care.length ? `<p class="gd-h care"><i>!</i>${t('Take more care here')}</p>${guideList(m.guide.care, false)}` : ''}</div>
    <div class="sec mc-sec"><div class="sec-h"><h2 class="h3">${t('Does a city suit you?')}</h2></div>
      <p class="mc-lede">${t('Every city has its own elements: from the life people lead there first, then its climate, greenery, land and water. See how they sit with yours.')}</p>
      ${solo ? '' : `<button type="button" class="mc-find" id="mcFind">${FIND}<span>${t('Type a city: Tokyo, Paris, Chengdu…')}</span></button>
      <div class="mc-ideas" id="mcIdeas"></div>`}
      <div class="mc-grid" id="mcGrid"></div></div>
    ${m.full ? '' : upsell(t('Every city that suits you, how any city sits with you, and the best days to set off'), 'map')}
    <p class="mp-credit">${t('Map outline from Natural Earth. Cities from GeoNames (CC BY 4.0) and Wikidata. Climate zones from Beck et al. 2018 (CC BY 4.0).')}</p>
    </div></div>`;
  // why this direction: on a tap of the headline
  $('#mpWhy').addEventListener('click', () => { openSheet(`<button class="x" aria-label="${t('Close')}">×</button><div class="mp-pick"><h2 class="h3">${t('Why this direction')}</h2><div class="mp-why">
        <div class="mp-rose" aria-hidden="true"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34"/>${m.dirs.map((d) => `<path style="--c:${elColor(d.el)}" class="${d.rank ? 'second' : ''}" d="M40 40L${(40 + 34 * Math.sin((d.deg - HALF) * RAD)).toFixed(1)} ${(40 - 34 * Math.cos((d.deg - HALF) * RAD)).toFixed(1)}A34 34 0 0 1 ${(40 + 34 * Math.sin((d.deg + HALF) * RAD)).toFixed(1)} ${(40 - 34 * Math.cos((d.deg + HALF) * RAD)).toFixed(1)}Z"/>`).join('')}<text x="40" y="12" text-anchor="middle">${zh ? hz('北') : 'N'}</text></svg></div>
        <div><p><strong>${t('{el} is your first lucky element, and {el} belongs to the {dir}.', { el: elName(el), dir: both(main) })}</strong> ${t('Travelling that way from where you live brings you more of it.')}</p>
        ${second.length ? `<p>${t('Your second direction is {dir}, from {el}.', { dir: both(second), el: elName(m.lucky[1]) })}</p>` : ''}
        <p>${t('Not travelling? The same direction works close to home: walk or drive that way, or meet friends on that side of town.')}</p>
        <p class="muted">${t('A direction covers everything within 22.5° either side of it, measured from {city}. Distances are in a straight line.', { city: esc(nameOf(m.home)) })}</p></div>
      </div></div>`, 'mp-sheet'); track('us_map_why'); });
  $('.gd-sec').addEventListener('click', (e) => { const b = e.target.closest('.gd-more'); if (!b) return; const open = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(open)); b.previousElementSibling.classList.toggle('fold', !open); b.textContent = open ? t('Show fewer') : moreWord(Number(b.dataset.n)); });
  const again = () => pageMap();
  for (const id of ['#mpFrom', '#mpFrom2']) $(id)?.addEventListener('click', () => findCity(t('Where do you set off from?'), t('Usually the city you live in. The map is drawn from there.'), async (id2) => { await api('PUT', 'map/home', { id: id2 }); track('us_map_home'); closeSheet(); again(); }));

  // ----- the cities you look at: your own first, then the ones you've kept -----
  const keep = async (id) => { const a = (await api('POST', 'map/cities', { id })).city; m.cities = [a, ...m.cities.filter((x) => x.id !== a.id)].slice(0, 12); grid(); return a; };
  const sheetFor = (a) => citySheet(a, { home: m.home, saved: m.cities.some((c) => c.id === a.id),
    save: async (c) => { await keep(c.id); track('us_map_city_keep'); },
    drop: async (c) => { await api('DELETE', `map/cities/${c.id}`); m.cities = m.cities.filter((x) => x.id !== c.id); grid(); } });
  // a city's pass: the way there from home, its name, its elements as a line and as the barcode, and the match to tear off
  const cityTile = (a, mine, i) => `<button type="button" class="bp mc-tile${mine ? ' mine' : ''}" data-id="${a.id}" style="--i:${i}">${passStub(a, elName(topEl(a.els)))}
      <span class="bp-mn">${mine ? `<span class="bp-rt"><em class="bp-pill">${t('Your city')}</em><span>${esc(subOf(a, { cc: '' }))}</span></span>` : wayTo(a, m.home)}
      <b class="bp-nm"><span>${esc(nameOf(a))}</span>${mine ? '' : `<em>${esc(subOf(a, m.home))}</em>`}</b>${mixLine(a.els, mine ? 4 : 3)}${barcode(a)}</span>${tear(a)}</button>`;
  function grid() {
    $('#mcGrid').innerHTML = cityTile(m.mine, true, 0) + m.cities.filter((a) => !solo || !a.locked).map((a, i) => cityTile(a, false, i + 1)).join('');
    // a few well-known cities to try, until you've kept some of your own
    const ideas = (m.ideas || []).filter((x) => !m.cities.some((c) => c.id === x.id));
    if (!solo) $('#mcIdeas').innerHTML = m.cities.length < 4 && ideas.length ? `<small>${t('Try')}</small>${ideas.slice(0, 5).map((x) => `<button type="button" data-id="${x.id}">${esc(nameOf(x))}</button>`).join('')}` : '';
  }
  grid();
  const look = async (id, from) => { const a = await keep(id); track('us_map_city_add', { full: m.full, from }); sheetFor(a); };
  $('#mcGrid').addEventListener('click', (e) => { const b = e.target.closest('.mc-tile'); if (!b) return; const a = Number(b.dataset.id) === m.mine.id ? m.mine : m.cities.find((c) => c.id === Number(b.dataset.id)); if (a) { sheetFor(a); track('us_map_city', { full: m.full }); } });
  $('.gd-sec').addEventListener('click', async (e) => { const b = e.target.closest('button[data-id]'); if (!b) return; try { sheetFor((await api('GET', 'map/city?id=' + b.dataset.id)).city); track('us_map_guide', { full: m.full }); } catch (x) { toast(x.message); } });
  $('#mcIdeas')?.addEventListener('click', async (e) => { const b = e.target.closest('button[data-id]'); if (!b) return; b.disabled = true; try { await look(Number(b.dataset.id), 'idea'); } catch (x) { b.disabled = false; toast(x.message); } });
  $('#mcFind')?.addEventListener('click', () => findCity(t('Which city?'), t('Somewhere you live, used to live, or dream of going.'), async (id) => { if (id === m.mine.id) sheetFor(m.mine); else await look(id, 'search'); }));

  $('#mpMap').innerHTML = `<div class="skeleton"></div>`;
  const rings = await land();
  if (!$('#mpMap')) return;
  // where the headline and the "from" chip lie over the map, in the map's own units: the map keeps its names clear of them
  const kept = () => { const s = $('.mp-stage').getBoundingClientRect(), k = W / (s.width || W); return ['.mp-headline', '#mpFrom'].map((q) => { const r = $(q).getBoundingClientRect(); return [(r.left - s.left) * k - 6, (r.top - s.top) * k - 6, (r.right - s.left) * k + 6, (r.bottom - s.top) * k + 6]; }); };
  const show = (bi) => {
    st.band = bi;
    $$('.mp-bands button').forEach((b) => b.setAttribute('aria-selected', String(Number(b.dataset.b) === bi)));
    $('#mpMap').innerHTML = mapSvg(m, bi, rings, kept());
    $('#mpStrip').innerHTML = stripHtml(m, bi); $('#mpStrip').scrollLeft = 0; $('#mpStrip').classList.toggle('free', !m.full);
    $('#mpUnlock')?.addEventListener('click', () => track('us_map_unlock', { from: 'places' }));
  };
  show(st.band);
  $('.mp-bands').addEventListener('click', (e) => { const b = e.target.closest('button[data-b]'); if (b && Number(b.dataset.b) !== st.band) { show(Number(b.dataset.b)); track('us_map_band', { band: m.bands[st.band].key }); } });
  // a card and its light on the map belong together: touching either lights both; a card also opens the city
  const light = (id) => { for (const x of $$('.mp-hero .on[data-id]')) x.classList.remove('on'); for (const x of $$(`.mp-hero [data-id="${id}"]`)) x.classList.add('on'); };
  $('#mpMap').addEventListener('click', (e) => { const d = e.target.closest('.mp-dot[data-id]'); if (!d) return; light(d.dataset.id); const tile = $(`.mp-tile[data-id="${d.dataset.id}"]`), strip = $('#mpStrip'); if (tile) strip.scrollTo({ left: tile.offsetLeft - (strip.clientWidth - tile.offsetWidth) / 2, behavior: reduced() ? 'auto' : 'smooth' }); });
  $('#mpStrip').addEventListener('click', async (e) => {
    const b = e.target.closest('button.mp-tile[data-id]'); if (!b) return;
    light(b.dataset.id);
    try { sheetFor((await api('GET', 'map/city?id=' + b.dataset.id)).city); track('us_map_place', { full: m.full }); } catch (x) { toast(x.message); }
  });
  // the pass at the top: its city is lit on the map; another day brings its own city
  const next = m.full ? trips(m) : [], lit = (x) => { if (!x?.place) return; const bi = m.bands.findIndex((b) => b.places.some((p) => p.id === x.place.id)); if (bi >= 0 && bi !== st.band) show(bi); light(x.place.id); };
  lit(next[0]);
  $('.tp-tabs')?.addEventListener('click', (e) => { const b = e.target.closest('button[data-t]'); if (!b) return; const x = next[Number(b.dataset.t)]; $$('.tp-tabs button').forEach((y) => y.setAttribute('aria-pressed', String(y === b))); $('#tpBox').innerHTML = tripPass(m, x); lit(x); track('us_map_trip', { at: b.dataset.t }); });
  $('#tpBox')?.addEventListener('click', async (e) => { const b = e.target.closest('button[data-id]'); if (!b) return; try { sheetFor((await api('GET', 'map/city?id=' + b.dataset.id)).city); track('us_map_trip', { at: 'city' }); } catch (x) { toast(x.message); } });
  $('#tpLock')?.addEventListener('click', () => track('us_map_unlock', { from: 'trip' }));
  // the month strip: tap a month for its days
  if (m.full) {
    const pickMonth = (i) => { $$('#mpMonths .mp-mo').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.i) === i))); $('#mpDays').innerHTML = daysHtml(m.months[i], best); }, best = new Set(m.best.map((d) => d.date));
    pickMonth(Math.max(0, m.months.findIndex((x) => x.month === m.soon[0]?.date.slice(0, 7)))); // the month of the nearest good day
    $('#mpMonths').addEventListener('click', (e) => { const b = e.target.closest('.mp-mo'); if (b) pickMonth(Number(b.dataset.i)); });
  }
  track('us_map_open', { full: m.full, guessed: m.home.guessed });
}
