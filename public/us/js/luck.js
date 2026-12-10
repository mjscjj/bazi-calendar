// Luck · Grow your luck: two ways to earn a lucky pouch, side by side.
// Kind acts: note a kind thing you did (up to 3 a day); each one grows a leaf of a four-leaf clover, a full clover makes a pouch.
// Calm energy: Breathe (3, 5 or 10 minutes) or Let it go (about 3 minutes); 20 calm minutes make a pouch.
// A full pouch is a blind box: tie in a wish, shake it open, and see which design you got (everyday, rare or secret).
// Everyday pouches come once a week at most. Special boxes drop on special days, one at a time: a Lucky Day Box on your
// best days of the month, a Turnaround Box after you send bad luck away, a Season Box holding a solar term's limited pouch.
// Carry one to put its wish in focus on Today for a few days. Earned only, never sold. The server decides which box is out.
// The counts come from the server (content/luck.json); the English text lives in content.json → luck.
import { $, $$, esc, S, api, track, toast, buzz, sfx, reduced, localDay, addDays, fmt, openSheet, closeSheet, t, zh, shareLink, store, soundOn, ac } from './core.js';
import { calmSound, BREATH } from './calm.js';
import { needAccount } from './onboard.js';

const CLOVER = 'art/luck/clover-full.webp';
const T = () => S.C.luck;
// what the server says when nobody is signed in yet: nothing saved, nothing earned
const EMPTY = { deeds: { per: 4, dailyMax: 3, maxLen: 60, unused: 0, today: 0, list: [] }, practice: { have: 0, per: 20, releaseMinutes: 3 }, amulets: { count: 0, wishes: [] } };
let L = EMPTY, charms = [], season = null, carried = null, box = null, wait = null, rules = null;
const PZ = () => S.C.pouches;
const art = (k) => `art/luck/pouches/${k}.webp`, MYSTERY = 'art/luck/pouches/plum.webp';
const dname = (k) => PZ().designs[k] || k, term = (cn) => PZ().terms[cn] || cn;
const mdShort = (d) => fmt(d, 'md');
// the term's last day is the day before the next term starts
const lastDay = () => addDays(season.ends, -1);
// the server's messages are Chinese; show our own English line instead
const say = (e, fallback) => (/[㐀-鿿]/.test(e?.message || '') ? fallback : e?.message || fallback);
const wishEn = (cn) => T().wishes[cn] || { name: cn, tint: 'none' };
const howEn = (way) => (way === 'deed' ? t('{n} kind acts', { n: L.deeds.per }) : way === 'energy' ? t('{n} calm minutes', { n: L.practice.per }) : t('a gift'));
// the rarity tag on a pouch
const TAG = (x) => ({ common: t('COMMON'), rare: t('RARE'), secret: t('SECRET'), limited: t('LIMITED') })[x] || x.toUpperCase();

// ---- the progress strip under the tabs (shown on both tabs) ----
export function luckStrip() {
  const el = $('#luckStrip'); if (!el) return;
  const d = L.deeds, p = L.practice, n = L.amulets.count;
  el.innerHTML = `<span><img src="${CLOVER}" alt=""><b>${Math.min(d.unused, d.per)}/${d.per}</b> ${t('kind acts')}</span>
    <span><i class="mini-ring" style="--p:${Math.min(100, (p.have / p.per) * 100)}%"></i><b>${Math.min(p.have, p.per)}/${p.per}</b> ${t('calm min')}</span>
    <span><img src="${art('plum')}" alt=""><b>${n}</b> ${t(n === 1 ? 'pouch' : 'pouches')}</span>`;
}
export async function loadLuck() {
  if (!S.me) { L = EMPTY; charms = []; carried = null; box = null; wait = null; try { season = (await api('GET', 'pouches/season')).season; } catch { season = null; } luckStrip(); drawGrow(); return; }
  try {
    const [l, a] = await Promise.all([api('GET', 'luck'), api('GET', 'amulets')]);
    L = l; charms = a.list || []; season = a.season; carried = a.carried; box = a.box || null; wait = a.everydayNext || null; rules = a.rules || null;
  } catch { L = EMPTY; charms = []; box = null; wait = null; }
  luckStrip(); drawGrow();
}

// ---- Grow your luck ----
export function growHtml() {
  return `<div class="growwrap"><div>
    <div id="pzBox"></div>
    <div class="duo">
      <section class="mood kind"><img class="cupart" src="${CLOVER}" alt=""><span class="tape">${t('Kind acts')}</span><p class="sub" id="kindSub"></p>
        <div class="lk-clover" id="clover"></div><div class="lk-leafdots" id="leafDots"></div><p class="small kindleft" id="kindLeft"></p>
        <div class="kindlist" id="kindList"></div>
        <button class="go" id="logKind">${t('＋ Log a kind act')}</button></section>
      <section class="mood calm"><img class="cupart" src="${S.C.energyCups.half.art}" alt=""><span class="tape">${t('Calm energy')}</span><p class="sub" id="calmSub"></p>
        <div class="lk-ring" id="ring"><div><span>${t('{now}of {per} min', { now: '<b id="minNow">0</b>', per: '<i id="minPer">20</i>' })}</span></div></div>
        <button class="go" id="goBreathe">${t('Breathe')}</button><button class="go" id="goRelease">${t('Let it go · {n} min', { n: 3 })}</button></section>
    </div>
    <div class="ready" id="ready"><span class="pz-mys"><img src="${MYSTERY}" alt=""><b>?</b></span><div><b id="readyTitle">${t('Your lucky pouch is ready')}</b><span id="readySub">${t('Pick a wish to tie into it.')}</span></div><button id="openPouch">${t('Open')}</button></div>
  </div>
  <div class="shelf"><div class="pz-how" id="pzHow"></div>
    <h3>${t('My charms')}</h3><p class="pz-sub" id="pzFound"></p><div class="pz-grid" id="pouches"></div>
    <details class="pz-odds"><summary>${t("What's inside?")}</summary><p id="pzOdds"></p></details>
    <p class="note">${esc(T().note)}</p></div></div>`;
}
export function bindGrow() {
  $('#logKind').addEventListener('click', () => (ready() === 'deed' ? openPouch() : kindSheet()));
  $('#goBreathe').addEventListener('click', breatheSheet);
  $('#goRelease').addEventListener('click', releaseSheet);
  $('#openPouch').addEventListener('click', () => openPouch());
  drawGrow();
}
// an everyday pouch is ready when the clover or the calm minutes are full, and a week has passed since the last one
const fullBy = () => (L.deeds.unused >= L.deeds.per ? 'deed' : L.practice.have >= L.practice.per ? 'energy' : null);
const ready = () => (wait ? null : fullBy());
function drawGrow() {
  if (!$('#clover')) return;
  const d = L.deeds, p = L.practice, full = d.unused >= d.per;
  $('#kindSub').textContent = t('Each kind act grows a leaf. {n} leaves → 1 lucky pouch', { n: d.per });
  $('#calmSub').textContent = t('{n} calm minutes → 1 lucky pouch', { n: p.per });
  // the clover: one leaf slot per kind act needed, turned around the little face; lit leaves are the kind acts you have
  const lit = Math.min(d.unused, d.per), was = drawGrow.lit ?? lit; drawGrow.lit = lit;
  $('#clover').innerHTML = `${Array.from({ length: d.per }, (_, i) => `<i class="lk-leaf${i < lit ? ' on' : ''}${i < lit && i >= was ? ' pop' : ''}" style="--r:${(360 / d.per) * i}deg"></i>`).join('')}<span class="lk-face"></span><span class="lk-spark a">✦</span><span class="lk-spark b">✦</span>`;
  $('#clover').classList.toggle('full', full); $('#clover').setAttribute('role', 'img'); $('#clover').setAttribute('aria-label', t('{lit} of {n} clover leaves', { lit, n: d.per }));
  $('#leafDots').innerHTML = Array.from({ length: d.per }, (_, i) => `<i class="${i < lit ? 'on' : ''}"></i>`).join('');
  const left = d.dailyMax - d.today;
  $('#kindLeft').textContent = full ? t('Clover complete!') : t('{more} more · {left} left today', { more: d.per - d.unused, left: Math.max(0, left) });
  $('#kindList').innerHTML = d.list.length ? d.list.slice(0, 2).map((x) => `<div><img src="${CLOVER}" alt=""><span>${esc(x.text)}</span><span class="small">${x.day === localDay() ? t('today') : fmt(x.day, 'md')}</span></div>`).join('')
    : `<p class="small empty">${t('Nothing yet. Small things count.')}</p>`;
  const deedReady = ready() === 'deed', lb = $('#logKind'); lb.disabled = !deedReady && left <= 0; lb.textContent = deedReady ? t('Open your pouch') : left <= 0 ? t('Come back tomorrow') : t('＋ Log a kind act');
  $('#ring').style.setProperty('--p', `${Math.min(100, (p.have / p.per) * 100)}%`); $('#minNow').textContent = Math.min(p.have, p.per); $('#minPer').textContent = p.per;
  $('#goRelease').textContent = t('Let it go · {n} min', { n: p.releaseMinutes || 3 });
  // full but the week isn't up yet: say when the next everyday pouch opens; what you earned stays saved
  const waiting = !!fullBy() && !!wait;
  $('#ready').classList.toggle('on', !!ready() || waiting); $('#ready').classList.toggle('pz-wait', waiting);
  $('#readyTitle').textContent = waiting ? t('Your next pouch opens {date}', { date: mdShort(wait) }) : ready() === 'deed' ? t('Your four-leaf clover is complete') : t('A mystery pouch is ready');
  $('#readySub').textContent = waiting ? t("Everyday pouches come once a week, so each one counts. What you've grown is saved.") : t('Tie in a wish, then shake it open to see which one you got.');
  drawBox(); drawShelf();
}
async function refresh() { await loadLuck(); }

// ---- the special box: at most one is out at a time; the server says which ----
const BOXES = {
  lucky: { art: 'gold', ray: '#f7d77a' },
  turn: { art: 'clover', ray: '#bfe3a6' },
  season: { art: null, ray: '#cfe3f6' },
};
const boxArt = (b) => art(b.kind === 'season' ? b.design : BOXES[b.kind].art);
const boxName = (b) => (b.kind === 'lucky' ? t('Lucky Day Box') : b.kind === 'turn' ? t('Turnaround Box') : t('{name} Box', { name: dname(b.design) }));
const daysLeft = (d) => Math.max(0, Math.round((Date.parse(d) - Date.parse(localDay())) / 864e5));
function boxText(b) {
  const n = daysLeft(b.until);
  if (b.kind === 'lucky') return { eye: t('Special · today only'), line: t('Today is one of your {n} best days this month. Open it before midnight.', { n: rules?.luckyPerMonth || 2 }), chip: t('RARE POUCHES ×2 MORE LIKELY') };
  if (b.kind === 'turn') return { eye: n ? t(n === 1 ? 'Special · {n} more day' : 'Special · {n} more days', { n }) : t('Special · last day'), line: t("You sent bad luck away. Here's something good to replace it."), chip: t('ALWAYS RARE OR BETTER') };
  return { eye: t('Special · until {date}', { date: mdShort(b.until) }), line: t("A pouch made just for these two weeks. When they're over, it's gone."), chip: t("HOLDS THIS SEASON'S POUCH") };
}
function drawBox() {
  const el = $('#pzBox'); if (!el) return;
  if (!box) { el.innerHTML = ''; return; }
  const x = boxText(box);
  el.innerHTML = `<div class="pz-bx pz-bx-${box.kind}"><span class="pz-mys"><img src="${boxArt(box)}" alt=""><b>?</b></span><div><p class="pz-bx-eye">${esc(x.eye)}</p><h3>${esc(boxName(box))}</h3><p>${esc(x.line)}</p><span class="pz-bx-chip">${esc(x.chip)}</span></div><button type="button" id="openBox">${t('Open the box')}</button></div>`;
  $('#openBox').addEventListener('click', () => openPouch('box'));
}
// ---- your shelf: only the pouches you've opened, with their rarity ----
function drawShelf() {
  if (!$('#pouches')) return;
  const owned = {};
  for (const c of charms) (owned[c.design] ||= []).push(c);
  const order = { secret: 0, limited: 1, rare: 2, common: 3 }, keys = Object.keys(owned).sort((a, b) => order[owned[a][0].rarity] - order[owned[b][0].rarity] || owned[b][0].id - owned[a][0].id);
  $('#pzFound').textContent = charms.length ? t(charms.length === 1 ? '1 pouch opened so far. Tap one to carry it.' : '{n} pouches opened so far. Tap one to carry it.', { n: charms.length }) : t("Pouches you open will live here. They're rare on purpose.");
  $('#pouches').innerHTML = keys.map((k) => { const list = owned[k], tier = list[0].rarity, last = list[0], w = wishEn(last.wish), withYou = carried && list.some((c) => c.id === carried.id);
    return `<button type="button" class="pz-slot pz-${tier}" data-k="${k}">${withYou ? `<span class="pz-with">${t('WITH YOU')}</span>` : ''}${list.length > 1 ? `<span class="pz-x">×${list.length}</span>` : ''}<img src="${art(k)}" alt=""><b>${esc(dname(k))}</b><small>${esc(w.name)}</small><span class="pz-tag pz-${tier}">${TAG(tier)}</span></button>`; }).join('');
  $$('#pouches [data-k]').forEach((b) => b.addEventListener('click', () => pouchSheet(b.dataset.k, owned[b.dataset.k])));
  // how pouches find you: the four ways and how often, so a pouch feels like something
  const R = rules || { luckyPerMonth: 2 };
  $('#pzHow').innerHTML = `<p class="pz-how-h">${t('How pouches find you')}</p><ul>
    <li><b><i style="background:#9b9184"></i>${t('Everyday pouch')}</b><span>${t('{n} kind acts or {m} calm minutes · 1 a week at most', { n: L.deeds.per, m: L.practice.per })}</span></li>
    <li><b><i style="background:#e2b84f"></i>${t('Lucky Day Box')}</b><span>${t('your {n} best days each month', { n: R.luckyPerMonth })}</span></li>
    <li><b><i style="background:#8fbf73"></i>${t('Turnaround Box')}</b><span>${t('after a rough day or a burned lot · 1 a week at most')}</span></li>
    <li><b><i style="background:#8fb0d6"></i>${t('Season Box')}</b><span>${t('during a season with its own pouch')}</span></li></ul>`;
  if (!season) return;
  const o = season.odds;
  $('#pzOdds').textContent = t("Everyday pouch odds: everyday designs {common}% together, rare {rare}%, secret {secret}%. A Lucky Day Box doubles the rare and secret odds, a Turnaround Box is always rare or secret, and a Season Box always holds that season's limited pouch. Pouches are earned, never sold. Carrying one puts its wish in focus on your Today page; it never changes your score. They're keepsakes, not a promise of luck.", { common: o.common, rare: o.rare, secret: o.secret });
}
// tap a pouch you have: see it, and carry it for a few days
function pouchSheet(k, list) {
  const last = list[0], w = wishEn(last.wish), on = carried && list.some((c) => c.id === carried.id);
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${list.length > 1 ? t('You have {n}', { n: list.length }) : t('In your collection')}</p>
    <img class="pz-big" src="${art(k)}" alt=""><p class="pz-name">${esc(dname(k))}</p><p class="lk-c">${t('Your latest is a {wish} wish, from {date}.', { wish: esc(w.name), date: fmt(last.createdAt.slice(0, 10), 'md') })}</p>
    ${on ? `<p class="lk-c"><b>${t('With you today')}</b> · ${t(carried.carryLeft === 1 ? '{n} day left' : '{n} days left', { n: carried.carryLeft })}</p>` : `<button class="btn block lk-btn" id="pzCarry">${t('Carry it today')}</button><p class="small lk-c">${t('It stays with you for 3 days and puts its wish in focus on Today.')}</p>`}`, 'lkpanel');
  $('#pzCarry')?.addEventListener('click', () => carry(last.id, k));
}
async function carry(id, k) {
  try {
    const r = await api('POST', `amulets/${id}/carry`); carried = r.carried; if (S.today?.luck) S.today.luck.carried = r.carried;
    track('us_luck_carry', { design: k }); closeSheet(); toast(t('Carrying your {name} pouch ✦', { name: dname(k) })); drawShelf();
  } catch (e) { toast(say(e, t("Couldn't do that. Try again."))); }
}

// ---- log a kind act ----
function kindSheet() {
  const d = L.deeds;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Kind acts · {have}/{per}', { have: Math.min(d.unused, d.per), per: d.per })}</p>
    <h2 class="h2 lk-h">${t('What kind thing did you do?')}</h2>
    <textarea class="input lk-text" id="kt" maxlength="${d.maxLen}" placeholder="${t('Big or small, it counts')}"></textarea>
    <div class="lk-ideas">${T().kindExamples.map((x) => `<button type="button">${esc(x)}</button>`).join('')}</div>
    <button class="btn block lk-btn" id="kSave">${t('Add it ✿')}</button><p class="small lk-c">${t('Up to {max} a day · {left} left today', { max: d.dailyMax, left: Math.max(0, d.dailyMax - d.today) })}</p>`, 'lkpanel');
  $$('.lk-ideas button').forEach((b) => b.addEventListener('click', () => { $('#kt').value = b.textContent; buzz(4); }));
  $('#kSave').addEventListener('click', async () => {
    const text = $('#kt').value.trim();
    if (text.length < 2) { $('#kt').focus(); return; }
    if (needAccount(t('Create a free account to keep your kind acts and earn a lucky pouch.'))) return;
    $('#kSave').disabled = true;
    try {
      const r = await api('POST', 'deeds', { text });
      L = { ...L, deeds: r.deeds }; track('us_luck_deed');
      closeSheet(); buzz([10, 30, 10]);
      const full = r.deeds.unused >= r.deeds.per;
      toast(full ? t('Four leaves! Your clover is complete ✦') : t('A new leaf ✿ {have}/{per}', { have: Math.min(r.deeds.unused, r.deeds.per), per: r.deeds.per }));
      luckStrip(); drawGrow();
      if (full && !wait) setTimeout(() => openPouch('deed'), 700);
    } catch (e) { $('#kSave') && ($('#kSave').disabled = false); toast(say(e, t("That's {n} for today. Come back tomorrow.", { n: d.dailyMax }))); }
  });
}

// ---- Breathe ----
function breatheSheet() {
  let m = T().breatheMinutes[0], timer = 0, began = 0, sound = null, awake = null;
  const KINDS = [['music', t('Music')], ['ocean', t('Ocean')], ['off', t('No sound')]];
  let kind = store.get('calm') || (soundOn() ? 'music' : 'off');
  // closing the sheet fades the sound quickly; finishing lets it ring out
  const stop = (sec) => { clearInterval(timer); sound?.stop(sec > 0 ? sec : 0.6); sound = null; awake?.then((w) => w.release()).catch(() => {}); awake = null; };
  const play = () => { // a browser without Web Audio just breathes in silence
    if (kind === 'off' || sound) return;
    try { const a = ac(); a.resume().catch(() => {}); const past = (Date.now() - began) / 1000 % (2 * BREATH); sound = calmSound(a, kind, past > 0.5 ? 2 * BREATH - past : 0); } catch {}
  };
  const draw = () => {
    openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Calm energy · Breathe')}</p>
      <div class="lk-mins">${T().breatheMinutes.map((x) => `<button type="button" aria-pressed="${x === m}" data-m="${x}">${t('{n} min', { n: x })}</button>`).join('')}</div>
      <div class="lk-breath" id="bc">${t('Breathe in')}</div><div class="lk-timer" id="bt">${m}:00</div>
      <div class="lk-sound" role="group" aria-label="${t('Sound')}">${KINDS.map(([k, n]) => `<button type="button" aria-pressed="${k === kind}" data-s="${k}">${n}</button>`).join('')}</div>
      <button class="btn block lk-btn" id="bStart">${t('Start')}</button>`, 'lkpanel', stop);
    $$('.lk-mins button').forEach((b) => b.addEventListener('click', () => { m = +b.dataset.m; draw(); }));
    $$('.lk-sound button').forEach((b) => b.addEventListener('click', () => {
      kind = b.dataset.s; store.set('calm', kind); $$('.lk-sound button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); buzz(4);
      if (timer) { if (sound) sound.set(kind); else play(); }
    }));
    $('#bStart').addEventListener('click', start);
  };
  const start = () => {
    began = Date.now(); const end = began + m * 60000; let phase = 0;
    $('#bStart').disabled = true; $('#bStart').textContent = t('Breathing…'); $$('.lk-mins button').forEach((b) => { b.disabled = true; });
    $('#bc').classList.add('on'); buzz(10); play();
    awake = navigator.wakeLock?.request('screen') || null; awake?.catch(() => {}); // the phone must not lock halfway, that would cut the sound
    timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      if (!$('#bt')) { stop(); return; }
      sound?.tick();
      $('#bt').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const ph = Math.floor((m * 60 - s) / BREATH) % 2;
      if (ph !== phase) { phase = ph; $('#bc').textContent = ph ? t('Breathe out') : t('Breathe in'); }
      if (s <= 0) { stop(5); finishBreathe(m); }
    }, 250);
  };
  draw();
}
async function finishBreathe(m) {
  sfx('chime'); buzz([20, 40, 20]);
  if (needAccount(t('Nice, {n} calm minutes. Create a free account to keep them and earn a lucky pouch.', { n: m }))) return;
  try {
    const r = await api('POST', 'practices', { kind: 'meditate', minutes: m });
    L = { ...L, practice: r.practice }; track('us_luck_breathe', { m });
    closeSheet(); toast(t('+{n} calm minutes', { n: m })); luckStrip(); drawGrow();
    if (r.practice.have >= r.practice.per && !wait) setTimeout(() => openPouch('energy'), 700);
  } catch (e) { toast(say(e, t("That's plenty of practice for today. Take a rest."))); }
}

// ---- Let it go ----
function releaseSheet() {
  const R = T().release, min = L.practice.releaseMinutes || 3;
  let before = 6, after = 6, step = 0;
  const head = `<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Calm energy · Let it go')}</p>`;
  const a = () => {
    openSheet(`${head}<h2 class="h2 lk-h">${esc(R.topic.title)}</h2><textarea class="input lk-text" id="rt" maxlength="80" placeholder="${esc(R.topic.placeholder)}"></textarea>
      <p class="small">${esc(R.topic.hint)}</p><button class="btn block lk-btn" id="n1">${t('Next')}</button>`, 'lkpanel');
    $('#n1').addEventListener('click', b);
  };
  const rate = (title, val, cb) => {
    openSheet(`${head}<h2 class="h2 lk-h">${esc(title)}</h2><div class="lk-big" id="rv">${val}</div>
      <input type="range" min="0" max="10" value="${val}" id="rr" aria-label="${t('How strong')}" class="lk-range"><div class="lk-scale"><span>${t('0 · not at all')}</span><span>${t('10 · very strong')}</span></div>
      <button class="btn block lk-btn" id="n2">${t('Next')}</button>`, 'lkpanel');
    $('#rr').addEventListener('input', (e) => { $('#rv').textContent = e.target.value; });
    $('#n2').addEventListener('click', () => cb(+$('#rr').value));
  };
  const b = () => rate(R.before, before, (v) => { before = v; step = 0; c(); });
  const c = () => {
    openSheet(`${head}<p class="orc-step lk-stepn">${t('{i} of {n}', { i: step + 1, n: R.steps.length })}</p><div class="lk-guide">${esc(R.steps[step])}</div>
      <button class="btn block lk-btn" id="n3">${step < R.steps.length - 1 ? t('Next') : t('Done')}</button>`, 'lkpanel');
    $('#n3').addEventListener('click', () => { if (step < R.steps.length - 1) { step++; c(); } else d(); });
  };
  const d = () => rate(R.after, Math.max(0, before - 2), (v) => { after = v; e(); });
  const e = () => {
    openSheet(`${head}<h2 class="h2 lk-h">${t('Nicely done')}</h2><div class="lk-big">${before} → ${after}</div>
      <p class="lk-c">${esc(after < before ? R.lighter : R.same)}${zh ? '' : ' '}${esc(R.done)}</p>
      <button class="btn block lk-btn" id="n4">${t('Add {n} calm minutes', { n: min })}</button><p class="small lk-c">${esc(R.note)}</p>`, 'lkpanel');
    $('#n4').addEventListener('click', async () => {
      if (needAccount(t('Create a free account to keep your {n} calm minutes and earn a lucky pouch.', { n: min }))) return;
      $('#n4').disabled = true;
      try {
        const r = await api('POST', 'practices', { kind: 'release', before, after, rounds: 1 });
        L = { ...L, practice: r.practice }; track('us_luck_release', { drop: before - after });
        closeSheet(); toast(t('+{n} calm minutes', { n: min })); luckStrip(); drawGrow();
        if (r.practice.have >= r.practice.per && !wait) setTimeout(() => openPouch('energy'), 700);
      } catch (err) { $('#n4') && ($('#n4').disabled = false); toast(say(err, t("That's plenty of practice for today. Take a rest."))); }
    });
  };
  a();
}

// ---- the lucky pouch: tie in a wish, shake it open, see which one you got ----
function openPouch(by = ready()) {
  if (!by || (by === 'box' && !box)) return;
  const wishes = Object.keys(T().wishes);
  let wish = wishes[0];
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${by === 'box' ? esc(boxName(box)) : t('Mystery pouch · {how}', { how: howEn(by) })}</p>
    <h2 class="h2 lk-h">${t('First, tie in a wish')}</h2>
    <div class="lk-wishes pz-wishes">${wishes.map((w) => `<button type="button" aria-pressed="${w === wish}" data-w="${esc(w)}">${esc(wishEn(w).name)}</button>`).join('')}</div>
    <button class="btn block lk-btn" id="tie">${t('Tie it ✿')}</button>`, 'lkpanel');
  $$('.lk-wishes [data-w]').forEach((b) => b.addEventListener('click', () => { wish = b.dataset.w; $$('.lk-wishes [data-w]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); buzz(4); }));
  $('#tie').addEventListener('click', () => shakeOpen(by, wish));
}
function shakeOpen(by, wish) {
  let taps = 0, res = null, err = null;
  const b = by === 'box' ? box : null;
  // ask the server now, so the reveal is ready by the third shake
  const p = (b ? api('POST', 'boxes/open', { kind: b.kind, wish }) : api('POST', 'amulets/exchange', { wish, by })).then((r) => { res = r; }).catch((e) => { err = e; });
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Your {wish} pouch', { wish: esc(wishEn(wish).name) })}</p><h2 class="h2 lk-h pz-center">${t('Tap to shake it open')}</h2>
    <div class="pz-stage"><button type="button" class="pz-mys pz-shakeme" id="pzM" aria-label="${t('Shake the pouch')}"><img src="${b ? boxArt(b) : MYSTERY}" alt=""><b>?</b></button></div><div class="pz-taps">${'<i></i>'.repeat(3)}</div>`, 'lkpanel pz-panel');
  $('#pzM').addEventListener('click', async () => {
    if (taps >= 3) return;
    taps++; const m = $('#pzM'); m.classList.remove('s1', 's2', 's3'); void m.offsetWidth; m.classList.add(`s${taps}`); buzz(taps * 15);
    $$('.pz-taps i').forEach((x, i) => x.classList.toggle('on', i < taps));
    if (taps < 3) return;
    await new Promise((ok) => setTimeout(ok, reduced() ? 0 : 560)); await p;
    if (err) { closeSheet(); toast(say(err, b ? t('That box is gone now.') : t('Not quite yet. Keep going and try again.'))); refresh(); return; }
    track('us_luck_pouch', { by: b ? 'box_' + b.kind : by, wish: wishEn(wish).name, design: res.amulet.design, rarity: res.amulet.rarity });
    reveal(res, wish, b); refresh();
  });
}
function reveal(r, wish, b = null, quiet = false) {
  const a = r.amulet, k = a.design, tier = a.rarity, isNew = r.same === 1, w = wishEn(wish);
  const col = tier === 'limited' ? ['#9cc7ec', '#ffffff', '#e05a4f'] : tier === 'secret' ? ['#7bc96f', '#f29bd0', '#8ec5ff', '#ffd56b'] : tier === 'rare' ? ['#f0b429', '#ffdf7e', '#e0573e'] : ['#e8b23a', '#f7c9a8'];
  const n = tier === 'common' ? 14 : 26, burst = Array.from({ length: n }, (_, i) => { const g = (i / n) * 6.283, d = 90 + (i % 3) * 30; return `<i style="--x:${Math.round(Math.cos(g) * d)}px;--y:${Math.round(Math.sin(g) * d)}px;--d:${(i % 4) * 0.05}s;--s:${14 + (i % 3) * 6}px;--c:${col[i % col.length]}">${i % 2 ? '✦' : '✧'}</i>`; }).join('');
  const ray = b ? BOXES[b.kind].ray : { common: '#f6e3b4', rare: '#f7d77a', limited: '#cfe3f6', secret: '#bfe6b3' }[tier];
  const wl = w.name.toLowerCase();
  const boxLine = b?.kind === 'lucky' ? t('Opened on one of your best days.') : b?.kind === 'turn' ? t('Bad luck out, good luck in. Carry it while things turn around.') : '';
  const line = (boxLine ? boxLine + (zh ? '' : ' ') : '') + (tier === 'limited' ? (season ? t('The {name} pouch! It only appears until {date}.', { name: dname(k), date: mdShort(lastDay()) }) : t('The {name} pouch! It only appears until the term ends.', { name: dname(k) }))
    : tier === 'secret' ? t('You found the secret pouch! Only a lucky few ever see it.') : tier === 'rare' ? t('A rare one! It glows for your {wish} wish.', { wish: wl })
    : isNew ? t('A new design for your collection.') : t('You have this one ×{n}. A double wish for {wish}.', { n: r.same, wish: wl }));
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Your {wish} pouch', { wish: esc(w.name) })}</p>
    <div class="pz-stage" style="--ray:${ray}">${tier !== 'common' ? '<span class="pz-rays"></span>' : ''}<span class="pz-burst">${burst}</span><img class="pz-reveal" src="${art(k)}" alt=""></div>
    <p class="pz-name">${esc(dname(k))}${isNew ? `<span class="pz-new">${t('NEW')}</span>` : ''}</p><span class="pz-tag pz-${tier}">${TAG(tier)}</span>
    <p class="lk-c">${esc(line)}</p>
    <div class="pz-two"><button class="btn lk-btn" id="pzCarryNow">${t('Carry it today')}</button><button class="btn ghost lk-btn" id="pzKeep">${t('Keep it')}</button></div>
    <button class="${tier === 'common' ? 'linkbtn pz-share' : 'btn block pz-share hot'}" id="pzShare" type="button">${t('Share')}</button>`, 'lkpanel pz-panel');
  if (!quiet) { buzz(tier === 'common' ? [20, 40, 20] : [30, 60, 30, 60, 60]); sfx('chime'); }
  $('#pzKeep').addEventListener('click', () => closeSheet());
  // a rare, secret or limited pouch is the moment people want to show: the share button is up front then
  $('#pzShare').addEventListener('click', () => import('./share.js').then((m) => m.shareImage(() => m.drawCardPublic({ art: art(k), el: 'Earth', kicker: t('My {wish} pouch', { wish: w.name }), title: dname(k), sub: TAG(tier),
    meta: t('Earned with kind acts and calm minutes on Flow Day'), body: line }), `flowday-pouch-${k}.jpg`, 'pouch',
    { link: shareLink('', 'pouch'), text: tier === 'common' ? t('I opened the {name} pouch on Flow Day.', { name: dname(k) }) : t('I got the {tier} {name} pouch on Flow Day!', { tier: TAG(tier).toLowerCase(), name: dname(k) }),
      onClose: () => reveal(r, wish, b, true) })).catch(() => toast(t('Could not make the image. Please try again.'))));
  $('#pzCarryNow').addEventListener('click', () => carry(a.id, k));
}
