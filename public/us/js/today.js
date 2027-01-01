import { readingWhy, bindRoleMap } from './reading-why.js';
import { mid } from './artsize.js';
// Today: the week strip and a swipeable card for the selected day. The first screen answers "how is today for me":
// today's sign meeting yours, the level and score (and where it sits in the week), best and easy hours, lucky colors,
// a 24-hour band (tap for the full dial), do and skip. Below: one Check in card (moods any time, the day's rating from 6 PM), your people, one tip, what's ahead.
// Yesterday's page waits at the top to be torn off — or ignored.
import { shareImage, drawCardPublic } from './share.js';
import { $, $$, esc, S, api, data, sfx, store, track, toast, buzz, reduced, countUp, localDay, addDays, fmt, parse, WEEK, MONTHS, t, zh, LOCALE, byGz, signName, art, elStyle, elOf, stemOf,
  level, theme, toneOf, toneWord, tenName, EL, pillarOf, whyList, hourRange, hourNow, ring, loading, failed, ymd, you, bestHour, worstHour, openSheet, closeSheet, openHelp, helpButton, shareLink, unmask } from './core.js';
import { needAccount, dayJoin, dayWhy } from './onboard.js';
import { gated, dayShut, openGate, wireJoin, LOCK } from './gate.js';
import { yearCard, yearAgain, playYear } from './yearcard.js';
import { bdayWhen, bdayKey, bdayOf, giftIdea } from './friends.js';
import { pouchName, timeLeft } from './luck.js';
import { askBoxHtml, bindAskBox } from './chat.js';
import { pushWidget } from './native.js';
import { mountPetMail, petStatus } from './petmail.js';
import { wearChip } from './wear.js';

const view = () => $('#view');
let strip = null, sel = null;

export async function pageToday(want) {
  const me = you();
  sel = want && Math.abs(parse(want) - parse(localDay())) < 864e5 * 300 ? want : localDay(); // without ?d= Today always opens on today
  if (gated()) sel = localDay(); // other days open with an account
  extrasHtml = null; extrasRun++;
  view().innerHTML = `<div class="page split today" style="${elStyle(elOf(me))}">
    <div class="cols"><div class="sticky">
      <div class="tdhead phead"><div><p class="eyebrow" id="tdKicker">${t('Today')}</p><h1 class="h1" id="tdTitle">${fmt(sel, 'full')}</h1></div>
</div><div id="petSlot"></div><div id="leafSlot"></div>
      <div class="week" id="week">${loading(56)}</div>
      <div class="cup-legend" aria-label="${t('What the tea cups mean')}">${CUPS.map((c) => `<span><img src="${cup(c).art}" alt="" width="24" height="24">${esc(cup(c).name)}<small>${esc(cup(c).note)}</small></span>`).join('')}</div>
      ${yearCard()}
      <div class="daywrap"><article class="daycard" id="daycard">${loading(460)}</article></div>${yearAgain()}
    </div>
    <div id="below" class="stack"><div id="dayUpdates" class="stack"></div></div></div>
  </div>`;
  playYear();
  try {
    const t = await data.today(localDay());
    if (!$('#daycard')) return; // left the page while loading
    S.today = t; strip = t.strip;
    if (S.me) S.me.p = byGz(t.chart.pillars[2]) || S.me.p; // local solar time can move the birth day across midnight
    if (!dayOf(sel)) { try { strip = await data.week(sel); } catch { sel = localDay(); strip = t.strip; } }
    renderWeek(); renderDay(false);
    if (S.me) mountPetMail($('#petSlot'));
    pushWidget();
    if (S.me) {
      accuracyChip(t.rate?.summary);
      const firstDay = new Date(S.me.user.createdAt).toDateString() === new Date().toDateString(); // nothing to tear on the day you joined
      if (t.fresh && t.prev && !firstDay && store.get('torn') !== t.date && !reduced()) leaf(t);
    } else if (store.get('guestSeen') !== localDay()) { store.set('guestSeen', localDay()); track('us_guest_today'); }
    extras();
  } catch (e) {
    if (e.status === 401) { location.hash = '#/signin'; return; }
    $('#daycard').innerHTML = failed(e.message);
  }
}


const dayOf = (date) => strip?.days.find((x) => x.date === date);
// your plans on a day (saved in Calendar), with how that hour treats you; tap one to change it in Calendar
const plansOn = (date) => (S.today?.plans || []).filter((pl) => pl.date === date).sort((a, b) => (a.hour ?? -1) - (b.hour ?? -1));
const planName = (pl) => { if (pl.custom) return pl.name; const v = S.C.pickTypes[pl.type] || pl.name || ''; const s = v.replace(/^(A|An) /, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
// the timed plans' numbers by hour, so the band can pin them
const pinsOn = (date) => { const pins = {}; let n = 0; for (const pl of plansOn(date)) if (pl.hour != null) (pins[pl.hour] ||= []).push(++n); return pins; };
function plansHtml(d, best) {
  const mine = plansOn(sel); if (!mine.length) return '';
  let n = 0;
  return `<p class="sec-title dplans-h"><span aria-hidden="true">✎</span> ${t('Your plans this day')}</p><div class="dplans">${mine.map((pl) => {
    const h = pl.hour != null ? d.hours.find((y) => y.i === pl.hour) : null;
    const note = !h ? '' : h.i === best.i ? `✦ ${t('Your best hours')}` : t('{level} hour', { level: level(h.level.k).word });
    return `<a class="dplan${h ? ' lv' + h.level.k : ''}" href="#/calendar"><b>${pl.hour != null ? `<em class="pin">${++n}</em>` : ''}${pl.hour != null ? hourRange(pl.hour) : t('All day')}</b><span>${esc(planName(pl))}</span>${h ? `<small><i class="lvdot"></i>${note}</small>` : ''}</a>`;
  }).join('')}</div>`;
}
// to-dos (no day yet): how many are open, and the one today suits, with a tap to do it today in your best hours
function todoHtml(best) {
  const td = S.today?.todo; if (!td?.open) return '';
  const fit = td.fit;
  return `<div class="dtodo"><a href="#/calendar?t=todo"><span aria-hidden="true">☐</span> ${t('To-do · {n}', { n: td.open })} <i>›</i></a>
    ${fit ? `<div class="dtodo-fit"><span>✦ ${t('Today suits: {what}', { what: `<b>${esc(planName(fit))}</b>` })}</span><button class="btn sm" id="todoToday" data-id="${fit.id}" data-hour="${best.i}">${t('Do it today')}</button></div>` : ''}</div>`;
}
// a friend's birthday within two weeks (members, from their Match Profiles), under the to-dos: whose, how soon and one gift
// that suits them. Tap it for their gift guide, make it a to-do, or dismiss it. It comes back five days before and on the
// day (bdayKey); once it is a to-do it only reminds, without offering the to-do again.
function bdayHtml() {
  const b = S.today?.bday; if (!b || store.get('bdayOff') === bdayKey(b)) return '';
  return `<div class="dtodo dbday"><button class="db-x" id="bdOff" aria-label="${t('Dismiss')}">×</button><a href="#/friends" id="bdOpen"><img src="art/luck/gift-box.webp" alt="" width="44" height="44"><span><b>${bdayWhen(b)}</b><small>${t('Gift idea: {idea}', { idea: giftIdea(b.want) })}</small></span></a>
    ${store.get('bdayTodo') === bdayOf(b) ? '' : `<div class="dtodo-fit"><span>${t('Don’t let it slip')}</span><button class="btn sm" id="bdTodo">${t('Add to my to-dos')}</button></div>`}</div>`;
}
function wireBday(card) {
  const b = S.today?.bday; if (!b) return;
  const off = () => store.set('bdayOff', bdayKey(b));
  $('#bdOpen', card)?.addEventListener('click', () => { store.set('giftOpen', b.kin); track('us_gift_from', { at: 'today' }); });
  $('#bdOff', card)?.addEventListener('click', () => { off(); track('us_bday_off'); $('.dbday', card).remove(); });
  $('#bdTodo', card)?.addEventListener('click', async () => {
    try { await api('POST', 'plans', { name: t('Gift for {name} · birthday {date}', { name: b.name, date: fmt(`2024-${String(b.m).padStart(2, '0')}-${String(b.d).padStart(2, '0')}`, 'md') }).slice(0, 60), custom: true, type: '', date: null }); }
    catch (e) { toast(e.message); return; }
    off(); store.set('bdayTodo', bdayOf(b)); buzz(10); track('us_bday_todo'); toast(t('Added to your to-dos')); pageToday(null);
  });
}
async function todoToday(b) {
  try { await api('PUT', `plans/${b.dataset.id}`, { date: localDay(), hour: +b.dataset.hour }); }
  catch (e) { toast(e.message); return; }
  buzz(10); track('us_todo_today'); toast(t('On today · {h}', { h: hourRange(+b.dataset.hour) })); pageToday(null);
}
// energy as a tea cup: full (good days), half (steady), refill (go gently); copy and art in content.json
const CUPS = ['full', 'half', 'low'];
const cup = (c) => S.C.energyCups[c];
const cupOf = (k) => CUPS.find((c) => cup(c).levels.includes(k)) || 'half';
// the day's lucky color tints its card; English names come from content.json
const luckStyle = (x) => { const h = x.luck?.[0]?.hex; return h ? `--luck:${h}` : ''; };
const luckName = (c) => S.C.luckyColors[c.hex.toUpperCase()] || t('Lucky color');
function renderWeek() {
  if (!$('#week')) return;
  const today = localDay();
  if (gated()) {
    $('#week').innerHTML = strip.days.map((x) => { const dt = parse(x.date), on = x.date === today, c = cupOf(x.day.level.k); return `<button data-d="${x.date}" class="${on ? `lv${x.day.level.k} cup-${c} on today` : 'shut'}" aria-label="${fmt(x.date)}${on ? '' : ' · ' + t('Opens with a free account')}"><span>${WEEK[dt.getDay()].slice(0, 3)}</span><b>${dt.getDate()}</b>${on ? `<img src="${cup(c).art}" alt="" width="34" height="34"><em>${x.day.score}</em>` : `<u>${LOCK}</u>`}</button>`; }).join('');
    $$('#week .shut').forEach((b) => b.addEventListener('click', () => openGate('week', t('See how each day of your week treats you.'))));
    return;
  }
  $('#week').innerHTML = strip.days.map((x) => { const dt = parse(x.date), c = cupOf(x.day.level.k); return `<button data-d="${x.date}" class="lv${x.day.level.k} cup-${c}${x.date === sel ? ' on' : ''}${x.date === today ? ' today' : ''}${plansOn(x.date).length ? ' plan' : ''}" style="${luckStyle(x)}" aria-label="${t('{date}: {cup}, {level}, {score} of 100', { date: fmt(x.date), cup: cup(c).name, level: level(x.day.level.k).word, score: x.day.score })}">
    <span>${WEEK[dt.getDay()].slice(0, 3)}</span><b>${dt.getDate()}</b><img src="${cup(c).art}" alt="" width="34" height="34"><em>${x.day.score}</em></button>`; }).join('');
  $$('#week button').forEach((b) => b.addEventListener('click', () => go(b.dataset.d, b.dataset.d > sel ? 1 : -1)));
}

let goId = 0;
async function go(date, dir) {
  const id = ++goId; // a newer move cancels a week still loading
  if (date === sel) return;
  buzz(6);
  if (!dayOf(date)) {
    let w;
    try { w = await data.week(date); } catch (e) { if (id === goId) toast(e.message); return; }
    if (id !== goId || !$('#daycard')) return;
    strip = w;
  }
  sel = date;
  renderWeek(); renderDay(true, dir);
}

function renderDay(animate, dir = 1) {
  if (!$('#daycard')) return; // left the page while loading
  const me = you(), today = localDay(), isToday = sel === today;
  const x = dayOf(sel), d = x.day, k = d.level.k, tone = x.line?.tone || toneOf(S.today?.chart, d.gz), th = theme(d.ssG, tone, sel), lv = level(k), dp = byGz(d.gz);
  $('#tdKicker').textContent = isToday ? t('Today') : sel === addDays(today, 1) ? t('Tomorrow') : sel === addDays(today, -1) ? t('Yesterday') : fmt(sel, 'md');
  $('#tdTitle').textContent = fmt(sel, 'full');
  const b = bestHour(d), w = worstHour(d);
  const now = isToday ? nowHour(d) : null;
  const summary = S.C.dailyRelationshipSummaries[d.ssG];
  // the focus speaks plainly; which elements meet is explained under Why
  const focusLine = summary.line.replace(/^[^.。]*\{dayElement\}[^.。]*\{yourElement\}[^.。]*[.。]\s*/, '').replaceAll('{dayElement}', t(elOf(dp))).replaceAll('{yourElement}', t(elOf(me)));
  const de = elOf(dp), ye = elOf(me), delta = (EL.indexOf(de) - EL.indexOf(ye) + 5) % 5;
  const bond = t(['Same element as your {ye}', 'Your {ye} feeds the {de}', 'Your {ye} shapes the {de}', '{de} shapes your {ye}', '{de} feeds your {ye}'][delta], { ye: t(ye), de: t(de) });
  const role = S.C.relationshipRoles[d.ssG];
  const c = cupOf(k), luck = x.luck || [];
  const card = $('#daycard');
  card.style.cssText = luckStyle(x);
  const h = isToday ? hung() : null;
  card.innerHTML = `
    <div class="dc-hero${h ? ' hashang' : ''}">
      <section class="dc-step dc-meet">
        <div class="dc-step-head"><p class="label">${isToday ? t('Today') : esc(fmt(sel, 'md'))} × ${t('You')}</p>
          <button class="luck-tape" data-luck aria-label="${t('Lucky colors: {c}', { c: luck.map((v) => esc(luckName(v))).join(zh ? '、' : ', ') })}">${luck.map((v) => `<i style="background:${v.hex}"></i>`).join('')}<span>${esc(luck[0] ? luckName(luck[0]) : '')}</span></button></div>
        <div class="meet-row">
          <a class="meet-who" href="#/sign/${dp.slug}" data-role="calendar-nature"><img class="dc-hero-art" src="${art(dp)}" alt="" width="1536" height="1024"><span><small>${isToday ? t('Today') : esc(fmt(sel, 'md'))}</small><b>${esc(dp.name)}</b></span></a>
          <span class="meet-arrow" aria-hidden="true">→</span>
          <a class="meet-who" href="#/sign/${me.slug}" data-role="birth-nature"><img src="${art(me)}" alt="" width="1536" height="1024"><span><small>${t('You')}</small><b>${esc(me.name)}</b></span></a>
        </div>
        <h3 class="meet-bond">${esc(bond)} · ${esc(tenName(d.ssG))}</h3>
      </section>
      <section class="dc-step day-relationship scoreline lv${k}">${h ? hangHtml(h) : ''}
        <div class="focus-top">${ring(d.score, 76, 7)}
          <div><p class="label">${isToday ? t('Today’s focus') : t('Focus for this day')}</p><h2 class="h1">${esc(summary.title)}</h2>${d.bonus ? `<p class="pz-plus" title="${esc(t('Base {base}, plus your pouch', { base: d.base }))} · ${esc(pouchName(d.bonus.design))}"><img src="art/luck/pouches/${d.bonus.design}.webp" alt="">${t('Pouch +{n}', { n: d.bonus.n })}</p>` : ''}</div></div>
        <p class="focus-line">${esc(focusLine)}</p>
        ${dayShut() ? '' : `<div class="glance">
          <button data-h="${b.i}" class="best"><span class="label">✦ ${t('Best hours')}</span><b>${hourRange(b.i)}</b></button>
          <button data-h="${w.i}"><span class="label">~ ${t('Go easy')}</span><b>${hourRange(w.i)}</b></button>
        </div>
        <div class="dodont"><div><p class="label">✓ ${t('Make room for')}</p><ul>${th.do.map((v) => `<li>${esc(v)}</li>`).join('')}</ul></div>
          <div class="no"><p class="label">~ ${t('Go gently with')}</p><ul>${th.dont.map((v) => `<li>${esc(v)}</li>`).join('')}</ul></div></div>`}
      </section>
      <div class="dc-hero-foot">${dayShut() ? '<span></span>' : helpButton('whyScore', t('Why this score and focus?'), 'why-btn')}
        <button class="iconbtn share-day" id="shareDay" aria-label="${t('Share')}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg></button></div>
    </div>
    ${dayShut() ? '' : `<div class="dc-body">
      <p class="sec-title moments"><span aria-hidden="true">◷</span> ${t('Your best moments')}</p>
      ${bandHtml(d.hours, isToday, pinsOn(sel))}
      ${now ? `<p class="day-hour-status lv${now.level.k}"><i class="lvdot"></i>${t('Right now for you · {level} hour', { level: level(now.level.k).word.toLowerCase() })}</p>` : ''}
      ${plansHtml(d, b)}
      ${isToday ? todoHtml(b) + bdayHtml() : ''}
    </div>`}`;
  $('#todoToday', card)?.addEventListener('click', (e) => todoToday(e.currentTarget));
  if (isToday) wireBday(card);
  if (animate && !reduced()) { card.classList.remove('in-l', 'in-r'); void card.offsetWidth; card.classList.add(dir > 0 ? 'in-r' : 'in-l'); }
  countUp(card.querySelector('[data-count]'), d.score, 800);
  card.querySelector('.why-btn')?.addEventListener('click', () => {
    buzz(5); track('us_why');
    const panel = openHelp(t('Why this score and focus?'), `<div class="why">${readingWhy(d, S.today.chart, me, dp, isToday)}</div>`);
    bindRoleMap(panel, S.today.chart, d);
  });
  $$('[data-h]', card).forEach((x2) => x2.addEventListener('click', () => dialSheet(d.hours, isToday, +x2.dataset.h)));
  if (!(isToday && S.me && wearChip(card.querySelector('[data-luck]')))) card.querySelector('[data-luck]').addEventListener('click', () => toast(t('A color palette inspired by today’s reading — wear what feels good to you.')));
  card.querySelector('.band')?.addEventListener('click', () => dialSheet(d.hours, isToday));
  if (!gated()) swipe(card);
  card.querySelector('#shareDay').addEventListener('click', () => shareDay(x, th, lv));
  renderBelow(x);
}

function swipe(card) {
  let x0 = null, y0 = null, dx = 0, lock = null;
  card.ontouchstart = (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; lock = null; card.style.transition = 'none'; };
  card.ontouchmove = (e) => {
    if (x0 == null) return;
    const ddx = e.touches[0].clientX - x0, ddy = e.touches[0].clientY - y0;
    if (!lock) lock = Math.abs(ddx) > Math.abs(ddy) + 4 ? 'x' : Math.abs(ddy) > 6 ? 'y' : null;
    if (lock !== 'x') return;
    dx = ddx; card.style.transform = `translateX(${dx * 0.9}px) rotate(${dx / 60}deg)`;
  };
  card.ontouchend = () => {
    if (x0 == null) return;
    card.style.transition = ''; card.style.transform = '';
    if (lock === 'x' && Math.abs(dx) > 70) go(addDays(sel, dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
    x0 = null;
  };
}
// on a computer: the arrow keys move between days
addEventListener('keydown', (e) => {
  if (!$('#daycard') || !strip || !$('#sheet').hidden || /input|textarea/i.test(document.activeElement?.tagName || '')) return;
  if (e.key === 'ArrowRight') go(addDays(sel, 1), 1); else if (e.key === 'ArrowLeft') go(addDays(sel, -1), -1);
});

// ---------- the hour band: 12 two-hour blocks from 5 AM, a marker at now ----------
const ORDER = [3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2];
function bandHtml(hours, isToday, pins = {}) {
  const by = Object.fromEntries(hours.map((h) => [h.i, h]));
  const n = new Date(), frac = ((n.getHours() + n.getMinutes() / 60 - 5 + 24) % 24) / 24;
  const nowH = isToday ? nowHour({ hours }) : null; // same "now" as the card below (after 11 PM it's tomorrow's first slot)
  return `<button class="band" aria-label="${t('Your hours — open the dial')}"><div class="bhead"><span>${t('Your hours')}</span><span>${nowH ? t('Now: {level}', { level: `<b>${level(nowH.level.k).word.toLowerCase()}</b>` }) : t('Tap to explore')}</span></div>
    <div class="segs">${ORDER.map((i) => `<i class="lv${by[i].level.k}${by[i].night ? ' night' : ''}${pins[i] ? ' pinned' : ''}">${pins[i] ? `<em class="pin">${pins[i].join('·')}</em>` : ''}</i>`).join('')}${isToday ? `<span class="now" style="left:${(frac * 100).toFixed(2)}%"></span>` : ''}</div>
    <div class="ticks"><span>${t('5 AM')}</span><span>${t('11 AM')}</span><span>${t('5 PM')}</span><span>${t('11 PM')}</span></div></button>`;
}

// ---------- the full 24-hour dial, in a sheet ----------
const R1 = 118, R0 = 86, CX = 130;
const pt = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [CX + r * Math.cos(a), CX + r * Math.sin(a)]; };
function arc(a0, a1) {
  const [x1, y1] = pt(a0, R1), [x2, y2] = pt(a1, R1), [x3, y3] = pt(a1, R0), [x4, y4] = pt(a0, R0);
  return `M${x1} ${y1} A${R1} ${R1} 0 0 1 ${x2} ${y2} L${x3} ${y3} A${R0} ${R0} 0 0 0 ${x4} ${y4}Z`;
}
function dialSheet(hours, isToday, start) {
  const segs = hours.map((h) => { const a = ((h.i * 2 - 1 + 24) % 24) * 15; return `<path class="seg lv${h.level.k} cup-${cupOf(h.level.k)}${h.night ? ' night' : ''}" data-i="${h.i}" d="${arc(a + 1, a + 29)}"/>`; }).join('');
  const labels = [[0, '12a'], [6, '6a'], [12, '12p'], [18, '6p']].map(([h, l]) => { const [x, y] = pt(h * 15, 74); return `<text x="${x}" y="${y + 4}">${t(l)}</text>`; }).join('');
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Your hours')}</h2><p class="muted" style="margin:0">${t('Drag the hand around the day.')}</p>
    <div class="dial" id="dial"><svg viewBox="0 0 260 260"><defs><pattern id="dialRefill" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" class="refill-a"/><rect width="4" height="8" class="refill-b"/></pattern></defs>${segs}${labels}<image id="dialCup" x="${CX - 30}" y="${CX - 30}" width="60" height="60" href="${cup('half').art}"/><g id="hand"><line x1="${CX}" y1="${CX - 36}" x2="${CX}" y2="${CX - R1 - 4}"/><circle cx="${CX}" cy="${CX - R1 - 4}" r="9"/></g></svg></div>
    <div class="dial-read" id="dialRead"></div>`);
  track('us_dial');
  const svg = $('#dial svg'), hand = $('#hand');
  let cur = -1;
  const setAngle = (deg, fromUser) => {
    if (!document.contains(svg)) return;
    hand.setAttribute('transform', `rotate(${deg} ${CX} ${CX})`);
    const h = (deg / 15 + 24) % 24, i = Math.floor(((h + 1) % 24) / 2);
    if (i === cur) return; cur = i;
    const x = hours.find((y) => y.i === i), w = (x.why || []).find((y) => /^时干/.test(y.t || '')) || null;
    const hc = cupOf(x.level.k); $('#dialCup').setAttribute('href', cup(hc).art);
    $('#dialRead').innerHTML = `<b>${hourRange(i)}</b><span class="dial-cup">${esc(cup(hc).name)} · ${t('{level} hour', { level: level(x.level.k).word })}</span>${x.ss ? `<p>${tenName(x.ss)} · ${toneWord(w && w.v >= 0 ? 'xi' : 'ji')}</p>` : ''}`;
    $$('#dial .seg').forEach((s) => s.classList.toggle('on', +s.dataset.i === i));
    if (fromUser) buzz(4);
  };
  const n = new Date(), deg0 = start != null ? ((start * 2 - 1 + 24) % 24) * 15 + 15 : isToday ? (n.getHours() + n.getMinutes() / 60) * 15 : 10 * 15;
  if (!reduced()) { const a = deg0 - 90, t0 = performance.now(); const step = (t) => { const k = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - k, 3); setAngle(a + 90 * e); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }
  else setAngle(deg0);
  const angleOf = (e) => { const r = svg.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; return ((Math.atan2(y, x) * 180 / Math.PI + 90) + 360) % 360; };
  let drag = false;
  svg.addEventListener('pointerdown', (e) => { drag = true; svg.setPointerCapture(e.pointerId); setAngle(angleOf(e), true); });
  svg.addEventListener('pointermove', (e) => { if (drag) setAngle(angleOf(e), true); });
  svg.addEventListener('pointerup', () => { drag = false; });
}

// ---------- below the card ----------
function renderBelow(x) {
  if (!$('#below')) return;
  const td = S.today, today = localDay(), isToday = sel === today;
  const night = isToday && (new Date().getHours() >= 18 || td?.rate?.today);
  const tm = td?.tomorrow, tmP = tm ? pillarOf(ymd(tm)) : null;
  // Keep the input (including focus and any unsent question) across check-ins and clock updates.
  const below = $('#below'), updates = $('#dayUpdates');
  const showAsk = isToday && (!S.me || td?.chat?.on);
  const ask = $('.askwrap', below);
  if (ask) ask.hidden = !showAsk;
  else if (showAsk) {
    updates.insertAdjacentHTML('beforebegin', `<div class="askwrap">${askBoxHtml('day')}</div>`);
  }
  if (gated()) {
    updates.innerHTML = `<div id="joinSlot">${dayJoin()}</div>${dayShut() ? '' : checkinHtml(td, night)}`;
    if (!$('#joinSlot').dataset.on) wireJoin($('#joinSlot'), dayWhy());
    if (!dayShut()) { wireTonight(); wireCheckin(td); }
    if (ask) return;
    $('.askwrap', below)?.before(updates); bindAskBox(below);
    return;
  }
  drawHung();
  updates.innerHTML = `
    ${isToday ? checkinHtml(td, night) : ''}
    <div id="peopleSlot"></div><div id="promoSlot"></div>
    <div class="ahead">
      ${isToday && tm ? `<button class="card" id="tmr"><p class="label">${t('Tomorrow')}</p><h3 class="h3 tm-cup"><img src="${cup(cupOf(tm.level.k)).art}" alt="${esc(cup(cupOf(tm.level.k)).name)}" width="26" height="26"> ${level(tm.level.k).word} · ${tm.score}</h3><p>${esc(theme(tm.ssG, toneOf(td.chart, tmP.cn), ymd(tm)).title)}</p></button>`
        : `<button class="card" id="backToday"><p class="label">${t('Back to')}</p><h3 class="h3">${t('Today')}</h3><p>${fmt(today, 'md')}</p></button>`}
      <a class="card" href="#/calendar"><p class="label">${t('Plan something')}</p><h3 class="h3">${t('Find your best day')}</h3><p>${t('Interview, date, launch…')}</p></a>
    </div>`;
  if (showAsk && !ask) { bindAskBox(below); if (S.me) petStatus(); }
  if (isToday) { wireTonight(); wireCheckin(td); }
  $('#tmr')?.addEventListener('click', () => { go(addDays(today, 1), 1); scrollTo({ top: 0, behavior: 'smooth' }); });
  $('#backToday')?.addEventListener('click', () => { go(today, -1); scrollTo({ top: 0, behavior: 'smooth' }); });
  if (extrasHtml != null) { $('#peopleSlot').innerHTML = extrasHtml.people; $('#promoSlot').innerHTML = extrasHtml.promo; wireExtras(); }
}

// ---------- the lucky pouch hanging on today's card for 24 hours, and one small thing to do with it; the day you hang it gets a few points (2, 3 for a season pouch, 5 for a special one) ----------
const hung = () => { const h = S.today?.luck?.hanging; return h && Date.parse(h.expiresAt) > Date.now() ? h : null; };
// any pouch can come down in its first few minutes: a holiday one, which hangs itself, goes to the shelf and can be hung again that day;
// the others are as if never hung (and their points go too). After that the button is gone
const canUndo = (h) => h && h.undoUntil && Date.parse(h.undoUntil) > Date.now();
async function takeDown(h) {
  if (!h) return;
  try { S.today.luck.hanging = (await api('POST', `amulets/${h.id}/down`)).hanging; track('us_luck_down', { design: h.design, kind: h.kind }); toast(h.kind === 'holiday' ? t('It’s on your shelf. You can hang it again today.') : t('It’s back on your shelf, unused.')); pageToday(sel === localDay() ? null : sel); } // the day's score loses the pouch's points, so reload it
  catch (e) { toast(e?.data?.error === 'too_late' ? t('It’s been hanging over 5 minutes, so it stays.') : t("Couldn't do that. Try again.")); }
}
const hangHtml = (h) => `<button type="button" class="pz-hang" aria-label="${esc(pouchName(h.design))}"><img src="art/luck/pouches/${h.design}.webp" alt=""><span>${timeLeft(h.expiresAt)}</span></button>`;
const pouchTip = (h) => {
  const P = S.C.pouches, x = dayOf(localDay()), f = P.focus[h.wish], best = x?.day ? bestHour(x.day) : null;
  return P.tips[h.design] || (f ? `${best ? f[0] + (zh ? '：' + hourRange(best.i) + '。' : ': ' + hourRange(best.i) + '. ') : ''}${f[1]}` : '');
};
const downHtml = (h) => (canUndo(h) ? `<button type="button" class="pz-down" title="${esc(t('Within 5 minutes of hanging'))}">${h.kind === 'holiday' ? t('Put it on the shelf') : t('Take it down')}</button>` : '');
// the card below the day: it can be closed (kept per pouch, on this device); the pouch itself keeps hanging, and a tap on it opens the same words
function hungHtml(h) {
  if (store.get('pouchShut') === h.id) return '';
  return `<div class="card pz-today"><button type="button" class="pz-shut" aria-label="${t('Close')}">×</button>
    <div class="pz-row"><img src="art/luck/pouches/${h.design}.webp" alt=""><div><b>${h.kind === 'holiday' ? t('Your {name} is here for the day', { name: esc(pouchName(h.design)) }) : t('Your {name} is with you', { name: esc(pouchName(h.design)) })}</b><p>${esc(pouchTip(h))}</p>
    <div class="pz-acts"><button type="button" class="pz-write">${h.words ? t('See my blessing') : t('Write a blessing')}</button>${downHtml(h)}</div></div></div></div>`;
}
function drawHung() {
  $('#below .pz-today')?.remove();
  const h = sel === localDay() && !gated() ? hung() : null; if (!h) return;
  $('#below')?.insertAdjacentHTML('afterbegin', hungHtml(h));
  const c = $('#below .pz-today'); if (!c) return;
  $('.pz-shut', c).addEventListener('click', () => { store.set('pouchShut', h.id); c.remove(); toast(t('Tap the hanging pouch to open it again.')); });
  $('.pz-row', c).addEventListener('click', (e) => { if (!e.target.closest('.pz-down')) wordsSheet(h); }); // anywhere on the card; what was written only shows inside
  $('.pz-down', c)?.addEventListener('click', () => takeDown(h));
}
document.addEventListener('click', (e) => { const h = e.target.closest?.('.pz-hang') && hung(); if (h) wordsSheet(h); }); // the day card is redrawn often, so listen once here
// what you wrote on the hanging pouch: write it, change it, or clear it
function wordsSheet(h) {
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><img class="pz-big" src="art/luck/pouches/${h.design}.webp" alt=""><p class="pz-name">${esc(pouchName(h.design))}</p>
    <p class="lk-c small">${esc(pouchTip(h))}</p>
    <textarea class="input lk-text" id="pzText" maxlength="80" aria-label="${t('Write a blessing')}" placeholder="${t('A blessing for you, or for someone you love')}">${esc(h.words || '')}</textarea>
    <button class="btn block lk-btn" id="pzSave">${t('Save')}</button>
    <div class="pz-foot">${downHtml(h)}<a href="#/oracle?tab=grow">${t('My shelf')} ›</a></div>`, 'lkpanel pz-panel pz-wordsheet');
  $('.pz-wordsheet .pz-down')?.addEventListener('click', () => { closeSheet(); takeDown(h); });
  $('.pz-foot a').addEventListener('click', () => closeSheet());
  $('#pzSave').addEventListener('click', async () => {
    const b = $('#pzSave'), had = !!h.words; b.disabled = true;
    try {
      h.words = (await api('POST', `amulets/${h.id}/words`, { words: $('#pzText').value })).words;
      track('us_pouch_words', { design: h.design, edit: had, empty: !h.words }); closeSheet(); drawHung(); toast(h.words ? t('It’s in your pouch ✦') : t('Saved'));
    } catch { b.disabled = false; toast(t("Couldn't do that. Try again.")); }
  });
}

// ---------- check in: how you feel (any time, up to 3 moods and what's behind them) and, from 6 PM, how the day went ----------
// moods feed the calendar dots and the monthly recap; the evening rating shows how often Flow Day matches your days.
// After a check-in the picker folds away into today's notes, with "Add another check-in" to log again.
let ciOpen = null, ciSel = [], ciTags = [], ciNote = '';
const moodName = (k) => S.C.moods[k] || k;
function checkinHtml(td, night) {
  const kit = td.moodKit; if (!kit) return '';
  const CI = S.C.checkin, mine = (td.moods || []).filter((m) => m.day === localDay() && (m.moods?.length || m.mood));
  const dark = document.documentElement.dataset.theme === 'dark';
  const colorOf = (k) => { const m = kit.moods.find((x) => x.key === k), c = kit.colors.find((x) => x.key === (m?.color || k)); return dark ? c?.dark : c?.light; };
  const r = td.rate || {}, sm = r.summary || {}, acc = sm.rated >= 3 ? Math.round(sm.match / sm.rated * 100) : null;
  const open = ciOpen ?? !mine.length, full = mine.length >= kit.max, max = kit.picksMax || 1;
  const evening = !night ? '' : r.today
    ? `<p class="ci-done"><span aria-hidden="true">☾</span> ${t('You rated today {r}', { r: `<b>${S.C.ratings[r.today - 1].toLowerCase()}</b>` })} · ${acc != null ? t('Flow Day matched {p} of your days this month', { p: `<b>${acc}%</b>` }) : t('rate a few more evenings to see how often Flow Day matches')}<small>${t('Your own rating always counts over the moods you log.')}</small></p>`
    : `<div class="ci-night"><p class="ci-q"><span aria-hidden="true">☾</span> ${t('Before bed: how did today go?')}</p><div class="rate" role="radiogroup" aria-label="${t('How did today go?')}">${S.C.ratings.map((w, i) => `<button data-s="${i + 1}" class="lv${i + 1}" aria-label="${w}"><i></i>${w}</button>`).join('')}</div>
      <p class="hint ci-hint">${t('Your ratings show how often Flow Day gets your days right.')}</p></div>`;
  const entry = (m) => { const ks = m.moods?.length ? m.moods : [m.mood]; return `<div class="ci-entry"><span class="ci-dots">${ks.map((k) => `<i style="background:${colorOf(k)}"></i>`).join('')}</span><div><b>${ks.map(moodName).join(zh ? '、' : ', ')}</b><time>${new Date(m.createdAt).toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' })}</time>${m.note ? `<p>“${esc(m.note)}”</p>` : ''}${m.tags?.length ? `<div class="ci-tags">${m.tags.map((x) => `<span>${esc(CI.tags[x] || x)}</span>`).join('')}</div>` : ''}</div></div>`; };
  const btn = (k) => { const on = ciSel.includes(k); return `<button type="button" data-m="${k}" style="--mc:${colorOf(k)}" aria-pressed="${on}"${!on && ciSel.length >= max ? ' disabled' : ''}><i></i>${moodName(k)}</button>`; };
  const picker = full ? `<p class="hint ci-hint">${t("That's {n} check-ins today. Come back tomorrow.", { n: kit.max })}</p>` : open ? `
    <h3 class="h3 ci-h">${mine.length ? t('How do you feel now?') : t('How do you feel?')}</h3><p class="ci-sub">${t('Pick up to {n}.', { n: max })}</p>
    <p class="ci-group">${t('Feeling good')}</p><div class="moodrow">${CI.good.map(btn).join('')}</div>
    <p class="ci-group">${t('Feeling heavy')}</p><div class="moodrow">${CI.heavy.map(btn).join('')}</div>
    <div class="ci-more"${ciSel.length ? '' : ' hidden'}><p class="ci-why">${t("What's behind it?")} <span>${t('optional')}</span></p>
      <div class="ci-tagrow">${(kit.tags || []).map((x) => `<button type="button" data-t="${x}" aria-pressed="${ciTags.includes(x)}">${esc(CI.tags[x] || x)}</button>`).join('')}</div>
      <input class="input ci-note" id="ciNote" maxlength="${kit.noteMax}" placeholder="${t('A few words, if you like')}" value="${esc(ciNote)}"><p class="ci-cnt" id="ciCnt">${ciNote.length}/${kit.noteMax}</p></div>
    <button class="btn block ci-save" id="ciSave"${ciSel.length ? '' : ' disabled'}>${t('Save check-in')}</button>${mine.length ? `<button class="linkbtn ci-cancel" id="ciCancel" type="button">${t('Not now')}</button>` : ''}`
    : `<button class="btn ghost block ci-add" id="ciAdd" type="button">＋ ${t('Add another check-in')}</button>`;
  return `<div class="card checkin"><div class="sec-h" style="margin:0"><p class="label">${t('Check in')}</p><span class="small">${mine.length ? t('Logged {n}× today', { n: mine.length }) : ''}</span></div>
    ${evening}${mine.length ? `<div class="ci-entries">${mine.map(entry).join('')}</div>` : ''}${picker}</div>`;
}
function wireCheckin() {
  const again = () => renderBelow(dayOf(sel));
  $$('.checkin .moodrow button').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.m; ciSel = ciSel.includes(k) ? ciSel.filter((x) => x !== k) : [...ciSel, k]; buzz(6); again(); }));
  $$('.checkin .ci-tagrow button').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.t; ciTags = ciTags.includes(k) ? ciTags.filter((x) => x !== k) : [...ciTags, k]; again(); }));
  $('#ciNote')?.addEventListener('input', (e) => { ciNote = e.target.value; $('#ciCnt').textContent = `${ciNote.length}/${e.target.maxLength}`; });
  $('#ciAdd')?.addEventListener('click', () => { ciOpen = true; again(); });
  $('#ciCancel')?.addEventListener('click', () => { ciOpen = false; ciSel = []; ciTags = []; ciNote = ''; again(); });
  $('#ciSave')?.addEventListener('click', async () => {
    if (needAccount(t('Create a free account to keep your check-ins. They show up on your calendar.'))) return;
    $('#ciSave').disabled = true;
    try {
      const r = await api('POST', 'moods', { day: localDay(), moods: ciSel, tags: ciTags, note: ciNote.trim() });
      S.today.moods = r.moods; if (S.today.rate) S.today.rate.summary = r.summary;
      track('us_mood', { m: ciSel.join(','), tags: ciTags.length, note: !!ciNote.trim() }); buzz([10, 30, 10]); toast(t('Checked in ✿'));
      ciOpen = false; ciSel = []; ciTags = []; ciNote = ''; again();
    } catch (e) { $('#ciSave') && ($('#ciSave').disabled = false); toast(!zh && /[㐀-鿿]/.test(e.message) ? t("Couldn't save that. Try again.") : e.message); }
  });
}
function wireTonight() {
  $$('.rate button').forEach((b) => b.addEventListener('click', async () => {
    if (needAccount(t('Create a free account to rate your days — over time you see how often Flow Day gets them right.'))) return;
    buzz(10); b.classList.add('on');
    try { const r = await api('POST', 'ratings', { day: localDay(), score: +b.dataset.s, note: '' }); S.today.rate = { ...(S.today.rate || {}), today: +b.dataset.s, summary: r.summary }; track('us_rate', { s: +b.dataset.s }); renderBelow(dayOf(sel)); }
    catch (e) { toast(e.message); }
  }));
}

// ---------- share my day ----------
function shareDay(x, th, lv) {
  const d = x.day, dp = byGz(d.gz), best = bestHour(d);
  shareImage(() => drawCardPublic({ art: art(dp), el: elOf(you()), kicker: sel === localDay() ? t('My day') : fmt(sel, 'md'), title: `${lv.word} · ${d.score}`, sub: th.title,
    meta: t('{date} · best {h}', { date: fmt(sel, 'full'), h: hourRange(best.i) }), body: th.line }), `flowday-${sel}.jpg`, 'today',
    { link: shareLink(`s/${dp.slug}`, 'today'), slug: dp.slug, text: sel === localDay() ? t("My day on Flow Day: {level} · {score}. What's yours today?", { level: lv.word, score: d.score }) : t('{date} on Flow Day: {level} · {score}. How does it look for you?', { date: fmt(sel, 'md'), level: lv.word, score: d.score }) });
}

// ---------- yesterday's page: pull it down (or tap) to tear it off ----------
function leaf(td) {
  const p = td.prev, date = ymd(p), dp = byGz(p.gz);
  $('#leafSlot').innerHTML = `<div class="leaf" id="leaf" role="button" tabindex="0" aria-label="${t("Tear off yesterday's page")}">
    <div class="n">${p.d}</div><div><p><b>${t('Yesterday')}</b> · ${WEEK[parse(date).getDay()]}</p><p>${MONTHS[p.m - 1]} · ${signName(dp)}</p></div>
    <div class="pull"><img src="${art(dp)}" alt="" style="margin:0 0 4px auto"><span>↓</span> ${t('Tear off')}</div></div>`;
  const el = $('#leaf');
  let y0 = null, dy = 0;
  const tear = () => {
    store.set('torn', td.date); sfx('tear'); buzz(25); el.classList.add('gone'); track('us_tear');
    setTimeout(() => { $('#leafSlot') && ($('#leafSlot').innerHTML = ''); }, 550);
  };
  el.addEventListener('pointerdown', (e) => { y0 = e.clientY; dy = 0; el.setPointerCapture(e.pointerId); el.style.transition = 'none'; });
  el.addEventListener('pointermove', (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); el.style.transform = `translateY(${dy * 0.6}px) rotate(${dy / 40}deg)`; });
  el.addEventListener('pointerup', () => { if (y0 == null) return; y0 = null; el.style.transition = ''; if (dy > 50 || dy < 4) tear(); else el.style.transform = ''; });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') tear(); });
}

// ---------- trust: how often Flow Day matched your days (after 3 rated evenings) ----------
function accuracyChip(sm) {
  if (!sm || sm.rated < 3 || $('.acc')) return;
  const pct = Math.round(sm.match / sm.rated * 100);
  $('#tdKicker').insertAdjacentHTML('afterend', `<button class="chip acc" title="${t('From your evening ratings')}" style="margin:2px 0 4px">${t('{p}% match', { p: pct })}</button>`);
  $('.acc').addEventListener('click', () => toast(t('Flow Day matched {match} of the {rated} evenings you rated this month', { match: sm.match, rated: sm.rated })));
}

// ---------- your people today, and at most one tip a day ----------
// tips, in order: save your day (guests) → add to Home Screen (2nd day) → lock screen (3rd day) → invite a friend
let extrasHtml = null, extrasRun = 0, installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
async function extras() {
  const run = ++extrasRun; extrasHtml = null;
  let list = [];
  if (S.me) { try { list = (await api('GET', 'friends?brief=1')).list.filter((f) => f.today && f.pair); } catch {} }
  if (run !== extrasRun || !$('#daycard')) return;
  const name = (f) => (!f.noted && !zh && /[一-鿿]/.test(f.name) ? t('A friend') : unmask(f.name));
  let people = '';
  if (list.length) {
    const strong = list.filter((f) => f.today.them.k >= 4), both = list.filter((f) => f.today.them.k >= 4 && f.today.me.k >= 4);
    const line = both.length ? t('A strong day for you and {name} — do something together.', { name: esc(name(both[0])) }) : strong.length ? t('{name} is having a strong day — lean on them.', { name: esc(name(strong[0])) }) : t('A quiet day all round. Check in on someone.');
    people = `<a class="card people" href="#/friends"><div class="sec-h" style="margin:0"><h3 class="h3">${t('Your friends today')}</h3><span class="go">›</span></div>
      <div class="faces">${list.slice(0, 6).map((f) => `<span class="face lv${f.today.them.k}"><img src="${mid(f.pair.art)}" alt=""><i></i><em>${esc(name(f).slice(0, 8))}</em></span>`).join('')}</div><p class="small" style="margin:8px 0 0">${line}</p></a>`;
  }
  const days = new Set(store.get('days') || []); days.add(localDay()); store.set('days', [...days].slice(-30));
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone, ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const off = store.get('tipOff') || {};
  const tips = [
    [!S.me, 'save', `<div class="card promo dark" data-tip="save"><button class="x" aria-label="${t('Dismiss')}">×</button><h3 class="h3">${t('Keep your days')}</h3><p class="muted" style="margin:4px 0 12px;font-size:14px">${t("Create a free account to collect today's painting, log your mood and come back to your plans on any device.")}</p><div class="btnrow"><button class="btn sm" id="tipSave" style="background:#F2F1EE;color:#16151A;border-color:#F2F1EE">${t('Create a free account')}</button><a class="promo-signin" href="#/signin">${t('Sign in')}</a></div></div>`],
    [S.me && !standalone && days.size >= 2, 'a2hs', `<div class="card promo" data-tip="a2hs"><button class="x" aria-label="${t('Dismiss')}">×</button><h3 class="h3">${t('Add Flow Day to your Home Screen')}</h3><p class="muted" style="margin:4px 0 0;font-size:14px">${t('Open your day in one tap, like an app.')}</p>
      ${installEvt ? `<button class="btn sm" id="doInstall" style="margin-top:10px">${t('Add to Home Screen')}</button>` : ios ? `<ol class="steps"><li>${t('Tap {b} in Safari', { b: `<b>${t('Share')}</b>` })}</li><li>${t('Choose {b}', { b: `<b>${t('Add to Home Screen')}</b>` })}</li></ol>` : `<p class="small" style="margin:6px 0 0">${t('Browser menu → {a} or {b}.', { a: `<b>${t('Install app')}</b>`, b: `<b>${t('Add to Home screen')}</b>` })}</p>`}</div>`],
    [S.me && days.size >= 3 && !store.get('lsPromo'), 'lock', `<a class="card promo dark" data-tip="lock" href="#/lockscreen"><button class="x" aria-label="${t('Dismiss')}">×</button><h3 class="h3">${t('Your lock screen, repainted every morning')}</h3><p class="muted" style="margin:4px 0 0;font-size:14px">${t("Set it once — your phone wakes up to the day's painting and your best hours.")}</p></a>`],
    [S.me && !list.length, 'invite', `<div class="card promo" data-tip="invite"><button class="x" aria-label="${t('Dismiss')}">×</button><h3 class="h3">${t('See the painting you make with a friend')}</h3><p class="muted" style="margin:4px 0 10px;font-size:14px">${t('Every pair of signs has its own. Send your link — you both see yours.')}</p><a class="btn sm ghost" href="#/friends">${t('Invite a friend')}</a></div>`],
  ].filter(([ok, key]) => ok && off[key] !== localDay() && !(key !== 'save' && off[key] === 'never'));
  extrasHtml = { people, promo: tips[0]?.[2] || '' };
  if ($('#peopleSlot')) { $('#peopleSlot').innerHTML = extrasHtml.people; $('#promoSlot').innerHTML = extrasHtml.promo; wireExtras(); }
}
function wireExtras() {
  const tip = $('#promoSlot [data-tip]'); if (!tip) return;
  const key = tip.dataset.tip;
  tip.querySelector('.x').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const off = store.get('tipOff') || {}; off[key] = key === 'save' ? localDay() : 'never'; store.set('tipOff', off); if (key === 'lock') store.set('lsPromo', 1); tip.remove(); });
  $('#tipSave')?.addEventListener('click', () => needAccount());
  $('#doInstall')?.addEventListener('click', async () => { installEvt.prompt(); const r = await installEvt.userChoice.catch(() => null); track('us_install', { r: r?.outcome }); tip.remove(); });
  track('us_tip', { key });
}

// the two-hour slot happening now; after 11 PM that's tomorrow's first slot
function nowHour(d) {
  if (new Date().getHours() === 23) { const t = dayOf(addDays(localDay(), 1)); if (t) return t.day.hours.find((h) => h.i === 0); }
  return d.hours.find((h) => h.i === hourNow());
}
// keep the living painting and the band in step with the clock while Today is open
let lastSlot = hourNow();
setInterval(() => { // the pouch's countdown; it comes down when its 24 hours are over
  const el = $('.pz-hang'); if (!el) return;
  const h = hung(); if (h) el.querySelector('span').textContent = timeLeft(h.expiresAt); else { renderDay(false); $('.pz-today')?.remove(); }
  if (h && !canUndo(h)) $$('.pz-down').forEach((b) => b.remove()); // the undo window has closed
}, 30000);
setInterval(() => {
  const s = new Date().getHours() === 23 ? 'late' : hourNow();
  if (s === lastSlot) return; lastSlot = s;
  if ($('#daycard') && sel === localDay() && dayOf(sel)) renderDay(false);
}, 60000);
