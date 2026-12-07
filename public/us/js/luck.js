// Luck · Grow your luck: two ways to earn a lucky pouch, side by side.
// Kind acts: note a kind thing you did (up to 3 a day); each one grows a leaf of a four-leaf clover, a full clover makes a pouch.
// Calm energy: Breathe (3, 5 or 10 minutes) or Let it go (about 3 minutes); 20 calm minutes make a pouch.
// A full pouch is a blind box: tie in a wish, shake it open, and see which design you got (everyday, rare, secret, or this
// solar term's limited one). Carry one to put its wish in focus on Today for a few days. Earned only, never sold.
// The counts come from the server (content/luck.json); the English text lives in content.json → luck.
import { $, $$, esc, S, api, track, toast, buzz, sfx, reduced, localDay, addDays, fmt, openSheet, closeSheet } from './core.js';
import { needAccount } from './onboard.js';

const CLOVER = 'art/luck/clover-full.webp';
const T = () => S.C.luck;
// what the server says when nobody is signed in yet: nothing saved, nothing earned
const EMPTY = { deeds: { per: 4, dailyMax: 3, maxLen: 60, unused: 0, today: 0, list: [] }, practice: { have: 0, per: 20, releaseMinutes: 3 }, amulets: { count: 0, wishes: [] } };
let L = EMPTY, charms = [], season = null, carried = null;
const PZ = () => S.C.pouches;
const art = (k) => `art/luck/pouches/${k}.webp`, MYSTERY = 'art/luck/pouches/plum.webp';
const dname = (k) => PZ().designs[k] || k, term = (cn) => PZ().terms[cn] || cn;
const mdShort = (d) => fmt(d, 'md');
// the term's last day is the day before the next term starts
const lastDay = () => addDays(season.ends, -1);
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
    <span><img src="${art('plum')}" alt=""><b>${n}</b> ${n === 1 ? 'pouch' : 'pouches'}</span>`;
}
export async function loadLuck() {
  if (!S.me) { L = EMPTY; charms = []; carried = null; try { season = (await api('GET', 'pouches/season')).season; } catch { season = null; } luckStrip(); drawGrow(); return; }
  try {
    const [l, a] = await Promise.all([api('GET', 'luck'), api('GET', 'amulets')]);
    L = l; charms = a.list || []; season = a.season; carried = a.carried;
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
    <div class="ready" id="ready"><span class="pz-mys"><img src="${MYSTERY}" alt=""><b>?</b></span><div><b id="readyTitle">Your lucky pouch is ready</b><span id="readySub">Pick a wish to tie into it.</span></div><button id="openPouch">Open</button></div>
  </div>
  <div class="shelf"><h3>Limited pouches</h3><p class="pz-sub">One for each solar term of the Chinese calendar, about every 15 days. When the term ends, it's gone.</p>
    <div class="pz-limrow" id="pzLimited"></div>
    <h3>My charms</h3><p class="pz-sub" id="pzFound"></p><div class="pz-grid" id="pouches"></div>
    <details class="pz-odds"><summary>What's inside?</summary><p id="pzOdds"></p></details>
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
  $('#readyTitle').textContent = ready() === 'deed' ? 'Your four-leaf clover is complete' : 'A mystery pouch is ready';
  $('#readySub').textContent = 'Tie in a wish, then shake it open to see which one you got.';
  drawShelf();
}
async function refresh() { await loadLuck(); }

// ---- the collection: every design, found ones in color, the rest as a shadow with a ? ----
function drawShelf() {
  if (!$('#pouches') || !season) return;
  const tiers = season.tiers || {}, owned = {};
  for (const c of charms) (owned[c.design] ||= []).push(c);
  const limitedOwned = Object.keys(owned).filter((k) => (owned[k][0].rarity === 'limited'));
  const keys = [...(tiers.common || []), ...(tiers.rare || []), ...(tiers.secret || []), ...new Set([...limitedOwned, ...(season.limited ? [season.limited] : [])])];
  const found = keys.filter((k) => owned[k]).length, secret = (tiers.secret || []).find((k) => !owned[k]);
  $('#pzFound').textContent = !found ? `${keys.length} designs to discover, including a rare one, a secret one and this term's limited one.`
    : found === keys.length ? `All ${keys.length} found ✦ You've seen every pouch.` : `${found} of ${keys.length} found${secret ? ' · a secret one is still hiding' : ` · ${keys.length - found} to go`}`;
  const tierOf = (k) => (tiers.rare?.includes(k) ? 'rare' : tiers.secret?.includes(k) ? 'secret' : (tiers.common?.includes(k) ? 'common' : 'limited'));
  const shadow = (k) => ({ rare: 'Rare', secret: 'Secret', limited: `Limited · ${dname(k)}`, common: 'Not found yet' })[tierOf(k)];
  $('#pouches').innerHTML = keys.map((k) => { const list = owned[k], t = tierOf(k); if (!list) return `<div class="pz-slot"><span class="pz-mys"><img src="${t === 'common' ? MYSTERY : art(k)}" alt=""><b>?</b></span><small>${shadow(k)}</small></div>`;
    const last = list[0], w = wishEn(last.wish), withYou = carried && list.some((c) => c.id === carried.id);
    return `<button type="button" class="pz-slot pz-${t}" data-k="${k}">${withYou ? '<span class="pz-with">WITH YOU</span>' : ''}${list.length > 1 ? `<span class="pz-x">×${list.length}</span>` : ''}<img src="${art(k)}" alt=""><b>${esc(dname(k))}</b><small>${esc(w.name)}</small><span class="pz-tag pz-${t}">${t.toUpperCase()}</span></button>`; }).join('');
  $$('#pouches [data-k]').forEach((b) => b.addEventListener('click', () => pouchSheet(b.dataset.k, owned[b.dataset.k])));
  // the limited row: this term's pouch and a peek at the next
  const left = Math.max(0, Math.round((Date.parse(season.ends) - Date.parse(localDay())) / 864e5));
  const now = season.limited, nxt = season.next.limited, has = now && owned[now];
  $('#pzLimited').innerHTML = (now ? `<div class="pz-lim now">${has ? `<img src="${art(now)}" alt="">` : `<span class="pz-mys"><img src="${art(now)}" alt=""><b>?</b></span>`}<div><span class="pz-badge">NOW · ${left} ${left === 1 ? 'DAY' : 'DAYS'} LEFT</span><b>${esc(dname(now))}</b><small>${mdShort(season.start)} – ${mdShort(lastDay())}. ${has ? 'You found it ✦' : 'Hiding in pouches until the term ends.'}</small></div></div>`
      : `<div class="pz-lim now"><span class="pz-mys"><img src="${MYSTERY}" alt=""><b>?</b></span><div><span class="pz-badge">NOW</span><b>${esc(term(season.term))}</b><small>No limited pouch this term. Everyday, rare and secret ones only.</small></div></div>`)
    + `<div class="pz-lim next"><span class="pz-mys"><img src="${nxt ? art(nxt) : MYSTERY}" alt=""><b>?</b></span><div><span class="pz-badge">NEXT · ${mdShort(season.next.start).toUpperCase()}</span><b>${esc(nxt ? dname(nxt) : term(season.next.term))}</b><small>${nxt ? esc(PZ().limitedLines[nxt] || '') + ' ' : ''}Arrives in ${left} ${left === 1 ? 'day' : 'days'}.</small></div></div>`;
  const o = season.odds;
  $('#pzOdds').textContent = `Odds right now: everyday ${o.common}% together${o.limited ? `, limited ${o.limited}%` : ''}, rare ${o.rare}%, secret ${o.secret}%. Pouches are earned with kind acts and calm minutes, never sold. Carrying one puts its wish in focus on your Today page; it never changes your score. They're keepsakes, not a promise of luck.`;
}
// tap a pouch you have: see it, and carry it for a few days
function pouchSheet(k, list) {
  const last = list[0], w = wishEn(last.wish), on = carried && list.some((c) => c.id === carried.id);
  openSheet(`<button class="x" aria-label="Close">×</button><p class="eyebrow">${list.length > 1 ? `You have ${list.length}` : 'In your collection'}</p>
    <img class="pz-big" src="${art(k)}" alt=""><p class="pz-name">${esc(dname(k))}</p><p class="lk-c">Your latest is a ${esc(w.name)} wish, from ${fmt(last.createdAt.slice(0, 10), 'md')}.</p>
    ${on ? `<p class="lk-c"><b>With you today</b> · ${carried.carryLeft} ${carried.carryLeft === 1 ? 'day' : 'days'} left</p>` : `<button class="btn block lk-btn" id="pzCarry">Carry it today</button><p class="small lk-c">It stays with you for 3 days and puts its wish in focus on Today.</p>`}`, 'lkpanel');
  $('#pzCarry')?.addEventListener('click', () => carry(last.id, k));
}
async function carry(id, k) {
  try {
    const r = await api('POST', `amulets/${id}/carry`); carried = r.carried; if (S.today?.luck) S.today.luck.carried = r.carried;
    track('us_luck_carry', { design: k }); closeSheet(); toast(`Carrying your ${dname(k)} pouch ✦`); drawShelf();
  } catch (e) { toast(say(e, "Couldn't do that. Try again.")); }
}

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

// ---- the lucky pouch: tie in a wish, shake it open, see which one you got ----
function openPouch(by = ready()) {
  if (!by) return;
  const wishes = Object.keys(T().wishes);
  let wish = wishes[0];
  openSheet(`<button class="x" aria-label="Close">×</button><p class="eyebrow">Mystery pouch · ${howEn(by)}</p>
    <h2 class="h2 lk-h">First, tie in a wish</h2>
    <div class="lk-wishes pz-wishes">${wishes.map((w) => `<button type="button" aria-pressed="${w === wish}" data-w="${esc(w)}">${esc(wishEn(w).name)}</button>`).join('')}</div>
    <button class="btn block lk-btn" id="tie">Tie it ✿</button>`, 'lkpanel');
  $$('.lk-wishes [data-w]').forEach((b) => b.addEventListener('click', () => { wish = b.dataset.w; $$('.lk-wishes [data-w]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); buzz(4); }));
  $('#tie').addEventListener('click', () => shakeOpen(by, wish));
}
function shakeOpen(by, wish) {
  let taps = 0, res = null, err = null;
  // ask the server now, so the reveal is ready by the third shake
  const p = api('POST', 'amulets/exchange', { wish, by }).then((r) => { res = r; }).catch((e) => { err = e; });
  openSheet(`<button class="x" aria-label="Close">×</button><p class="eyebrow">Your ${esc(wishEn(wish).name)} pouch</p><h2 class="h2 lk-h pz-center">Tap to shake it open</h2>
    <div class="pz-stage"><button type="button" class="pz-mys pz-shakeme" id="pzM" aria-label="Shake the pouch"><img src="${MYSTERY}" alt=""><b>?</b></button></div><div class="pz-taps">${'<i></i>'.repeat(3)}</div>`, 'lkpanel pz-panel');
  $('#pzM').addEventListener('click', async () => {
    if (taps >= 3) return;
    taps++; const m = $('#pzM'); m.classList.remove('s1', 's2', 's3'); void m.offsetWidth; m.classList.add(`s${taps}`); buzz(taps * 15);
    $$('.pz-taps i').forEach((x, i) => x.classList.toggle('on', i < taps));
    if (taps < 3) return;
    await new Promise((ok) => setTimeout(ok, reduced() ? 0 : 560)); await p;
    if (err) { closeSheet(); toast(say(err, 'Not quite yet. Keep going and try again.')); return; }
    track('us_luck_pouch', { by, wish: wishEn(wish).name, design: res.amulet.design, rarity: res.amulet.rarity });
    reveal(res, wish); refresh();
  });
}
function reveal(r, wish) {
  const a = r.amulet, k = a.design, t = a.rarity, isNew = r.same === 1, w = wishEn(wish);
  const col = t === 'limited' ? ['#9cc7ec', '#ffffff', '#e05a4f'] : t === 'secret' ? ['#7bc96f', '#f29bd0', '#8ec5ff', '#ffd56b'] : t === 'rare' ? ['#f0b429', '#ffdf7e', '#e0573e'] : ['#e8b23a', '#f7c9a8'];
  const n = t === 'common' ? 14 : 26, burst = Array.from({ length: n }, (_, i) => { const g = (i / n) * 6.283, d = 90 + (i % 3) * 30; return `<i style="--x:${Math.round(Math.cos(g) * d)}px;--y:${Math.round(Math.sin(g) * d)}px;--d:${(i % 4) * 0.05}s;--s:${14 + (i % 3) * 6}px;--c:${col[i % col.length]}">${i % 2 ? '✦' : '✧'}</i>`; }).join('');
  const ray = { common: '#f6e3b4', rare: '#f7d77a', limited: '#cfe3f6', secret: '#bfe6b3' }[t];
  const line = t === 'limited' ? `The ${dname(k)} pouch! It only appears until ${season ? mdShort(lastDay()) : 'the term ends'}.` : t === 'secret' ? 'You found the secret pouch! Only a lucky few ever see it.' : t === 'rare' ? `A rare one! It glows for your ${w.name.toLowerCase()} wish.` : isNew ? 'A new design for your collection.' : `You have this one ×${r.same}. A double wish for ${w.name.toLowerCase()}.`;
  openSheet(`<button class="x" aria-label="Close">×</button><p class="eyebrow">Your ${esc(w.name)} pouch</p>
    <div class="pz-stage" style="--ray:${ray}">${t !== 'common' ? '<span class="pz-rays"></span>' : ''}<span class="pz-burst">${burst}</span><img class="pz-reveal" src="${art(k)}" alt=""></div>
    <p class="pz-name">${esc(dname(k))}${isNew ? '<span class="pz-new">NEW</span>' : ''}</p><span class="pz-tag pz-${t}">${t.toUpperCase()}</span>
    <p class="lk-c">${esc(line)}</p>
    <div class="pz-two"><button class="btn lk-btn" id="pzCarryNow">Carry it today</button><button class="btn ghost lk-btn" id="pzKeep">Keep it</button></div>`, 'lkpanel pz-panel');
  buzz(t === 'common' ? [20, 40, 20] : [30, 60, 30, 60, 60]); sfx('chime');
  $('#pzKeep').addEventListener('click', () => closeSheet());
  $('#pzCarryNow').addEventListener('click', () => carry(a.id, k));
}
