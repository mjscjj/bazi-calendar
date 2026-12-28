import { allowAI } from './ai-permissions.js';
import { petSrc, petName, openPet } from './pet.js';
import { openChat } from './chat.js';
import { TYPE as CAREER_TYPE } from './career.js';
import { portraitIdentity, familyExplorer, wireFamily, polEl } from './portraits.js';
import { phaseOf, PHASE_LEVEL } from './phases.js';
// You (from the avatar): your sign and numbers, the four pillars, your elements and what fuels you, the ten-year cycles
// with what this one means. Also all 60 signs, a sign's page, your month, the living lock screen,
// how Flow Day works, and the terms.
import { iosApp, $, $$, esc, S, api, store, track, toast, openHelp, helpButton, reduced, buzz, localDay, fmt, byGz, bySlug, pillarOf, signName, fullName, stemOf, elOf, art, elStyle, chipEl,
  WX, EL, GAN, ZHI, ANIMAL, theme, loading, failed, countUp, you, data, isMember, plusHidden, houseHidden, shishen, tenName, toneOf, t, zh, hz, lang, LOCALE, MONTHS, shareLink, aSign } from './core.js';
import { shareSign, sharePair, shareImage, drawCardPublic } from './share.js';
import { needAccount } from './onboard.js';
import { gated, openGate, joinCard, wireJoin, LOCK } from './gate.js';
import { updateLine, lineNow } from './update.js';
import { editBirth } from './settings.js';
import { legal, LEGAL_UPDATED } from './legal.js';
import { seasonOf, songColors, elColor } from './songname.js';
import { placeName, passStub, PLANE, topEl } from './mapname.js';
import { bdayWhen, bdayKey, giftIdea } from './friends.js';

const view = () => $('#view');
const GEAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/></svg>';

// ---------- the members' corner on You ----------
// One band under the profile. Whatever has something new leads, as one wide card; the rest wait below as a row of icons
// (it scrolls sideways when there are many), each a way into its own page. What counts as new, in this order: this
// a friend's birthday within two weeks, again five days before and on the day (with a gift that suits them); this month's song not played yet; one of the best days to travel within 30 days; a name that may be chosen (three waiting,
// or the 30 days are up); readings left today. A reading comes every day, so it leads only when nothing else does.
// Opening the leading card marks that piece of news as seen, so the next one can lead. What each part last said is kept
// on this device, so the band is there at once and doesn't change under the eye.
// Someone who isn't a member gets the same band: every part opens to what is free in it, with no locks here. The app with
// nothing for sale shows it under its own name, without the way to membership.
const PLAY = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
const ARROW = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>';
// the small pictures: a brush writing in a practice square, a compass, two circles meeting
// the small pictures are one watercolor set with the tube the lots are drawn from: a name tag, a record, a globe, two hearts
const pic = (k) => `<img class="si-pic" src="art/luck/${k}.webp" alt="" width="46" height="46">`;
const big = (k, inner = '') => `<span class="sl-pic"><img src="art/luck/${k}.webp" alt="">${inner}</span>`;
const TUBE = pic('oracle-tube');
const bars = (seed) => `<svg class="sl-bars" viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true">${Array.from({ length: 30 }, (_, i) => { const h = 6 + Math.abs(Math.sin(i * 1.7 + seed) * Math.cos(i * 0.6 + seed * 2)) * 32; return `<rect x="${i * 4}" y="${40 - h}" width="2.400" height="${h}" rx="1.200"/>`; }).join('')}</svg>`;
const TRIP_DAYS = 30; // one of the best days to travel coming up within a month
const daysTo = (date) => Math.round((Date.parse(date + 'T12:00:00Z') - Date.parse(localDay() + 'T12:00:00Z')) / 864e5);
const kept = (k) => { const had = store.get(k); return had && String(had.key).split('|')[0] === String(S.me.user.id) ? had : null; };
function sigState() {
  const month = localDay().slice(0, 7), day = localDay(), member = isMember();
  const song = kept('songCard'), map = kept('mapCard'), name = zh || plusHidden() ? null : kept('nameCard'), read = kept('readCard');
  const bd = kept('bdayCard'), bday = member && bd?.key === `${S.me.user.id}|${day}` ? bd.b : null;
  // this week's pouch for giving (paying members): a dot while it waits; the last two days of the week it leads, so it isn't wasted
  const gc = member ? kept('giftCard') : null, gLeft = gc?.unsent && gc.last ? daysTo(gc.last) : null;
  const trip = map?.trip && daysTo(map.trip) >= 0 && daysTo(map.trip) <= TRIP_DAYS ? map.trip : null;
  const news = { // what each part has that is new, as a token: the same token is the same piece of news
    bday: bday ? bdayKey(bday) : null,
    song: store.get('songHeard') !== (member ? month : song?.m) ? (member ? month : 'first') : null,
    map: member && trip ? trip : null,
    name: name?.again ? 'again|' + name.full : name?.ready ? 'ready' : null,
    read: read?.key === `${S.me.user.id}|${day}` && read.left > 0 ? day : null,
    pet: S.me?.pet ? day : null, // your companion says hello once a day
    gift: gLeft == null || gLeft < 0 ? null : gLeft <= 1 ? `due|${gc.last}|${gLeft}` : `week|${gc.last}`,
    career: 'v1', // new: leads once, for members and not, until you open it
  };
  const seen = store.get('sigSeen') || {};
  // the companion greets you first each day; once you have talked, anything new leads, and it comes back when nothing is
  const lead = ['bday', 'gift', 'career', 'pet', 'song', 'map', 'name'].find((k) => news[k] && seen[k] !== news[k] && (k !== 'gift' || news.gift.startsWith('due'))) || (news.pet ? 'pet' : news.read ? 'read' : 'song');
  return { month, member, gLeft, song: song?.key === `${S.me.user.id}|${month}` && (member ? song.m === month : true) ? song : null, map, name, read: read?.key === `${S.me.user.id}|${day}` ? read : null, trip, bday, news, seen, lead };
}
// The companion's card: it bobs and blinks, says a line for today, and offers questions to ask it. Tapping it gets
// another line (and a hop); tapping the words or a question opens the chat with it
const PET_SAYS = ['I’m here. What’s on your mind today?', 'I’ve read your day already. Want the short version?', 'Something stuck? Tell me, we’ll untangle it.',
  'Slow is fine today. Ask me where to start.', 'Pick a question, or just say hi.'];
const PET_TAPS = ['Hehe, that tickles.', 'Okay okay, I’m awake!', 'Tap me again, I don’t mind.', 'Ask me something, I’m all ears.'];
const PET_QS = ['What suits me today?', 'What should I watch out for today?', 'Which hours are best for me today?', 'What color should I wear today?',
  'Any advice for work today?', 'How can I feel less tired?'];
const dayN = (day) => Number(day.replaceAll('-', ''));
function petLead() {
  const p = S.me.pet, n = dayN(localDay()), qs = [0, 1, 2].map((i) => PET_QS[(n + i * 2) % PET_QS.length]);
  return `<div class="sg-lead sg-l-pet" id="sigLead" data-k="pet" role="group" aria-label="${esc(petName(p))}">
      <button type="button" class="pl-pet" id="plPet" aria-label="${esc(t('Pat {name}', { name: petName(p) }))}"><img src="${petSrc(p)}" alt="" width="320" height="320"><span class="pl-love" aria-hidden="true"></span></button>
      <div class="pl-x">
        <small><b>${esc(petName(p))}</b><span class="ai-tag">AI</span><button type="button" class="pl-why" id="plWhy">${t('Why this one?')}</button></small>
        <button type="button" class="pl-say" id="plSay"><span class="pl-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="pl-txt" data-t="${esc(t(PET_SAYS[n % PET_SAYS.length]))}"></span></button>
        <div class="pl-qs">${qs.map((q) => `<button type="button" data-q="${esc(t(q))}">${esc(t(q))}</button>`).join('')}</div>
      </div>
    </div>`;
}
function bindPetLead() {
  const box = $('#sigLead.sg-l-pet'); if (!box) return;
  const txt = box.querySelector('.pl-txt'), say = (line) => {
    clearInterval(box._ty); box.classList.remove('typing'); let i = 0; txt.textContent = '';
    if (reduced()) { txt.textContent = line; return; }
    box._ty = setInterval(() => { txt.textContent = line.slice(0, ++i); if (i >= line.length) clearInterval(box._ty); }, 38);
  };
  box.classList.add('typing'); setTimeout(() => say(txt.dataset.t), reduced() ? 0 : 900);
  let taps = 0;
  $('#plPet').addEventListener('click', (e) => {
    e.stopPropagation(); buzz(8); const b = e.currentTarget; b.classList.remove('hop'); void b.offsetWidth; b.classList.add('hop');
    say(t(PET_TAPS[taps++ % PET_TAPS.length])); track('us_pet_pat', {});
  });
  $('#plWhy').addEventListener('click', (e) => { e.stopPropagation(); track('us_pet_open', { from: 'lead' }); openPet(); });
  const talk = (text) => { const s = sigState(); if (s.news.pet) store.set('sigSeen', { ...s.seen, pet: s.news.pet }); track('us_me_sig', { lead: 'pet', q: !!text }); openChat({ from: 'pet', text }); };
  $('#plSay').addEventListener('click', (e) => { e.stopPropagation(); talk(''); });
  box.querySelectorAll('[data-q]').forEach((q) => q.addEventListener('click', (e) => { e.stopPropagation(); talk(q.dataset.q); }));
}
function sigLead(s) {
  const k = s.lead;
  if (k === 'pet') return petLead();
  if (k === 'gift') return `<a class="sg-lead sg-l-gift" id="sigLead" data-k="gift" href="#/luck?tab=grow&do=gift"><span class="sl-pic"><img src="art/luck/gift-pouch.webp" alt=""></span>
      <span class="sl-x"><small>✦ ${t('Send Luck')}</small><b>${s.gLeft === 0 ? t('Last day to give it') : t('1 day left to give it')}</b><i>${t('Send this week’s pouch to a good friend')}</i></span><span class="sl-pill">${t('Send luck')}</span></a>`;
  const mon = MONTHS[Number(s.month.slice(5)) - 1];
  const wrap = (cls, style, vis, eye, head, line, go) => `<a class="sg-lead sg-l-${cls}" id="sigLead" data-k="${k}" href="#/${{ bday: 'friends', song: 'music', map: 'map', name: 'name', read: 'oracle', career: 'career' }[k]}"${style ? ` style="${style}"` : ''}>
        ${vis}<span class="sl-x">${eye ? `<small>${eye}</small>` : ''}<b>${head}</b><i>${line}</i></span>${go}</a>`;
  const go = (cls = '') => `<span class="sl-go ${cls}" aria-hidden="true">${ARROW}</span>`;
  if (k === 'bday') return wrap('bday', '', big('gift-box'), '', bdayWhen(s.bday), t('Gift idea: {idea}', { idea: giftIdea(s.bday.want) }), go('ink'));
  if (k === 'map') { const n = daysTo(s.trip), d = new Date(s.trip + 'T12:00:00');
    return wrap('map', `--c:${elColor(topEl(s.map.els))}`, big('sig-map'), `${PLANE}${t('Lucky Cities')}`, t('Best day to travel'),
      `${d.toLocaleDateString(LOCALE, { weekday: 'long' })} · ${n === 0 ? t('today') : n === 1 ? t('tomorrow') : t('in {n} days', { n })}`,
      `<span class="sl-cal" aria-hidden="true"><em>${zh ? mon : mon.slice(0, 3)}</em><b>${d.getDate()}</b></span>`); }
  if (k === 'name') { const again = s.name.again;
    return wrap('name', '', big('sig-name'), t('Pick a Chinese name'), again ? t('A new name?') : t('Three names ready'), again ? t('Your 30 days are up') : t('Choose the one that is yours'), go('ink')); }
  if (k === 'career') { const ty = CAREER_TYPE[you()?.cn?.[0]];
    return wrap('career', '', big('sig-career'), `✦ ${t('Career Compass')} · ${t('New')}`, ty ? t('You are {type} at work', { type: t(ty[0]) }) : t('Your talent at work'),
      s.member ? t('The fields that suit you, how you work, and your best year to change jobs') : t('See the field that suits you best'), go('ink')); }
  if (k === 'read') return wrap('read', '', big('oracle-tube'), t('Soul Guide'), s.read.left === 1 ? t('1 reading left today') : t('{n} readings left today', { n: s.read.left }), t('Bring a matter and ask'), go('gold'));
  const fresh = !!s.news.song, sm = s.member ? s.month : s.song?.m, seed = Number(s.month.slice(5));
  return wrap('song' + (fresh ? ' fresh' : ''), s.song ? songColors(s.song.r) : '', `${bars(seed)}${big('sig-music', fresh ? `<em>${t('New')}</em>` : '')}`, t('Soul Music'), sm ? esc(seasonOf(sm)) : t('Your first song'),
    !s.member ? (sm ? t('Your first song') : '') : fresh ? t('New for {month}', { month: mon }) : mon, `<span class="ms-go" aria-hidden="true">${PLAY}<span class="ms-bars"><u></u><u></u><u></u></span></span>`);
}
// each icon is labelled with its feature's own name (the same names as the membership page), on up to two lines
function bindSigPet() { $('#sigPet')?.addEventListener('click', () => { track('us_pet_open', { from: 'sig' }); openPet(); }); }
// a new name or look shows on the member card right away
document.addEventListener('pet-changed', () => {
  const p = S.me?.pet; if (!p) return;
  const b = $('#sigPet'); if (b) { b.querySelector('img').src = petSrc(p); b.querySelector('small').textContent = petName(p); }
  const l = $('#sigLead.sg-l-pet'); if (l) { l.querySelector('.pl-pet img').src = petSrc(p); l.querySelector('.pl-x small b').textContent = petName(p); }
});
function sigIcons(s) {
  const dot = (k) => (s.news[k] && k !== s.lead && (k === 'read' || s.seen[k] !== s.news[k]) ? '<u></u>' : '');
  const all = [
    ...(zh || plusHidden() ? [] : [['name', 'name', pic('sig-name'), t('Chinese Name'), '']]),
    ['song', 'music', pic('sig-music'), t('Soul Music'), ''],
    ['map', 'map', pic('sig-map'), t('Lucky Cities'), ''],
    ['read', 'oracle', TUBE, t('Soul Guide'), ''],
    ['match', 'friends', pic('sig-match'), t('Match Profiles'), ''],
    ...(houseHidden() ? [] : [['home', 'house', pic('sig-home'), t('Home Harmony'), '']]),
    ['career', 'career', pic('sig-career'), t('Career Compass'), ''],
    ...(s.member ? [['gift', 'luck?tab=grow&do=gift', `<img class="si-pic" src="art/luck/gift-pouch.webp" alt="" width="46" height="46">`, t('Send Luck'), '']] : []),
  ];
  // your companion comes first: the one icon that is yours alone; it opens its sheet (members switch and dress it up)
  const p = S.me?.pet;
  const petIcon = p && s.lead !== 'pet' ? `<button type="button" class="si si-pet" id="sigPet"><span class="si-c"><img class="si-pic" src="${petSrc(p)}" alt="" width="46" height="46"></span><small>${esc(petName(p))}</small></button>` : '';
  return petIcon + all.filter(([k]) => k !== (s.lead === 'bday' ? 'match' : s.lead)).map(([k, to, vis, label, style]) => `<a class="si si-${k}" href="#/${to}"${style ? ` style="${style}"` : ''}><span class="si-c">${vis}${dot(k)}</span><small>${label}</small></a>`).join('');
}
function signature() {
  const until = isMember() && S.me.access.memberUntil, s = sigState();
  return `<section class="sig${until ? '' : ' guest'}" id="sig">
      ${plusHidden() ? `<div class="sig-hd"><b><span aria-hidden="true">✦</span> ${t('Made from your birthday')}</b></div>` : `<a class="sig-hd" href="#/plus"><b><span aria-hidden="true">✦</span> ${t('Flow Day Signature')}</b><small>${until ? t('Until {date}', { date: fmt(until.slice(0, 10), 'long') }) : t('Become a member')} ›</small></a>`}
      ${sigLead(s)}<div class="si-row">${sigIcons(s)}</div>
    </section>`;
}
let sigWas = '';
function sigPaint() {
  const el = $('#sig'); if (!el) return;
  const html = signature();
  if (html !== sigWas) { el.outerHTML = html; sigWas = html; bindSigPet(); bindPetLead(); } else return;
  $('#sigLead')?.addEventListener('click', (e) => { const k = e.currentTarget.dataset.k, s = sigState(); if (k === 'bday') store.set('giftOpen', s.bday.kin); if (s.news[k] && k !== 'read') store.set('sigSeen', { ...s.seen, [k]: s.news[k] }); track('us_me_sig', { lead: k }); });
}
// ask each part what it has now; the band is painted again as the answers come
function sigFill() {
  sigWas = ''; sigPaint();
  const uid = S.me.user.id, month = localDay().slice(0, 7), day = localDay(), s0 = sigState();
  const jobs = [
    api('GET', 'music').then((m) => { const { lead, second, third, guest } = m.recipe; store.set('songCard', { key: `${uid}|${month}`, m: m.month, r: { lead, second, third, guest } }); }),
    api('GET', 'map').then((m) => {
      const best = m.guide.live[0] || m.mine, trip = (m.best || []).map((x) => x.date).filter((d) => daysTo(d) >= 0 && daysTo(d) <= TRIP_DAYS).sort()[0];
      store.set('mapCard', { key: String(uid), top: placeName(best), id: best.id, els: best.els, icon: best.icon, trip: trip || null });
    }),
    s0.member ? api('GET', 'gifts').then((g) => store.set('giftCard', { key: String(uid), unsent: !!g.mine && !g.mine.sent, last: g.last })) : null,
    zh || plusHidden() ? null : api('GET', 'name').then((r) => { const n = r.name, c = n?.unlocked && n.chosen != null ? n.candidates[n.chosen] : null;
      store.set('nameCard', { key: String(uid), ready: !!n && !c, again: !!c && !n.keptUntil, full: c?.full || null, pinyin: c?.pinyin || null }); }),
    (S.today && S.today.date === day ? Promise.resolve(S.today) : data.today(day)).then((td) => { store.set('bdayCard', { key: `${uid}|${day}`, b: td.bday || null }); const max = td.oracle?.max || 1, used = (td.draws || (td.draw ? [td.draw] : [])).length; store.set('readCard', { key: `${uid}|${day}`, left: Math.max(0, max - used), max }); }),
  ];
  jobs.filter(Boolean).forEach((j) => j.then(sigPaint, () => {}));
}

// ---------- You ----------
export async function pageMe(want) {
  const p = you(), u = S.me?.user;
  tab = ['chart', 'life', 'trail'].includes(want) ? want : ['chart', 'life', 'trail'].includes(store.get('meTab')) ? store.get('meTab') : 'chart';
  if ((tab === 'trail' && !S.me) || gated()) tab = 'chart';
  view().innerHTML = `<div class="page me2" style="${elStyle(elOf(p))}">
    <div id="updLine" data-now="${esc(lineNow())}">${updateLine()}</div>
    <div class="card me-top">
      <div class="profile"><img src="${art(p)}" alt=""><div><p class="label">${esc(u?.nickname || t('Your sign'))}</p><div class="name">${signName(p)}</div><p>${esc(fullName(p))}</p></div><a class="iconbtn" href="#/settings" aria-label="${t('Settings')}">${GEAR}</a></div>
      ${S.me || gated() ? '' : `<div class="div"><p class="small" style="margin:0 0 10px">${t("You're using Flow Day without an account — your birthday stays on this phone.")}</p><div class="btnrow"><button class="btn sm" id="meSave">${t('Create a free account')}</button><a class="btn sm ghost" href="#/signin">${t('Sign in')}</a></div></div>`}
      ${!S.me && !zh && !plusHidden() ? `<a class="div me-plus me-name" href="#/name"><span><b class="nm-mark" aria-hidden="true">名</b>${t('Your Chinese name')}</span><small>${t('New')} ›</small></a>` : ''}
    </div>
    ${S.me ? signature() : ''}
    <div class="me-tabs" role="tablist">${[['chart', t('Your chart')], ['life', t('Living guide')], ['trail', t('Footprints')]].map(([k, v]) => `<button role="tab" data-tab="${k}" aria-selected="${tab === k}">${v}</button>`).join('')}</div>
    <div id="meBody"></div>
    </div>`;
  $('#meSave')?.addEventListener('click', () => needAccount());
  if (S.me) sigFill();
  $$('.me-tabs [data-tab]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.tab === 'life' && gated()) return openGate('life', t('Food, places and habits that suit your elements.'), 'me');
    if (b.dataset.tab === 'trail' && needAccount(t('Create a free account to keep your footprints.'))) return;
    tab = b.dataset.tab; store.set('meTab', tab); $$('.me-tabs [data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b))); track('us_me_tab', { tab }); drawTab();
  }));
  drawTab();
}
let tab = 'chart', yearSel = null;
// a guest's five elements: the two they have most of, in their places on the cycle and the same size, so neither the
// order nor the amounts show; the other three are closed
function topTwo(force) {
  const top = [...force].sort((a, b) => b.pct - a.pct).slice(0, 2).map((f) => WX[f.el]);
  return `<div class="t2"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="34"/></svg>${CYC.map((e, i) => {
    const a = -Math.PI / 2 + i * 2 * Math.PI / 5, at = `left:${(50 + 34 * Math.cos(a)).toFixed(1)}%;top:${(50 + 34 * Math.sin(a)).toFixed(1)}%`;
    return top.includes(e) ? `<div class="t2-el" style="${at};--c:${S.C.elements[e].color}"><img src="art/luck/el-${e.toLowerCase()}.webp" alt=""><b>${t(e)}</b></div>`
      : `<button type="button" class="t2-el t2-shut" style="${at}" aria-label="${t('Opens with a free account')}"><i>?</i><b>${LOCK}</b></button>`; }).join('')}
    <p class="t2-mid">${t('Your two main elements')}</p></div>
    <p class="t2-note">${t('Which one leads? And what about the other three?')}</p>`;
}
// a guest's chart: the pillars and the five elements are theirs to see; what to do with them opens with an account
function shutChart(force) {
  $('#elemsCard').innerHTML = topTwo(force);
  $$('#elemsCard .t2-shut').forEach((x) => x.addEventListener('click', () => openGate('elements', t('See all five of your elements and how much you have of each.'), 'me')));
  $('#decadesSec').remove();
  const why = t('Your chart, your years and your living guide are ready.');
  // on a phone the card follows the elements; on a computer it fills the column beside them
  if (!matchMedia('(min-width: 900px)').matches) $('#elemsCard').after($('#yearsSec'));
  $('#yearsSec').innerHTML = joinCard({ at: 'chart', title: t('Now, what to do with it?'), items: [
    ['art/luck/gift-box.webp', t('What fuels you'), t('Which elements lift you?')],
    [S.C.energyCups.full.art, t('Living guide'), t('What to eat, wear and where to go?')],
    ['art/luck/sig-career.webp', t('Year by year'), t('Is {y} your year?', { y: new Date().getFullYear() + 1 })],
    ['art/luck/clover-full.webp', t('Footprints'), t('How well do we know you?')],
  ] });
  wireJoin($('#yearsSec'), why, 'me');
}
async function drawTab() {
  const box = $('#meBody'); if (!box) return;
  if (tab === 'trail') return trailTab(box);
  box.innerHTML = loading(300);
  let td;
  try { td = S.today && S.today.date === localDay() ? S.today : await data.today(localDay()); } catch (e) { box.innerHTML = failed(e.message); return; }
  if (!$('#meBody')) return;
  S.today = td;
  if (tab === 'life') return lifeTab(box, td.chart, td.card);
  chartTab(box, td);
}

// ---------- your chart: four pillars (simple, or the full chart), elements, ten-year cycles, years and months ----------
const STEM = (c) => Object.values(S.C.stems).find((s) => s.cn === c);
const ZEL = [4, 2, 0, 0, 2, 1, 1, 2, 3, 3, 2, 4]; // each branch's element (index into EL)
const HIDDEN = { 子: '癸', 丑: '己癸辛', 寅: '甲丙戊', 卯: '乙', 辰: '戊乙癸', 巳: '丙庚戊', 午: '丁己', 未: '己丁乙', 申: '庚壬戊', 酉: '辛', 戌: '戊辛丁', 亥: '壬甲' };
const LIUHE = ['子丑', '寅亥', '卯戌', '辰酉', '巳申', '午未'];
const relOf = (a, b) => { const i = ZHI.indexOf(a), j = ZHI.indexOf(b); if (Math.abs(i - j) === 6) return 'clash'; if (LIUHE.some((x) => x.includes(a) && x.includes(b) && a !== b)) return 'bond'; return null; };
const gzOfYear = (y) => GAN[((y - 4) % 10 + 10) % 10] + ZHI[((y - 4) % 12 + 12) % 12];
const zTone = (chart, z) => { const e = ZEL[ZHI.indexOf(z)]; return chart?.xi?.includes(e) ? 'xi' : chart?.ji?.includes(e) ? 'ji' : 'neutral'; };
const elDot = (e) => `<i class="eld" style="background:${S.C.elements[e].color}"></i>`;
const SEASONS = ['early years', 'young adulthood', 'midlife', 'later years'];
const AGES = ['about 0–16', 'about 17–32', 'about 33–48', 'about 49+'];
function chartTab(box, td) {
  const ch = td.chart, card = td.card, names = ['Year', 'Month', 'Day', 'Hour'], full = store.get('fullChart') === true;
  box.innerHTML = `<div class="me-grid">
    <div><div class="sec"><div class="sec-h"><h2 class="h3">${t('Your four pillars')}</h2><button class="linkbtn" id="fullBtn" aria-expanded="${full}">${full ? t('Simple view') : t('Full chart')} ${full ? '▴' : '▾'}</button></div><div id="pillars"></div>${helpButton('pillarsHelp', t('How to read your pillars'))}</div>
      <div class="sec" id="decadesSec"></div>
      <div class="sec" id="yearsSec"></div></div>
    <div><div class="sec-h"><h2 class="h3">${t('Your elements')}</h2></div><div class="card" id="elemsCard"></div>
      <div class="card linklist me-links"><a href="#/sign/${you().slug}">${t('Your nature portrait')} <small>›</small></a><a href="#/sixty">${t('All 60 portraits')} <small>›</small></a><a href="#/how">${t('How Flow Day works')} <small>›</small></a></div></div></div>`;
  const cell = (gz, i) => { const pp = byGz(gz); return `<button class="pillar${i === 2 ? ' day' : ''}" data-gz="${gz}"><p class="label">${i === 2 ? t('Day · you') : t(names[i])}</p><b>${polEl(stemOf(pp))}</b><div class="cjk">${gz}</div></button>`; };
  const simple = () => `<div class="pillars">${ch.pillars.map(cell).join('')}${ch.pillars.length < 4 ? `<button class="pillar" data-add="time"><p class="label">${t('Hour')}</p><b>?</b><span>${t('Add time')}</span></button>` : ''}</div>
    ${card.basis?.solar ? `<p class="hint">${t('Calculated at local solar time, {time}.', { time: esc(card.basis.time) })}</p>` : ''}`;
  $('#pillarsHelp').onclick = () => openHelp(t('How to read your pillars'), `
    <p>${t('Year, month, day and hour of your birth each have a sign. Your day sign is you; the others color it.')}</p>
    <h3 class="h3">${t('Hidden stems & roles')}</h3>
    <p>${t('Each branch hides one to three stems that quietly add to your mix. The role words say how each stem treats your day stem.')}</p>`);
  // the full chart: for each pillar the stem with its role to you, the branch, and the stems hidden in the branch
  const fullHtml = () => {
    const cols = ch.pillars.map((gz, i) => {
      const s = STEM(gz[0]), z = gz[1], hid = [...HIDDEN[z]];
      return `<div class="fc-col${i === 2 ? ' day' : ''}"><p class="label">${i === 2 ? t('Day · you') : t(names[i])}</p>
        <small class="fc-role">${i === 2 ? t('You') : esc(tenName(shishen(ch.dm, gz[0])))}</small>
        <div class="fc-stem">${elDot(s.element)}<b>${gz[0]}</b><span>${polEl(s)}</span></div>
        <div class="fc-branch">${elDot(EL[ZEL[ZHI.indexOf(z)]])}<b>${z}</b><span>${t(EL[ZEL[ZHI.indexOf(z)]])}</span></div>
        <div class="fc-hid">${hid.map((h) => `<span>${elDot(STEM(h).element)}${h}<small>${esc(tenName(shishen(ch.dm, h)))}</small></span>`).join('')}</div></div>`;
    }).join('');
    const xi = (ch.xi || []).map((i) => `${elDot(EL[i])}${t(EL[i])}`).join(' '), ji = (ch.ji || []).map((i) => `${elDot(EL[i])}${t(EL[i])}`).join(' ');
    return `${zh ? '' : `<p class="small sec-lede">${t('The full map behind your sign, for the curious. Colors show each element.')}</p>`}<div class="fullchart"><div class="fc-rows"><span></span><small>${t('Role to you')}</small><small>${t('Heavenly stem')}</small><small>${t('Earthly branch')}</small><small>${t('Hidden stems & roles')}</small></div>${cols}</div>
      <div class="fc-xi"><p><b>${t('Fuels you')}</b> ${xi}</p><p><b>${t('Drains you')}</b> ${ji}</p></div>
      ${lifeSeasons(ch)}`;
  };
  // 地势 read as four seasons of life: each pillar stands for a stretch of years, the bar for how much push the day stem has there
  const lifeSeasons = (c) => {
    const lv = c.pillars.map((gz) => PHASE_LEVEL[phaseOf(c.dm, gz[1])]);
    const tier = (l) => (l >= 5 ? t('Peak') : l === 4 ? t('Strong') : l === 3 ? t('Steady') : t('Low'));
    const hi = Math.max(...lv), lo = Math.min(...lv), best = lv.indexOf(hi), low = lv.indexOf(lo);
    const sum = t('Your strongest season is {season} ({ages}).', { season: t(SEASONS[best]), ages: t(AGES[best]) }) + (lo < hi ? (zh ? '' : ' ') + t('{season} may ask more of you.', { season: t(SEASONS[low]).replace(/^./, (x) => x.toUpperCase()) }) : '');
    return `<div class="fc-life"><p class="fl-h"><b>${t('Your life in four seasons')}</b>${zh ? ` <small class="fl-term">${t('Twelve growth stages')}</small>` : ''}</p><p class="small fl-sum">${esc(sum)}</p>
      <div class="fc-extra fl-grid"><small class="fx-l">${t('Age')}</small>${c.pillars.map((gz, i) => { const ph = phaseOf(c.dm, gz[1]); return `<div class="fc-phase${i === 2 ? ' day' : ''}"><small class="fl-age">${t(AGES[i])}</small><span class="pbar">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= lv[i] ? 'on' : ''}"></i>`).join('')}</span><b class="fl-tier">${zh ? esc(S.C.phases[ph]) : tier(lv[i])}</b>${zh ? '' : `<small class="fl-season">${t(SEASONS[i])}</small>`}</div>`; }).join('')}</div><p class="hint">${t('Each pillar also stands for a stretch of your life; the bars show how much push you have in each.')}</p></div>`;
  };
  const draw = () => { $('#pillars').innerHTML = store.get('fullChart') === true && !gated() ? fullHtml() : simple(); $$('#pillars [data-gz]').forEach((x) => x.addEventListener('click', () => { location.hash = `#/sign/${byGz(x.dataset.gz).slug}`; })); $('#pillars [data-add]')?.addEventListener('click', () => editBirth('time')); };
  draw();
  $('#fullBtn').addEventListener('click', (e) => { if (gated()) return openGate('fullchart', t('Your full chart is ready.'), 'me'); const on = store.get('fullChart') !== true; store.set('fullChart', on); e.currentTarget.setAttribute('aria-expanded', String(on)); e.currentTarget.textContent = `${on ? t('Simple view') : t('Full chart')} ${on ? '▴' : '▾'}`; track('us_full_chart', { on }); draw(); });
  const p = you();
    const force = card.force || [];
    if (gated()) return shutChart(force);
    $('#elemsCard').innerHTML = `<div class="elems e5-card">${elCycle(force)}
      <div><p class="e5-run"><b>${card.strong ? t('You run strong') : t('You run gentle')}</b>${helpButton('elementsHelp', t('What does this mean?'), 'e5-q')}</p>
        <p class="label e5-l">${t('What fuels you')}</p><div class="fuels e5-fuels">${(card.lucky || []).map((x) => { const n = WX[x], e = S.C.elements[n]; return `<div class="fuel e5-fuel" style="--c:${e.color}"><img class="e5-ic" src="art/luck/el-${n.toLowerCase()}.webp" alt="" width="52" height="52"><div><b>${t(n)}</b><p>${e.fuels}</p></div></div>`; }).join('')}</div></div></div>`;
    $('#elementsHelp').onclick = () => openHelp(t('Your elements'), `<p>${esc(card.strong ? S.C.strength.strong : S.C.strength.weak)}</p>`);
    $('#elemsCard').insertAdjacentHTML('beforeend', `<button class="btn ghost block" id="shareFive" style="margin-top:14px">${t('Share')}</button>`);
    $('#shareFive').addEventListener('click', () => {
      const bars = force.map((f) => ({ label: t(WX[f.el] || f.el), pct: f.pct, color: S.C.elements[WX[f.el] || f.el]?.color || '#999' })).filter((b) => b.pct > 0).sort((a, b) => b.pct - a.pct);
      const mix = bars.map((b) => `${b.label} ${b.pct}%`).join(zh ? '、' : ', ');
      shareImage(() => drawCardPublic({ art: art(p), el: elOf(p), kicker: t('My five elements'), title: signName(p), sub: card.strong ? t('You run strong') : t('You run gentle'),
        meta: t('Fuels me: {els}', { els: (card.lucky || []).map((x) => t(WX[x])).join(zh ? '、' : ', ') }), bars, body: '', cta: t("What's your mix?") }),
        'flowday-elements.jpg', 'elements', { link: shareLink(`s/${p.slug}`, 'elements'), slug: p.slug, text: t("I'm {sign}: {mix}. What's your mix?", { sign: zh ? signName(p) : aSign(p), mix }) });
    });
    if (!reduced()) requestAnimationFrame(() => $('#elemsCard .penta-wrap')?.classList.add('go'));
    else $('#elemsCard .penta-wrap')?.classList.add('go');
    decades(ch);
    years(ch);
}
// years: a row of ten years around now (each a sign with its role to you), the chosen year's theme and how it meets your chart, then its twelve months
function years(ch) {
  const box = $('#yearsSec'); if (!box) return;
  const now = new Date().getFullYear(); yearSel = yearSel || now;
  const list = Array.from({ length: 10 }, (_, i) => now - 2 + i);
  const PIL = [t('Year'), t('Month'), t('Day'), t('Hour')], AREA = [t('family and roots'), t('work and the outside world'), t('you and your partner'), t('plans and the next generation')];
  const draw = () => {
    const y = yearSel, gz = gzOfYear(y), ten = shishen(ch.dm, gz[0]), tone = toneOf(ch, gz), th = theme(ten, tone, `${y}-07-01`);
    const rels = ch.natalZhi.map((z, i) => ({ i, r: relOf(gz[1], z) })).filter((x) => x.r);
    const ys = GAN.indexOf(gz[0]) % 5, first = (ys * 2 + 2) % 10; // the Tiger month's stem follows the year's stem
    const months = Array.from({ length: 12 }, (_, k) => { const mg = GAN[(first + k) % 10] + ZHI[(2 + k) % 12]; return { k, mg, tone: toneOf(ch, mg), ten: shishen(ch.dm, mg[0]) }; });
    box.innerHTML = `<div class="sec-h"><h2 class="h3">${t('Year by year')}</h2></div>${zh ? '' : `<p class="small sec-lede">${t('How each year treats you. Green years carry you; rose years ask you to pace yourself.')}</p>`}
      <div class="yrow" id="yrow">${list.map((yy) => { const g = gzOfYear(yy), tn = toneOf(ch, g); return `<button class="ychip tone-${tn}${yy === y ? ' on' : ''}${yy === now ? ' now' : ''}" data-y="${yy}"><small>${yy}</small>${zh ? `<b>${g}</b>` : `<b class="lat">${polEl(STEM(g[0]))}</b><em>${g}</em>`}<span>${esc(tenName(shishen(ch.dm, g[0])))}</span></button>`; }).join('')}</div>
      <div class="card ydetail"><p class="label">${y} · ${zh ? `${gz} · ` : ''}${polEl(STEM(gz[0]))}${y === now ? ` · ${t('this year')}` : ''}</p>
        <h3 class="h3">${esc(S.C.life.years[ten][0])}</h3><p class="small yline">${esc(S.C.life.years[ten][1])}</p>
        ${zh ? '' : rels.length ? `<p class="small ytone tone-${rels[0].r === 'clash' ? 'ji' : 'xi'}"><i></i>${rels[0].r === 'clash' ? t('Expect change around {area}.', { area: AREA[rels[0].i] }) : t('Extra support around {area}.', { area: AREA[rels[0].i] })}</p>` : ''}
        ${zh ? '' : `<details class="ymore"><summary>${t('More about {year}', { year: y })}</summary>`}
        <p class="small ytone tone-${tone}"><i></i>${esc(tenName(ten))} · ${tone === 'xi' ? t('a tailwind for you.') : tone === 'ji' ? t('a year to pace yourself.') : t('a steady year.')}</p>
        <div class="dodont"><div><p class="label">✓ ${t('Make room for')}</p><ul>${th.do.map((v) => `<li>${esc(v)}</li>`).join('')}</ul></div><div class="no"><p class="label">~ ${t('Go gently with')}</p><ul>${th.dont.map((v) => `<li>${esc(v)}</li>`).join('')}</ul></div></div>
        ${rels.length ? `<div class="yrels">${rels.map((x) => `<p class="${x.r}"><b>${x.r === 'clash' ? t('Clashes with your {p} pillar', { p: PIL[x.i] }) : t('Bonds with your {p} pillar', { p: PIL[x.i] })}</b> · ${x.r === 'clash' ? t('expect change around {area}.', { area: AREA[x.i] }) : t('support around {area}.', { area: AREA[x.i] })}</p>`).join('')}</div>` : ''}
        <p class="label" style="margin-top:14px">${t('Month by month')}</p>
        <div class="mrow">${months.map((m) => `<span class="mchip tone-${m.tone}"><small>${new Date(2000, (m.k + 1) % 12, 1).toLocaleString(LOCALE, { month: 'short' })}</small>${zh ? `<b>${m.mg}</b>` : `<i></i>`}</span>`).join('')}</div>
        <p class="hint">${t('Each month starts around the solar term near the 4th–8th. Green fuels you, rose asks you to pace yourself.')}</p>${zh ? '' : '</details>'}</div>`;
    $$('#yrow [data-y]').forEach((b) => b.addEventListener('click', () => { yearSel = +b.dataset.y; draw(); }));
    const on = $('#yrow .on'); if (on) $('#yrow').scrollLeft = on.offsetLeft - ($('#yrow').clientWidth - on.clientWidth) / 2;
  };
  draw();
}

// ---------- living guide: food, body and movement from your elements; the way into Home Harmony ----------
function lifeTab(box, ch, card) {
  const L = S.C.life, xi = (ch.xi || []).map((i) => EL[i]), ji = (ch.ji || []).map((i) => EL[i]);
  const ji1 = [...ji].sort((a, b) => (card.force?.find((f) => WX[f.el] === b)?.pct || 0) - (card.force?.find((f) => WX[f.el] === a)?.pct || 0))[0];
  // one card per element to top up, its mascot (the same as the circle on Your chart) on top: what to eat and why, care, movement.
  // Swiped on a phone, side by side on a computer; the last card is what to have less of
  const col = (e) => S.C.elements[e].color, pic = (e) => `<img src="art/luck/el-${e.toLowerCase()}.webp" alt="" width="96" height="96">`;
  box.innerHTML = `<div class="lvb"><p class="lvb-lede">${t('The elements to top up, one card each.')}</p><div class="lvb-deck">${xi.map((e, i) => `<article class="lvb-card" style="--c:${col(e)}">
      <div class="lvb-top"><span class="lvb-n">${i + 1}/${xi.length}</span>${pic(e)}<b>${t(e)}</b><span class="lvb-tags">${esc(L.tags[e])}</span></div>
      <div class="lvb-sec"><i>${t('Eat')}</i><p>${esc(L.foods[e])}</p></div>
      <p class="lvb-why">${esc(L.why[e])}</p>
      <div class="lvb-sec"><i>${t('Care')}</i><p>${esc(L.body[e])}</p></div>
      <div class="lvb-sec"><i>${t('Move')}</i><p>${esc(L.move[e])}</p></div></article>`).join('')}
      ${ji1 ? `<article class="lvb-card lvb-less" style="--c:#d9644f"><div class="lvb-top">${pic(ji1)}<b>${t('Less of')}</b><span class="lvb-tags">${t(ji1)} · ${esc(L.tags[ji1])}</span></div>
        <p class="lvb-much">${t('Your {el} is already strong ({pct}% of your five). More of it tips you off balance, so go easy on what feeds it.', { el: t(ji1), pct: card.force?.find((f) => WX[f.el] === ji1)?.pct ?? '' })}</p>
        <div class="lvb-sec"><i>${t('Eat')}</i><p>${esc(L.easy[ji1])}</p></div>
        <p class="lvb-why">${esc(L.easyWhy[ji1])}</p></article>` : ''}</div>
      <p class="hint">${esc(L.disclaimer)}</p></div>`;
}

// ---------- your footprints: what you've done in Flow Day, each opening its history ----------
async function trailTab(box) {
  box.innerHTML = loading(240);
  let f; try { f = await api('GET', 'me/footprint'); } catch (e) { box.innerHTML = failed(e.message); return; }
  if (!$('#meBody') || tab !== 'trail') return;
  const tiles = [
    ['days', f.days, t('days together'), '#/recap', f.streak > 1 ? t('{n} in a row', { n: f.streak }) : ''],
    ['friends', f.friends, t('friends'), '#/friends'],
    ['lots', f.lots, t('oracle lots drawn'), '#/oracle'],
    ['asks', f.asks, t('questions asked'), '#/oracle'],
    ['pouches', f.pouches, t('luck pouches'), '#/oracle?tab=grow'],
    ['deeds', f.deeds, t('kind acts'), '#/oracle?tab=grow'],
    ['calm', f.calm, t('calm minutes'), '#/oracle?tab=grow'],
    ['moods', f.moods, t('moods logged'), '#/recap'],
    ['ratings', f.ratings, t('days rated'), '#/recap'],
  ];
  box.innerHTML = `<div class="trail">${f.since ? `<p class="small trail-since">${t('With Flow Day since {date}', { date: fmt(f.since, 'md') })}</p>` : ''}
    <div class="trailgrid">${tiles.map(([k, n, label, href, sub]) => `<a class="ttile" href="${href}" data-k="${k}"><b data-n="${n}">0</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</a>`).join('')}</div>
    <a class="card recap-link" href="#/recap"><span>✦</span><div><b>${t('Your month')}</b><p class="small">${t('Your days, moods and best moments this month')}</p></div><small>›</small></a>
    <div class="card linklist me-links"><a href="#/lockscreen">${t('Living lock screen')} <small>›</small></a>${plusHidden() ? '' : `<a href="#/plus">${t('Membership')} <small>›</small></a>`}</div></div>`;
  $$('.ttile [data-n]').forEach((b) => countUp(b, +b.dataset.n, 600));
}
// the ten-year cycles: a row to scroll, this one in the middle, and a line on what it means
function decades(ch) {
  const box = $('#decadesSec'); if (!box) return;
  const birthYear = +(S.me?.user.birth?.date || S.guest?.birth?.date || '').slice(0, 4), year = new Date().getFullYear();
  if (!ch.gender || !ch.dayuns?.length) {
    box.innerHTML = `<div class="sec-h"><h2 class="h3">${t('Your ten-year cycles')}</h2></div><div class="card row-link" style="grid-template-columns:1fr auto"><p class="small" style="margin:0;color:var(--ink-2)">${t('Every ten years the backdrop of your life shifts to a new sign. Add your sex at birth to see yours — it sets the direction of the cycles.')}</p><button class="btn sm ghost" id="addSex">${t('Add')}</button></div>`;
    $('#addSex').addEventListener('click', () => editBirth('sex'));
    return;
  }
  const list = ch.dayuns.slice(0, 8), now = list.find((c) => year >= c.startYear && year <= c.endYear) || list[0], np = byGz(now.gz);
  const ten = shishen(ch.dm, now.gz[0]), tone = toneOf(ch, now.gz);
  box.innerHTML = `<div class="sec-h"><h2 class="h3">${t('Your ten-year cycles')}</h2></div>
    <div class="decades" id="decs">${list.map((c) => { const cp = byGz(c.gz), on = c === now; return `<a class="decade${on ? ' now' : ''}" href="#/sign/${cp.slug}"><img src="${art(cp)}" alt="" loading="lazy"><b>${t('Age {from}–{to}', { from: c.startYear - birthYear, to: c.endYear - birthYear })}</b><span${on ? ' class="tag2"' : ''}>${on ? `${t('Now')} · ` : ''}${signName(cp)}</span><span>${c.startYear}–${c.endYear}</span></a>`; }).join('')}</div>
    <p class="nowline"><b>${t('Now: {sign}, {from}–{to}.', { sign: signName(np), from: now.startYear, to: now.endYear })}</b> ${esc(S.C.decades[ten] || '')} <span class="small">${tenName(ten)} · ${tone === 'xi' ? t('a tailwind for you.') : tone === 'ji' ? t('asks more of you.') : t('neutral for you.')}</span></p>`;
  const el = $('#decs .now'); if (el) $('#decs').scrollLeft = el.offsetLeft - ($('#decs').clientWidth - el.clientWidth) / 2;
}
// the five elements as a pentagon: each point pulled out by its share
// your five elements on the old cycle: fire at the top, then earth, metal, water, wood. Each one's little figure is sized by its share;
// the green arrows round the outside are "feeds" (wood feeds fire …), the red star inside is "checks" (wood checks earth …)
const CYC = ['Fire', 'Earth', 'Metal', 'Water', 'Wood'];
function elCycle(force) {
  const pct = Object.fromEntries(force.map((f) => [WX[f.el], f.pct])), v = (e) => pct[e] || 0, hi = Math.max(1, ...EL.map(v)), lo = Math.min(...EL.map(v));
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
  const dots = CYC.map((e, i) => { const [x, y] = pos(i), r = rad(e), c = S.C.elements[e].color, top = v(e) === hi, low = v(e) === lo && lo < hi;
    const w = Math.round(r * 2.3), lab = `${top ? '♛ ' : ''}${t(e)} ${v(e)}%`, lw = Math.round(lab.length * (zh ? 9 : 7) + 14), ly = y + r * 0.92;
    return `<g class="cy-el${low ? ' low' : ''}" style="--c:${c};--d:${(i * 0.09).toFixed(2)}s;transform-origin:${f(x)}px ${f(y)}px">
      <circle class="cy-halo" cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${c}" fill-opacity="${low ? 0 : 0.13}" stroke="${c}" stroke-width="${low ? 1.6 : 0}" ${low ? 'stroke-dasharray="4 3"' : ''}/>
      <image href="art/luck/el-${e.toLowerCase()}.webp" x="${f(x - w / 2)}" y="${f(y - w / 2 - r * 0.12)}" width="${w}" height="${w}" class="cy-pic"/>
      <rect x="${f(x - lw / 2)}" y="${f(ly - 9)}" width="${lw}" height="18" rx="9" class="cy-pill" fill="${low ? 'var(--card)' : c}" stroke="${c}" stroke-width="1.2"/>
      <text class="cy-lab" x="${f(x)}" y="${f(ly + 0.5)}" fill="${low ? c : '#fff'}">${lab}</text>
      ${low ? `<text class="cy-tag" x="${f(x)}" y="${f(y - w / 2 - r * 0.12 - 3)}" fill="${c}">${t('Short')}</text>` : ''}</g>`; }).join('');
  return `<div class="cy penta-wrap"><svg viewBox="0 0 360 362" role="img" aria-label="${esc(EL.map((e) => `${t(e)} ${v(e)}%`).join(', '))}">
    <defs><marker id="cyG" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#4f9a6a"/></marker><marker id="cyR" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#d45a4a"/></marker></defs>
    ${checks}${feeds}${dots}</svg>
    <p class="cy-key"><span class="g">${t('Outer arrows: each feeds the next')}</span><span class="r">${t('Inner star: each keeps another in check')}</span></p></div>`;
}

// ---------- all 60 signs ----------
export function pageSixty() {
  const mine = you();
  view().innerHTML = `<div class="page wide nature-atlas"><p class="label">${t('Five elements · ten families · sixty portraits')}</p><h1 class="display">${t('Find a little of yourself in nature.')}</h1><p class="lede">${t('Explore each element’s yin and yang expressions.')}${zh ? '' : ' '}${mine ? t('Your portrait is marked.') : t('Your birthday reveals your own portrait.')}</p><div class="nature-filters" aria-label="${t('Filter by element')}"><button aria-pressed="true" data-element="all">${t('All 60')}</button>${EL.map(e => `<button aria-pressed="false" data-element="${e}">${t(e)}</button>`).join('')}</div><div id="natureFamilies"></div></div>`;
  const draw = element => {
    $('#natureFamilies').innerHTML = Object.entries(S.C.stems).filter(([, s]) => element === 'all' || s.element === element).map(([key, s]) => `<section class="nature-atlas-family"><p class="label">${t(s.element)} · ${t(s.polarity)}</p><h2 class="h1">${esc(polEl(s))} · ${esc(s.image)}</h2><p class="muted">${esc(s.familyIntro)}</p><div class="grid">${S.C.pillars.filter(x => x.stem === key).map(x => `<a href="#/sign/${x.slug}"${mine?.slug === x.slug ? ' class="mine"' : ''}><img src="${art(x)}" alt="${esc(x.name)}" loading="lazy" width="1536" height="1024"><div class="nm">${esc(x.name)}</div><div class="sub">${mine?.slug === x.slug ? `${t('Your portrait')} · ` : ''}${esc(x.focus)}</div></a>`).join('')}</div></section>`).join('');
  };
  const filters = $$('[data-element]'), families = $('#natureFamilies');
  const select = (element) => {
    filters.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.element === element)));
    draw(element);
  };
  filters.forEach(b => b.addEventListener('click', () => select(b.dataset.element)));
  // Store the position on this history entry only. Opening a new gallery still starts at All 60.
  families.addEventListener('click', e => {
    if (!e.target.closest('a')) return;
    const element = $('[data-element][aria-pressed=true]').dataset.element;
    history.replaceState({ ...history.state, gallery: { element, y: scrollY } }, '');
  });
  const saved = history.state?.gallery;
  select(saved?.element || 'all');
  if (saved) requestAnimationFrame(() => { if (families.isConnected) scrollTo(0, saved.y); });
}

// ---------- a sign, for anyone: #/sign/slug ----------
export function pageSign(slug, reveal) {
  const p = bySlug(slug); if (!p) { location.hash = '#/'; return; }
  const mine = you()?.slug === slug, s = stemOf(p), today = pillarOf(localDay()), has = !!you();
  view().innerHTML = `<div class="page wide sign${reveal ? ' reveal' : ''}" style="${elStyle(elOf(p))}">
    <div class="left"><div class="art"><img src="${art(p)}" alt="${esc(p.name)}" width="720" height="720"></div></div>
    <div class="right after"><div class="sign-name" style="margin-top:16px"><p class="label">${mine ? t('Your nature portrait') : today.slug === slug ? t('Today’s nature portrait') : t('Nature portrait')}</p>
        <h1 class="display">${esc(p.name)}</h1><p class="poetic">${esc(p.focus)}</p>
        <div class="chips">${chipEl(elOf(p), polEl(s))}</div></div>
      ${portraitIdentity(p)}<p class="intro">${esc(p.intro)}</p>
      <div class="chips" style="margin-top:14px">${s.traits.map((x) => `<span class="chip">${x}</span>`).join('')}</div>

      <div class="btns">${mine ? `<button class="btn block" id="shareSign">${t('Share')}</button><a class="btn ghost block" href="#/today">${t('Back to my day')}</a>` : `<a class="btn block" href="${has ? '#/today' : '#/'}">${has ? t('Back to my day') : t('Find your sign')}</a>`}</div>
      ${mine ? `<section class="yf" id="yourFive" aria-label="${t('Your five elements')}">${loading(200)}</section>` : ''}</div>${familyExplorer(p)}</div>`;
  wireFamily(view(), p);
  if (mine) yourFive();
  $('#shareSign')?.addEventListener('click', () => shareSign(p));
}

// your own portrait page: your five-element mix across all four pillars (same card as the You page)
async function yourFive() {
  try {
    const td = S.today && S.today.date === localDay() ? S.today : await data.today(localDay());
    const box = $('#yourFive'); if (!box) return;
    S.today = td;
    const card = td.card, en = (x) => WX[x] || x, force = Object.fromEntries((card.force || []).map((f) => [en(f.el), f.pct])), lucky = (card.lucky || []).map(en), mine = en(card.element);
    box.innerHTML = `<p class="label">${t('Your five elements')}</p><h2 class="h3 yf-h">${t('How your energy is spread')}</h2>
      <div class="yf-axis" role="img" aria-label="${EL.map((e) => `${t(e)} ${force[e] || 0}%`).join(zh ? '，' : ', ')}">${EL.filter((e) => force[e]).map((e) => `<i style="flex:${force[e]};background:${S.C.elements[e].color}">${force[e] >= 12 ? `${force[e]}%` : ''}</i>`).join('')}</div>
      <ul class="yf-legend">${EL.map((e) => `<li class="${e === mine ? 'me' : ''}${force[e] ? '' : ' none'}"><i style="background:${S.C.elements[e].color}"></i>${t(e)} <b>${force[e] || 0}%</b></li>`).join('')}</ul>
      <p class="yf-keys"><em class="you">${t('You')}</em> ${t(mine)}<span>·</span><em class="fuel">${t('Fuels you')}</em> ${lucky.map((x) => t(x)).join(zh ? '、' : ', ')}</p>
      <p class="hint yf-note">${t('From all four pillars of your birth, not just your day sign.')}${card.noTime ? (zh ? '' : ' ') + t('{button} for a sharper mix.', { button: `<button class="linkbtn" id="yfTime" type="button">${t('Add your birth time')}</button>` }) : ''}</p>`;
    $('#yfTime')?.addEventListener('click', () => editBirth('time'));
    if (!reduced()) requestAnimationFrame(() => box.classList.add('go')); else box.classList.add('go');
  } catch (e) { $('#yourFive') && ($('#yourFive').innerHTML = failed(e.message)); }
}

// ---------- how Flow Day works ----------
export function pageHow() {
  const sec = (h, p) => `<h3 class="h3">${h}</h3><p>${p}</p>`;
  view().innerHTML = `<div class="page how"><p class="label" style="margin-top:6px">${t('How Flow Day works')}</p><h1 class="display" style="font-size:clamp(36px,9vw,50px)">${t('An old calendar,')}${zh ? '' : ' '}<em>${t('read for you.')}</em></h1>
    ${sec(t('60 signs, one for every day'), t('For over 3,000 years the Chinese calendar has named every day with one of 60 signs. Each sign joins one of ten "stems" (Wood, Fire, Earth, Metal or Water, in a Yang and a Yin form) with one of twelve animals. After 60 days the cycle starts again.'))}
    ${sec(t('Your sign'), t('Your sign is the sign of the day you were born. Your year, month and hour of birth have signs too — together they are your four pillars, and they decide how much of each element you carry.'))}
    ${sec(t('How a day treats you'), t('Each day\'s sign meets yours. The classical "Ten Gods" name the ten ways two stems can meet — Structure, Support, Opportunity, Competition and so on — and whether the day\'s element fuels you or drains you. Harmonies and clashes with your other pillars add or take away points. That gives the score, the level (Excellent to Low-key), and the theme.'))}
    <details class="how-glossary"><summary>${t('For BaZi readers: our names for the Ten Gods')}</summary><table>${['正印','偏印','比肩','劫财','食神','伤官','正财','偏财','正官','七杀'].map((k) => `<tr><td><b>${esc(S.C.relationshipRoles[k].short)}</b></td><td>${esc(S.C.tenGods[k][1])}</td><td>${hz(k)}</td></tr>`).join('')}</table></details>
    ${sec(t('Hours, months and best days'), t('Every two-hour block has its own sign, scored the same way — that\'s your best hours. The best-day finder scores the days ahead for what you\'re planning and sets aside days that clash with your chart or that the old almanac marks as wrong for it.'))}
    ${sec(t('Ten-year cycles'), t('Your life also moves through signs, one every ten years, counted from your month of birth. Their direction depends on your sex at birth and your year sign.'))}
    ${sec(t('The Daily Oracle'), t('The oracle follows the temple ritual: draw one of 100 lots, then toss two moon blocks — one up and one down means yes. Its verses are rewritten in English for today.'))}
    ${sec(t('What it is and isn\'t'), t('Flow Day is for reflection and fun. It\'s a way to notice your days, not a prediction and not advice. Every evening you can rate how the day really went; over time you\'ll see how often it matches.'))}
    <div class="btns"><a class="btn block" href="${you() ? '#/today' : '#/'}">${you() ? t('Back to my day') : t('Find your sign')}</a></div></div>`;
}

// ---------- terms and privacy (text in legal.js) ----------
export function pageLegal(kind) {
  const L = legal(t), [title, all] = L[kind] || L.terms;
  // the iOS app doesn't describe paying on the website, and with nothing for sale it doesn't describe paying at all
  const skip = [...(iosApp() ? [t('Paying on the website')] : []), ...(plusHidden() ? [t('Flow Day Signature'), t('App Store purchases')] : [])];
  const parts = all.filter(([h]) => !skip.includes(h));
  const body = parts.map(([h, p]) => `${h ? `<h3 class="h3">${h}</h3>` : ''}<p>${p}</p>`).join('\n    ');
  view().innerHTML = `<div class="page legal"><p class="label" style="margin-top:6px">${t('Last updated {date}', { date: fmt(LEGAL_UPDATED, 'long') })}</p><h1 class="display" style="font-size:clamp(36px,9vw,50px)">${title}</h1>${body}</div>`;
}

// ---------- the month in three lines: written from what you logged (kind acts, lots, calm minutes, moods, plans) ----------
// The server asks the AI and keeps the lines; until they're written the card says so and checks back.
// If the AI is off or fails, the lines are put together here from the same counts.
function fallbackLines(f) {
  const one = f.deed ? t('You wrote down “{deed}” this month. Small things like that are what a month is made of.', { deed: f.deed })
    : f.calm ? t('You gave yourself {n} quiet minutes this month, and they added up.', { n: f.calm })
    : f.lots ? t('You drew {n} lots this month and kept asking honest questions.', { n: f.lots })
    : t('You came back on {n} days this month. Showing up is its own kind of care.', { n: f.opened });
  const two = f.burned ? t('You let a Lower lot go instead of carrying it. That takes more strength than it looks.')
    : f.mood ? t('“{mood}” came up most this month. Noticing it is already a way of looking after it.', { mood: S.C.moods[f.mood] || f.mood })
    : f.plans ? t('You planned {n} things ahead. You like to give your days a shape.', { n: f.plans })
    : t('You kept a rhythm of your own, even on uneven days.');
  const ends = [t('Not every day has to be a good one. Every day you showed up for still counts.'), t('Slow days still carry you forward.'), t('Keep the small promises. They keep you, too.')];
  return [one, two, ends[(f.opened + f.deeds) % ends.length]];
}
// The lines come as a sealed letter: tap to open, then they arrive one by one; the last one is the keepsake.
// Opening is remembered per month and wording, so a new letter (the month moved on) seals itself again.
const markQuotes = (s) => esc(s).replace(/(“[^”]{1,80}”|«[^»]{1,80}»|「[^」]{1,80}」)/g, '<mark>$1</mark>');
const l3Key = (r, lines) => `l3.${r.month}.${lang}.${[...lines.join('|')].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7).toString(36)}`;
function envelopeHtml(x, name) {
  const seal = `<span class="l3-seal" aria-hidden="true"><img src="${art(you())}" alt=""></span>`;
  if (x.status === 'few') return `<div class="l3-env l3-blank"><div class="l3-flap"></div><p class="l3-to">${t('A letter from your {month}', { month: name })}</p><p class="l3-sub">${t('Your letter starts with a few small things. Log a kind act, a mood or a lot, and it will begin.')}</p><div class="l3-acts"><a class="linkbtn" href="#/today">${t('Go to Today')} ›</a></div></div>`;
  if (x.status === 'writing') return `<div class="l3-env l3-writing"><div class="l3-flap"></div><span class="l3-pen" aria-hidden="true">✎</span><p class="l3-to">${t('Your letter is being written…')}</p><p class="l3-sub">${t('It takes about a minute. It will be waiting for you here.')}</p></div>`;
  return `<button class="l3-env l3-sealed" id="l3Open" type="button"><div class="l3-flap"></div>${seal}<p class="l3-to">${t('A letter from your {month}', { month: name })}</p><p class="l3-sub">${x.count ? t('Written from {n} things you did this month.', { n: x.count }) : ''}</p><span class="l3-tap">${t('Tap to open')}</span></button>`;
}
function letterHtml(lines, next, kept) {
  return `<div class="l3-letter">${lines.slice(0, 2).map((l) => `<div class="l3-line"><p class="l3-say">${markQuotes(l)}</p></div>`).join('')}
    <div class="l3-line l3-keep" style="--keep-art:url('${art(you())}')"><p class="l3-role">${t('Take this into {month}', { month: next })}</p><p class="l3-gold">${markQuotes(lines[2])}</p>
      <div class="l3-keepacts"><button class="l3-heart${kept ? ' on' : ''}" id="l3Keep" type="button" aria-pressed="${!!kept}"><span aria-hidden="true">${kept ? '♥' : '♡'}</span> ${t('This is me')}</button><button class="linkbtn" id="l3Share" type="button">${t('Share')}</button></div></div></div>`;
}
async function drawLines(r, name) {
  const box = $('#lines3'); if (!box) return;
  const next = MONTHS[r.m % 12];
  let x, tries = 0;
  const get = async () => { try { x = await api('GET', `recap/lines?month=${r.month}&lang=${lang}`); } catch { x = { status: 'fallback', facts: null }; } };
  await get();
  while (x.status === 'writing' && tries++ < 45 && $('#lines3') === box) { box.innerHTML = envelopeHtml(x, name); await new Promise((ok) => setTimeout(ok, 4000)); await get(); }
  if ($('#lines3') !== box) return;
  if (x.status === 'writing' || (x.status === 'fallback' && !x.facts)) x = { status: 'fallback', facts: { opened: r.opened, deeds: r.deeds, deed: null, calm: 0, lots: r.lots, burned: 0, mood: r.moods?.[0]?.key || null, plans: 0 } };
  const note = $('#l3Note');
  note.hidden = true;
  $('#askForLetter')?.remove();
  if (x.canOptIn) {
    S.me.user.aiPermissions.recap = false;
    const opt = document.createElement('button');
    opt.className = 'btn ghost block'; opt.id = 'askForLetter';
    opt.textContent = t('Write a letter with OpenAI');
    opt.onclick = async () => {
      if (!await allowAI('recap') || !box.isConnected) return;
      opt.remove();
      await drawLines(r, name);
    };
    note.after(opt);
  }
  track('us_recap_lines', { status: x.status });
  if (x.status === 'few') { box.innerHTML = envelopeHtml(x, name); return; }
  const lines = x.status === 'ready' ? x.lines : fallbackLines(x.facts), key = l3Key(r, lines);
  note.textContent = x.status === 'ready' ? t('Written by AI from what you logged this month.') : t('Put together from what you logged this month.');
  const open = (slow) => {
    box.innerHTML = letterHtml(lines, next, store.get(key + '.kept'));
    note.hidden = false;
    const parts = $$('.l3-line', box);
    if (slow && !reduced()) parts.forEach((el, i) => { el.classList.add('l3-in'); el.style.animationDelay = `${0.35 + i * 1.5}s`; });
    $('#l3Keep').onclick = (e) => {
      const on = !store.get(key + '.kept'); store.set(key + '.kept', on);
      e.currentTarget.classList.toggle('on', on); e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.firstChild.textContent = on ? '♥' : '♡';
      if (on) { buzz(); track('us_recap_line_kept'); }
    };
    $('#l3Share').onclick = () => shareImage(() => drawCardPublic({ art: art(you()), el: elOf(you()), kicker: t('My {month}', { month: name }), title: '', sub: '', meta: t('{sign} on Flow Day', { sign: signName(you()) }), body: lines[2], cta: t('What would your month say?') }), 'flowday-month-line.jpg', 'recap-line', { link: shareLink(`s/${you().slug}`, 'recap-line'), slug: you().slug, text: lines[2] });
  };
  if (store.get(key)) return open(false);
  box.innerHTML = envelopeHtml(x, name);
  $('#l3Open').onclick = () => {
    store.set(key, 1); track('us_recap_letter_open', { status: x.status });
    const env = $('.l3-env', box);
    if (reduced()) return open(true);
    env.classList.add('l3-opening'); buzz(); setTimeout(() => open(true), 650);
  };
}

// ---------- your month: #/recap ----------
export async function pageRecap(month) {
  view().innerHTML = `<div class="page">${loading(420)}</div>`;
  let r;
  try { r = await api('GET', 'recap' + (month ? `?month=${month}` : '')); } catch (e) { view().innerHTML = `<div class="page">${failed(e.message)}</div>`; return; }
  const name = MONTHS[r.m - 1];
  const counts = {}; (r.moods || []).forEach((m) => { const k = m.key || m.mood; counts[k] = (counts[k] || 0) + (m.n || 1); });
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const best = r.best && r.best.day ? r.best : null, prev = new Date(r.y, r.m - 2, 1), next = new Date(r.y, r.m, 1);
  const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  view().innerHTML = `<div class="page recap" style="${elStyle(elOf(you()))}">
    <div class="monthbar rc-bar"><p class="label">${r.inProgress ? t('So far this month') : t('Looking back')}</p><span class="rc-mons">${r.first && ym(prev) < r.first ? '' : `<a class="rc-mon" href="#/recap?m=${ym(prev)}" aria-label="${t('Previous month')}">‹ ${zh ? MONTHS[prev.getMonth()] : MONTHS[prev.getMonth()].slice(0, 3)}</a>`}${r.inProgress ? '' : `<a class="rc-mon" href="#/recap?m=${ym(next)}" aria-label="${t('Next month')}">${zh ? MONTHS[next.getMonth()] : MONTHS[next.getMonth()].slice(0, 3)} ›</a>`}</span></div>
    <h1 class="display">${t('Your {month}', { month: name })}</h1>
    <div class="card stats" style="margin-top:16px"><a><b data-n="${r.opened}">0</b><span>${t('days opened')}</span></a><a><b data-n="${r.longest}">0</b><span>${t('days in a row')}</span></a><a><b data-n="${r.notes}">0</b><span>${t('moods logged')}</span></a></div>
    <div class="sec"><div id="lines3"><div class="skeleton" style="height:190px;border-radius:18px"></div></div><small class="l3-note" id="l3Note" hidden></small></div>
    ${best || top || r.match?.rated >= 3 ? `<div class="card linklist" style="margin-top:16px">
      ${best ? `<a href="#/today?d=${best.day}"><span>${t('Strongest day')}</span><small>${fmt(best.day, 'md')} · ${best.score} ›</small></a>` : ''}
      ${top ? `<div class="setrow moodrow"><span>${t('Moods this month')}</span><div class="moodpills">${Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => { const m = (r.moods || []).find((x) => (x.key || x.mood) === k); return `<span style="--ml:${m?.light || 'var(--soft)'}">${esc(S.C.moods[k] || k)} <b>${n}</b></span>`; }).join('')}</div></div>` : ''}
      ${r.match?.rated >= 3 ? `<div class="setrow"><span>${t('How often Flow Day matched')}</span><small>${t('{pct}% · {matched} of {rated}', { pct: Math.round(r.match.match / r.match.rated * 100), matched: r.match.match, rated: r.match.rated })}</small></div>` : ''}
    </div>` : ''}
    <button class="btn block" id="recapShare" style="margin-top:18px">${t('Share')}</button></div>`;
  $$('[data-n]').forEach((x) => countUp(x, +x.dataset.n, 800));
  drawLines(r, name);
  $('#recapShare').addEventListener('click', () => sharePair({ art: art(best ? pillarOf(best.day) : you()), el: elOf(you()), kicker: t('My {month}', { month: name }), title: t('{days} days with Flow Day', { days: r.opened }), sub: t('{sign} on Flow Day', { sign: signName(you()) }), meta: best ? t('Strongest day: {day}', { day: fmt(best.day, 'md') }) : 'Flow Day', body: r.longest > 1 ? t('{n} days in a row.', { n: r.longest }) : t('Every day reads differently. See how yours go.') }, { kind: 'recap', link: shareLink(`s/${you().slug}`, 'recap'), slug: you().slug, text: t('My month on Flow Day.') }));
  track('us_recap');
}

// ---------- the living lock screen: #/lockscreen ----------
export async function pageLockscreen() {
  view().innerHTML = `<div class="page lockscreen">${loading(420)}</div>`;
  let token;
  try { token = (await api('GET', 'us/wallpaper-link')).token; } catch (e) { view().innerHTML = `<div class="page">${failed(e.message)}</div>`; return; }
  store.set('lsPromo', 1);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const url = `${location.origin}${location.pathname.replace(/us\/(index\.html)?$/, '')}api/us/wallpaper/${token}.jpg?tz=${encodeURIComponent(tz)}&w=${Math.round(screen.width * (devicePixelRatio || 1))}&h=${Math.round(screen.height * (devicePixelRatio || 1))}`; // sized to this phone's screen
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  view().innerHTML = `<div class="page lockscreen" style="${elStyle(elOf(you()))}">
    <p class="label" style="margin-top:6px">${t('Living lock screen')}</p><h1 class="display" style="font-size:clamp(34px,9vw,48px)">${t('Wake up to')}${zh ? '' : ' '}<em>${t('your day.')}</em></h1>
    <p class="lede">${t('Every morning your lock screen becomes the day\'s painting, with your level and best hours. Set it up once.')}</p>
    <div class="phone"><img src="${url}&v=${Date.now()}" alt="${t('Today\'s lock screen')}"><div class="clock"><b>9:41</b><span>${new Date().toLocaleDateString(LOCALE, { weekday: 'long', month: 'long', day: 'numeric' })}</span></div></div>
    <div class="sec"><div class="sec-h"><h2 class="h3">${ios ? t('On your iPhone (one minute)') : t('On iPhone')}</h2></div>
      <ol class="steps">
        <li>${t('Copy your personal link')}<button class="btn block" id="copyWall" style="margin-top:8px">${t('Copy my lock screen link')}</button></li>
        <li>${t('Open the <b>Shortcuts</b> app → <b>Automation</b> → <b>+</b> → <b>Time of Day</b>: 7:00 AM, <b>Daily</b>, and choose <b>Run Immediately</b>.')}</li>
        <li>${t('Add the action <b>Get Contents of URL</b> and paste your link.')}</li>
        <li>${t('Add the action <b>Set Wallpaper</b> (or <b>Set Wallpaper Photo</b>), choose <b>Lock Screen</b>, and turn off <b>Show Preview</b>.')}</li>
        <li>${t('Tap <b>Done</b>. Tomorrow at 7 your lock screen repaints itself.')}</li>
      </ol></div>
    <div class="sec"><div class="sec-h"><h2 class="h3">${t('Android, or just today')}</h2></div><a class="btn ghost block" href="${url}" download="flowday-today.jpg" id="dlWall">${t('Download today\'s lock screen')}</a>
      <p class="hint">${t('Your link only opens this daily image — never your birthday, calendar or plans. It\'s set to your time zone ({tz}); if you move or travel for a while, copy it again.', { tz: esc(tz) })}</p>
      <button class="linkbtn" id="resetWall">${t('Reset my link')}</button></div></div>`;
  $('#copyWall').addEventListener('click', async () => { try { await navigator.clipboard.writeText(url); toast(t('Link copied')); } catch { prompt(t('Copy this link'), url); } track('us_lock_copy'); });
  $('#dlWall').addEventListener('click', () => track('us_lock_download'));
  $('#resetWall').addEventListener('click', async () => {
    if (!confirm(t('Make a new link? The old one stops working, so you will need to update your Shortcut.'))) return;
    try { await api('POST', 'us/wallpaper-link/reset'); toast(t('New link ready — copy it into your Shortcut')); pageLockscreen(); } catch (e) { toast(e.message); }
  });
  track('us_lock_view');
}
