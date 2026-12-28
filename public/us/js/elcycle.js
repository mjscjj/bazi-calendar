import { S, WX, EL, t, zh, hz, esc } from './core.js';
// your five elements on the old cycle: fire at the top, then earth, metal, water, wood. Each one's little figure is sized by its share;
// the green arrows round the outside are "feeds" (wood feeds fire …), the red star inside is "checks" (wood checks earth …)
export const CYC = ['Fire', 'Earth', 'Metal', 'Water', 'Wood'];
// even: all the same size and no numbers (a guest on the website, before signing up)
export function elCycle(force, even = false) {
  const pct = Object.fromEntries(force.map((f) => [WX[f.el], f.pct])), v = (e) => (even ? 20 : pct[e] || 0), hi = Math.max(1, ...EL.map(v)), lo = Math.min(...EL.map(v));
  const cx = 180, cy = 182, R = 116, ang = (i) => -Math.PI / 2 + i * 2 * Math.PI / 5;
  const pos = (i, r = R) => [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))];
  const rad = (e) => Math.round(Math.max(20, 44 * Math.sqrt(v(e) / hi)));
  const f = (n) => n.toFixed(1);
  // feeds: an arc just outside the ring from one circle to the next
  const feeds = CYC.map((e, i) => { const j = (i + 1) % 5, a0 = ang(i) + (rad(e) + 9) / R, a1 = ang(j) - (rad(CYC[j]) + 12) / R, Ro = R;
    const p0 = [cx + Ro * Math.cos(a0), cy + Ro * Math.sin(a0)], p1 = [cx + Ro * Math.cos(a1), cy + Ro * Math.sin(a1)], m = (ang(i) + ang(j)) / 2 + (j === 0 ? Math.PI : 0), lp = [cx + (R + 24) * Math.cos(m), cy + (R + 24) * Math.sin(m)];
    return `<path class="cy-feed" d="M${f(p0[0])} ${f(p0[1])} A${Ro} ${Ro} 0 0 1 ${f(p1[0])} ${f(p1[1])}" marker-end="url(#cyG)" style="--d:${(0.5 + i * 0.12).toFixed(2)}s"/>${zh ? `<text class="cy-fl" x="${f(lp[0])}" y="${f(lp[1] + 4)}">${t(e)}${hz('生')}${t(CYC[j])}</text>` : ''}`; }).join('');
  // checks: a straight line from each circle to the one two steps on
  const checks = CYC.map((e, i) => { const j = (i + 2) % 5, [x0, y0] = pos(i), [x1, y1] = pos(j), d = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / d, uy = (y1 - y0) / d, s0 = rad(e) + 4, s1 = rad(CYC[j]) + 8;
    return `<line class="cy-check" x1="${f(x0 + ux * s0)}" y1="${f(y0 + uy * s0)}" x2="${f(x1 - ux * s1)}" y2="${f(y1 - uy * s1)}" marker-end="url(#cyR)" style="--d:${(1.1 + i * 0.1).toFixed(2)}s"/>`; }).join('');
  const dots = CYC.map((e, i) => { const [x, y] = pos(i), r = rad(e), c = S.C.elements[e].color, top = !even && v(e) === hi, low = v(e) === lo && lo < hi;
    const w = Math.round(r * 2.3), lab = `${top ? '♛ ' : ''}${t(e)}${even ? '' : ` ${v(e)}%`}`, lw = Math.round(lab.length * (zh ? 9 : 7) + 14), ly = y + r * 0.92;
    return `<g class="cy-el${low ? ' low' : ''}" style="--c:${c};--d:${(i * 0.09).toFixed(2)}s;transform-origin:${f(x)}px ${f(y)}px">
      <circle class="cy-halo" cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${c}" fill-opacity="${low ? 0 : 0.13}" stroke="${c}" stroke-width="${low ? 1.6 : 0}" ${low ? 'stroke-dasharray="4 3"' : ''}/>
      <image href="art/luck/el-${e.toLowerCase()}.webp" x="${f(x - w / 2)}" y="${f(y - w / 2 - r * 0.12)}" width="${w}" height="${w}" class="cy-pic"/>
      <rect x="${f(x - lw / 2)}" y="${f(ly - 9)}" width="${lw}" height="18" rx="9" class="cy-pill" fill="${low ? 'var(--card)' : c}" stroke="${c}" stroke-width="1.2"/>
      <text class="cy-lab" x="${f(x)}" y="${f(ly + 0.5)}" fill="${low ? c : '#fff'}">${lab}</text>
      ${low ? `<text class="cy-tag" x="${f(x)}" y="${f(y - w / 2 - r * 0.12 - 3)}" fill="${c}">${t('Short')}</text>` : ''}</g>`; }).join('');
  return `<div class="cy penta-wrap"><svg viewBox="0 0 360 362" role="img" aria-label="${esc(EL.map((e) => (even ? t(e) : `${t(e)} ${v(e)}%`)).join(', '))}">
    <defs><marker id="cyG" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#4f9a6a"/></marker><marker id="cyR" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#d45a4a"/></marker></defs>
    ${checks}${feeds}${dots}</svg>
    <p class="cy-key"><span class="g">${t('Outer arrows: each feeds the next')}</span><span class="r">${t('Inner star: each keeps another in check')}</span></p></div>`;
}
