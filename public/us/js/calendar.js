// Calendar: the month at a glance. Each day is one of three cups (full = honey, half = soft, refill = rose stripes)
// with its score; tapping a day opens its full reading on Today. Below: the month's shine days and
// cozy days side by side, then Plan — pick what you're planning, the best-day finder offers three days, save one.
import { shareImage, drawCardPublic } from './share.js';
import { $, $$, esc, S, api, data, track, toast, buzz, reduced, localDay, fmt, parse, ymd, WEEK, WEEK_MIN, monthTitle, pillarOf,
  level, theme, toneOf, hourRange, loading, failed, elStyle, elOf, you, bestHour, openSheet, closeSheet, t, zh, shareLink, art } from './core.js';
import { needAccount } from './onboard.js';

const view = () => $('#view');
let month = null, selDay = null, cal = null, owner = '', range = '1m';
const CUPS = ['full', 'half', 'low'];
const cup = (c) => S.C.energyCups[c];
const cupOf = (k) => CUPS.find((c) => cup(c).levels.includes(k)) || 'half';
// "A job interview" → "Job interview"
const short = (v) => { const s = v.replace(/^(A|An) /, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
const lower = (v) => v.charAt(0).toLowerCase() + v.slice(1);
const padDay = (s) => (s ? s.split('-').map((v, i) => (i ? v.padStart(2, '0') : v)).join('-') : s);
const withDay = (pl) => (pl ? { ...pl, date: padDay(pl.date) } : pl);
const SEP = zh ? '，' : ', ';
const iso3 = (p) => `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;

// #/calendar?t=面试 opens Plan with an activity already chosen (from the Oracle or Today)
export function pageCalendar(want) {
  const today = localDay();
  const who = JSON.stringify([S.me?.user.id || 'guest', S.me?.user.birth || S.guest?.birth, today]);
  if (who !== owner) { owner = who; month = null; selDay = null; }
  month = month || today.slice(0, 7);
  view().innerHTML = `<div class="page split calpage" style="${elStyle(elOf(you()))}">
    <div class="cols"><div class="sticky">
      <div class="calhead"><div><p class="eyebrow">${t('Calendar')}</p></div><button class="btn sm" id="planBtn">＋ ${t('Plan')}</button></div>
      <div class="monthbar"><button class="navbtn" aria-label="${t('Previous month')}" data-mv="-1">‹</button><h1 class="h1" id="mTitle"></h1><button class="navbtn" aria-label="${t('Next month')}" data-mv="1">›</button></div>
      <div class="cal" id="cal"></div>
      <div class="cal-cups" aria-label="${t('What the colors mean')}">${CUPS.map((c) => `<span class="k-${c}"><img src="${cup(c).art}" alt="" width="26" height="26">${esc(cup(c).note)}</span>`).join('')}</div>
    </div>
    <div class="stack"><div id="duo"></div><div id="planCta"></div><div id="plans"></div><p class="small cal-note">${t('Colors show how each day treats you, not lucky colors.')}</p></div></div>
  </div>`;
  $('#planBtn').addEventListener('click', () => planSheet());
  $$('[data-mv]').forEach((b) => b.addEventListener('click', () => { const [y, m] = month.split('-').map(Number), nd = new Date(y, m - 1 + +b.dataset.mv, 1); month = `${nd.getFullYear()}-${String(nd.getMonth() + 1).padStart(2, '0')}`; selDay = null; buzz(5); loadMonth(); }));
  ctaBox();
  loadMonth().then(() => { if (want && S.C.pickTypes[want]) planSheet(null, want); });
}

async function loadMonth() {
  const [y, m] = month.split('-').map(Number), first = `${month}-01`, n = new Date(y, m, 0).getDate(), lead = parse(first).getDay(), today = localDay();
  $('#mTitle').textContent = monthTitle(y, m);
  $('#cal').innerHTML = `${WEEK_MIN.map((w) => `<span class="wd">${w}</span>`).join('')}${'<span class="blank"></span>'.repeat(lead)}
    ${Array.from({ length: n }, (_, i) => { const d = `${month}-${String(i + 1).padStart(2, '0')}`; return `<button data-d="${d}" class="${d === today ? 'today' : d < today ? 'past' : ''}" style="--i:${i}"><span>${i + 1}</span><small>&nbsp;</small></button>`; }).join('')}`;
  $('#duo').innerHTML = loading(160);
  const asked = month;
  try { cal = await data.calendar(y, m); } catch (e) { $('#duo') && ($('#duo').innerHTML = failed(e.message)); return; }
  cal.plans = (cal.plans || []).map(withDay);
  if (!$('#cal') || asked !== month) return; // left the page, or moved to another month, while loading
  for (const x of cal.days) {
    const d = ymd(x), b = $(`#cal button[data-d="${d}"]`); if (!b) continue;
    b.classList.add('lv' + x.level.k, 'cup-' + cupOf(x.level.k));
    b.querySelector('small').textContent = x.score;
    if (x.lunar?.jieqi) b.classList.add('term');
    const mood = cal.moods?.filter((mm) => mm.d === x.d).pop();
    if (mood) { const c = cal.moodKit?.colors.find((cc) => cc.key === mood.color); b.insertAdjacentHTML('beforeend', `<em class="md" style="background:${document.documentElement.dataset.theme === 'dark' ? c?.dark : c?.light}"></em>`); }
    b.setAttribute('aria-label', t('{date}: {cup}, {level}, {score}', { date: fmt(d), cup: cup(cupOf(x.level.k)).name, level: level(x.level.k).word, score: x.score }));
    b.addEventListener('click', () => { selDay = d; markSel(); buzz(4); location.hash = `#/today?d=${d}`; });
  }
  markPlans();
  if (!reduced()) $('#cal').classList.add('paint');
  if (!selDay || !selDay.startsWith(month)) selDay = today.startsWith(month) ? today : `${month}-01`;
  markSel(); duoBox(); plansBox();
}
const dayData = (d) => cal?.days.find((x) => ymd(x) === d);
function markPlans() { const days = new Set((cal?.plans || []).map((p) => p.date)); $$('#cal button').forEach((b) => b.classList.toggle('plan', days.has(b.dataset.d))); }

// the selected day is only outlined; tapping a day opens it on Today
function markSel() { $$('#cal button').forEach((b) => b.classList.toggle('sel', b.dataset.d === selDay)); }

// ---------- shine days and cozy days, side by side ----------
function duoBox() {
  const box = $('#duo'); if (!box || !cal) return;
  const today = localDay(), ahead = cal.days.filter((x) => ymd(x) >= today), planned = new Set((cal.plans || []).map((p) => p.date));
  const pickN = (list, by) => list.sort(by).slice(0, 3).sort((a, b) => ymd(a).localeCompare(ymd(b)));
  const shine = pickN(ahead.filter((x) => x.level.k >= 4), (a, b) => b.score - a.score);
  const cozy = pickN(ahead.filter((x) => x.level.k <= 2), (a, b) => a.score - b.score);
  const tile = (x, kind) => { const d = ymd(x), dt = parse(d); return `<button class="tile" data-${kind}="${d}" aria-label="${fmt(d, 'full')}${SEP}${x.score}${planned.has(d) ? SEP + t('planned') : ''}"><span class="wd">${WEEK[dt.getDay()]}</span><b>${dt.getDate()}</b><span class="sc">${x.score}</span>${planned.has(d) ? '<i class="pin">✓</i>' : ''}</button>`; };
  box.innerHTML = `<h2 class="h3 sec-title">${t('This month for you')}</h2><div class="duo">
    <section class="mood hi"><img class="cupart" src="${cup('full').art}" alt=""><span class="tape">${t('Shine days')}</span><p>${t('Big moves, asks, launches')}</p><div class="tiles">${shine.map((x) => tile(x, 'shine')).join('') || `<p>${t('A steady month: any day works.')}</p>`}</div></section>
    <section class="mood lo"><img class="cupart" src="${cup('low').art}" alt=""><span class="tape">${t('Cozy days')}</span><p>${t('Rest, routine, catch up')}</p><div class="tiles">${cozy.map((x) => tile(x, 'cozy')).join('') || `<p>${t('None left this month.')}</p>`}</div></section></div>`;
  $$('[data-shine]', box).forEach((b) => b.addEventListener('click', () => { selDay = b.dataset.shine; markSel(); buzz(4); planSheet(selDay); }));
  $$('[data-cozy]', box).forEach((b) => b.addEventListener('click', () => { selDay = b.dataset.cozy; markSel(); buzz(4); toast(`${fmt(selDay, 'md')} · ${t('keep it light')}`); }));
}

function ctaBox() {
  const box = $('#planCta'); if (!box) return;
  box.innerHTML = `<div class="plancta"><b>${t('Something big coming up?')}</b><span>${t("Pick one. We'll find your shine day and best hour.")}</span>
    <div class="ctachips">${S.C.pickGroups.quick.filter((k) => S.C.pickTypes[k]).map((k) => `<button data-q="${k}">${esc(short(S.C.pickTypes[k]))}</button>`).join('')}</div>
    <button class="btn block" id="ctaPlan">＋ ${t('Plan something')}</button></div>`;
  $$('[data-q]', box).forEach((b) => b.addEventListener('click', () => planSheet(null, b.dataset.q)));
  $('#ctaPlan').addEventListener('click', () => planSheet());
}

function plansBox() {
  const box = $('#plans'); if (!box) return;
  const mine = (cal?.plans || []).filter((pl) => pl.date && pl.date >= localDay()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
  box.innerHTML = mine.length ? `<h2 class="h3 plans-h">${t('Your plans')}</h2><div class="stickers">${mine.map((pl) => `
    <div class="sticker" data-pid="${pl.id}"><a href="#/today?d=${pl.date}"><small>${fmt(pl.date, 'md')} · ${pl.hour != null ? hourRange(pl.hour) : t('All day')}</small><b>${esc(short(S.C.pickTypes[pl.type] || pl.name))}</b></a>
      ${pl.id != null ? `<button class="replan" aria-label="${t('Change the day or time of {what}', { what: esc(short(S.C.pickTypes[pl.type] || pl.name)) })}">✎</button><button class="unplan" aria-label="${t('Remove {what} on {date}', { what: esc(short(S.C.pickTypes[pl.type] || pl.name)), date: fmt(pl.date, 'md') })}">×</button>` : ''}</div>`).join('')}</div>` : '';
  $$('.unplan', box).forEach((b) => b.addEventListener('click', () => confirmRemove(b.closest('.sticker'))));
  $$('.replan', box).forEach((b) => b.addEventListener('click', () => moveSheet(+b.closest('.sticker').dataset.pid)));
}

// ---------- move a plan: the best days for it, or any day and time you like ----------
const SLOTS = [3, 4, 5, 6, 7, 8, 9, 10, 11]; // 5–7 AM … 9–11 PM
const when = (date, hour) => `${fmt(date, 'full')} · ${hour != null ? hourRange(hour) : t('Any time')}`;
function moveSheet(id) {
  const pl = cal?.plans?.find((x) => x.id === id); if (!pl) return;
  const name = short(S.C.pickTypes[pl.type] || pl.name), today = localDay();
  let touched = false;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Change your plan')}</p>
    <h2 class="h1">${t('Move {what}', { what: esc(lower(name)) })}</h2><p class="muted plan-note">${t('Now: {when}', { when: when(pl.date, pl.hour) })}</p>
    ${S.C.pickTypes[pl.type] ? `<p class="label plan-group">${t('Best days for it')}</p><div id="moveOpts"></div>` : ''}
    <p class="label plan-group">${t('Or pick a day and time')}</p>
    <div class="movepick"><input type="date" id="mvDate" min="${today}" value="${pl.date >= today ? pl.date : today}" aria-label="${t('Day')}">
      <select id="mvHour" aria-label="${t('Time')}"><option value="">${t('Any time')}</option>${SLOTS.map((i) => `<option value="${i}">${hourRange(i)}</option>`).join('')}</select></div>
    <p class="small" id="mvHint"></p>
    <button class="btn block" id="mvSave">${t('Save changes')}</button>`, 'plansheet');
  const sel = $('#mvHour');
  if (pl.hour != null && !SLOTS.includes(pl.hour)) sel.insertAdjacentHTML('beforeend', `<option value="${pl.hour}">${hourRange(pl.hour)}</option>`);
  sel.value = pl.hour != null ? String(pl.hour) : '';
  sel.addEventListener('change', () => { touched = true; });
  const hint = () => {
    const d = $('#mvDate').value, x = d && dayData(d);
    if (!x) { $('#mvHint').textContent = ''; return; }
    const b = bestHour(x).i;
    $('#mvHint').textContent = `${level(x.level.k).word} ${x.score} · ${t('best {h}', { h: hourRange(b) })}${x.level.k <= 2 ? ` · ${t('a cozy day, keep it light')}` : ''}`;
    if (!touched && d !== pl.date && SLOTS.includes(b)) sel.value = String(b);
  };
  $('#mvDate').addEventListener('change', hint); hint();
  $('#mvSave').addEventListener('click', () => { const d = $('#mvDate').value; if (!d || d < today) { toast(t('Pick a day from today on')); return; } movePlan(pl, d, sel.value === '' ? null : +sel.value); });
  if (S.C.pickTypes[pl.type]) moveOpts(pl);
}
async function moveOpts(pl) {
  const box = $('#moveOpts'); box.innerHTML = loading(80);
  let r; try { r = await data.pick(pl.type, '1m'); } catch (e) { if ($('#moveOpts')) box.innerHTML = failed(e.message); return; }
  if (!$('#moveOpts')) return;
  const list = r.picks.map((p) => ({ ...p, date: iso3(p) }));
  box.innerHTML = list.length ? list.map((p, i) => `<div class="planopt${p.date === pl.date ? ' top' : ''}"><img src="${cup(cupOf(p.level.k)).art}" alt="" width="40" height="40">
    <div><b>${fmt(p.date)}${p.hours?.[0] != null ? ` · ${hourRange(p.hours[0])}` : ''}</b><small>${level(p.level.k).word} ${p.score}${p.date === pl.date ? ` · ${t('your current day')}` : ''}</small></div>
    <button class="btn sm" data-mv="${i}">${t('Move here')}</button></div>`).join('') : `<p class="muted">${t('No clear standouts this month. Pick the day that suits you.')}</p>`;
  $$('[data-mv]', box).forEach((b) => b.addEventListener('click', () => { const p = list[+b.dataset.mv]; movePlan(pl, p.date, p.hours?.[0] ?? null); }));
}
async function movePlan(pl, date, hour) {
  if (date === pl.date && hour === pl.hour) { closeSheet(); return; }
  try { await api('PUT', `plans/${pl.id}`, { date, hour }); } catch (e) { toast(e.message); return; }
  const x = dayData(date);
  cal.plans = cal.plans.map((q) => (q.id === pl.id ? { ...q, date, hour, ...(x ? { ssG: x.ssG, level: x.level, score: x.score } : {}) } : q));
  closeSheet(); buzz(10); track('us_plan_move', { type: pl.type });
  toast(t('Moved · {what}', { what: [short(S.C.pickTypes[pl.type] || pl.name), fmt(date, 'md'), hour != null ? hourRange(hour) : ''].filter(Boolean).join(SEP) }));
  selDay = date;
  if (!date.startsWith(month)) { month = date.slice(0, 7); await loadMonth(); return; }
  markPlans(); markSel(); duoBox(); plansBox();
}
// tap × → the sticker asks "Remove this plan?" in place; Remove deletes it, Keep puts it back
function confirmRemove(el) {
  const id = +el.dataset.pid, pl = cal?.plans?.find((x) => x.id === id); if (!pl) return;
  buzz(5);
  el.classList.add('asking');
  el.innerHTML = `<small>${t('Remove this plan?')}</small><b>${esc(short(S.C.pickTypes[pl.type] || pl.name))}</b><span class="ask"><button class="yes">${t('Remove')}</button><button class="no">${t('Keep')}</button></span>`;
  $('.no', el).addEventListener('click', plansBox);
  $('.yes', el).addEventListener('click', async () => {
    try { await api('DELETE', `plans/${id}`); } catch (e) { toast(e.message); return; }
    cal.plans = cal.plans.filter((x) => x.id !== id);
    track('us_plan_remove', { type: pl.type }); buzz(8); toast(t('Plan removed'));
    markPlans(); duoBox(); plansBox();
  });
  $('.yes', el).focus();
}

// ---------- Plan: what → three days to choose from (or one fixed day) → save ----------
function planSheet(date = null, type = null) {
  const x = date && dayData(date), low = x && x.level.k <= 2;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Plan something')}</p>
    <h2 class="h1">${date ? t("What's on {date}?", { date: fmt(date, 'md') }) : t('What are you planning?')}</h2>
    ${date ? `<p class="muted plan-note">${x ? `${level(x.level.k).word} ${x.score} · ${t('best {h}', { h: hourRange(bestHour(x).i) })}${zh ? '。' : '. '}` : ''}${low ? t('A cozy day: keep the plan simple and leave extra room.') : t('Pick one and it goes on your calendar.')}</p>`
      : `<div class="seg plan-range">${[['1m', t('Next 30 days')], ['3m', t('Next 3 months')]].map(([k, v]) => `<button data-r="${k}" aria-pressed="${range === k}">${v}</button>`).join('')}</div>`}
    ${S.C.pickGroups.groups.map(([g, ks]) => `<p class="label plan-group">${esc(g)}</p><div class="chips plan-types">${ks.filter((k) => S.C.pickTypes[k]).map((k) => `<button class="pill" data-pt="${k}" aria-pressed="${type === k}">${esc(short(S.C.pickTypes[k]))}</button>`).join('')}</div>`).join('')}
    <div id="planOpts"></div>`, 'plansheet');
  $$('#sheet [data-r]').forEach((b) => b.addEventListener('click', () => { range = b.dataset.r; $$('#sheet [data-r]').forEach((y) => y.setAttribute('aria-pressed', String(y === b))); const on = $('#sheet [data-pt][aria-pressed=true]'); if (on) findDays(on.dataset.pt); }));
  $$('#sheet [data-pt]').forEach((b) => b.addEventListener('click', () => {
    $$('#sheet [data-pt]').forEach((y) => y.setAttribute('aria-pressed', String(y === b))); buzz(5);
    if (date) savePlan(b.dataset.pt, date, x ? bestHour(x).i : null);
    else findDays(b.dataset.pt);
  }));
  if (type && !date) findDays(type);
}
let runId = 0;
async function findDays(type) {
  const id = ++runId, box = $('#planOpts'); if (!box) return;
  box.innerHTML = loading(120);
  let r;
  try { r = await data.pick(type, range); } catch (e) { if (id === runId && $('#planOpts')) box.innerHTML = failed(e.message); return; }
  if (id !== runId || !$('#planOpts')) return;
  track('us_pick', { type, range });
  const list = r.picks.map((p) => ({ ...p, date: iso3(p) }));
  if (!list.length) { box.innerHTML = `<p class="muted">${t('No clear standouts in this range. Pick the day that suits you best.')}</p>`; return; }
  box.innerHTML = `<p class="label plan-why">${t('Best days for {what}: days that clash with your chart are set aside first.', { what: esc(lower(S.C.pickTypes[type])) })}</p>${list.map((p, i) => {
    const h = p.hours?.[0], th = theme(p.ssG, toneOf(r.chart || cal?.chart, pillarOf(p.date).cn), p.date);
    return `<div class="planopt${i === 0 ? ' top' : ''}"><img src="${cup(cupOf(p.level.k)).art}" alt="" width="40" height="40">
      <div><b>${fmt(p.date)}${h != null ? ` · ${hourRange(h)}` : ''}</b><small>${i === 0 ? `${t('Top pick')} · ` : ''}${level(p.level.k).word} ${p.score} · ${esc(th.title)}</small></div>
      <button class="btn sm" data-save="${i}">${t('Choose')}</button></div>`; }).join('')}
    <button class="linkbtn plan-share" id="pickShare" type="button">${t('Send these days to someone')}</button>`;
  $('#pickShare').addEventListener('click', () => {
    const top = list[0], h = top.hours?.[0], what = lower(S.C.pickTypes[type]), dp = pillarOf(top.date);
    const when = `${fmt(top.date)}${h != null ? ` · ${hourRange(h)}` : ''}`;
    shareImage(() => drawCardPublic({ art: art(dp), el: elOf(you()), kicker: t('Best day for {what}', { what }), title: fmt(top.date, 'md'), sub: h != null ? hourRange(h) : level(top.level.k).word,
      meta: list.slice(1).map((p) => fmt(p.date, 'md')).join(zh ? '、' : ' · ') ? t('Also good: {days}', { days: list.slice(1).map((p) => fmt(p.date, 'md')).join(zh ? '、' : ' · ') }) : '',
      body: t('Flow Day picks the days that suit you for what you have planned.'), cta: t('When is your best day?') }), 'flowday-best-day.jpg', 'pick',
      { link: shareLink('', 'pick') + '#/calendar?t=' + encodeURIComponent(type), slug: dp.slug, text: t('My best day for {what}: {when}. Find yours on Flow Day.', { what, when }) });
  });
  $$('[data-save]', box).forEach((b) => b.addEventListener('click', () => { const p = list[+b.dataset.save]; savePlan(type, p.date, p.hours?.[0] ?? null); }));
}
async function savePlan(type, date, hour) {
  if (needAccount(t('Create a free account to save plans. They show here and in your phone calendar.'))) return;
  try {
    const r = await api('POST', 'plans', { name: S.C.pickTypes[type], type, date, hour, reason: '' });
    closeSheet(); buzz(10); track('us_plan_save', { type }); toast(t('Saved · {what}', { what: [short(S.C.pickTypes[type]), fmt(date, 'md'), hour != null ? hourRange(hour) : ''].filter(Boolean).join(SEP) }));
    if (cal) cal.plans = [...(cal.plans || []), withDay(r?.plan) || { name: S.C.pickTypes[type], type, date, hour }];
    if (!date.startsWith(month)) { month = date.slice(0, 7); selDay = date; await loadMonth(); return; }
    selDay = date; markPlans(); markSel(); duoBox(); plansBox();
  } catch (e) { toast(e.message); }
}
