// "Is this right for me?" and "Is it a good gift?": one photo is the whole question; the companion answers in the
// chat with a card. The verdict is worked out in server/fit.js. The photo is not kept.
import { esc, t, toast, canPickPicture } from './core.js';
import { itemPhoto } from './wear.js';

const SHORT = () => ({ sweater: t('Clothes'), bag: t('Bag'), shoes: t('Shoes'), bracelet: t('Jewelry'), scarf: t('Scarf'), phone: t('Phone case'), mug: t('Mug'), candle: t('Candle') });
const ELS = () => [t('Wood'), t('Fire'), t('Earth'), t('Metal'), t('Water')];
const EL_HEX = ['#4E8F63', '#CF5A48', '#B98A4B', '#9AA0AA', '#3F74A6'];
// names of colors, materials and patterns the card can show
const NAMES = () => ({
  white: t('white'), silver: t('silver'), gold: t('gold'), cream: t('cream'), beige: t('beige'), camel: t('camel'), brown: t('brown'), yellow: t('yellow'), caramel: t('caramel'), orange: t('orange'), red: t('red'), burgundy: t('burgundy'), pink: t('pink'), purple: t('purple'), black: t('black'), 'dark grey': t('dark grey'), navy: t('navy'), blue: t('blue'), 'light blue': t('light blue'), teal: t('teal'), green: t('green'), 'dark green': t('dark green'), mint: t('mint'), olive: t('olive'),
  cotton: t('cotton'), linen: t('linen'), canvas: t('canvas'), wood: t('wood'), velvet: t('velvet'), fur: t('faux fur'), wool: t('wool'), suede: t('suede'), corduroy: t('corduroy'), ceramic: t('ceramic'), leather: t('leather'), metal: t('metal'), 'gold metal': t('gold-tone'), 'silver metal': t('silver-tone'), pearl: t('pearl'), denim: t('denim'), chiffon: t('chiffon'),
  stripes: t('stripes'), plants: t('leaves and flowers'), zigzag: t('zigzag'), plaid: t('plaid'), dots: t('dots'), waves: t('waves'),
});
export const nameOf = (k) => NAMES()[k] || k;

// ---------- one photo: taken or chosen, made small in the browser ----------
export const askOf = (kind) => (kind === 'give' ? t('Should I give this? Is it a good gift?') : t('Should I buy this? Does it suit me?'));
// opens the camera or the album right away (it has to happen inside the tap), then hands over a small jpeg
export function takePhoto(done) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.hidden = true; i.className = 'fit-file'; document.querySelector('.fit-file')?.remove(); document.body.append(i);
  i.addEventListener('change', async () => {
    const f = i.files[0]; i.remove(); if (!f) return;
    try { const m = await createImageBitmap(f), k = Math.min(1, 1024 / Math.max(m.width, m.height)), c = document.createElement('canvas'); c.width = Math.round(m.width * k); c.height = Math.round(m.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(m, 0, 0, c.width, c.height); done(c.toDataURL('image/jpeg', 0.82)); }
    catch { toast(t('That file could not be opened as a picture.')); }
  });
  i.click();
}
export const CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 8h2.7l1.5-2.5h6.6L16.8 8h2.7A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-8A1.5 1.5 0 0 1 4.5 8z"/><circle cx="12" cy="13" r="3.4"/></svg>';
// the two big buttons on an empty chat
export const fitDoors = (hex) => `<div class="fit-doors">${[['buy', 'x-bag', t('Should I buy it?')], ['give', 'x-gift', t('Should I give it?')]].map(([k, id, h]) => `<button type="button" data-fit="${k}">${itemPhoto(id, hex, 'fit-sq', `<i class="fit-cam">${CAM}</i>`)}<b>${h}</b><small>${canPickPicture() ? t('Take a photo or choose one') : t('Tell me what it is')}</small></button>`).join('')}</div>`;

// ---------- the answer's card ----------
export function fitCard(c, icon) {
  const them = c.who, one = c.opts.length === 1, art = c.item !== 'other';
  const word = { yes: them ? t('A lovely match') : t('Made for you'), ok: t('Fine to go for'), swap: t('Another color suits better') };
  const els = ELS(), tone = { xi: them ? t('lucky for them') : t('lucky for you'), n: t('neutral'), ji: t('keep it small') };
  const look = (o, inner = '') => (art && o.hex ? itemPhoto('x-' + c.item, o.hex, 'fit-sq', inner) : `<span class="fit-sq fit-flat" style="background:${o.hex || 'var(--soft)'}">${inner}</span>`);
  const row = (r) => `<li class="t-${r.tone}"><b>${esc(nameOf(r.name))}</b><span>${r.els.map((e) => `<i style="background:${EL_HEX[e]}"></i>${esc(els[e])}`).join(' ')}</span><em>${esc(tone[r.tone])}</em></li>`;
  const title = c.name || (art ? SHORT()[c.item] || '' : ''), who = !them ? t('For you') : them === 'them' ? t('For them') : t('For {who}', { who: them });
  return `<div class="skc sk-fit v-${one ? c.opts[0].v : 'two'}"><p class="sk-h">${icon}<span>${esc([who, title].filter(Boolean).join(' · '))}</span></p>
    ${c.photo ? `<div class="fc-said"><h4>${one ? word[c.opts[0].v] : c.best == null ? t('About equal. Go with the one you love.') : t('Pick the {color} one', { color: c.opts[c.best].rows.map((r) => nameOf(r.name))[0] })}</h4><ul>${(one ? c.opts[0].rows : c.opts.map((o) => o.rows[0])).map(row).join('')}</ul></div>`
      : one ? `<div class="fc-one">${look(c.opts[0])}<div><h4>${word[c.opts[0].v]}</h4><ul>${c.opts[0].rows.map(row).join('')}</ul></div></div>`
      : `<div class="fc-two n${c.opts.length}">${c.opts.map((o, i) => `<div class="${c.best === i ? 'best' : ''}">${look(o, c.best === i ? `<em>${t('Pick this')}</em>` : '')}<b>${esc(o.rows.map((r) => nameOf(r.name)).join(' · '))}</b><small>${word[o.v]}</small></div>`).join('')}</div>${c.best == null ? `<p class="fc-tie">${t('About equal. Go with the one you love.')}</p>` : ''}`}
    ${c.better.length ? `<div class="fc-more"><small>${c.opts.every((o) => o.v === 'swap') ? (them ? t('Better for them') : t('Better for you')) : them ? t('Also good for them') : t('Also good for you')}</small>${c.better.map((b) => `<span><i style="background:${b.hex}"></i>${esc(nameOf(b.color))}</span>`).join('')}</div>` : ''}</div>`;
}
