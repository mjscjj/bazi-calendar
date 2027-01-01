// Luck · Grow your luck: two ways to earn a lucky pouch, side by side.
// Kind acts: note a kind thing you did (up to 3 a day); each one grows a leaf of a four-leaf clover, a full clover makes a pouch.
// Calm energy: Breathe (3, 5 or 10 minutes) or Let it go (about 3 minutes); 20 calm minutes make a pouch.
// One mystery pouch a week (Monday to Sunday): a full clover or 20 calm minutes, whichever comes first. A burned Lower lot brings one more, every time.
// Leaves are kept until a clover is full (server/app.js leavesOf); calm minutes start over every Monday.
// After that you can keep logging, it just doesn't bring another one until Monday. Shake it open to see which one it is:
// an everyday color, this solar term's, or very rarely the Lucky Clover. Holiday pouches hang themselves on Today on the day.
// Hang one on Today for 24 hours, once; then it turns grey on the shelf. Earned only, never sold. The server decides everything.
// The counts come from the server (content/luck.json); the English text lives in content.json → luck.
import { $, $$, esc, S, api, track, toast, buzz, sfx, reduced, localDay, fmt, openSheet, closeSheet, helpButton, openHelp, t, zh, LOCALE, shareLink, store, soundOn, ac, MONTHS, plusHidden, unmask } from './core.js';
import { calmSound, BREATH } from './calm.js';
import { needAccount } from './onboard.js';
import { seasonOf as songSeason, poemOf, elColor } from './songname.js';

const CLOVER = 'art/luck/clover-full.webp';
const T = () => S.C.luck;
// what the server says when nobody is signed in yet: nothing saved, nothing earned
const EMPTY = { pouch: { ready: null, earned: false }, deeds: { per: 4, dailyMax: 3, maxLen: 60, unused: 0, today: 0, list: [] }, practice: { have: 0, per: 20, releaseMinutes: 3 }, amulets: { count: 0, wishes: [] } };
let L = EMPTY, charms = [], shelf = null, hanging = null, gifts = null;
const PZ = () => S.C.pouches;
const art = (k) => `art/luck/pouches/${k}.webp`, MYSTERY = 'art/luck/pouches/plum.webp', GIFT = 'art/luck/gift-pouch.webp';
export const pouchName = (k) => t('{name} pouch', { name: PZ().designs[k] || k });
const dname = (k) => PZ().designs[k] || k;
const mdShort = (d) => fmt(d, 'md');
export const timeLeft = (iso) => { const m = Math.max(1, Math.ceil((Date.parse(iso) - Date.now()) / 60000)); return m > 60 ? t('{n}h left', { n: Math.ceil(m / 60) }) : t('{n} min left', { n: m }); };
// the server's messages are Chinese; show our own English line instead
const say = (e, fallback) => (/[㐀-鿿]/.test(e?.message || '') ? fallback : e?.message || fallback);
const howEn = (way) => (way === 'deed' ? t('{n} kind acts', { n: L.deeds.per }) : way === 'energy' ? t('{n} calm minutes', { n: L.practice.per }) : t('a burned lot'));
// one of the 24 micro-seasons (solar terms): what happens outside, and the two weeks it lasts
const seasonOf = (k) => shelf?.season.find((x) => x.key === k);
const span = (x) => t('{from} – {to}', { from: mdShort(x.start), to: mdShort(x.end) });
const seasonLine = (k) => { const x = seasonOf(k); return PZ().seasons[k] + (x?.now ? (zh ? '' : ' ') + t('Only here until {date}.', { date: mdShort(x.end) }) : ''); };
const TAG = (x) => ({ everyday: t('EVERYDAY'), season: t('MICRO-SEASON'), holiday: t('HOLIDAY'), lucky: t('SUPER LUCKY') })[x];

export async function loadLuck() {
  if (!S.me) { L = EMPTY; charms = []; hanging = null; gifts = null; try { shelf = (await api('GET', 'pouches/shelf')).shelf; } catch { shelf = null; } drawGrow(); return; }
  try {
    const [l, a] = await Promise.all([api('GET', 'luck'), api('GET', 'amulets')]);
    L = l; charms = a.list || []; shelf = a.shelf; hanging = a.hanging; gifts = a.gifts || null;
  } catch { L = EMPTY; charms = []; gifts = null; }
  drawGrow();
}
export const pouchReady = () => !!L.pouch.ready;

// ---- Grow your luck ----
export function growHtml() {
  return `<div class="growwrap"><div>
    <div class="pouch-intro"><b>${t('One mystery pouch per week')}</b>${helpButton('pouchHelp', t('How pouches find you'))}</div>
    <div class="duo">
      <section class="mood kind"><img class="cupart" src="${CLOVER}" alt=""><span class="tape">${t('Kind acts')}</span><p class="sub" id="kindSub"></p>
        <div class="lk-clover" id="clover"></div><div class="lk-leafdots" id="leafDots"></div><p class="small kindleft" id="kindLeft"></p>
        <div class="kindlist" id="kindList"></div><button type="button" class="lk-more" id="kindAll" hidden></button>
        <button class="go" id="logKind">${t('＋ Log a kind act')}</button></section>
      <section class="mood calm"><img class="cupart" src="${S.C.energyCups.half.art}" alt=""><span class="tape">${t('Calm energy')}</span><p class="sub" id="calmSub"></p>
        <div class="lk-ring" id="ring"><div id="ringIn"></div></div><button type="button" class="lk-more" id="calmAll" hidden></button>
        <button class="go" id="goBreathe">${t('Breathe')}</button><button class="go" id="goRelease">${t('Let it go · {n} min', { n: 3 })}</button></section>
    </div>
    <div id="giftIn"></div>
    <div class="ready" id="ready"><span class="pz-mys"><img src="${MYSTERY}" alt=""><b>?</b></span><div><b id="readyTitle">${t('Your lucky pouch is ready')}</b><span id="readySub"></span></div><button id="openPouch">${t('Open')}</button></div>
    <div id="giftOut"></div>
  </div>
  <div class="shelf"><div id="pzHow"></div>
    <h3>${t('My pouches')}</h3><p class="pz-sub" id="pzFound"></p><div class="pz-grid" id="pouches"></div>
    <button type="button" class="pz-open" id="openShelf">${t('Open the shelf')} ›</button>
    <details class="pz-odds"><summary>${t("What's inside?")}</summary><p id="pzOdds"></p></details>
    <p class="note">${esc(T().note)}</p></div></div>`;
}
export function bindGrow() {
  $('#logKind').addEventListener('click', kindSheet);
  $('#goBreathe').addEventListener('click', breatheSheet);
  $('#goRelease').addEventListener('click', releaseSheet);
  $('#openPouch').addEventListener('click', openPouch);
  $('#openShelf').addEventListener('click', shelfSheet);
  $('#kindAll').addEventListener('click', kindHistory);
  $('#calmAll').addEventListener('click', calmHistory);
  drawGrow();
}
function drawGrow() {
  if (!$('#clover')) return;
  const d = L.deeds, p = L.practice, z = L.pouch, full = d.unused > 0 && d.unused % d.per === 0;
  $('#kindSub').textContent = t('{n} leaves make a clover', { n: d.per });
  $('#calmSub').textContent = t('This week: {n} calm minutes', { n: p.per });
  // the clover: one leaf slot per kind act needed, turned around the little face; lit leaves are the kind acts you have
  const lit = leaves().on, was = Math.min(drawGrow.lit ?? lit, lit); drawGrow.lit = lit;
  $('#clover').innerHTML = `${Array.from({ length: d.per }, (_, i) => `<i class="lk-leaf${i < lit ? ' on' : ''}${i < lit && i >= was ? ' pop' : ''}" style="--r:${(360 / d.per) * i}deg"></i>`).join('')}<span class="lk-face"></span><span class="lk-spark a">✦</span><span class="lk-spark b">✦</span>`;
  $('#clover').classList.toggle('full', full); $('#clover').setAttribute('role', 'img'); $('#clover').setAttribute('aria-label', t('{lit} of {n} clover leaves', { lit, n: d.per }));
  $('#leafDots').innerHTML = Array.from({ length: d.per }, (_, i) => `<i class="${i < lit ? 'on' : ''}"></i>`).join('');
  $('#kindLeft').textContent = full ? t('Clover complete!') : t('{more} more to go', { more: d.per - lit });
  $('#kindList').innerHTML = d.list.length ? d.list.slice(0, 2).map((x) => `<div><img src="${CLOVER}" alt=""><span>${esc(x.text)}</span><span class="small">${x.day === localDay() ? t('today') : fmt(x.day, 'md')}</span></div>`).join('')
    : `<p class="small empty">${t('Nothing yet. Small things count.')}</p>`;
  // the cards show the latest; everything before is tucked into History (kind acts stay editable there)
  const ka = $('#kindAll'); ka.hidden = !d.total; ka.textContent = t('History ›');
  const ca = $('#calmAll'), times = (p.total?.meditate || 0) + (p.total?.release || 0); ca.hidden = !times; ca.textContent = t('History ›');
  const lb = $('#logKind'); lb.textContent = t('＋ Log a kind act');
  $('#ring').style.setProperty('--p', `${Math.min(100, (p.have / p.per) * 100)}%`); 
  // after this week's pouch, practice still counts: the ring shows every minute you keep adding
  $('#ringIn').innerHTML = `<span>${z.earned ? t('{now}calm min', { now: `<b>${p.have}</b>` }) : t('{now}of {per} min', { now: `<b>${Math.min(p.have, p.per)}</b>`, per: `<i>${p.per}</i>` })}</span>`;
  $('#goRelease').textContent = t('Let it go · {n} min', { n: p.releaseMinutes || 3 });
  // a pouch waiting to be opened; once this week's is yours, the "How pouches find you" card says so, and when the next one starts
  $('#ready').classList.toggle('on', !!z.ready);
  $('#readyTitle').textContent = z.ready === 'deed' ? t('Your four-leaf clover is complete') : t('A mystery pouch is ready');
  $('#readySub').textContent = t('Shake it open to see which one you got.');
  drawShelf(); drawGifts();
}
async function refresh() { await loadLuck(); }

// ---- lucky pouches from friends, and (members) the one a week you can only give ----
function drawGifts() {
  const box = $('#giftIn'), out = $('#giftOut'); if (!box || !out) return;
  const w = gifts?.waiting || [];
  box.innerHTML = w.length ? `<div class="ready on gift-in"><img src="${GIFT}" alt=""><div><b>${t('{name} sent you a lucky pouch', { name: esc(w[0].from || t('A friend')) })}</b><span>${w[0].note ? `“${esc(w[0].note)}”` : t('Open it and let the luck in.')}</span></div><button type="button" id="openGift">${t('Open')}</button></div>` : '';
  $('#openGift')?.addEventListener('click', () => openGift(w[0]));
  const m = gifts?.mine;
  if (!m || plusHidden()) { out.innerHTML = ''; return; }
  const next = fmt(gifts.next, 'md');
  const left = Math.max(0, Math.round((Date.parse(gifts.last) - Date.parse(localDay())) / 864e5));
  const line = !m.sent ? `${t('Members get one extra pouch a week, just for giving. Send a friend some luck.')}<em class="gift-due">${left === 0 ? t('Send it today. It doesn’t carry over to next week.') : t('Send it by Sunday, {date}. It doesn’t carry over to next week.', { date: fmt(gifts.last, 'md') })}</em>`
    : m.opened ? `${giftOpened({ to: m.to, design: m.design })} ${t('A new one comes Monday, {date}.', { date: next })}`
    : m.to ? t('{name} has it, and hasn’t opened it yet.', { name: esc(m.to) })
      : m.claimed ? t('Your friend took it ✦ A new one comes Monday, {date}.', { date: next }) : t('Your link is ready. The first friend to open it gets the pouch.');
  out.innerHTML = `<div class="gift-out${m.sent ? ' sent' : ''}"><span class="gift-pic"><img src="${GIFT}" alt="">${m.sent ? '<i>✓</i>' : ''}</span><div><small>✦ ${t('Signature · only for giving')}</small><b>${m.opened ? t('This week’s luck has landed') : m.sent ? t('This week’s luck is on its way') : t('A pouch to give away')}</b><span>${line}</span></div>
    ${!m.sent ? `<button type="button" class="gift-go" id="giftSend">${t('Send luck')}</button>` : m.opened ? '' : `<span class="gift-acts">${m.token ? `<button type="button" class="gift-go" id="giftLink">${t('Share link')}</button>` : ''}<button type="button" class="gift-go ghost" id="giftEdit">${m.note ? t('Edit note') : t('Write a note')}</button></span>`}</div>`;
  $('#giftEdit')?.addEventListener('click', editGift);
  $('#giftSend')?.addEventListener('click', sendGift);
  $('#giftLink')?.addEventListener('click', () => shareGift(m.token, m.from));
}
const giftUrl = (token) => shareLink(`s/gift-${encodeURIComponent(token)}`, 'gift');
async function shareGift(token, from) {
  const url = giftUrl(token), text = t('{name} sent you a lucky pouch on Flow Day. Open it for a little luck ✦', { name: from || t('A friend') });
  track('us_gift_link');
  // the link alone: text beside it goes out as a second message, and the link's preview already says who it's from
  try { if (navigator.share) { await navigator.share({ url }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast(t('Link copied. Send it to your friend.')); } catch { prompt(t('Copy this link'), url); }
}
// from the members' card: open the giving sheet if this week's pouch is still here, else just show the card
export function giftSendSheet() { if (gifts?.mine && !gifts.mine.sent) sendGift(); else $('#giftOut')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
function sendGift() {
  const m = gifts.mine, fr = gifts.friends || [];
  let to = fr.length ? fr[0].id : null;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">✦ ${t('Signature · only for giving')}</p><h2 class="h2 lk-h pz-center">${t('Send a little luck')}</h2>
    <div class="gift-stage"><img src="${GIFT}" alt=""></div>
    <p class="lk-c small">${t('Your friend shakes it open and gets a mystery pouch, with your name on it.')}</p>
    <label class="gift-f"><span>${t('To')}</span><div class="gift-to">${fr.map((f, i) => `<button type="button" data-to="${f.id}" class="${i === 0 ? 'on' : ''}">${esc(unmask(f.name))}</button>`).join('')}<button type="button" data-to="" class="${fr.length ? '' : 'on'}">${t('Anyone, by link')}</button></div></label>
    <label class="gift-f"><span>${t('From')}</span><input id="giftFrom" maxlength="24" value="${esc(m.from || '')}" placeholder="${t('Your name')}"></label>
    <label class="gift-f"><span>${t('A note (optional)')}</span><input id="giftNote" maxlength="80" placeholder="${t('Good luck tomorrow ✦')}"></label>
    <button class="btn block lk-btn" id="giftGo">${t('Send luck')}</button>`, 'lkpanel pz-panel gift-panel');
  $$('.gift-to [data-to]').forEach((b) => b.addEventListener('click', () => { $$('.gift-to [data-to]').forEach((x) => x.classList.toggle('on', x === b)); to = b.dataset.to ? Number(b.dataset.to) : null; }));
  $('#giftGo').addEventListener('click', async () => {
    const from = $('#giftFrom').value.trim(); if (!from) { $('#giftFrom').focus(); toast(t('Add your name so they know who it’s from.')); return; }
    const btn = $('#giftGo'); btn.disabled = true;
    try {
      gifts = await api('POST', 'gifts/send', { to, from, note: $('#giftNote').value.trim() });
      track('us_gift_send', { link: to == null }); drawGifts(); store.set('giftCard', { key: String(S.me.user.id), unsent: false, last: gifts.last });
      if (to == null && gifts.mine?.token) { closeSheet(); shareGift(gifts.mine.token, from); }
      else { closeSheet(); toast(t('Sent to {name} ✦', { name: gifts.mine?.to || '' })); }
    } catch (x) { btn.disabled = false; toast(say(x, t("Couldn't do that. Try again."))); }
  });
}
// after it's sent: the name and the note can change until the friend opens the pouch
function editGift() {
  const m = gifts.mine;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">✦ ${t('Signature · only for giving')}</p><h2 class="h2 lk-h pz-center">${m.note ? t('Change your note') : t('Write a note')}</h2>
    <div class="gift-stage"><img src="${GIFT}" alt=""></div>
    <p class="lk-c small">${m.token ? t('The link stays the same. You can change this until your friend opens the pouch.') : t('You can change this until your friend opens the pouch.')}</p>
    <label class="gift-f"><span>${t('From')}</span><input id="giftFrom" maxlength="24" value="${esc(m.from || '')}" placeholder="${t('Your name')}"></label>
    <label class="gift-f"><span>${t('A note (optional)')}</span><input id="giftNote" maxlength="80" value="${esc(m.note || '')}" placeholder="${t('Good luck tomorrow ✦')}"></label>
    <button class="btn block lk-btn" id="giftSave">${t('Save')}</button>`, 'lkpanel pz-panel gift-panel');
  $('#giftSave').addEventListener('click', async () => {
    const from = $('#giftFrom').value.trim(), btn = $('#giftSave'); if (!from) { $('#giftFrom').focus(); toast(t('Add your name so they know who it’s from.')); return; }
    btn.disabled = true;
    try { gifts = await api('POST', 'gifts/edit', { from, note: $('#giftNote').value }); track('us_gift_edit'); closeSheet(); drawGifts(); toast(t('Your note is updated ✦')); }
    catch (x) {
      if (x?.data?.error !== 'opened') { btn.disabled = false; toast(t("Couldn't do that. Try again.")); return; }
      gifts = x.data.gifts || gifts; closeSheet(); drawGifts(); toast(t('Your friend already opened it, so the note can’t change.'));
    }
  });
}
// open a friend's pouch: their note first, then shake it open like your own
function openGift(w) {
  let taps = 0, res = null, err = null, p = null;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('A gift from {name}', { name: esc(w.from || t('A friend')) })}</p><h2 class="h2 lk-h pz-center">${t('Luck is coming your way')}</h2>
    ${w.note ? `<p class="gift-note">“${esc(w.note)}”<small>— ${esc(w.from || t('A friend'))}</small></p>` : ''}
    <div class="pz-stage"><button type="button" class="pz-shakeme gift-shake" id="pzM" aria-label="${t('Shake the pouch')}"><img src="${GIFT}" alt=""></button></div><div class="pz-taps">${'<i></i>'.repeat(3)}</div><p class="lk-c small">${t('Tap to shake it open')}</p>`, 'lkpanel pz-panel',
  () => { if (p && taps < 3) p.then(() => refresh()); });
  $('#pzM').addEventListener('click', async () => {
    if (taps >= 3) return;
    p ||= api('POST', `gifts/${w.id}/open`).then((r) => { res = r; new Image().src = art(r.amulet.design); }).catch((e) => { err = e; });
    taps++; const m = $('#pzM'); m.classList.remove('s1', 's2', 's3'); void m.offsetWidth; m.classList.add(`s${taps}`); buzz(taps * 15);
    $$('.pz-taps i').forEach((x, i) => x.classList.toggle('on', i < taps));
    if (taps < 3) return;
    m.parentElement.insertAdjacentHTML('beforeend', '<span class="gl-flash"></span>');
    await new Promise((ok) => setTimeout(ok, reduced() ? 0 : 620)); await p;
    if (err) { closeSheet(); toast(say(err, t("Couldn't do that. Try again."))); refresh(); return; }
    track('us_gift_open', { design: res.amulet.design }); gifts = res.gifts;
    reveal(res); refresh();
  });
}
// a link to a friend's pouch (?gift=…): keep it until someone is signed in, then take it and go open it
export async function giftLanding() {
  const sp = new URLSearchParams(location.search), q = sp.get('gift');
  if (q) { store.set('giftToken', q); sp.delete('gift'); const rest = sp.toString(); try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch {} }
  const token = store.get('giftToken'); if (!token) return;
  let g; try { g = await api('GET', `gifts/link/${encodeURIComponent(token)}`); } catch (e) { if (e.status === 404) { store.del('giftToken'); toast(t('That lucky pouch is no longer there.')); } return; } // no connection: it is asked for again next time
  if (S.me) {
    try { await api('POST', `gifts/link/${encodeURIComponent(token)}/claim`); store.del('giftToken'); track('us_gift_claim'); location.hash = '#/luck?tab=grow'; }
    catch (e) {
      if (e.code !== 'own' && e.code !== 'taken') { toast(t("Couldn't do that. Try again.")); return; }
      store.del('giftToken'); toast(e.code === 'own' ? t('This is the pouch you sent.') : t('Someone else already opened this pouch.'));
    }
    return;
  }
  if (g.taken) { store.del('giftToken'); toast(t('Someone else already opened this pouch.')); return; }
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('A gift from {name}', { name: esc(g.from || t('A friend')) })}</p><h2 class="h2 lk-h pz-center">${t('{name} sent you a lucky pouch', { name: esc(g.from || t('A friend')) })}</h2>
    <div class="gift-stage"><img src="${GIFT}" alt=""></div>${g.note ? `<p class="gift-note">“${esc(g.note)}”<small>— ${esc(g.from || t('A friend'))}</small></p>` : ''}
    <p class="lk-c small">${t('Make a free Flow Day account to open it. Inside is a mystery pouch that brings luck to your day.')}</p><button class="btn block lk-btn" id="giftTake">${t('Open my gift')}</button>`, 'lkpanel pz-panel gift-panel');
  $('#giftTake').addEventListener('click', () => { closeSheet(); needAccount(t('Create a free account to open your lucky pouch.'), 'luck'); });
}

// ---- My pouches: the ones you can hang, newest first; the whole collection is on the shelf ----
const byDesign = () => { const o = {}; for (const c of charms) (o[c.design] ||= []).push(c); return o; };
const slot = (k, list) => { const on = list.find((c) => c.status === 'on'), n = list.filter((c) => c.status === 'ready').length;
  return { on, n, used: list.length - n - (on ? 1 : 0), note: on ? [t('hanging'), timeLeft(on.expiresAt)] : null }; };
function drawShelf() {
  if (!$('#pouches')) return;
  const owned = byDesign(), count = (s) => charms.filter((c) => c.status === s).length, live = Object.keys(owned).filter((k) => owned[k].some((c) => c.status !== 'used'));
  $('#pzFound').textContent = charms.length ? [t('{n} ready to hang', { n: count('ready') }), t('{n} used', { n: count('used') })].join(' · ') : t('Pouches you open will live here.');
  $('#pouches').innerHTML = live.slice(0, 8).map((k) => { const s = slot(k, owned[k]);
    return `<button type="button" class="pz-slot pz-${owned[k][0].kind}" data-k="${k}">${s.n > 1 ? `<span class="pz-x">×${s.n}</span>` : ''}<img src="${art(k)}" alt=""><b>${esc(dname(k))}</b><small>${s.on ? s.note.join('<br>') : t('ready')}</small></button>`; }).join('');
  $$('#pouches [data-k]').forEach((b) => b.addEventListener('click', () => pouchSheet(b.dataset.k)));
  const z = L.pouch, way = (w, c, name, how) => `<li class="${z.way === w ? 'got' : ''}"><b><i style="background:${c}"></i>${name}</b><span>${z.way === w ? t('✓ got this week’s') : how}</span></li>`;
  $('#pzHow').innerHTML = `${z.ready && z.earned ? `<p class="pz-how-n">${t('Open it above. The next one starts Monday, {date}.', { date: fmt(z.next, 'md') })}</p>` : z.earned ? `<div class="pz-how-done">${z.design ? `<img src="${art(z.design)}" alt="">` : '<b class="pz-tick">✓</b>'}<div><b>${t("You got this week's pouch ✦")}</b><span>${t('The next one starts Monday, {date}. Kind acts and calm minutes still count; they just won’t bring another pouch this week.', { date: fmt(z.next, 'md') })}</span></div></div>` : ''}`;
  $('#pouchHelp').onclick = () => openHelp(t('How pouches find you'), `<div class="lk-grow"><div class="pz-how">
    <p class="pz-how-n pz-how-lead">${t('One mystery pouch a week. Do any one of these, whichever comes first:')}</p><ul>
    ${way('deed', '#8fbf73', t('Kind acts'), t('{n} clover leaves', { n: L.deeds.per }))}${way('energy', '#a892d6', t('Calm energy'), t('{n} calm minutes', { n: L.practice.per }))}</ul>
    <p class="pz-how-n">${t('Draw a Lower lot and burn it, and an extra pouch comes with it, on top of the weekly one.')}</p>
    <p class="pz-how-n">${t('Leaves are never lost: spare ones count toward your next pouch. A clover also takes your companion on a trip. Calm minutes start over every Monday.')}</p>
    <p class="pz-how-n">${t('Holiday pouches hang themselves on Today, on the day.')}</p>
    <p class="pz-how-n pz-bonus">${t('Hang a pouch and that day’s score goes up: +2 for everyday and holiday pouches, +3 for season pouches, +5 for special ones.')}</p></div></div>`);
  if (!shelf) return;
  const o = shelf.odds;
  $('#pzOdds').textContent = `${t("Odds: an everyday color {everyday}%, this micro-season's pouch {season}%, the Lucky Clover {lucky}%.", o)}${zh ? '' : ' '}${t("Hang one on Today and it stays for 24 hours, once. Pouches are earned, never sold. They're keepsakes, not a promise of luck.")}`;
}
// ---- the shelf: every design there is, how many you have, and which are used ----
function shelfSheet() {
  if (!shelf) return;
  const owned = byDesign(), count = (s) => charms.filter((c) => c.status === s).length;
  const cell = (k, when) => { const list = owned[k];
    if (!list) return [`<div class="no"><img src="${art(k)}" alt="" loading="lazy"></div>`, `<div class="no">${esc(dname(k))}<small>${when}</small></div>`];
    const s = slot(k, list), n = list.length, last = list.find((c) => c.status === 'used');
    const note = s.on ? s.note.join('<br>') : s.n ? t('{n} ready', { n: s.n }) + (s.used ? ` · ${t('{n} used', { n: s.used })}` : '') : n === 1 ? t('used {date}', { date: mdShort(last.hungDay) }) : t('{n} used', { n });
    return [`<button type="button" data-k="${k}" class="${s.on || s.n ? '' : 'used'}" aria-label="${esc(pouchName(k))}">${n > 1 ? `<span class="pz-x">×${n}</span>` : ''}<img src="${art(k)}" alt="" loading="lazy"></button>`, `<div>${esc(dname(k))}<small>${note}</small></div>`]; };
  const group = (title, sub, items, intro = '') => { const a = [...items.filter((x) => owned[x[0]]), ...items.filter((x) => !owned[x[0]])].map((x) => cell(...x)), rows = [];
    for (let i = 0; i < a.length; i += 4) rows.push(`<div class="rk">${a.slice(i, i + 4).map((x) => x[0]).join('')}</div><div class="rl">${a.slice(i, i + 4).map((x) => x[1]).join('')}</div>`);
    return `<div class="rh"><b>${title}</b><span>${sub}</span></div>${intro}${rows.join('')}`; };
  const found = (a) => t('{n} of {m} found', { n: a.filter((k) => owned[k]).length, m: a.length }), when = (x) => (x.now ? t('out now') : x.start ? t('from {date}', { date: mdShort(x.start) }) : '');
  const cur = shelf.season[0], left = Math.max(1, Math.round((Date.parse(cur.end) - Date.parse(localDay())) / 864e5) + 1);
  const nowHtml = `<p class="rn">${t('The traditional Chinese calendar splits the year into 24 micro-seasons, about two weeks each, named after what happens in nature. Each one has its own pouch.')}</p>
    <div class="rnow"><img class="${owned[cur.key] ? '' : 'no'}" src="${art(cur.key)}" alt=""><div><small>${t('Now · {i} of 24', { i: cur.no })}</small><b>${esc(dname(cur.key))}</b><p>${esc(PZ().seasons[cur.key])}</p><small>${span(cur)} · ${t(left === 1 ? '{n} day left' : '{n} days left', { n: left })}</small></div></div>`;
  const known = new Set([...shelf.everyday, ...shelf.season.map((x) => x.key), ...shelf.holiday.map((x) => x.key), ...shelf.lucky]), old = Object.keys(owned).filter((k) => !known.has(k));
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h2 lk-h">${t('My shelf')}</h2>
    <div class="pz-sum"><div><b>${charms.length}</b><small>${t('in all')}</small></div><div><b>${count('ready')}</b><small>${t('ready')}</small></div><div><b>${count('on')}</b><small>${t('hanging')}</small></div><div><b>${count('used')}</b><small>${t('used')}</small></div></div>
    ${charms.some((c) => c.way === 'gift') ? fromFriends() : ''}${toFriends()}
    ${group(t('Everyday'), found(shelf.everyday), [...shelf.everyday, ...old].map((k) => [k, t('not found yet')]))}
    ${group(t('Micro-seasons'), found(shelf.season.map((x) => x.key)), shelf.season.map((x) => [x.key, x.now || zh ? when(x) : span(x)]), nowHtml)}
    ${group(t('Holidays'), found(shelf.holiday.map((x) => x.key)), shelf.holiday.map((x) => [x.key, x.now ? t('today') : x.date ? mdShort(x.date) : '']), `<p class="rn">${t('Open Flow Day on the day and it hangs itself on Today.')}</p>`)}
    ${group(t('Super lucky'), t('very rare'), shelf.lucky.map((k) => [k, t('not found yet')]))}`, 'lkpanel pz-shelf');
  $$('.pz-shelf [data-k]').forEach((b) => b.addEventListener('click', () => pouchSheet(b.dataset.k, true)));
}
// pouches friends sent you: each one with who it's from (and their note), newest first
function fromFriends() {
  const g = charms.filter((c) => c.way === 'gift'), rows = [];
  const cells = g.map((c) => [`<button type="button" data-gid="${c.id}" data-k="${c.design}" class="${c.status === 'used' ? 'used' : ''}" aria-label="${esc(pouchName(c.design))}"><img src="${art(c.design)}" alt="" loading="lazy"><span class="gift-bow">✦</span></button>`,
    `<div>${esc(dname(c.design))}<small>${t('from {name}', { name: esc(c.from || t('a friend')) })}</small></div>`]);
  for (let i = 0; i < cells.length; i += 4) rows.push(`<div class="rk">${cells.slice(i, i + 4).map((x) => x[0]).join('')}</div><div class="rl">${cells.slice(i, i + 4).map((x) => x[1]).join('')}</div>`);
  return `<div class="rh"><b>${t('From friends')}</b><span>${g.length ? t('{n} received', { n: g.length }) : ''}</span></div>${g.length ? rows.join('') : `<p class="rn">${t('When a friend sends you a lucky pouch, it shows up here with their name.')}</p>`}`;
}
const giftOpened = (g) => (g.design ? t('{name} opened it and got a {pouch} ✦', { name: esc(unmask(g.to) || t('A friend')), pouch: esc(pouchName(g.design)) }) : t('{name} opened it ✦', { name: esc(unmask(g.to) || t('A friend')) }));
// pouches you gave away: who has each one, and which one they shook out
function toFriends() {
  const g = gifts?.given || [], rows = []; if (!g.length) return '';
  const cells = g.map((c) => [`<div class="given${c.opened ? '' : ' wait'}"><img src="${c.design ? art(c.design) : GIFT}" alt="" loading="lazy"></div>`,
    `<div>${c.to ? esc(c.to) : t('By link')}<small>${c.opened ? (c.design ? t('got {pouch}', { pouch: esc(dname(c.design)) }) : t('opened')) : c.to ? t('not opened yet') : t('not taken yet')}</small></div>`]);
  for (let i = 0; i < cells.length; i += 4) rows.push(`<div class="rk">${cells.slice(i, i + 4).map((x) => x[0]).join('')}</div><div class="rl">${cells.slice(i, i + 4).map((x) => x[1]).join('')}</div>`);
  return `<div class="rh"><b>${t('Given to friends')}</b><span>${t('{n} sent', { n: g.length })}</span></div>${rows.join('')}`;
}
// tap a pouch you have: see it, and hang it on Today
function pouchSheet(k, back = false) {
  const list = byDesign()[k], s = slot(k, list), next = list.filter((c) => c.status === 'ready').pop(), last = list.find((c) => c.status === 'used');
  openSheet(`${back ? `<button class="pz-back" id="pzBack">‹ ${t('My shelf')}</button>` : ''}<button class="x" aria-label="${t('Close')}">×</button>
    <img class="pz-big${s.on || s.n ? '' : ' used'}" src="${art(k)}" alt=""><p class="pz-name">${esc(pouchName(k))}</p><p class="lk-c"><span class="pz-tag pz-${list[0].kind}">${TAG(list[0].kind)}</span></p>${seasonOf(k) ? `<p class="lk-c">${esc(PZ().seasons[k])}<br><small>${span(seasonOf(k))}</small></p>` : ''}
    <p class="lk-c">${[s.n ? t('{n} ready', { n: s.n }) : '', s.on ? s.note.join(' · ') : '', s.used ? (s.used === 1 ? t('used {date}', { date: mdShort(last.hungDay) }) : t('{n} used', { n: s.used })) : ''].filter(Boolean).join(' · ')}</p>
    ${list.filter((c) => c.words).slice(0, 3).map((c) => `<p class="gift-note">“${esc(c.words)}”<small>${t('You wrote this')}${c.hungDay ? ` · ${mdShort(c.hungDay)}` : ''}</small></p>`).join('')}
    ${next ? (hanging && hanging.kind !== 'holiday' ? `<p class="small lk-c">${t('One pouch hangs at a time. This one waits until the {name} comes down.', { name: esc(pouchName(hanging.design)) })}</p>` : `<button class="btn block lk-btn" id="pzHang">${t('Hang it on Today · +{n}', { n: next.bonus || 2 })}</button><p class="small lk-c">${next.kind === 'holiday' ? t('It stays until midnight, then goes back to the shelf.') : t('It stays for 24 hours, then goes back to the shelf.') + (zh ? '' : ' ') + t('Changed your mind? Take it down within 5 minutes.')}</p>`) : ''}`, 'lkpanel pz-panel');
  $('#pzHang')?.addEventListener('click', () => hang(next));
  $('#pzBack')?.addEventListener('click', shelfSheet);
}
async function hang(a) {
  try {
    hanging = (await api('POST', `amulets/${a.id}/hang`)).hanging; if (S.today?.luck) S.today.luck.hanging = hanging;
    track('us_luck_hang', { design: a.design }); closeSheet(); toast(a.kind === 'holiday' ? t('Your {name} is back up ✦', { name: pouchName(a.design) }) : t('Your {name} is up for 24 hours ✦', { name: pouchName(a.design) })); location.hash = '#/today';
  } catch (e) { toast(say(e, t("Couldn't do that. Try again."))); refresh(); }
}

// did this one bring the week's pouch? (asked before the new state is kept)
const took = (r) => r.pouch.earned && !L.pouch.earned;
// ---- log a kind act ----
// also opened from the companion's card on Today: `done` then hears about the new leaf instead of this page
export const leaves = (d = L.deeds) => ({ per: d.per, on: d.unused ? ((d.unused - 1) % d.per) + 1 : 0, clovers: Math.floor(d.unused / d.per) });
export function kindSheet(ev, done) {
  const d = L.deeds;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Kind acts · {have}/{per}', { have: leaves().on % d.per, per: d.per })}</p>
    <h2 class="h2 lk-h">${t('What kind thing did you do?')}</h2>
    <textarea class="input lk-text" id="kt" maxlength="${d.maxLen}" placeholder="${t('Big or small, it counts')}"></textarea>
    <div class="lk-ideas">${T().kindExamples.map((x) => `<button type="button">${esc(x)}</button>`).join('')}</div>
    <button class="btn block lk-btn" id="kSave">${t('Add it ✿')}</button>`, 'lkpanel');
  $$('.lk-ideas button').forEach((b) => b.addEventListener('click', () => { $('#kt').value = b.textContent; buzz(4); }));
  $('#kSave').addEventListener('click', async () => {
    const text = $('#kt').value.trim();
    if (text.length < 2) { $('#kt').focus(); return; }
    if (needAccount(t('Create a free account to keep your kind acts and earn a lucky pouch.'))) return;
    $('#kSave').disabled = true;
    try {
      const r = await api('POST', 'deeds', { text }), got = took(r);
      L = { ...L, deeds: r.deeds, pouch: r.pouch }; track('us_luck_deed');
      closeSheet(); buzz([10, 30, 10]);
      const full = r.deeds.unused % r.deeds.per === 0;
      toast(full && got && done ? t('Four leaves! A lucky pouch is waiting on the Luck page, too ✦') : full ? t('Four leaves! Your clover is complete ✦') : t('A new leaf ✿ {have}/{per}', { have: leaves().on, per: r.deeds.per }));
      if (done) { done(r); return; }
      drawGrow();
      if (got) setTimeout(openPouch, 700);
    } catch (e) { $('#kSave') && ($('#kSave').disabled = false); toast(say(e, t("That's {n} for today. Come back tomorrow.", { n: d.dailyMax }))); }
  });
}

// ---- history: every kind act (tap one to change or delete it) and every calm practice ----
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const clockOf = (iso) => new Date(iso).toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit', hour12: !zh });
// every row says which day (a little calendar leaf), what it was, and the time stamp with the weekday
const loc = () => LOCALE;
// the date leaf shows once per day; more records on the same day line up under it
const dateLeaf = (iso, first = true) => { if (!first) return '<span class="lk-hdate none"></span>'; const d = new Date(iso); return `<span class="lk-hdate"><small>${d.toLocaleDateString(loc(), { month: 'short' })}</small><b>${d.getDate()}</b></span>`; };
const stamp = (iso) => `${dayOf(iso) === localDay() ? t('Today') : dayOf(iso) === localDay(-1) ? t('Yesterday') : new Date(iso).toLocaleDateString(loc(), { weekday: 'short' })} ${clockOf(iso)}`;
// grouped by week (Monday to Sunday, the same weeks pouches go by), newest first, each day's records under one date leaf
const mondayOf = (day) => { const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return dayOf(d); };
const weekHead = (m) => { const now = mondayOf(localDay()), last = mondayOf(localDay(-7)), end = new Date(m + 'T12:00:00'); end.setDate(end.getDate() + 6);
  return m === now ? t('This week') : m === last ? t('Last week') : `${fmt(m, 'md')} – ${fmt(dayOf(end), 'md')}`; };
const byDay = (list, dayKey, row) => list.map((x, i) => { const w = mondayOf(dayKey(x)), nw = !i || mondayOf(dayKey(list[i - 1])) !== w;
  return (nw ? `<p class="lk-hday">${weekHead(w)}</p>` : '') + row(x, nw || dayKey(list[i - 1]) !== dayKey(x)); }).join('');
async function kindHistory() {
  let list = [], more = false, total = 0, open = null;
  const draw = () => {
    const row = (x, first) => x.id === open
      ? `<div class="lk-hrow edit" data-id="${x.id}"><p class="small lk-hwhen">${t('Logged {date} at {time}', { date: fmt(dayOf(x.createdAt), 'md'), time: clockOf(x.createdAt) })}</p><textarea class="input lk-text" id="ke" maxlength="${L.deeds.maxLen}">${esc(x.text)}</textarea>
        <div class="lk-hact"><button type="button" class="btn ghost" id="kDel">${t('Delete')}</button><button type="button" class="btn" id="kOk">${t('Save')}</button></div><p class="err" id="kErr"></p></div>`
      : `<button type="button" class="lk-hrow${first ? '' : ' same'}" data-id="${x.id}">${dateLeaf(x.createdAt, first)}<span>${esc(x.text)}<small class="lk-htime">${stamp(x.createdAt)}</small></span><i>✎</i></button>`;
    $('#khList').innerHTML = list.length ? byDay(list, (x) => x.day, row) + (more ? `<button type="button" class="pz-open" id="khMore">${t('Show more')}</button>` : '') : `<p class="small lk-c">${t('Nothing yet. Small things count.')}</p>`;
    $('#khSub').textContent = t('{n} kind acts in all. Tap one to change or delete it.', { n: total });
    $$('#khList button.lk-hrow').forEach((b) => b.addEventListener('click', () => { open = +b.dataset.id; draw(); $('#ke').focus(); }));
    $('#khMore')?.addEventListener('click', () => load(list[list.length - 1].id));
    $('#kOk')?.addEventListener('click', async () => {
      const text = $('#ke').value.trim(); if (text.length < 2) { $('#ke').focus(); return; }
      try { const r = await api('PUT', `deeds/${open}`, { text }); list = list.map((x) => (x.id === open ? r.deed : x)); L = { ...L, deeds: r.deeds }; open = null; draw(); drawGrow(); toast(t('Updated')); }
      catch (e) { $('#kErr').textContent = say(e, t('Could not save. Try again.')); }
    });
    $('#kDel')?.addEventListener('click', async () => {
      try { const r = await api('DELETE', `deeds/${open}`); list = list.filter((x) => x.id !== open); total--; L = { ...L, deeds: r.deeds }; open = null; draw(); drawGrow(); toast(t('Deleted')); }
      catch (e) { $('#kErr').textContent = say(e, t('This leaf is part of a clover you’ve already used, so it stays.')); }
    });
  };
  const load = async (before) => {
    try { const r = await api('GET', `deeds${before ? `?before=${before}` : ''}`); list = list.concat(r.list); more = r.more; total = r.total; draw(); } catch (e) { toast(e.message); }
  };
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Kind acts')}</p><h2 class="h2 lk-h">${t('Your kind acts')}</h2><p class="small" id="khSub"></p><div class="lk-hist" id="khList">${'<div class="skeleton" style="height:44px;margin-top:8px"></div>'.repeat(3)}</div>`, 'lkpanel');
  load();
}
async function calmHistory() {
  let list = [], more = false;
  const row = (x, first) => `<div class="lk-hrow${first ? '' : ' same'}">${dateLeaf(x.at, first)}<span><i class="lk-hico ${x.kind}"></i>${x.kind === 'release' ? t('Let it go') : t('Breathe')}${x.kind === 'release' && x.before != null ? ` <small>${x.before} → ${x.after}</small>` : ''}<small class="lk-htime">${stamp(x.at)}</small></span><b>${t('{n} min', { n: x.minutes })}</b></div>`;
  const draw = () => {
    $('#chList').innerHTML = list.length ? byDay(list, (x) => dayOf(x.at), row) + (more ? `<button type="button" class="pz-open" id="chMore">${t('Show more')}</button>` : '') : `<p class="small lk-c">${t('Nothing yet.')}</p>`;
    $('#chMore')?.addEventListener('click', () => load(list[list.length - 1].id));
  };
  const load = async (before) => { try { const r = await api('GET', `practices${before ? `?before=${before}` : ''}`); list = list.concat(r.list); more = r.more; draw(); } catch (e) { toast(e.message); } };
  const p = L.practice;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Calm energy')}</p><h2 class="h2 lk-h">${t('Your calm minutes')}</h2>
    <p class="small">${t('{m} min in all · Breathe ×{a} · Let it go ×{b}', { m: p.minutes || 0, a: p.total?.meditate || 0, b: p.total?.release || 0 })}</p><div class="lk-hist" id="chList">${'<div class="skeleton" style="height:44px;margin-top:8px"></div>'.repeat(3)}</div>`, 'lkpanel');
  load();
}

// ---- Breathe ----
// The sound: music, ocean, your Soul Music, or none. Soul Music is your first song, or for members this month's song or any earlier one of
// theirs, chosen in a row under the sound buttons (the same songs as on the song's page; the choice is kept). The song's
// sound comes from music.js, loaded only when it is needed, and starts being made the moment a song is chosen, so Start
// doesn't wait for it. Without an account there is no song yet: tapping it asks to create one.
export function breatheSheet() {
  let m = T().breatheMinutes[0], timer = 0, began = 0, sound = null, awake = null;
  const KINDS = [['music', t('Music')], ['ocean', t('Ocean')], ['song', t('Soul Music')], ['off', t('No sound')]];
  let kind = store.get('calm') || (soundOn() ? 'music' : 'off');
  // mine: /api/music (your songs); pick: the month chosen; making: that song's sound on its
  // way; fed: the month now playing in `sound`
  let mine = null, pick = null, making = null, fed = null;
  const asked = S.me ? api('GET', 'music').then((x) => { mine = x; }).catch(() => {}) : Promise.resolve();
  // closing the sheet fades the sound quickly; finishing lets it ring out
  const stop = (sec) => { clearInterval(timer); sound?.stop(sec > 0 ? sec : 0.6); sound = null; fed = null; awake?.then((w) => w.release()).catch(() => {}); awake = null; };
  const note = () => { const n = $('#bSongNote'); if (n) n.textContent = making?.month === pick && !making.done ? t('Writing your song…') : poemOf(pick, mine.recipe); };
  const make = () => {
    if (making?.month === pick) return making.p;
    const month = pick, p = (async () => { const M = await import('./music.js'); return M.songSound(ac(), month, month === mine.month ? mine.recipe : (await api('GET', 'music?m=' + month)).recipe); })();
    const mk = making = { month, p, done: false };
    p.then((x) => { mk.done = true; mk.x = x; note(); }, () => { if (making === mk) making = null; note(); });
    return p;
  };
  const feed = () => { // the chosen song into the sound that is running
    const s = sound, month = pick; if (!s || !month || fed === month) return;
    make().then((x) => { if (sound === s && kind === 'song' && pick === month && fed !== month) { fed = month; s.song(x.first, x.whole, x.bells); } }).catch(() => {});
  };
  const play = () => { // a browser without Web Audio just breathes in silence
    if (kind === 'off' || sound) return;
    try { const a = ac(); a.resume().catch(() => {}); dispatchEvent(new Event('flowday:hush')); const past = (Date.now() - began) / 1000 % (2 * BREATH); sound = calmSound(a, kind, past > 0.5 ? 2 * BREATH - past : 0, making?.month === pick ? making.x?.bells : null); if (kind === 'song') feed(); } catch {}
  };
  const press = () => $$('.lk-sound button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.s === kind)));
  const songs = () => {
    const box = $('#bSongs'); if (!box) return;
    box.innerHTML = kind === 'song' && mine ? `<div class="lk-songrow" role="group" aria-label="${t('Your songs')}">${mine.months.map((x) => `<button type="button" class="lk-song" aria-pressed="${x.month === pick}" data-m="${x.month}" style="--m:${elColor(x.guest)}"><i aria-hidden="true"></i><span><small>${MONTHS[+x.month.slice(5) - 1]}</small><b>${esc(songSeason(x.month))}</b></span></button>`).join('')}</div><p class="lk-songnote" id="bSongNote"></p>` : '';
    box.hidden = !box.innerHTML;
    $$('.lk-song').forEach((b) => b.addEventListener('click', () => {
      pick = b.dataset.m; store.set('calmSong', pick); $$('.lk-song').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); buzz(4);
      make(); note(); if (timer) feed();
    }));
    if (!box.hidden) { note(); $('.lk-song[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  };
  const useSong = () => { // Soul Music is the sound: the song chosen before, else this month's
    const kept = pick || store.get('calmSong'); pick = mine.months.some((x) => x.month === kept) ? kept : mine.month;
    songs(); make(); if (timer) feed();
  };
  const draw = () => {
    openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Calm energy · Breathe')}</p>
      <div class="lk-mins">${T().breatheMinutes.map((x) => `<button type="button" aria-pressed="${x === m}" data-m="${x}">${t('{n} min', { n: x })}</button>`).join('')}</div>
      <div class="lk-breath" id="bc">${t('Breathe in')}</div><div class="lk-timer" id="bt">${m}:00</div>
      <div class="lk-sound" role="group" aria-label="${t('Sound')}">${KINDS.map(([k, n]) => `<button type="button" aria-pressed="${k === kind}" data-s="${k}">${n}</button>`).join('')}</div>
      <div class="lk-songs" id="bSongs" hidden></div>
      <button class="btn block lk-btn" id="bStart">${t('Start')}</button>`, 'lkpanel', stop);
    $$('.lk-mins button').forEach((b) => b.addEventListener('click', () => { m = +b.dataset.m; draw(); }));
    $$('.lk-sound button').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.s === 'song') {
        if (needAccount(t('Your song is written from your birthday. Sign in to see it.'), 'music')) return;
        await asked; if (!mine || !$('#bSongs')) return;
      }
      kind = b.dataset.s; store.set('calm', kind); press(); buzz(4);
      if (kind === 'song') useSong(); else songs();
      if (timer) { if (sound) { sound.set(kind); if (kind === 'song') feed(); } else play(); }
    }));
    $('#bStart').addEventListener('click', start);
    if (mine) songs();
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
      if (s <= 0) { stop(5); finishBreathe(m, kind); }
    }, 250);
  };
  draw();
  asked.then(() => { // Soul Music was the sound last time: the songs; signed out since → an ordinary sound
    if (kind !== 'song' || !$('#bSongs')) return;
    if (mine) useSong(); else { kind = soundOn() ? 'music' : 'off'; press(); if (sound) sound.set(kind); }
  });
}
async function finishBreathe(m, sound) {
  sfx('chime'); buzz([20, 40, 20]);
  if (needAccount(t('Nice, {n} calm minutes. Create a free account to keep them and earn a lucky pouch.', { n: m }))) return;
  try {
    const r = await api('POST', 'practices', { kind: 'meditate', minutes: m }), got = took(r);
    L = { ...L, practice: r.practice, pouch: r.pouch }; track('us_luck_breathe', { m, sound });
    closeSheet(); toast(t('+{n} calm minutes', { n: m })); drawGrow();
    if (got) setTimeout(openPouch, 700);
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
        const r = await api('POST', 'practices', { kind: 'release', before, after, rounds: 1 }), got = took(r);
        L = { ...L, practice: r.practice, pouch: r.pouch }; track('us_luck_release', { drop: before - after });
        closeSheet(); toast(t('+{n} calm minutes', { n: min })); drawGrow();
        if (got) setTimeout(openPouch, 700);
      } catch (err) { $('#n4') && ($('#n4').disabled = false); toast(say(err, t("That's plenty of practice for today. Take a rest."))); }
    });
  };
  a();
}

// ---- the week's pouch: shake it open, see which one you got ----
export function openPouch() {
  const by = L.pouch.ready; if (!by) return;
  let taps = 0, res = null, err = null, p = null;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Mystery pouch · {how}', { how: howEn(by) })}</p><h2 class="h2 lk-h pz-center">${t('Tap to shake it open')}</h2>
    <div class="pz-stage"><button type="button" class="pz-mys pz-shakeme" id="pzM" aria-label="${t('Shake the pouch')}"><img src="${MYSTERY}" alt=""><b>?</b></button></div><div class="pz-taps">${'<i></i>'.repeat(3)}</div>`, 'lkpanel pz-panel',
  // closed after the first shake: the pouch was already opened on the server, so it's on the shelf; show that instead of a stale "ready" banner
  () => { if (p && taps < 3) p.then(() => { refresh(); if (res) toast(t('Your new pouch is on your shelf.')); }); });
  $('#pzM').addEventListener('click', async () => {
    if (taps >= 3) return;
    // ask the server at the first shake, so the reveal is ready by the third
    p ||= api('POST', 'pouches/open').then((r) => { res = r; new Image().src = art(r.amulet.design); }).catch((e) => { err = e; });
    taps++; const m = $('#pzM'); m.classList.remove('s1', 's2', 's3'); void m.offsetWidth; m.classList.add(`s${taps}`); buzz(taps * 15);
    $$('.pz-taps i').forEach((x, i) => x.classList.toggle('on', i < taps));
    if (taps < 3) return;
    m.parentElement.insertAdjacentHTML('beforeend', '<span class="gl-flash"></span>');
    await new Promise((ok) => setTimeout(ok, reduced() ? 0 : 620)); await p;
    if (err) { closeSheet(); toast(say(err, t("Couldn't do that. Try again."))); refresh(); return; }
    track('us_luck_pouch', { by, design: res.amulet.design, kind: res.amulet.kind });
    reveal(res); refresh();
  });
}
// every pouch opens with luck in the air: gold, red and clover leaves fly out, then drift down over the sheet
const LEAF = '<svg viewBox="0 0 20 20"><g fill="currentColor"><circle cx="6.5" cy="6.5" r="4.2"/><circle cx="13.5" cy="6.5" r="4.2"/><circle cx="6.5" cy="13.5" r="4.2"/><circle cx="13.5" cy="13.5" r="4.2"/></g></svg>';
const LUCK = ['#f4c24f', '#ffdf86', '#e0573e', '#6fbf5a', '#f29b6a'];
// the rarest pouch (Lucky Clover) gets its own colours: the rainbow of the clover art, and twice the leaves
const RARE = ['#6fbf5a', '#f29bd0', '#8ec5ff', '#ffd56b', '#b79cf2'];
const luckBurst = (rare) => Array.from({ length: rare ? 40 : 30 }, (_, i) => { const n = rare ? 40 : 30, g = (i / n) * 6.283, d = 100 + (i % 3) * 34, c = rare ? RARE[i % RARE.length] : i % 5 === 3 ? '#6fbf5a' : LUCK[i % LUCK.length];
  if (rare && i % 3 === 0) return `<i style="--x:${Math.round(Math.cos(g) * d)}px;--y:${Math.round(Math.sin(g) * d)}px;--d:${(i % 4) * 0.05}s;--s:${18 + (i % 3) * 7}px;--c:#5fb24c">${LEAF}</i>`;
  return `<i style="--x:${Math.round(Math.cos(g) * d)}px;--y:${Math.round(Math.sin(g) * d)}px;--d:${(i % 4) * 0.05}s;--s:${16 + (i % 3) * 7}px;--c:${c}">${i % 5 === 3 ? LEAF : i % 2 ? '✦' : '✧'}</i>`; }).join('');
const luckRain = (rare) => `<div class="gl-rain" aria-hidden="true">${Array.from({ length: rare ? 48 : 34 }, (_, i) => {
  const kind = i % 4 === 0 || (rare && i % 4 === 2) ? 'c' : i % 4 === 1 ? 's' : 'p', c = kind === 'c' ? '#6fbf5a' : rare ? RARE[i % RARE.length] : LUCK[i % 3 === 2 ? 2 : i % 2];
  return `<i class="gl-${kind}" style="--l:${(i * 29 + 7) % 100}%;--d:${0.5 + ((i * 7) % 24) / 10}s;--t:${2.6 + (i % 5) * 0.45}s;--s:${kind === 'p' ? 7 + (i % 3) * 2 : 11 + (i % 4) * 4}px;--r:${(i % 2 ? 1 : -1) * (200 + i * 17)}deg;--c:${c}">${kind === 'c' ? LEAF : kind === 's' ? '✦' : ''}</i>`; }).join('')}</div>`;
function reveal(r, quiet = false) {
  const a = r.amulet, k = a.design, kind = a.kind, isNew = r.same === 1, lucky = kind === 'lucky';
  const gift = a.from != null && a.way === 'gift';
  const line = gift ? t('Luck is here, from {name} ✦', { name: a.from || t('a friend') }) : lucky ? t('The rarest pouch of all. Big luck is turning your way.') : kind === 'season' ? seasonLine(k)
    : isNew ? t('A new color for your shelf.') : t('You have {n} of these now.', { n: r.same });
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${gift ? t('A gift from {name}', { name: esc(a.from || t('A friend')) }) : t("This week's pouch")}</p>
    ${quiet ? '' : luckRain(lucky)}<p class="gl-stamp"><span>${lucky ? t('Super lucky!') : t('Good luck is here!')}</span></p>
    <div class="pz-stage" style="--ray:#ffd56b"><span class="pz-rays"></span><span class="pz-rays gl-rays2"></span>${lucky ? `<span class="gl-big">${LEAF}</span><span class="gl-ring r3"></span>` : ''}<span class="gl-glow"></span><span class="gl-ring"></span><span class="gl-ring r2"></span><span class="pz-burst">${luckBurst(lucky)}</span><img class="pz-reveal gl-float" src="${art(k)}" alt=""></div>
    <p class="pz-name">${esc(pouchName(k))}${isNew ? `<span class="pz-new">${t('NEW')}</span>` : ''}</p><span class="pz-tag pz-${kind}">${TAG(kind)}</span>
    <p class="lk-c">${esc(line)}</p><p class="lk-c pz-bonus">${t('Adds +{n} to the day you hang it.', { n: r.amulet.bonus || 2 })}</p>
    ${hanging && hanging.kind !== 'holiday' ? `<button class="btn block lk-btn" id="pzKeep">${t('Put it on the shelf')}</button>` : `<div class="pz-two"><button class="btn lk-btn" id="pzHangNow">${t('Hang it on Today · +{n}', { n: r.amulet.bonus || 2 })}</button><button class="btn ghost lk-btn" id="pzKeep">${t('Save for later')}</button></div>`}
    <button class="${kind === 'everyday' ? 'linkbtn pz-share' : 'btn block pz-share hot'}" id="pzShare" type="button">${t('Share')}</button>`, 'lkpanel pz-panel gift-luck' + (lucky ? ' gl-lucky' : ''));
  if (!quiet) { buzz([40, 50, 40, 50, 80, 60, 120]); sfx('chime'); }
  $('#pzKeep').addEventListener('click', () => closeSheet());
  // a season or lucky pouch is the moment people want to show: the share button is up front then
  $('#pzShare').addEventListener('click', () => import('./share.js').then((m) => m.shareImage(() => m.drawCardPublic({ art: art(k), el: 'Earth', kicker: t('My lucky pouch'), title: dname(k), sub: TAG(kind),
    meta: t('Earned with kind acts and calm minutes on Flow Day'), body: line }), `flowday-pouch-${k}.jpg`, 'pouch',
    { link: shareLink('', 'pouch'), text: t('I opened the {name} on Flow Day.', { name: pouchName(k) }), onClose: () => reveal(r, true) })).catch(() => toast(t('Could not make the image. Please try again.'))));
  $('#pzHangNow')?.addEventListener('click', () => hang(a));
}
