// Luck · Grow your luck: two ways to earn a lucky pouch, side by side.
// Kind acts: note a kind thing you did (up to 3 a day); each one grows a leaf of a four-leaf clover, a full clover makes a pouch.
// Calm energy: Breathe (3, 5 or 10 minutes) or Let it go (about 3 minutes); 20 calm minutes make a pouch.
// A full pouch gets a wish tied into it and goes to My charms. Pouches are earned only, never sold.
// The counts come from the server (content/luck.json); the English text lives in content.json → luck.
import { $, $$, esc, S, api, track, toast, buzz, sfx, reduced, localDay, fmt, openSheet, closeSheet } from './core.js';
import { needAccount } from './onboard.js';

const CLOVER = 'art/luck/clover-full.webp', POUCH = 'art/luck/lucky-pouch.webp';
const T = () => S.C.luck;
// what the server says when nobody is signed in yet: nothing saved, nothing earned
const EMPTY = { deeds: { per: 4, dailyMax: 3, maxLen: 60, unused: 0, today: 0, list: [] }, practice: { have: 0, per: 20, releaseMinutes: 3 }, amulets: { count: 0, wishes: [] } };
let L = EMPTY, charms = [];
// the server's messages are Chinese; show our own English line instead
const say = (e, fallback) => (/[㐀-鿿]/.test(e?.message || '') ? fallback : e?.message || fallback);
const wishEn = (cn) => T().wishes[cn] || { name: cn, tint: 'none' };
const howEn = (way) => (way === 'deed' ? `${L.deeds.per} kind acts` : way === 'energy' ? `${L.practice.per} calm minutes` : 'a gift');

// ---- the progress strip under the tabs (shown on both tabs) ----
export function luckStrip() {
  const el = $('#luckStrip'); if (!el) return;
  const d = L.deeds, p = L.practice, n = L.amulets.count;
  el.innerHTML = `<span><img src="${CLOVER}" alt=""><b>${Math.min(d.unused, d.per)}/${d.per}</b> kind acts</span>
    <span><i class="mini-ring" style="--p:${Math.min(100, (p.have / p.per) * 100)}%"></i><b>${Math.min(p.have, p.per)}/${p.per}</b> calm min</span>
    <span><img src="${POUCH}" alt=""><b>${n}</b> ${n === 1 ? 'pouch' : 'pouches'}</span>`;
}
export async function loadLuck() {
  if (!S.me) { L = EMPTY; charms = []; luckStrip(); drawGrow(); return; }
  try {
    const [l, a] = await Promise.all([api('GET', 'luck'), api('GET', 'amulets')]);
    L = l; charms = a.list || [];
  } catch { L = EMPTY; charms = []; }
  luckStrip(); drawGrow();
}

// ---- Grow your luck ----
export function growHtml() {
  return `<div class="growwrap"><div>
    <div class="duo">
      <section class="mood kind"><img class="cupart" src="${CLOVER}" alt=""><span class="tape">Kind acts</span><p class="sub" id="kindSub"></p>
        <div class="lk-clover" id="clover"></div><div class="lk-leafdots" id="leafDots"></div><p class="small kindleft" id="kindLeft"></p>
        <div class="kindlist" id="kindList"></div>
        <button class="go" id="logKind">＋ Log a kind act</button></section>
      <section class="mood calm"><img class="cupart" src="${S.C.energyCups.half.art}" alt=""><span class="tape">Calm energy</span><p class="sub" id="calmSub"></p>
        <div class="lk-ring" id="ring"><div><span><b id="minNow">0</b>of <i id="minPer">20</i> min</span></div></div>
        <button class="go" id="goBreathe">Breathe</button><button class="go" id="goRelease">Let it go · 3 min</button></section>
    </div>
    <div class="ready" id="ready"><img src="${POUCH}" alt=""><div><b id="readyTitle">Your lucky pouch is ready</b><span id="readySub">Pick a wish to tie into it.</span></div><button id="openPouch">Open</button></div>
  </div>
  <div class="shelf"><h3>My charms</h3><div class="pouches" id="pouches"></div>
    <p class="note">${esc(T().note)}</p></div></div>`;
}
export function bindGrow() {
  $('#logKind').addEventListener('click', () => (ready() === 'deed' ? openPouch() : kindSheet()));
  $('#goBreathe').addEventListener('click', breatheSheet);
  $('#goRelease').addEventListener('click', releaseSheet);
  $('#openPouch').addEventListener('click', () => openPouch());
  drawGrow();
}
const ready = () => (L.deeds.unused >= L.deeds.per ? 'deed' : L.practice.have >= L.practice.per ? 'energy' : null);
function drawGrow() {
  if (!$('#clover')) return;
  const d = L.deeds, p = L.practice, full = d.unused >= d.per;
  $('#kindSub').textContent = `Each kind act grows a leaf. ${d.per} leaves → 1 lucky pouch`;
  $('#calmSub').textContent = `${p.per} calm minutes → 1 lucky pouch`;
  // the clover: one leaf slot per kind act needed, turned around the little face; lit leaves are the kind acts you have
  const lit = Math.min(d.unused, d.per), was = drawGrow.lit ?? lit; drawGrow.lit = lit;
  $('#clover').innerHTML = `${Array.from({ length: d.per }, (_, i) => `<i class="lk-leaf${i < lit ? ' on' : ''}${i < lit && i >= was ? ' pop' : ''}" style="--r:${(360 / d.per) * i}deg"></i>`).join('')}<span class="lk-face"></span><span class="lk-spark a">✦</span><span class="lk-spark b">✦</span>`;
  $('#clover').classList.toggle('full', full); $('#clover').setAttribute('role', 'img'); $('#clover').setAttribute('aria-label', `${lit} of ${d.per} clover leaves`);
  $('#leafDots').innerHTML = Array.from({ length: d.per }, (_, i) => `<i class="${i < lit ? 'on' : ''}"></i>`).join('');
  const left = d.dailyMax - d.today;
  $('#kindLeft').textContent = full ? 'Clover complete!' : `${d.per - d.unused} more · ${Math.max(0, left)} left today`;
  $('#kindList').innerHTML = d.list.length ? d.list.slice(0, 2).map((x) => `<div><img src="${CLOVER}" alt=""><span>${esc(x.text)}</span><span class="small">${x.day === localDay() ? 'today' : fmt(x.day, 'md')}</span></div>`).join('')
    : '<p class="small empty">Nothing yet. Small things count.</p>';
  const lb = $('#logKind'); lb.disabled = !full && left <= 0; lb.textContent = full ? 'Open your pouch' : left <= 0 ? 'Come back tomorrow' : '＋ Log a kind act';
  $('#ring').style.setProperty('--p', `${Math.min(100, (p.have / p.per) * 100)}%`); $('#minNow').textContent = Math.min(p.have, p.per); $('#minPer').textContent = p.per;
  $('#goRelease').textContent = `Let it go · ${p.releaseMinutes || 3} min`;
  $('#ready').classList.toggle('on', !!ready());
  $('#readyTitle').textContent = ready() === 'deed' ? 'Your four-leaf clover is complete' : 'Your lucky pouch is ready';
  $('#readySub').textContent = ready() === 'deed' ? 'Your lucky pouch is ready. Pick a wish.' : 'Pick a wish to tie into it.';
  $('#pouches').innerHTML = charms.length ? charms.map((c) => { const w = wishEn(c.wish); return `<div class="pouch"><img src="${POUCH}" alt="" style="filter:${w.tint}"><b>${esc(w.name)}</b><small>${howEn(c.way)}<br>${fmt(c.createdAt.slice(0, 10), 'md')}</small></div>`; }).join('')
    : `<p class="small empty">${S.me ? 'Your lucky pouches will live here.' : 'Your lucky pouches live here once you have a free account.'}</p>`;
}
async function refresh() { await loadLuck(); }

// ---- log a kind act ----
function kindSheet() {
  const d = L.deeds;
  openSheet(`<button class="x" aria-label="Close">×</button><p class="eyebrow">Kind acts · ${Math.min(d.unused, d.per)}/${d.per}</p>
    <h2 class="h2 lk-h">What kind thing did you do?</h2>
    <textarea class="input lk-text" id="kt" maxlength="${d.maxLen}" placeholder="Big or small, it counts"></textarea>
    <div class="lk-ideas">${T().kindExamples.map((t) => `<button type="button">${esc(t)}</button>`).join('')}</div>
    <button class="btn block lk-btn" id="kSave">Add it ✿</button><p class="small lk-c">Up to ${d.dailyMax} a day · ${Math.max(0, d.dailyMax - d.today)} left today</p>`, 'lkpanel');
  $$('.lk-ideas button').forEach((b) => b.addEventListener('click', () => { $('#kt').value = b.textContent; buzz(4); }));
  $('#kSave').addEventListener('click', async () => {
    const text = $('#kt').value.trim();
    if (text.length < 2) { $('#kt').focus(); return; }
    if (needAccount('Create a free account to keep your kind acts and earn a lucky pouch.')) return;
    $('#kSave').disabled = true;
    try {
      const r = await api('POST', 'deeds', { text });
      L = { ...L, deeds: r.deeds }; track('us_luck_deed');
      closeSheet(); buzz([10, 30, 10]);
      const full = r.deeds.unused >= r.deeds.per;
      toast(full ? 'Four leaves! Your clover is complete ✦' : `A new leaf ✿ ${Math.min(r.deeds.unused, r.deeds.per)}/${r.deeds.per}`);
      luckStrip(); drawGrow();
      if (full) setTimeout(() => openPouch('deed'), 700);
    } catch (e) { $('#kSave') && ($('#kSave').disabled = false); toast(say(e, `That's ${d.dailyMax} for today. Come back tomorrow.`)); }
  });
}

// ---- Breathe ----
function breatheSheet() {
  let m = T().breatheMinutes[0], timer = 0;
  const stop = () => clearInterval(timer);
  const draw = () => {
    openSheet(`<button class="x" aria-label="Close">×</button><p class="eyebrow">Calm energy · Breathe</p>
      <div class="lk-mins">${T().breatheMinutes.map((x) => `<button type="button" aria-pressed="${x === m}">${x} min</button>`).join('')}</div>
      <div class="lk-breath" id="bc">Breathe in</div><div class="lk-timer" id="bt">${m}:00</div>
      <button class="btn block lk-btn" id="bStart">Start</button>`, 'lkpanel', stop);
    $$('.lk-mins button').forEach((b) => b.addEventListener('click', () => { m = parseInt(b.textContent, 10); draw(); }));
    $('#bStart').addEventListener('click', start);
  };
  const start = () => {
    const end = Date.now() + m * 60000; let phase = 0;
    $('#bStart').disabled = true; $('#bStart').textContent = 'Breathing…'; $$('.lk-mins button').forEach((b) => { b.disabled = true; });
    $('#bc').classList.add('on'); buzz(10);
    timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      if (!$('#bt')) { stop(); return; }
      $('#bt').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const ph = Math.floor((m * 60 - s) / 4) % 2;
      if (ph !== phase) { phase = ph; $('#bc').textContent = ph ? 'Breathe out' : 'Breathe in'; }
      if (s <= 0) { stop(); finishBreathe(m); }
    }, 250);
  };
  draw();
}
async function finishBreathe(m) {
  sfx('chime'); buzz([20, 40, 20]);
  if (needAccount(`Nice, ${m} calm minutes. Create a free account to keep them and earn a lucky pouch.`)) return;
  try {
    const r = await api('POST', 'practices', { kind: 'meditate', minutes: m });
    L = { ...L, practice: r.practice }; track('us_luck_breathe', { m });
    closeSheet(); toast(`+${m} calm minutes`); luckStrip(); drawGrow();
    if (r.practice.have >= r.practice.per) setTimeout(() => openPouch('energy'), 700);
  } catch (e) { toast(say(e, "That's plenty of practice for today. Take a rest.")); }
}

// ---- Let it go ----
function releaseSheet() {
  const R = T().release, min = L.practice.releaseMinutes || 3;
  let before = 6, after = 6, step = 0;
  const head = '<button class="x" aria-label="Close">×</button><p class="eyebrow">Calm energy · Let it go</p>';
  const a = () => {
    openSheet(`${head}<h2 class="h2 lk-h">${esc(R.topic.title)}</h2><textarea class="input lk-text" id="rt" maxlength="80" placeholder="${esc(R.topic.placeholder)}"></textarea>
      <p class="small">${esc(R.topic.hint)}</p><button class="btn block lk-btn" id="n1">Next</button>`, 'lkpanel');
    $('#n1').addEventListener('click', b);
  };
  const rate = (title, val, cb) => {
    openSheet(`${head}<h2 class="h2 lk-h">${esc(title)}</h2><div class="lk-big" id="rv">${val}</div>
      <input type="range" min="0" max="10" value="${val}" id="rr" aria-label="How strong" class="lk-range"><div class="lk-scale"><span>0 · not at all</span><span>10 · very strong</span></div>
      <button class="btn block lk-btn" id="n2">Next</button>`, 'lkpanel');
    $('#rr').addEventListener('input', (e) => { $('#rv').textContent = e.target.value; });
    $('#n2').addEventListener('click', () => cb(+$('#rr').value));
  };
  const b = () => rate(R.before, before, (v) => { before = v; step = 0; c(); });
  const c = () => {
    openSheet(`${head}<p class="orc-step lk-stepn">${step + 1} of ${R.steps.length}</p><div class="lk-guide">${esc(R.steps[step])}</div>
      <button class="btn block lk-btn" id="n3">${step < R.steps.length - 1 ? 'Next' : 'Done'}</button>`, 'lkpanel');
    $('#n3').addEventListener('click', () => { if (step < R.steps.length - 1) { step++; c(); } else d(); });
  };
  const d = () => rate(R.after, Math.max(0, before - 2), (v) => { after = v; e(); });
  const e = () => {
    openSheet(`${head}<h2 class="h2 lk-h">Nicely done</h2><div class="lk-big">${before} → ${after}</div>
      <p class="lk-c">${esc(after < before ? R.lighter : R.same)} ${esc(R.done)}</p>
      <button class="btn block lk-btn" id="n4">Add ${min} calm minutes</button><p class="small lk-c">${esc(R.note)}</p>`, 'lkpanel');
    $('#n4').addEventListener('click', async () => {
      if (needAccount(`Create a free account to keep your ${min} calm minutes and earn a lucky pouch.`)) return;
      $('#n4').disabled = true;
      try {
        const r = await api('POST', 'practices', { kind: 'release', before, after, rounds: 1 });
        L = { ...L, practice: r.practice }; track('us_luck_release', { drop: before - after });
        closeSheet(); toast(`+${min} calm minutes`); luckStrip(); drawGrow();
        if (r.practice.have >= r.practice.per) setTimeout(() => openPouch('energy'), 700);
      } catch (err) { $('#n4') && ($('#n4').disabled = false); toast(say(err, "That's plenty of practice for today. Take a rest.")); }
    });
  };
  a();
}

// ---- the lucky pouch: pick a wish, tie it, it drops into My charms ----
function openPouch(by = ready()) {
  if (!by) return;
  const wishes = Object.keys(T().wishes);
  let wish = wishes[0];
  openSheet(`<button class="x" aria-label="Close">×</button><p class="eyebrow">Lucky pouch · ${howEn(by)}</p>
    <h2 class="h2 lk-h">Tie a wish into your pouch</h2>
    <div class="lk-wishes">${wishes.map((w) => `<button type="button" aria-pressed="${w === wish}" data-w="${esc(w)}"><img src="${POUCH}" alt="" style="filter:${wishEn(w).tint}">${esc(wishEn(w).name)}</button>`).join('')}</div>
    <button class="btn block lk-btn" id="tie">Tie it ✿</button>`, 'lkpanel');
  $$('.lk-wishes [data-w]').forEach((b) => b.addEventListener('click', () => { wish = b.dataset.w; $$('.lk-wishes [data-w]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); buzz(4); }));
  $('#tie').addEventListener('click', async () => {
    $('#tie').disabled = true;
    try {
      await api('POST', 'amulets/exchange', { wish, by });
      track('us_luck_pouch', { by, wish: wishEn(wish).name });
      const w = wishEn(wish);
      openSheet(`<button class="x" aria-label="Close">×</button><img class="lk-drop${reduced() ? ' still' : ''}" src="${POUCH}" alt="" style="filter:${w.tint}">
        <p class="lk-sparkle">Your ${esc(w.name)} pouch ✿</p><p class="lk-c">Earned with ${howEn(by)}. It lives in My charms.</p>
        <button class="btn block lk-btn" id="ok">Keep it</button>`, 'lkpanel');
      buzz([30, 60, 30]); sfx('chime');
      $('#ok').addEventListener('click', () => closeSheet());
      refresh();
    } catch (e) { $('#tie') && ($('#tie').disabled = false); toast(say(e, 'Not quite yet. Keep going and try again.')); }
  });
}
