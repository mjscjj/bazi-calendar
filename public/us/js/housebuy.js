// Something small and new for the home, a different set every month: your lucky elements take turns, two sets each. Everyone sees the first idea, members all three.
import { esc, t, elStyle } from './core.js';
const EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
export const BUY = {
  Wood: ['on the east side', [['A small leafy plant', 'A bamboo tray', 'Green cushion covers'], ['A bunch of eucalyptus', 'A wooden table lamp', 'Light linen curtains']]],
  Fire: ['on the south side', [['A scented candle', 'A warm bedside lamp', 'A coral cushion'], ['A string of warm lights', 'A red mug you love', 'A floor lamp for the corner']]],
  Earth: ['on the southwest side', [['A clay vase', 'A stoneware fruit bowl', 'A wheat-colored throw'], ['A ceramic plant pot', 'A square linen cushion', 'A soft beige rug']]],
  Metal: ['on the west side', [['A small brass bell', 'A silver photo frame', 'A metal desk lamp'], ['A white vase', 'A set of steel hooks', 'A round metal side table']]],
  Water: ['on the north side', [['A clear glass vase', 'A blue cushion', 'A print of the sea'], ['A glass water jug', 'A navy throw', 'A small tabletop fountain']]],
};
const pick = (ym, xi) => { const m = +ym.slice(0, 4) * 12 + +ym.slice(5), l = (xi || []).slice(0, 2), el = EL[l[m % l.length]]; return l.length ? { el, set: BUY[el][1][Math.floor(m / l.length) % 2] } : null; };
export const buyIdea = (ym, xi) => { const p = pick(ym, xi); return p ? t(p.set[0]) : ''; };
export function buyHtml(ym, xi, all) {
  const p = pick(ym, xi); if (!p) return '';
  return `<section class="card hs-buy" id="hsBuy" style="${elStyle(p.el)}"><img src="art/luck/el-${p.el.toLowerCase()}.webp" alt="" width="84" height="84"><div><p class="label">${t('For your home this month')}</p><h2 class="h3">${t('Something small and new?')}</h2>
    <ul>${p.set.slice(0, all ? 3 : 1).map((x) => `<li>${esc(t(x))}</li>`).join('')}</ul>
    <p class="small">${t('It brings in {el}, one of your lucky elements. Put it {where} of your home.', { el: t(p.el), where: t(BUY[p.el][0]) })} ${t('Already have one? Moving it there does the same.')}</p></div></section>`;
}
