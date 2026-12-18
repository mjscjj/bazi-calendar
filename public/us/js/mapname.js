// The few words and shapes the Lucky Map shares with the way into it on You (me.js): a direction's name, a place's name
// in your language, and the pieces of a city's boarding pass. Kept apart from map.js so You doesn't load the map.
import { t, zh, hz, lang } from './core.js';
import { elColor } from './songname.js';
import { landmark } from './landmarks.js';

const DIR_NAMES = () => ({ 0: t('North'), 45: t('Northeast'), 90: t('East'), 180: t('South'), 225: t('Southwest'), 270: t('West') });
export const dirName = (deg) => DIR_NAMES()[deg];
// the names of the directions of one rank (0 the main ones, 1 the second): "East", or "Northeast and Southwest"
export const dirsText = (dirs, rank = 0) => dirs.filter((d) => d.rank === rank).map((d) => dirName(d.deg)).join(t(' and '));
export const placeName = (p) => (zh ? hz(p.zh) : lang === 'es' ? p.es : null) || p.n;
// A city's icon: the thing in nature it is known by (the server says which: server/lucky-map.js), filled with the colour
// of its strongest element, on a soft tile of the same colour.
const ICONS = {
  mountain: '<path d="M1.5 20L9 6.5l3.6 5.6 2.4-3.3L22.5 20z"/><path class="lt" d="M9 6.5L6.9 10.300l2 .9 1.700-1.400 1.300.700z"/>',
  snow: '<g class="ln"><path d="M12 2.500v19M3.800 7.200l16.400 9.600M20.200 7.200L3.800 16.800"/><path d="M9.500 4l2.500 2 2.500-2M9.500 20l2.500-2 2.500 2M3.600 10.600l3-.9-.6-3.100M20.400 13.400l-3 .9.6 3.100M20.400 10.600l-3-.9.6-3.100M3.600 13.400l3 .9-.6 3.100"/></g>',
  desert: '<circle cx="17" cy="6.500" r="3.200"/><path d="M1.500 20.500c3.500-6.500 7-8 10.500-4.500 2.500-4.500 6-5.500 10.500-1.500v6z"/>',
  palm: '<path d="M10.800 21.500c.2-4.500.8-8 2.200-11.500l1.800.6c-1.300 3.400-1.700 6.700-1.500 10.900z"/><path d="M13.500 10C10.500 5.800 6 5.600 2.500 8c3.400-.3 6.200.8 8.200 3.200zM13.500 10c.8-4.200 4.800-6.600 9-4.600-3.300.4-5.900 2-7.300 4.800zM13.500 10C12.300 6 14 3 17 1.800c-1.400 2.600-1.800 5.200-1.200 8.200zM13.500 10c3.300-.6 6.300.9 7.800 4.200-2.400-1.800-5-2.300-7.600-1.800z"/>',
  wave: '<path d="M1.500 9c2.600-3.400 5.200-3.400 7.800 0s5.200 3.400 7.800 0c1.700-2.200 3.500-2.800 5.400-1.800v3.400c-1.900-1-3.700-.4-5.400 1.800-2.600 3.400-5.200 3.400-7.800 0s-5.200-3.400-7.800 0z"/><path d="M1.500 16.200c2.600-3.400 5.200-3.400 7.800 0s5.200 3.400 7.800 0c1.700-2.200 3.500-2.800 5.400-1.800v3.400c-1.900-1-3.700-.4-5.400 1.800-2.600 3.400-5.200 3.400-7.800 0s-5.200-3.400-7.800 0z"/>',
  river: '<path d="M8.500 2C5 6.500 13.500 8 10 12.500S4.500 18 7 22h8c-3-4.500 1.500-6 4-10S14.500 6.500 16.500 2z"/>',
  hill: '<path d="M1.500 20.500c1.800-7.500 4.800-11 8.300-11 3 0 5 2.600 6.200 6.200.9-2 2-3 3.300-3 1.800 0 3.200 3 3.200 7.800z"/>',
  tree: '<path d="M12 1.800a7.200 7.200 0 0 1 1.600 14.200V22h-3.200v-6A7.200 7.200 0 0 1 12 1.800z"/>',
  city: '<path d="M2.500 21.500V10h5.500v11.500zM9.300 21.500V3.500h5.400v18zM16 21.500v-9h5.500v9z"/>',
};
// a famous city shows its landmark (landmarks.js); any other the thing in nature it is known by
const markSvg = (a) => { const mark = a.id ? landmark(a.id) : null; return `<svg viewBox="0 0 ${mark ? 48 : 24} ${mark ? 48 : 24}"${mark ? ' class="mark"' : ''} aria-hidden="true">${mark || (ICONS[a.icon] || ICONS.city).replace(/(\d)00\b/g, '$1')}</svg>`; };
export const topEl = (els) => els.indexOf(Math.max(...els));

// ---------- a city as a boarding pass ----------
// Every city on the Lucky Map is a boarding pass: a stub in the colour of its strongest element with its landmark on it,
// the city in the middle, and how well it suits you on the part you'd tear off. The pieces are here so You can show one too.
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
export const PLANE = '<svg class="bp-plane" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.5 12c0-.9-.7-1.6-1.6-1.6h-4.6L10 3H8l2.6 7.4H6.2L4.5 8.2H3l1 3.8-1 3.8h1.5l1.7-2.2h4.4L8 21h2l5.3-7.4h4.6c.9 0 1.6-.7 1.6-1.6z"/></svg>';
// the stub: the city's landmark and the name of its strongest element. With no city (one a member would see), a lock
export const passStub = (a, label) => (a ? `<span class="bp-st" style="--c:${elColor(topEl(a.els))}">${markSvg(a)}${label ? `<em>${label}</em>` : ''}</span>` : `<span class="bp-st locked">${LOCK}</span>`);
// "from ┈ ✈ ┈ to", the line across the top of a pass
export const passRoute = (from, to) => `<span class="bp-rt"><span>${from}</span><u></u>${PLANE}<u></u><span>${to}</span></span>`;
// the barcode is the city's elements: its stripes take each element's colour over that element's share of the width
export function barcode(a, n = 40) {
  let seed = (a.id || 7) % 9973; const next = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const upTo = []; let sum = 0; a.els.forEach((v, e) => { sum += v; upTo.push([sum, e]); });
  let out = '';
  for (let k = 0; k < n; k++) { const at = ((k + 0.5) / n) * sum, e = (upTo.find((x) => at <= x[0]) || upTo[4])[1]; out += `<i style="--c:${elColor(e)};flex-grow:${[2, 3, 5][Math.floor(next() * 3)]}"></i>`; }
  return `<span class="bp-bc" aria-hidden="true">${out}</span>`;
}
// the part you tear off: the match, and a word for it. `score` null for a pass that's locked
export const passTear = (score, label, word, c) => `<span class="bp-tr"${c ? ` style="--c:${c}"` : ''}><small>${label}</small>${score == null ? `<b class="q">${LOCK}</b>` : `<b>${score}</b>`}${word ? `<i>${word}</i>` : ''}</span>`;
