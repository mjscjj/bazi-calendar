// Content owns the 60 portraits; membership follows each pillar's day stem.
import { S, esc, stemOf, art, t, zh, es } from './core.js';
// "Yang Wood" / 阳木: polarity and element are English identifiers in content, translated only for display
export const polEl = (s) => (zh ? `${t(s.polarity)}${t(s.element)}` : es ? `${t(s.element)} ${s.polarity}` : `${s.polarity} ${s.element}`);
export const familyName = (p) => { const s = stemOf(p); return `${polEl(s)} · ${s.image}`; };
export function portraitIdentity(p) {
  const s = stemOf(p);
  return `<div class="nature-path" aria-label="${t('Your portrait family')}"><span>${esc(t(s.element))}</span><span aria-hidden="true">›</span><span>${esc(polEl(s))}</span><span aria-hidden="true">›</span><strong>${esc(s.image)}</strong></div>
    <p class="nature-family-line">${esc(s.familyIntro)}</p>`;
}
export function familyExplorer(p) {
  const s = stemOf(p), members = S.C.pillars.filter(x => x.stem === p.stem);
  return `<section class="nature-explorer" data-family="${esc(p.stem)}">
    <p class="label">${t('One family, six expressions')}</p><h2 class="h1">${t('Explore the six {family}', { family: esc(zh ? s.familyPlural : s.familyPlural.toLowerCase()) })}</h2>
    <p class="muted">${t('The same {roots} roots, with a different way of expressing them.', { roots: esc(zh ? polEl(s) : polEl(s).toLowerCase()) })}</p>
    <p class="nature-hint">${t('Tap another portrait to compare it with this one.')}</p>
    <div class="nature-family-grid">${members.map(x => `<button type="button" class="nature-option" data-portrait="${esc(x.slug)}" aria-pressed="${x.slug === p.slug}"><img src="${art(x)}" alt="" width="1536" height="1024" loading="lazy"><b>${esc(x.name)}</b><span>${esc(x.focus)}</span>${x.slug === p.slug ? `<small class="nature-yours">${t('This portrait')}</small>` : ''}</button>`).join('')}</div>
    <div class="nature-comparison" aria-live="polite" hidden></div>
    <details class="nature-origin"><summary>${t('Behind your portrait: yin, yang & BaZi')}</summary><p>${t('Five elements, each with a yin and yang expression, form ten families. Each family has six portraits, making 60 in all. Yin and yang are complementary ways of expressing an element, not genders or a ranking of strength.')}</p><p>${t('Your family comes from your birth day’s stem; the full day pillar gives your specific portrait. In the traditional calendar, this portrait is {py} ({cn}).', { py: esc(p.py), cn: esc(p.cn) })}</p><p>${t('These nature stories are creative interpretations of BaZi for reflection, not fixed personality labels or predictions.')}</p></details>
    <a class="nature-all" href="#/sixty">${t('Explore all 60 nature portraits →')}</a>
  </section>`;
}
export function wireFamily(root, p) {
  const area = root.querySelector('.nature-explorer'); if (!area) return;
  // the comparison only shows once you tap another portrait in the family; tapping this one (or the same one again) closes it
  let open = null;
  const compare = (slug) => {
    const selected = S.C.pillars.find(x => x.slug === slug && x.stem === p.stem);
    if (!selected) return;
    const box = area.querySelector('.nature-comparison');
    const close = selected.slug === p.slug || selected.slug === open;
    open = close ? null : selected.slug;
    area.querySelectorAll('[data-portrait]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.portrait === (open || p.slug))));
    box.hidden = close;
    if (close) { box.innerHTML = ''; return; }
    const s = stemOf(p), card = (x, tag, cls) => `<div class="nc-card ${cls}"><div class="nc-ring"><img src="${art(x)}" alt=""></div><span class="nc-tag">${tag}</span><b>${esc(x.name)}</b><q>“${esc(x.focus)}”</q><p>${esc(x.intro)}</p></div>`;
    box.innerHTML = `<button type="button" class="nc-x" aria-label="${t('Close the comparison')}">×</button><span class="nc-tape">${t('Same roots')} · ${esc(familyName(p))}</span>
      <div class="nc-pair">${card(p, t('This portrait'), 'a')}<span class="nc-amp" aria-hidden="true">✦</span>${card(selected, t('A sibling {one}', { one: esc(zh ? s.familyPlural : s.familyPlural.toLowerCase().replace(/s$/, '')) }), 'b')}</div>
      <div class="nc-foot"><a class="nc-open" href="#/sign/${esc(selected.slug)}">${t('Open {name} ›', { name: esc(selected.name) })}</a></div>`;
    box.querySelector('.nc-x').addEventListener('click', () => compare(p.slug));
    box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
  };
  area.querySelectorAll('[data-portrait]').forEach(b => b.addEventListener('click', () => compare(b.dataset.portrait)));
}
