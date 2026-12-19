import { allowAI } from './ai-permissions.js';
import { hasStore, offer } from './storekit.js';
import { iosApp } from './core.js';
// Your Chinese name: #/name, in English and Spanish only (Chinese readers don't need one; the page and its entries are
// hidden in 中文). Write your name as you write it and pick a feel; the server makes the whole name at once but only tells
// the surname (picked by sound) and the elements the name will carry. Unlocking (real paid membership includes one, or a
// one-time purchase) shows three names; picking one plays the reveal: the name brushed stroke by stroke (hanzi-writer,
// stroke data from /api/name/strokes) and a red seal stamped under it. Then: hear it, the seal, and a certificate to share.
import { $, $$, esc, S, api, t, es, zh, toast, track, loading, failed, reduced, buzz, sfx, you, store, shareLink, elStyle } from './core.js';
import { needAccount, takeDraft, draftUntilBirth } from './onboard.js';
import { shareImage } from './share.js';
import { buyOnce } from './plus.js';

const view = () => $('#view');
const VIBES = [['steady', '稳', 'Grounded', 'Calm, solid and dependable'], ['gentle', '柔', 'Gentle', 'Warm, soft and kind'], ['poetic', '诗', 'Poetic', 'Like a line from an old poem']];
const money = (cents, cur) => (cur === 'USD' ? 'US$' : '¥') + (cents / 100).toFixed(2).replace(/\.00$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const elWord = (e) => t(e);
const andList = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + (es ? ' y ' : ' and ') + a.at(-1));
// a name seal has four squares read right column first: two-character names add 之印, three-character names add 印
const sealReads = (full) => { const a = [...full]; return (a.length === 2 ? [...a, '之', '印'] : a.length === 3 ? [...a, '印'] : a).join(''); };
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
const glyph = (c, cls = '') => `<span class="nm-g ${cls}" data-c="${esc(c)}" aria-hidden="true"></span>`;
// put the brush-written character into every .nm-g placeholder (the text stays for screen readers on the parent)
function fillGlyphs(root = document) {
  $$('.nm-g:not(.on)', root).forEach((el) => { el.classList.add('on'); strokes(el.dataset.c).then((d) => { el.innerHTML = glyphSvg(d); }).catch(() => { el.textContent = el.dataset.c; }); });
}
const sealSrc = (full, size = 360) => `../api/seal/${encodeURIComponent(full)}.svg?size=${size}`;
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

// ---------- 1. landing and the form ----------
function landing(again) {
  const draft = takeDraft('name') || (again ? st?.name?.input : null) || {};
  const sample = es ? ['安', '雅', '琳'] : ['史', '明', '远'];
  view().innerHTML = `<div class="page nm nm-land">
    <section class="nm-hero nm-paper">
      <div class="nm-hero-name" aria-hidden="true"><span class="nm-hw" id="nmHeroWrite"></span>${sample.slice(1).map((c) => glyph(c, 'ghost')).join('')}</div>
      <img class="nm-hero-seal" src="${sealSrc(sample.join(''), 240)}" alt="" width="84" height="84">
      <div class="nm-hero-copy"><p class="eyebrow">${t('New')}</p><h1 class="display">${t('Your Chinese name')}</h1>
        <p class="lede">${t('A real Chinese name, made for your birth chart. It echoes how your own name sounds and carries the elements you need.')}</p></div>
    </section>
    <ol class="nm-steps">
      <li><b>${t('It sounds like you')}</b><span>${t('A real surname picked by the sound of yours, and a given name that echoes your own.')}</span></li>
      <li><b>${t('It suits your chart')}</b><span>${t('Every character carries one of your lucky elements, the way Chinese families have named children for centuries.')}</span></li>
      <li><b>${t('Brush and seal')}</b><span>${t('Watch it written stroke by stroke, hear it said, and get your own red name seal.')}</span></li>
    </ol>
    <form class="card nm-form" id="nmForm" novalidate>
      ${again ? `<h2 class="h3" style="margin-bottom:12px">${t('Try another spelling or feel')}</h2>` : ''}
      <div class="nm-two">
        <label class="field"><span class="label">${t('Given name')}</span><input class="input" name="given" autocomplete="given-name" maxlength="40" required value="${esc(draft.given || '')}" placeholder="${es ? 'Sofía' : 'Emily'}"></label>
        <label class="field"><span class="label">${t('Family name')}</span><input class="input" name="family" autocomplete="family-name" maxlength="40" required value="${esc(draft.family || '')}" placeholder="${es ? 'García' : 'Smith'}"></label>
      </div>
      <p class="hint" style="margin-top:6px">${t('Write it the way you usually do — the sound is what matters.')}</p>
      <fieldset class="nm-vibes"><legend class="label">${t('The feel you want')}</legend>
        ${VIBES.map(([k, c, w, d]) => `<label class="nm-vibe"><input type="radio" name="vibe" value="${k}"${(draft.vibe || 'gentle') === k ? ' checked' : ''}><span class="nm-vibe-c" aria-hidden="true">${glyph(c)}</span><b>${t(w)}</b><small>${t(d)}</small></label>`).join('')}
      </fieldset>
      <p class="err" role="alert"></p>
      <button class="btn block" type="submit">${t('Find my Chinese name')}</button>
      <p class="hint" style="text-align:center">${t('Free: your surname and your elements. Then unlock your three names.')}${st?.gensLeft != null && again ? ' ' + t('{n} tries left today.', { n: st.gensLeft }) : ''}</p>
    </form>
    ${again ? `<p class="hint" style="text-align:center"><button class="linkbtn" id="nmBack">${t('Back to my name')}</button></p>` : ''}
  </div>`;
  fillGlyphs(view());
  heroWrite(sample[0]);
  $('#nmBack')?.addEventListener('click', draw);
  $('#nmForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target, err = f.querySelector('.err'), body = { given: f.given.value.trim(), family: f.family.value.trim(), vibe: f.vibe.value };
    if (!body.given || !body.family) { err.textContent = t('Please write your given name and family name.'); (body.given ? f.family : f.given).focus(); return; }
    track('us_name', { step: 'submit', vibe: body.vibe, guest: !S.me });
    if (!you()) { draftUntilBirth('name', body); store.set('after', { h: '/name', at: Date.now() }); location.hash = '#/'; return; } // a birthday first
    if (needAccount(t('Create a free account to get your Chinese name.'), 'name', body)) return;
    if (st?.name?.unlocked && !confirm(t('This replaces your three names with new ones. Continue?'))) return;
    make(body);
  });
}
// the hero's first character writes itself once, then stays
async function heroWrite(c) {
  const el = $('#nmHeroWrite'); if (!el) return;
  const size = el.clientWidth || 88;
  if (reduced()) { el.innerHTML = glyph(c); fillGlyphs(el); return; }
  try { const HanziWriter = await hanziWriter(); if (!el.isConnected) return; const w = HanziWriter.create(el, c, writerOpts(size, '#1F1A15', { strokeAnimationSpeed: 1.1 })); await sleep(400); await w.animateCharacter(); } catch { el.innerHTML = glyph(c); fillGlyphs(el); }
}

// ---------- 2. making it ----------
async function make(body) {
  const form = $('#nmForm');
  if (!await allowAI('name') || !form?.isConnected) return;
  const lines = [t('Listening to how “{name}” sounds…', { name: `${body.given} ${body.family}` }), t('Reading your birth chart…'), t('Choosing characters a Chinese family would choose…'), t('Saying every name out loud…')];
  view().innerHTML = `<div class="page nm"><div class="nm-making"><div class="nm-paper nm-ink"><span id="nmInk"></span></div><p class="nm-status" id="nmStatus" aria-live="polite">${esc(lines[0])}</p><p class="hint">${t('This takes up to a minute.')}</p></div></div>`;
  let i = 0; const tick = setInterval(() => { const el = $('#nmStatus'); if (!el) return clearInterval(tick); el.classList.add('out'); setTimeout(() => { el.textContent = lines[++i % lines.length]; el.classList.remove('out'); }, 300); }, 3600);
  (async () => { const el = $('#nmInk'); if (!el || reduced()) { if (el) { el.innerHTML = glyph('名'); fillGlyphs(el); } return; } try { const HanziWriter = await hanziWriter(); if (!el.isConnected) return; stopInk(); ink = HanziWriter.create(el, '名', writerOpts(el.clientWidth || 140, '#1F1A15', { strokeAnimationSpeed: 0.9, delayBetweenStrokes: 200 })); ink.loopCharacterAnimation(); } catch {} })();
  try {
    st = await api('POST', 'name', body);
    track('us_name', { step: 'made' });
  } catch (x) {
    clearInterval(tick); stopInk();
    if (x.code === 'need_birth') { location.hash = '#/needbirth'; return; }
    if (location.hash.startsWith('#/name')) { toast(x.message); landing(!!st?.name); const f = $('#nmForm'); if (f) { f.given.value = body.given; f.family.value = body.family; } }
    return;
  }
  clearInterval(tick); stopInk();
  if (location.hash.startsWith('#/name')) draw();
}

// ---------- 3. the teaser: surname and elements; the given names stay on the server ----------
function teaser(n) {
  const o = st.offer || {};
  const elChips = n.elements.map((e) => `<span class="chip el" style="${elStyle(e)}"><span class="dot"></span>${esc(elWord(e))}</span>`).join('');
  view().innerHTML = `<div class="page nm">
    <p class="eyebrow">${t('Your Chinese name')}</p>
    <section class="nm-paper nm-tease" aria-label="${esc(t('Your surname is {c}, {py}. The rest is still hidden.', { c: n.surname.c, py: n.surname.py }))}">
      <div class="nm-vert"><span class="nm-cell" id="nmSur"></span><span class="nm-lock"></span><span class="nm-lock"></span></div>
      <p class="nm-py">${esc(n.surname.py)} <span>· · ·</span></p>
    </section>
    <div class="card nm-fact"><p class="label">${t('Your surname')}</p><p class="nm-fact-h"><span class="nm-inline">${glyph(n.surname.c)}</span>${esc(n.surname.py)}</p><p>${esc(n.surname.sound)}</p></div>
    <div class="card nm-fact"><p class="label">${t('Your name will carry')}</p><div class="chips" style="margin:8px 0 6px">${elChips}</div><p>${esc(n.elementNote)}</p></div>
    <div class="card nm-unlock plus">
      <h2 class="h2">${t('Your three names are ready')}</h2>
      <p class="muted">${t('Each with its meaning, how it echoes “{name}”, why it suits your chart and a tattoo check. Pick one and watch it brushed for you, with your own seal.', { name: esc(n.input.given) })}</p>
      <div class="plans" id="nmWays"></div>
    </div>
    <p class="hint" style="text-align:center"><button class="linkbtn" id="nmRedo">${t('Try another spelling or feel')}</button></p>
  </div>`;
  fillGlyphs(view());
  writeOnce($('#nmSur'), n.surname.c);
  ways(o);
  $('#nmRedo').addEventListener('click', () => landing(true));
  track('us_name', { step: 'teaser', member: !!o.member });
}
async function writeOnce(el, c) {
  if (!el) return;
  const size = el.clientWidth || 120;
  if (reduced()) { el.innerHTML = glyph(c); fillGlyphs(el); return; }
  try { const HanziWriter = await hanziWriter(); if (!el.isConnected) return; await sleep(250); sfx('brush'); await HanziWriter.create(el, c, writerOpts(size, '#1F1A15')).animateCharacter(); } catch { el.innerHTML = glyph(c); fillGlyphs(el); }
}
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

// ---------- 4. three names to choose from ----------
const notes = (c) => `<dl class="nm-notes"><div><dt>${t('Sounds like you')}</dt><dd>${esc(c.sound)}</dd></div><div><dt>${t('Suits your chart')}</dt><dd>${esc(c.chart)}</dd></div><div><dt>${t('Tattoo check')}</dt><dd>${esc(c.tattoo)}</dd></div></dl>`;
const charRows = (c) => `<ul class="nm-chars">${[{ c: c.surname.c, py: c.surname.py.toLowerCase(), el: null, meaning: t('Your surname') }, ...c.chars].map((x) => `<li>${glyph(x.c)}<span><b>${esc(x.py)}</b>${x.el ? `<i class="nm-el" style="${elStyle(x.el)}">${esc(elWord(x.el))}</i>` : ''}<small>${esc(x.meaning)}</small></span></li>`).join('')}</ul>`;
function choices(n) {
  view().innerHTML = `<div class="page nm">
    <p class="eyebrow">${t('Your Chinese name')}</p><h1 class="h1">${t('Your three names')}</h1>
    <p class="lede">${t('Pick the one that feels like you. You can change your mind later.')}</p>
    ${n.candidates.map((c, i) => `<article class="card nm-cand" aria-label="${esc(c.full)} ${esc(c.pinyin)}">
      <div class="nm-cand-top"><div class="nm-row">${[...c.full].map((x) => glyph(x)).join('')}</div><div><p class="nm-py">${esc(c.pinyin)}</p><p class="nm-mean">${esc(c.meaning)}</p></div></div>
      ${charRows(c)}${notes(c)}
      <div class="btnrow"><button class="btn ghost sm" data-play="${i}">${PLAY} ${t('Hear it')}</button><button class="btn sm" data-pick="${i}">${t('This is my name')}</button></div>
    </article>`).join('')}
    <p class="hint" style="text-align:center"><button class="linkbtn" id="nmRedo">${t('Try another spelling or feel')}</button></p>
  </div>`;
  fillGlyphs(view());
  wireCommon(n);
}
const PLAY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';
function wireCommon(n) {
  $$('[data-play]').forEach((b) => b.addEventListener('click', () => say(n.candidates[+b.dataset.play], +b.dataset.play, b)));
  $$('[data-pick]').forEach((b) => b.addEventListener('click', async () => {
    const i = +b.dataset.pick; b.disabled = true;
    try { st = await api('POST', 'name/choose', { i }); } catch (x) { toast(x.message); b.disabled = false; return; }
    track('us_name', { step: 'chose', i });
    reveal(st.name.candidates[i], i, () => draw());
  }));
  $('#nmRedo')?.addEventListener('click', () => landing(true));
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

// ---------- 5. the reveal: brushed stroke by stroke, then the seal stamps down ----------
async function reveal(c, i, done) {
  const chars = [...c.full], calm = reduced();
  const size = Math.max(64, Math.min(Math.floor((innerHeight * 0.56) / chars.length), Math.floor(innerWidth * 0.36), 190));
  const th = document.createElement('div');
  th.className = 'theater nm-theater';
  th.setAttribute('role', 'dialog'); th.setAttribute('aria-label', `${t('Your Chinese name')}: ${c.full}, ${c.pinyin}`);
  th.innerHTML = `<button class="skip">${t('Skip')}</button>
    <div class="nm-stage" style="--cell:${size}px">
      <div class="nm-sheet"><div class="nm-col">${chars.map(() => '<div class="nm-cell"></div>').join('')}</div><div class="nm-bloom"></div><img class="nm-stamp" src="${sealSrc(c.full, 360)}" alt=""></div>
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
  th.classList.add('stamped'); buzz([24]); sfx('stamp');
  await sleep(900);
  if (skipped || finished) return;
  finished = true; th.classList.add('after');
  $('#nmDone', th)?.focus({ preventScroll: true });
}

// ---------- 6. my name ----------
function mine(n) {
  const i = n.chosen, c = n.candidates[i], others = n.candidates.map((x, k) => [x, k]).filter(([, k]) => k !== i);
  view().innerHTML = `<div class="page nm nm-mine">
    <p class="eyebrow">${t('Your Chinese name')}</p>
    <section class="nm-paper nm-showcase" aria-label="${esc(c.full)} ${esc(c.pinyin)}">
      <div class="nm-vert">${[...c.full].map((x) => glyph(x)).join('')}</div>
      <img class="nm-seal" src="${sealSrc(c.full, 300)}" alt="" width="96" height="96">
    </section>
    <div class="nm-say"><div><p class="nm-py">${esc(c.pinyin)}</p><p class="nm-mean">${esc(c.meaning)}</p></div><button class="nm-play" data-play="${i}" aria-label="${esc(t('Hear it'))}">${PLAY}</button></div>
    <div class="btnrow" style="margin-top:16px"><button class="btn" id="nmCard">${t('Certificate')}</button><button class="btn ghost" id="nmReplay">${t('Watch it written')}</button></div>
    <div class="sec"><div class="sec-h"><h2 class="h3">${t('Character by character')}</h2></div><div class="card">${charRows(c)}${notes(c)}</div></div>
    <div class="sec"><div class="sec-h"><h2 class="h3">${t('Your seal')}</h2><a href="${sealSrc(c.full, 1200)}" download="seal-${encodeURIComponent(c.full)}.svg">${t('Download')}</a></div>
      <div class="card nm-sealcard"><img src="${sealSrc(c.full, 300)}" alt="${esc(t('Your seal'))}" width="120" height="120"><p class="small">${t('In China a name seal is pressed in red ink to sign letters, books and paintings. Yours reads {seal}, right column first.', { seal: `<b class="nm-cjk">${sealReads(c.full)}</b>` })}</p></div></div>
    ${others.length ? `<div class="sec"><div class="sec-h"><h2 class="h3">${t('Your other names')}</h2></div><div class="card nm-others">${others.map(([x, k]) => `<div class="nm-other"><div class="nm-row sm">${[...x.full].map((y) => glyph(y)).join('')}</div><div><p class="nm-py">${esc(x.pinyin)}</p><p class="small">${esc(x.meaning)}</p></div><div class="nm-other-btns"><button class="iconbtn nm-play sm" data-play="${k}" aria-label="${esc(t('Hear it'))}">${PLAY}</button><button class="btn ghost sm" data-pick="${k}">${t('Make this my name')}</button></div></div>`).join('')}</div></div>` : ''}
    <p class="hint" style="text-align:center"><button class="linkbtn" id="nmRedo">${t('Try another spelling or feel')}</button></p>
  </div>`;
  fillGlyphs(view());
  wireCommon(n);
  $('#nmReplay').addEventListener('click', () => reveal(c, i));
  $('#nmCard').addEventListener('click', () => certificate(c, i));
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
