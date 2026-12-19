import { allowAI } from './ai-permissions.js';
import { hasStore, offer } from './storekit.js';
import { iosApp } from './core.js';
// Your Chinese name: #/name, in English and Spanish only (Chinese readers don't need one; the page and its entries are
// hidden in 中文). First the page says what the name needs: how their five elements stand and which one a name should bring.
// Then they write their name, pick a feel and say whether they want a surname. The server makes three surnames (by sound)
// and three given names at once; the surnames and the elements are free, and they choose the surname themselves (one of
// the three, any from the list, or none, for a pen name). Unlocking (real paid membership includes it, or a one-time
// purchase) shows the three names, each character with what it wishes for them. Choosing one keeps it for 30 days; after
// that they may choose again. Then: watch it brushed (hanzi-writer, stroke data from /api/name/strokes), hear it, and a
// certificate to share. The name seal stays on the certificate and the lot cards, not on these pages.
import { $, $$, esc, S, api, t, es, zh, lang, toast, track, loading, failed, reduced, buzz, sfx, you, store, shareLink, elStyle, openSheet, closeSheet } from './core.js';
import { needAccount, takeDraft, draftUntilBirth } from './onboard.js';
import { shareImage } from './share.js';
import { buyOnce } from './plus.js';

const view = () => $('#view');
const money = (cents, cur) => (cur === 'USD' ? 'US$' : '¥') + (cents / 100).toFixed(2).replace(/\.00$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const elWord = (e) => t(e);
const andList = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + (es ? ' y ' : ' and ') + a.at(-1));
// what each family of characters stands for in a name
const EL_SAY = { Wood: 'growth and grace', Fire: 'warmth and brightness', Earth: 'steadiness and care', Metal: 'clarity and resolve', Water: 'wisdom and ease' };
const dateText = (iso) => new Intl.DateTimeFormat(lang === 'es' ? 'es' : 'en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso));
const fold = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z\u4e00-\u9fff]/g, '');
let st = null; // the last answer from /api/name
// the looping 名 on the "making it" screen: paused when the name arrives or the page is left, so it doesn't keep drawing unseen
let ink = null;
const stopInk = () => { ink?.pauseAnimation(); ink = null; };
addEventListener('hashchange', () => { if (!location.hash.startsWith('#/name')) stopInk(); });

// ---------- strokes and glyphs ----------
const STROKES = new Map();
const strokes = (c) => {
  if (!STROKES.has(c)) STROKES.set(c, fetch('../api/name/strokes/' + encodeURIComponent(c)).then((r) => { if (!r.ok) throw new Error('no strokes'); return r.json(); }));
  return STROKES.get(c);
};
const glyphSvg = (d) => `<svg viewBox="0 0 1024 1024" aria-hidden="true"><g transform="translate(0,900) scale(1,-1)">${d.strokes.map((p) => `<path d="${p}"/>`).join('')}</g></svg>`;
export const glyph = (c, cls = '') => `<span class="nm-g ${cls}" data-c="${esc(c)}" aria-hidden="true"></span>`;
// put the brush-written character into every .nm-g placeholder (the text stays for screen readers on the parent)
export function fillGlyphs(root = document) {
  $$('.nm-g:not(.on)', root).forEach((el) => { el.classList.add('on'); strokes(el.dataset.c).then((d) => { el.innerHTML = glyphSvg(d); }).catch(() => { el.textContent = el.dataset.c; }); });
}
let HW = null;
const hanziWriter = () => (HW ||= import('./vendor/hanzi-writer.js').then((m) => m.default));
const writerOpts = (size, color, extra = {}) => ({ width: size, height: size, padding: Math.round(size * 0.04), showOutline: false, showCharacter: false, strokeColor: color,
  strokeAnimationSpeed: 1.35, delayBetweenStrokes: 70, renderer: 'svg', charDataLoader: (c, ok, no) => strokes(c).then(ok, no), ...extra });

// ---------- the page ----------
export async function pageName() {
  if (zh) { location.replace('#/me'); return; }
  if (!S.me) { st = null; landing(); return; }
  view().innerHTML = `<div class="page nm">${loading(440)}</div>`;
  try { st = await api('GET', 'name'); } catch (x) { if (location.hash.startsWith('#/name')) view().innerHTML = `<div class="page">${failed(x.message)}</div>`; return; }
  if (!location.hash.startsWith('#/name')) return;
  draw();
}
function draw() {
  const n = st?.name;
  if (!n) landing();
  else if (!n.unlocked) teaser(n);
  else if (n.chosen == null) choices(n);
  else mine(n);
}

// ---------- 1. what the name needs, and the form ----------
// how their five elements stand, the one a name should bring, and a few characters of that family
// the soft look of the name pages: the watercolor name badge beside the title, characters in a plain modern face on
// rounded tiles, and the name itself as a tag. The brush is kept for the moment the name is written, and the certificate.
const TINTS = ['teal', 'sky', 'amber'];
const cj = (c) => `<b class="nc-c" lang="zh">${esc(c)}</b>`;
const hd = (eye, title) => `<header class="nc-hd"><img src="art/luck/sig-name.webp" alt="" width="84" height="84"><div><p class="eyebrow">${eye}</p><h1 class="h1">${title}</h1></div></header>`;
const bigTag = (chars, py, hidden = 0, attrs = '') => `<div class="nc-big"${attrs}><em>${t('My Chinese name')}</em><b class="nc-name" lang="zh">${chars}${'<span class="nm-lock"></span>'.repeat(hidden)}</b><small class="nm-py">${py}</small></div>`;
function needsHtml(need, short) {
  if (!need) return '';
  // one element when they are badly short of it, otherwise the two that help them most
  const two = need.mains.length > 1, [a, b] = need.mains.map(elWord), el = a;
  const why = two ? t('{a} and {b} are the two elements that balance you best.', { a, b }) : need.scarce ? t('You were born with almost no {el}.', { el }) : t('You are very short of {el}.', { el });
  const how = two ? t('In Chinese naming, a name brings what the day of birth left short. So your name takes its characters from two families: {a}, which stands for {sayA}, and {b}, which stands for {sayB}.', { a, b, sayA: t(EL_SAY[need.mains[0]]), sayB: t(EL_SAY[need.mains[1]]) })
    : t('In Chinese naming, a name brings what the day of birth left short. So the characters of your name come from the {el} family, which stands for {say}.', { el, say: t(EL_SAY[need.main]) });
  return `<section class="nm-need" style="${elStyle(need.main)}" aria-label="${esc(t('What your name needs'))}">
    <p class="eyebrow">${t('What your name needs')}</p><h2 class="h2">${two ? t('Your name should carry {a} and {b}', { a, b }) : t('Your name should carry {el}', { el })}</h2>
    <div class="nm-bars">${need.share.map((x) => `<div class="nm-bar${need.mains.includes(x.el) ? ' on' : ''}" style="${elStyle(x.el)}"><span>${esc(elWord(x.el))}</span><i><b style="width:${Math.max(3, x.n)}%"></b></i><em>${x.n}%</em></div>`).join('')}</div>
    <p class="nm-need-why"><b>${esc(why)}</b> ${how}</p>
  </section>`;
}
let picks = []; // the characters in hand, kept while they move between the steps
const famOf = (c) => st?.needs?.families.find((f) => f.chars.some((x) => x.c === c));
const info = (c) => { const f = famOf(c); return f ? { ...f.chars.find((x) => x.c === c), el: f.el } : null; };
const picked = () => picks.map(info).filter(Boolean);
const tray = (list, small) => `<ul class="nc-picks${small ? ' sm' : ''}">${list.map((x) => `<li style="${elStyle(x.el)}">${cj(x.c)}<span><b>${esc(x.py)}</b><small>${esc(x.meaning)}</small></span></li>`).join('')}</ul>`;

// before a birthday is known: what will happen, and the way in
function landing() {
  if (st?.needs) { takeDraft('name'); builder(); return; }
  view().innerHTML = `<div class="page nm nc nm-land">
    ${hd(t('Pick a Chinese name'), t('Your Chinese name'))}
    <p class="lede">${t('Build it yourself: see which elements your name needs, choose the characters you like, and we join them into names.')}</p>
    <ol class="nm-steps">
      <li><b>${t('What your name needs')}</b><span>${t('We show you which of the five elements your birthday left short.')}</span></li>
      <li><b>${t('You choose the characters')}</b><span>${t('From the families that bring those elements, each with its sound and meaning.')}</span></li>
      <li><b>${t('We join them into names')}</b><span>${t('Three names from your characters, each one said aloud and checked.')}</span></li>
    </ol>
    <button class="btn block" id="ncStart">${t('Start with my birthday')}</button>
  </div>`;
  $('#ncStart').addEventListener('click', () => {
    track('us_name', { step: 'start', guest: !S.me });
    if (!you()) { draftUntilBirth('name', {}); store.set('after', { h: '/name', at: Date.now() }); location.hash = '#/'; return; } // a birthday first
    if (needAccount(t('Create a free account to get your Chinese name.'), 'name', {})) return;
    pageName();
  });
}

// one page: the elements the name needs, then a family of characters for each. Twelve at a time; the ones in hand stay in view
const PER = 12;
function builder() {
  const need = st.needs, fams = need.families, page = fams.map(() => 0);
  picks = picks.filter(info);
  if (!picks.length && st.name?.picks?.length) picks = st.name.picks.map((x) => x.c).filter(info);
  const have = (f) => picks.filter((c) => f.chars.some((x) => x.c === c));
  const ready = () => fams.every((f) => have(f).length >= f.min);
  const shown = (f, k) => { const mine = f.chars.filter((x) => picks.includes(x.c)), rest = f.chars.filter((x) => !picks.includes(x.c)), n = Math.max(0, PER - mine.length), from = (page[k] * n) % Math.max(1, rest.length); return [...mine, ...[...rest.slice(from), ...rest.slice(0, from)].slice(0, n)]; };
  view().innerHTML = `<div class="page nm nc nc-pickp">
    ${hd(t('Pick a Chinese name'), t('Your Chinese name'))}
    ${needsHtml(need, true)}
    <h2 class="h2 nc-h">${t('Choose your characters')}</h2>
    <p class="lede">${fams.length > 1 ? t('Your name takes one character from each family. Tap the ones you like, and we join them into names.') : t('Your name is made of two of these. Tap the ones you like, and we join them into names.')}</p>
    ${fams.map((f, k) => `<section class="nc-fam" style="${elStyle(f.el)}" data-fam="${k}">
      <header><span class="nc-dot"></span><h3>${esc(elWord(f.el))}</h3><small>${t(EL_SAY[f.el])}</small><em></em></header>
      <div class="nc-grid"></div>
      <button type="button" class="linkbtn nc-more">${t('Show me others')}</button>
    </section>`).join('')}
    <p class="hint" style="text-align:center">${t('Characters belong to a family by what they picture, or by tradition.')}${st.name && st.gensLeft != null ? ' ' + t('{n} tries left today.', { n: st.gensLeft }) : ''}</p>
    <div class="nc-bar"><div class="nc-slots" id="ncSlots"></div><button class="btn" id="ncNext">${t('Make my names')}</button></div>
    ${st.name ? `<p class="hint" style="text-align:center"><button class="linkbtn" id="nmBack">${t('Back to my name')}</button></p>` : ''}
  </div>`;
  const paint = () => {
    fams.forEach((f, k) => {
      const sec = $(`[data-fam="${k}"]`), n = have(f).length, full = n >= f.max;
      $('em', sec).textContent = n >= f.min ? t('{n} chosen', { n }) : t('Choose {min} or {max}', { min: f.min, max: f.max });
      $('em', sec).classList.toggle('ok', n >= f.min);
      $('.nc-grid', sec).innerHTML = shown(f, k).map((x) => { const on = picks.includes(x.c); return `<button type="button" class="nc-ch" data-c="${esc(x.c)}" aria-pressed="${on}"${!on && full ? ' disabled' : ''}><b lang="zh">${esc(x.c)}</b><strong>${esc(x.py)}</strong><small>${esc(x.meaning)}</small></button>`; }).join('');
    });
    const total = fams.reduce((a, f) => a + f.max, 0), list = picked();
    $('#ncSlots').innerHTML = list.map((x) => `<button type="button" class="nc-slot" style="${elStyle(x.el)}" data-drop="${esc(x.c)}" aria-label="${esc(t('Remove {c}', { c: x.c }))}" lang="zh">${esc(x.c)}</button>`).join('') + '<i class="nc-slot"></i>'.repeat(Math.max(0, total - list.length));
    $('#ncNext').disabled = !ready();
  };
  paint();
  view().firstElementChild.addEventListener('click', (e) => {
    const ch = e.target.closest('[data-c]'), drop = e.target.closest('[data-drop]'), more = e.target.closest('.nc-more');
    if (ch) { const c = ch.dataset.c; picks = picks.includes(c) ? picks.filter((x) => x !== c) : [...picks, c]; buzz([8]); paint(); }
    else if (drop) { picks = picks.filter((x) => x !== drop.dataset.drop); paint(); }
    else if (more) { page[+more.closest('[data-fam]').dataset.fam]++; paint(); }
  });
  $('#nmBack')?.addEventListener('click', draw);
  $('#ncNext').addEventListener('click', () => {
    track('us_name', { step: 'submit', n: picks.length });
    if (st.name?.unlocked && !confirm(t('This replaces your three names with new ones. Continue?'))) return;
    make({ picks });
  });
}

// ---------- 2. making it ----------
async function make(body) {
  const page = $('.nc-pickp');
  if (!await allowAI('name') || !page?.isConnected) return;
  const mine = picked(), lines = [t('Trying {a} with {b}…', { a: mine[0]?.c, b: mine.at(-1)?.c }), t('Saying every pairing out loud…'), t('Checking what each one means…'), t('Keeping the three that sound most natural…')];
  view().innerHTML = `<div class="page nm nc"><div class="nm-making"><div class="nc-wait"><img src="art/luck/sig-name.webp" alt=""><div class="nc-mix" aria-hidden="true">${mine.map((x) => `<b lang="zh" style="${elStyle(x.el)}">${esc(x.c)}</b>`).join('')}</div></div><p class="nm-status" id="nmStatus" aria-live="polite">${esc(lines[0])}</p><p class="hint">${t('This takes up to a minute.')}</p></div></div>`;
  let i = 0; const tick = setInterval(() => { const el = $('#nmStatus'); if (!el) return clearInterval(tick); el.classList.add('out'); setTimeout(() => { el.textContent = lines[++i % lines.length]; el.classList.remove('out'); }, 300); }, 3600);
  try {
    st = await api('POST', 'name', body);
    track('us_name', { step: 'made' });
  } catch (x) {
    clearInterval(tick); stopInk();
    if (x.code === 'need_birth') { location.hash = '#/needbirth'; return; }
    if (x.code === 'name_kept') { toast(t('Your name is kept until {date}.', { date: dateText(x.until) })); if (location.hash.startsWith('#/name')) draw(); return; }
    if (location.hash.startsWith('#/name')) { toast(x.message); landing(); }
    return;
  }
  clearInterval(tick); stopInk();
  if (location.hash.startsWith('#/name')) draw();
}

// ---------- 3. the surname is theirs to choose: one of three by sound, any from the list, or none ----------
function surPicker(n) {
  const cur = n.surname?.c || '', lock = !!n.keptUntil;
  const opt = (c, py, text, tag) => `<button type="button" class="nm-sur${c === cur ? ' on' : ''}" data-sur="${esc(c)}" aria-pressed="${c === cur}"${lock ? ' disabled' : ''}>${c ? `<span class="nm-sur-c">${cj(c)}</span>` : '<span class="nm-sur-c none" aria-hidden="true">—</span>'}<span class="nm-sur-t"><b>${esc(py)}</b><small>${esc(text)}</small>${tag ? `<i>${esc(tag)}</i>` : ''}</span></button>`;
  return `<section class="card nm-surs" id="nmSurs"><p class="label">${t('Your surname')}</p><h2 class="h3">${t('Pick the surname that feels like yours')}</h2>
    <p class="small muted">${t('Three real Chinese surnames, chosen by the sound of “{name}”.', { name: esc(n.input.family) })}</p>
    ${n.surnames.map((x, i) => opt(x.c, x.py, x.sound, i === 0 && n.surnames.length > 1 ? t('Closest sound') : '')).join('')}
    ${n.surname?.own ? opt(n.surname.c, n.surname.py, t('The surname you chose yourself.'), '') : ''}
    ${opt('', t('No surname'), t('Just the given name: a pen name, nickname or handle.'), '')}
    ${lock ? '' : `<div class="nm-own"><label class="label" for="nmOwn">${t('Already have a Chinese surname?')}</label><input class="input" id="nmOwn" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="12" placeholder="${esc(t('Type it in pinyin, or paste the character'))}"><div class="nm-own-res" id="nmOwnRes" aria-live="polite"></div></div>`}
  </section>`;
}
function wireSurs(n) {
  const set = async (c) => {
    if ((n.surname?.c || '') === c) return;
    try { st = await api('POST', 'name/surname', { c }); } catch (x) { toast(x.message); return; }
    track('us_name', { step: 'surname', own: !!st.name.surname?.own, none: !st.name.surname });
    if (location.hash.startsWith('#/name')) { const y = scrollY; draw(); scrollTo(0, y); }
  };
  $$('[data-sur]').forEach((b) => b.addEventListener('click', () => set(b.dataset.sur)));
  const inp = $('#nmOwn'), res = $('#nmOwnRes');
  inp?.addEventListener('input', () => {
    const q = fold(inp.value);
    const hits = q ? st.surnameList.filter(([c, py]) => c === q || fold(py).startsWith(q)).slice(0, 6) : [];
    res.innerHTML = hits.map(([c, py]) => `<button type="button" class="nm-own-hit" data-own="${esc(c)}">${glyph(c)}<b>${esc(py)}</b></button>`).join('') || (q ? `<p class="hint">${t('That surname is not in our list yet.')}</p>` : '');
    fillGlyphs(res);
    $$('[data-own]', res).forEach((b) => b.addEventListener('click', () => set(b.dataset.own)));
  });
}

// ---------- 4. the teaser: what it needs, the surname, the elements; the given names stay on the server ----------
function teaser(n) {
  const o = st.offer || {}, sur = n.surname;
  view().innerHTML = `<div class="page nm nc">
    ${hd(t('Pick a Chinese name'), t('Your names are ready'))}
    <section class="nm-tease" aria-label="${esc(sur ? t('Your surname is {c}, {py}. The rest is still hidden.', { c: sur.c, py: sur.py }) : t('Your name is still hidden.'))}">
      ${bigTag(sur ? `<span id="nmSur">${esc(sur.c)}</span>` : '', `${sur ? esc(sur.py) + ' ' : ''}<span>· · ·</span>`, 2)}
    </section>
    ${n.picks.length ? `<section class="nc-mine"><p class="label">${t('Made from the characters you chose')}</p>${tray(n.picks, true)}</section>` : ''}
    <div class="card nm-unlock plus">
      <h2 class="h2">${t('Three names from your characters')}</h2>
      <p class="muted">${t('We tried every pairing and kept the three that sound most natural. Each comes with its meaning, how it sounds, why it suits your chart and a tattoo check.')}</p>
      <div class="plans" id="nmWays"></div>
    </div>
    ${n.picks.length ? '' : surFold(n)}
    <p class="hint" style="text-align:center"><button class="linkbtn" id="nmRedo">${t('Choose other characters')}</button></p>
  </div>`;
  ways(o); wireSurs(n);
  $('#nmRedo').addEventListener('click', again);
  track('us_name', { step: 'teaser', member: !!o.member });
}
// back to the characters, with the ones they chose last time in hand
const surFold = (n) => `<details class="nc-fold" id="ncSurFold"><summary>${n.surname ? t('Surname: {c} {py}', { c: `<b class="nm-cjk">${esc(n.surname.c)}</b>`, py: esc(n.surname.py) }) : t('No surname: the given name on its own')}<i>${t('Change')}</i></summary>${surPicker(n)}</details>`;
function again() { landing(); scrollTo(0, 0); }
// how to unlock: included with real membership, or bought once (Gumroad and/or Alipay, prices from the server)
function ways(o) {
  const box = $('#nmWays');
  if (!o.member && hasStore()) {
    box.innerHTML = `<button class="btn block" id="nmBuy">${t('Reveal my names')}</button>`;
    $('#nmBuy').onclick = () => offer(() => unlock(true), true);
    return;
  }
  if (iosApp()) o = { member: o.member };
  const once = [o.gumroad != null && { key: 'gumroad', label: t('Card or PayPal'), price: money(o.gumroad, 'USD'), note: t('One payment, yours to keep') },
    o.alipay != null && { key: 'alipay', label: t('Alipay'), price: money(o.alipay, 'CNY'), note: t('One payment, yours to keep') }].filter(Boolean);
  if (o.member) {
    box.innerHTML = `<button class="btn block" id="nmOpen">${t('Reveal my names')}</button><p class="hint" style="text-align:center;margin-top:6px">${t('Included with your Flow Day Plus membership.')}</p>`;
    $('#nmOpen').addEventListener('click', () => unlock());
    return;
  }
  box.innerHTML = once.map((w) => `<button class="card plan" data-way="${w.key}"><span class="pl-k">${t('Unlock · {way}', { way: w.label })} ›</span><span class="pl-p"><b>${w.price}</b></span><small>${w.note}</small></button>`).join('')
    + (o.membership ? `<a class="nm-member" href="#/plus"><b>${t('Or become a member')}</b><span>${t('One Chinese name is included with Flow Day Plus')} ›</span></a>` : '')
    + (!once.length && !o.membership ? `<p class="hint">${t('Unlocking opens soon.')}</p>` : '');
  $$('[data-way]', box).forEach((b) => b.addEventListener('click', () => {
    const w = once.find((x) => x.key === b.dataset.way);
    track('us_name', { step: 'buy', way: w.key });
    buyOnce('name', w, () => unlock(true));
  }));
}
async function unlock(paid) {
  try { st = await api('POST', 'name/unlock'); } catch (x) { if (x.code === 'need_pay' && paid) { toast(t("We haven't received the payment yet. If you just paid, give it a few seconds.")); return; } toast(x.message); return; }
  track('us_name', { step: 'unlocked', paid: !!paid });
  if (location.hash.startsWith('#/name')) draw();
}

// ---------- 5. three names to choose from, each character with what it wishes for them ----------
// three names side by side as tags to tap; the one in hand is told in full below, so the page stays one screen long
const cuteRows = (c, sur) => `<ul class="nc-chars">${[...(c.surname ? [{ c: c.surname.c, py: c.surname.py.toLowerCase(), el: null, meaning: t('Your surname'), note: sur?.sound || (sur?.own ? t('The surname you chose yourself.') : null) }] : []), ...c.chars].map((x) => `<li${x.el ? ` style="${elStyle(x.el)}"` : ''}>${cj(x.c)}<span><strong>${esc(x.py)}</strong>${x.el ? `<i class="nm-el">${esc(elWord(x.el))}</i>` : ''}<small>${esc(x.meaning)}</small>${x.note ? `<em>${esc(x.note)}</em>` : ''}</span></li>`).join('')}</ul>`;
function choices(n) {
  let sel = n.chosen ?? 0;
  const need = st.needs, carry = need ? (need.mains.length > 1 ? t('Your name should carry {a} and {b}', { a: elWord(need.mains[0]), b: elWord(need.mains[1]) }) : t('Your name should carry {el}', { el: elWord(need.main) })) : '';
  view().innerHTML = `<div class="page nm nc">
    ${hd(t('Pick a Chinese name'), t('Your three names'))}
    <p class="lede">${n.picks.length ? t('Joined from the characters you chose. Pick the one that feels like you; it stays your name for {n} days.', { n: st.keepDays }) : t('Pick the one that feels like you. Once you choose, it stays your name for {n} days.', { n: st.keepDays })}</p>
    <div class="nc-trio" role="tablist">${n.candidates.map((c, i) => `<button type="button" class="nc-opt nm-cand ${TINTS[i % 3]}" role="tab" data-opt="${i}" aria-selected="${i === sel}" aria-label="${esc(c.full)} ${esc(c.pinyin)}">
      <em>${i + 1}</em><b class="nc-name n${[...c.full].length}" lang="zh">${[...c.full].map((x) => `<span>${esc(x)}</span>`).join('')}</b><small>${esc(c.pinyin)}</small></button>`).join('')}</div>
    <div id="ncDetail"></div>
    ${need ? `<details class="nc-fold"><summary><span class="nc-dot" style="${elStyle(need.main)}"></span>${esc(carry)}<i>${t('Why?')}</i></summary>${needsHtml(need, true)}</details>` : ''}
    ${n.picks.length ? '' : surFold(n)}
    <p class="hint" style="text-align:center"><button class="linkbtn" id="nmRedo">${t('Choose other characters')}</button>${n.chosen != null ? ` · <button class="linkbtn" id="nmKeep">${t('Keep my name')}</button>` : ''}</p>
  </div>`;
  const paint = () => {
    const c = n.candidates[sel];
    $$('.nc-opt').forEach((b, i) => b.setAttribute('aria-selected', String(i === sel)));
    $('#ncDetail').innerHTML = `<article class="nc-card ${TINTS[sel % 3]}" aria-label="${esc(c.full)} ${esc(c.pinyin)}">
      <div class="nc-top"><div><p class="nm-py">${esc(c.pinyin)}</p><p class="nm-mean">${esc(c.meaning)}</p></div><button class="nc-play" data-play="${sel}" aria-label="${esc(t('Hear it'))}">${PLAY}</button></div>
      ${cuteRows(c, n.surname)}
      <ul class="nc-notes"><li><b>${n.picks.length ? t('How it sounds') : t('Sounds like you')}</b>${esc(c.sound)}</li><li><b>${t('Suits your chart')}</b>${esc(c.chart)}</li><li><b>${t('Tattoo check')}</b>${esc(c.tattoo)}</li></ul>
      <button class="btn block nc-pick" data-pick="${sel}">${t('This is my name')}</button>
    </article>`;
    $('[data-play]').addEventListener('click', (e) => say(c, sel, e.currentTarget));
    $('[data-pick]').addEventListener('click', () => confirmPick(n, sel));
  };
  paint();
  $$('.nc-opt').forEach((b) => b.addEventListener('click', () => { sel = +b.dataset.opt; paint(); track('us_name', { step: 'look', i: sel }); }));
  fillGlyphs(view());
  $('#nmRedo')?.addEventListener('click', again); wireSurs(n);
  $('#nmKeep')?.addEventListener('click', () => mine(n));
}
const PLAY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
function wireCommon(n) {
  $$('[data-play]').forEach((b) => b.addEventListener('click', () => say(n.candidates[+b.dataset.play], +b.dataset.play, b)));
  $$('[data-pick]').forEach((b) => b.addEventListener('click', () => confirmPick(n, +b.dataset.pick)));
  $('#nmRedo')?.addEventListener('click', again);
}
// one last look: a name is kept, not swapped, so they are told for how long before it is theirs
function confirmPick(n, i) {
  const c = n.candidates[i], until = new Date(Date.now() + st.keepDays * 86400000).toISOString();
  openSheet(`<div class="nm-confirm"><button class="x" aria-label="${esc(t('Close'))}">×</button>
    <p class="eyebrow">${t('One last look')}</p><h2 class="h2">${t('Make this your name?')}</h2>
    <div class="nc nm-confirm-name">${bigTag([...c.full].map((x) => `<span>${esc(x)}</span>`).join(''), esc(c.pinyin))}</div>
    <p class="nm-confirm-say">${t('A name is kept, not swapped. Once you confirm, {name} is your name for the next {n} days: on your certificate and your lot cards. You can choose again from {date}.', { name: `<b class="nm-cjk">${esc(c.full)}</b>`, n: st.keepDays, date: `<b>${esc(dateText(until))}</b>` })}</p>
    <button class="btn block" id="nmYes">${t('Yes, this is my name')}</button><button class="btn ghost block" id="nmNo" style="margin-top:8px">${t('Go back and look again')}</button></div>`, 'nm');
  fillGlyphs($('#sheet'));
  $('#nmNo').addEventListener('click', () => closeSheet());
  $('#nmYes').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { st = await api('POST', 'name/choose', { i }); } catch (x) { toast(x.message); closeSheet(); return; }
    track('us_name', { step: 'chose', i });
    closeSheet();
    reveal(st.name.candidates[i], i, () => draw());
  });
}

// ---------- hearing it: the server's recording (made once per name), else the phone's own Chinese voice ----------
let audio = null, playing = null; // the button of the name being said
async function say(c, i, btn) {
  if (st.tts && (!await allowAI('audio') || !btn?.isConnected)) return;
  playing?.classList.remove('on'); playing = btn || null;
  btn?.classList.add('on'); const off = () => btn?.classList.remove('on');
  const speak = () => {
    try {
      const u = new SpeechSynthesisUtterance(c.full), v = speechSynthesis.getVoices().find((x) => /^zh[-_]CN/i.test(x.lang)) || speechSynthesis.getVoices().find((x) => /^zh/i.test(x.lang));
      u.lang = 'zh-CN'; u.rate = 0.7; if (v) u.voice = v; u.onend = off; u.onerror = off;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
      if (!v && !speechSynthesis.getVoices().length) setTimeout(off, 1500);
    } catch { off(); toast(t("This browser can't play the name. Try another browser.")); }
  };
  if (!st.tts) return speak();
  audio?.pause();
  // the name is in the address, so a new name (or another account on this browser) never gets an old cached recording
  const a = new Audio(`../api/name/audio?i=${i}&n=${encodeURIComponent(c.full)}`); audio = a;
  const fallback = () => { if (audio !== a) return; audio = null; speak(); }; // once: error and a failed play() can both arrive
  a.onended = off; a.onerror = fallback;
  a.play().catch(fallback);
  track('us_name', { step: 'hear' });
}

// ---------- 6. the reveal: brushed stroke by stroke ----------
async function reveal(c, i, done) {
  const chars = [...c.full], calm = reduced();
  const size = Math.max(64, Math.min(Math.floor((innerHeight * 0.56) / chars.length), Math.floor(innerWidth * 0.36), 190));
  const th = document.createElement('div');
  th.className = 'theater nm-theater';
  th.setAttribute('role', 'dialog'); th.setAttribute('aria-label', `${t('Your Chinese name')}: ${c.full}, ${c.pinyin}`);
  th.innerHTML = `<button class="skip">${t('Skip')}</button>
    <div class="nm-stage" style="--cell:${size}px">
      <div class="nm-sheet"><div class="nm-col">${chars.map(() => '<div class="nm-cell"></div>').join('')}</div><div class="nm-bloom"></div></div>
      <div class="nm-after"><p class="nm-py">${esc(c.pinyin)}</p><p class="nm-mean">${esc(c.meaning)}</p>
        <div class="nm-after-btns"><button class="nm-play" aria-label="${esc(t('Hear it'))}">${PLAY}</button><button class="btn" id="nmDone">${t('Continue')}</button></div></div>
    </div>`;
  document.body.appendChild(th);
  document.body.style.overflow = 'hidden'; // cleared by close(), or by the router when it removes the .theater (Back mid-reveal)
  requestAnimationFrame(() => th.classList.add('go'));
  const cells = $$('.nm-cell', th);
  let skipped = false, finished = false;
  const onKey = (e) => { if (!th.isConnected) removeEventListener('keydown', onKey); else if (e.key === 'Escape') close(); };
  const close = () => { if (th.classList.contains('out')) return; removeEventListener('keydown', onKey); th.classList.add('out'); document.body.style.overflow = ''; setTimeout(() => th.remove(), 350); done?.(); };
  addEventListener('keydown', onKey);
  const settle = () => { // everything shown at once
    if (finished) return; finished = true;
    cells.forEach((el, k) => { el.innerHTML = glyph(chars[k]); }); fillGlyphs(th);
    th.classList.add('stamped', 'after');
    $('#nmDone', th)?.focus({ preventScroll: true });
  };
  th.querySelector('.skip').addEventListener('click', () => { skipped = true; settle(); });
  $('.nm-play', th).addEventListener('click', (e) => say(c, i, e.currentTarget));
  $('#nmDone', th).addEventListener('click', close);
  if (calm) { settle(); return; }
  try {
    const HanziWriter = await hanziWriter();
    await sleep(700);
    for (let k = 0; k < chars.length && !skipped; k++) {
      const w = HanziWriter.create(cells[k], chars[k], writerOpts(size, '#1A1612'));
      sfx('brush');
      await w.animateCharacter();
      await sleep(220);
    }
  } catch { settle(); return; }
  if (skipped || finished) return;
  await sleep(250);
  th.classList.add('stamping');
  await sleep(230); // the seal lands
  if (skipped || finished) return;
  th.classList.add('stamped'); buzz([24]);
  await sleep(900);
  if (skipped || finished) return;
  finished = true; th.classList.add('after');
  $('#nmDone', th)?.focus({ preventScroll: true });
}

// ---------- 7. my name: why it is theirs, and until when it is kept ----------
function mine(n) {
  const i = n.chosen, c = n.candidates[i], others = n.candidates.map((x, k) => [x, k]).filter(([, k]) => k !== i);
  view().innerHTML = `<div class="page nm nc nm-mine">
    ${hd(t('Flow Day Signature'), t('Your Chinese name'))}
    <section class="nc-show" aria-label="${esc(c.full)} ${esc(c.pinyin)}">
      ${bigTag([...c.full].map((x) => `<span>${esc(x)}</span>`).join(''), esc(c.pinyin))}
      <p class="nm-mean">${esc(c.meaning)}</p>
      <div class="nc-acts"><button class="nc-play" data-play="${i}" aria-label="${esc(t('Hear it'))}">${PLAY}</button><button class="btn sm" id="nmCard">${t('Certificate')}</button><button class="btn ghost sm" id="nmReplay">${t('Watch it written')}</button></div>
    </section>
    <div class="sec"><div class="sec-h"><h2 class="h3">${t('Why this is your name')}</h2></div>
      <article class="nc-card teal">${cuteRows(c, n.surname)}<ul class="nc-notes"><li><b>${n.picks.length ? t('How it sounds') : t('Sounds like you')}</b>${esc(c.sound)}</li><li><b>${t('Suits your chart')}</b>${esc(c.chart)}</li><li><b>${t('Tattoo check')}</b>${esc(c.tattoo)}</li></ul></article>
      ${st.needs ? `<details class="nc-fold"><summary><span class="nc-dot" style="${elStyle(st.needs.main)}"></span>${t('What your name needs')}<i>${t('Why?')}</i></summary>${needsHtml(st.needs, true)}</details>` : ''}</div>
    <div class="card nm-kept">${n.keptUntil
      ? `<h2 class="h3">${t('Kept until {date}', { date: esc(dateText(n.keptUntil)) })}</h2><p class="small muted">${t('A name settles in with use. You can choose a new one every {n} days.', { n: st.keepDays })}</p>`
      : `<h2 class="h3">${t('You can choose again')}</h2><p class="small muted">${n.picks.length ? t('Keep this name, pick another of your three, or choose new characters.') : t('Keep this name, pick another of your three, change the surname, or ask for three new names.')}</p><button class="btn ghost block" id="nmAgain" style="margin-top:12px">${t('Choose again')}</button>`}</div>
    ${others.length ? `<div class="sec"><div class="sec-h"><h2 class="h3">${t('Your other names')}</h2></div><div class="nc-trio two">${others.map(([x, k]) => `<div class="nc-opt nm-other ${TINTS[k % 3]}"><em>${k + 1}</em><b class="nc-name n${[...x.full].length}" lang="zh">${[...x.full].map((y) => `<span>${esc(y)}</span>`).join('')}</b><small>${esc(x.pinyin)}</small><button class="nc-play sm" data-play="${k}" aria-label="${esc(t('Hear it'))}">${PLAY}</button></div>`).join('')}</div></div>` : ''}
  </div>`;
  wireCommon(n);
  $('#nmReplay').addEventListener('click', () => reveal(c, i));
  $('#nmCard').addEventListener('click', () => certificate(c, i));
  $('#nmAgain')?.addEventListener('click', () => { choices(n); scrollTo(0, 0); });
}

// the certificate is drawn on the server (like the lock screen) and shared through the usual share sheet
function certificate(c, i) {
  track('us_name', { step: 'certificate' });
  shareImage(async () => {
    const r = await fetch(`../api/name/card.jpg?i=${i}&lang=${es ? 'es' : 'en'}`, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('card');
    const bmp = await createImageBitmap(await r.blob()), cv = document.createElement('canvas');
    cv.width = bmp.width; cv.height = bmp.height; cv.getContext('2d').drawImage(bmp, 0, 0);
    return cv;
  }, 'my-chinese-name.jpg', 'name', { link: shareLink('', 'name'), text: t('My Chinese name is {name}. Find yours on Flow Day.', { name: `${c.full} (${c.pinyin})` }) });
}
