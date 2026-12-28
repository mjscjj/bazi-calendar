// Calendar: the month at a glance. Each day is one of three cups (full = honey, half = soft, refill = rose stripes)
// with its score; tapping a day opens its full reading on Today. Below: the month's shine days and
// cozy days side by side, then Plan — pick what you're planning, the best-day finder offers three days, save one.
import { shareImage, drawCardPublic } from './share.js';
import { $, $$, esc, S, api, data, track, toast, buzz, reduced, localDay, fmt, parse, ymd, WEEK, WEEK_MIN, monthTitle, pillarOf, store,
  level, theme, toneOf, hourRange, loading, failed, elStyle, elOf, you, bestHour, openSheet, closeSheet, t, zh, shareLink, art } from './core.js';
import { needAccount, takeDraft } from './onboard.js';
import { gated, openGate, joinCard, wireJoin } from './gate.js';

const view = () => $('#view');
let month = null, selDay = null, cal = null, owner = '', range = '1m';
const CUPS = ['full', 'half', 'low'];
const cup = (c) => S.C.energyCups[c];
const cupOf = (k) => CUPS.find((c) => cup(c).levels.includes(k)) || 'half';
// "A job interview" → "Job interview"
const short = (v) => { const s = v.replace(/^(A|An) /, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
const lower = (v) => v.charAt(0).toLowerCase() + v.slice(1);
// a plan's name: the activity's label, or what you wrote yourself (shown as you wrote it)
const nameOf = (pl) => (pl.custom ? pl.name : short(S.C.pickTypes[pl.type] || pl.name || ''));
const whatOf = (pl) => (pl.custom ? pl.name : lower(nameOf(pl)));
const padDay = (s) => (s ? s.split('-').map((v, i) => (i ? v.padStart(2, '0') : v)).join('-') : s);
const withDay = (pl) => (pl ? { ...pl, date: padDay(pl.date) } : pl);
const SEP = zh ? '，' : ', ';
const iso3 = (p) => `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;

// #/calendar?t=面试 opens Plan with an activity already chosen (from the Oracle or Today)
export function pageCalendar(want) {
  const today = localDay();
  const who = JSON.stringify([S.me?.user.id || 'guest', S.me?.user.birth || S.guest?.birth, today]);
  if (who !== owner) { owner = who; month = null; selDay = null; }
  const draft = takeDraft('calendar');
  if (draft?.date) { selDay = draft.date; month = selDay.slice(0, 7); }
  month = month || today.slice(0, 7);
  view().innerHTML = `<div class="page split calpage" style="${elStyle(elOf(you()))}">
    <div class="cols"><div class="sticky">
      <div class="calhead"><div><p class="eyebrow">${t('Calendar')}</p></div><div class="calbtns"><button class="btn sm ghost" id="extBtn">${CAL_ICON} ${t('Other calendars')}</button><button class="btn sm" id="planBtn">＋ ${t('Plan')}</button></div></div>
      <div class="monthbar"><button class="navbtn" aria-label="${t('Previous month')}" data-mv="-1">‹</button><h1 class="h1" id="mTitle"></h1><button class="navbtn" aria-label="${t('Next month')}" data-mv="1">›</button></div>
      <div class="cal" id="cal"></div>
      <div id="extLegend"></div>
      <div id="agenda"></div>
      <div class="cal-cups" aria-label="${t('What the colors mean')}">${CUPS.map((c) => `<span class="k-${c}"><img src="${cup(c).art}" alt="" width="26" height="26">${esc(cup(c).note)}</span>`).join('')}</div>
    </div>
    <div class="stack"><div id="duo"></div><div id="planCta"></div><div id="plans"></div><p class="small cal-note">${t('Colors show how each day treats you, not lucky colors.')}</p></div></div>
  </div>`;
  $('#planBtn').addEventListener('click', () => (gated() ? openGate('plan', t('Pick what you’re planning and we’ll find your best day for it.'), 'calendar') : planSheet()));
  $('#extBtn').addEventListener('click', () => extSheet());
  $$('[data-mv]').forEach((b) => b.addEventListener('click', () => { const [y, m] = month.split('-').map(Number), nd = new Date(y, m - 1 + +b.dataset.mv, 1); month = `${nd.getFullYear()}-${String(nd.getMonth() + 1).padStart(2, '0')}`; selDay = null; buzz(5); loadMonth(); }));
  ctaBox();
  const grid = $('#cal');
  loadMonth().then(() => {
    if (!grid.isConnected) return;
    if (draft) restorePlan(draft);
    else if (want && S.C.pickTypes[want] && !gated()) planSheet(null, want);
    else if (want === 'todo') $('#todos')?.scrollIntoView({ block: 'center' });
  });
}

async function loadMonth() {
  const [y, m] = month.split('-').map(Number), first = `${month}-01`, n = new Date(y, m, 0).getDate(), lead = (parse(first).getDay() + 6) % 7, today = localDay();
  $('#mTitle').textContent = monthTitle(y, m);
  $('#cal').innerHTML = `${WEEK_MIN.map((w) => `<span class="wd">${w}</span>`).join('')}${'<span class="blank"></span>'.repeat(lead)}
    ${Array.from({ length: n }, (_, i) => { const d = `${month}-${String(i + 1).padStart(2, '0')}`; return `<button data-d="${d}" class="${d === today ? 'today' : d < today ? 'past' : ''}" style="--i:${i}"><span>${i + 1}</span><small>&nbsp;</small></button>`; }).join('')}`;
  $('#duo').innerHTML = loading(160);
  const asked = month;
  try { cal = await data.calendar(y, m); } catch (e) { $('#duo') && ($('#duo').innerHTML = failed(e.message)); return; }
  cal.plans = (cal.plans || []).map(withDay);
  if (!$('#cal') || asked !== month) return; // left the page, or moved to another month, while loading
  if (gated()) return shutMonth(today);
  for (const x of cal.days) {
    const d = ymd(x), b = $(`#cal button[data-d="${d}"]`); if (!b) continue;
    b.classList.add('lv' + x.level.k, 'cup-' + cupOf(x.level.k));
    b.querySelector('small').textContent = x.score;
    if (x.lunar?.jieqi) b.classList.add('term');
    const mood = cal.moods?.filter((mm) => mm.d === x.d).pop();
    if (mood) { const c = cal.moodKit?.colors.find((cc) => cc.key === mood.color); b.insertAdjacentHTML('beforeend', `<em class="md" style="background:${document.documentElement.dataset.theme === 'dark' ? c?.dark : c?.light}"></em>`); }
    b.setAttribute('aria-label', t('{date}: {cup}, {level}, {score}', { date: fmt(d), cup: cup(cupOf(x.level.k)).name, level: level(x.level.k).word, score: x.score }));
    b.addEventListener('click', () => { selDay = d; markSel(); buzz(4); });
  }
  markPlans(); markExt();
  if (!reduced()) $('#cal').classList.add('paint');
  if (!selDay || !selDay.startsWith(month)) selDay = today.startsWith(month) ? today : `${month}-01`;
  markSel(); duoBox(); plansBox();
}
// a guest's month: only today is colored; the card says how many shine days are waiting, not which ones
function shutMonth(today) {
  const x = cal.days.find((v) => ymd(v) === today), b = x && $(`#cal button[data-d="${today}"]`);
  if (b) { b.classList.add('lv' + x.level.k, 'cup-' + cupOf(x.level.k)); b.querySelector('small').textContent = x.score; b.addEventListener('click', () => { location.hash = '#/today'; }); }
  const why = t('See every day of your month in color.');
  $$('#cal button').forEach((v) => { if (v !== b) { v.classList.add('shut'); v.addEventListener('click', () => openGate('month', why, 'calendar')); } });
  const n = cal.days.filter((v) => v.level.k >= 4).length, cozy = cal.days.filter((v) => v.level.k <= 2).length;
  $('#agenda').innerHTML = joinCard({ at: 'calendar', title: n ? t(n === 1 ? '{n} shine day this month' : '{n} shine days this month', { n: `<strong>${n}</strong>` }) : t('This month for you'), items: [
    [cup('full').art, t('Shine days'), t('When to ask, launch or meet?')],
    [cup('low').art, t('Cozy days'), t(cozy === 1 ? '{n} day to go easy' : '{n} days to go easy', { n: cozy })],
  ], cta: t('Color my month, free') });
  wireJoin($('#agenda'), why, 'calendar');
  $('#duo').innerHTML = ''; $('.cal-cups')?.remove(); $('.cal-note')?.remove(); // nothing is colored yet, so no key
}
const dayData = (d) => cal?.days.find((x) => ymd(x) === d);
function markPlans() { const days = new Set(showMine() ? (cal?.plans || []).map((p) => p.date) : []); $$('#cal button').forEach((b) => b.classList.toggle('plan', days.has(b.dataset.d))); }
// which calendar the month shows: all of them together (in Flow Day's own green, each event tagged with its calendar),
// only your Flow Day plans, or one connected calendar in its own color
const FD = '#59664f';
let calView = store.get('calView') ?? 'all';
const viewOf = () => (calView === 'all' || calView === 'mine' || (cal?.extCals || []).some((c) => c.id === calView) ? calView : 'all');
const showMine = () => ['all', 'mine'].includes(viewOf());

// ---------- your other calendars (read-only): events on a day, in your own time zone ----------
const CAL_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" style="vertical-align:-2px"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>';
const dayMs = (d) => parse(d).getTime();
function extOn(d) {
  const a = dayMs(d), b = dayMs(addDay(d));
  return (cal?.ext || []).filter((e) => (e.a ? e.s <= d && e.e > d : (() => { const s = Date.parse(e.s), f = Date.parse(e.e); return s < b && (f > a || (f === s && s >= a)); })()))
    .sort((x, y) => (y.a - x.a) || x.s.localeCompare(y.s));
}
const addDay = (d) => { const x = parse(d); x.setDate(x.getDate() + 1); return iso3({ y: x.getFullYear(), m: x.getMonth() + 1, d: x.getDate() }); };
const extColor = (id) => (cal?.extCals || []).find((c) => c.id === id)?.color || '#6b84a3';
// one dot per event in its calendar's color (up to 3), and a legend of which color is which calendar
const extShown = (d) => { const v = viewOf(); return v === 'all' ? extOn(d) : v === 'mine' ? [] : extOn(d).filter((e) => e.c === v); };
const dotColor = (id) => (viewOf() === 'all' ? FD : extColor(id));
function markExt() {
  $$('#cal button').forEach((b) => { b.querySelector('.xd')?.remove(); const ev = extShown(b.dataset.d); if (ev.length) b.insertAdjacentHTML('beforeend', `<i class="xd">${ev.slice(0, 3).map((e) => `<i style="background:${dotColor(e.c)}"></i>`).join('')}</i>`); });
  const lg = $('#extLegend'); if (!lg) return;
  const cals = cal?.extCals || [], v = viewOf();
  const chip = (key, color, label) => `<button class="calchip" data-view="${key}" style="--cc:${color}" aria-pressed="${String(v) === String(key)}"><i></i>${label}</button>`;
  lg.innerHTML = cals.length ? `<div class="calsw" aria-label="${t('Which calendar to show')}">${chip('all', FD, t('All'))}${chip('mine', FD, 'Flow Day')}${cals.map((c) => chip(c.id, c.color, esc(c.name))).join('')}<button class="linkbtn" id="lgEdit">${t('Edit')}</button></div>` : '';
  $$('[data-view]', lg).forEach((b) => b.addEventListener('click', () => { const k = b.dataset.view; calView = k === 'all' || k === 'mine' ? k : +k; store.set('calView', calView); buzz(4); track('us_cal_view', { view: typeof calView === 'number' ? 'ext' : calView }); markPlans(); markExt(); agendaBox(); }));
  $('#lgEdit')?.addEventListener('click', () => extSheet());
}
const clock = (ms) => new Date(ms).toLocaleTimeString(zh ? 'zh-CN' : 'en-US', { hour: 'numeric', minute: '2-digit', hour12: !zh });
const slotOf = (ms) => Math.floor(((new Date(ms).getHours() + 1) % 24) / 2);
const hoursCache = new Map();
async function hoursOf(d) {
  if (!hoursCache.has(d)) { const w = await data.week(d); for (const x of w.days) hoursCache.set(x.date, x.day.hours); }
  return hoursCache.get(d) || [];
}
// the selected day: your plans and your other calendars together, each with how its hour treats you
async function agendaBox() {
  const box = $('#agenda'); if (!box || !cal || !selDay) return;
  const d = selDay, x = dayData(d), plans = showMine() ? (cal.plans || []).filter((p) => p.date === d) : [], ext = extShown(d), all = viewOf() === 'all';
  const names = Object.fromEntries((cal.extCals || []).map((c) => [c.id, c.name]));
  const rows = (hours) => {
    const lv = (i) => hours.find((h) => h.i === i)?.level, best = hours.length ? bestHour({ hours }).i : null;
    const note = (i) => { const l = lv(i); if (!l) return ''; return `<i class="lvdot lv${l.k}"></i>${i === best ? `✦ ${t('Your best hours')}` : t('{level} hour', { level: level(l.k).word })}`; };
    const items = [
      ...plans.map((p) => ({ key: p.hour == null ? -1 : p.hour * 100, html: `<div class="ag-row mine${p.hour != null && lv(p.hour) ? ' lv' + lv(p.hour).k : ''}"><span class="ag-t">${p.hour != null ? hourRange(p.hour) : t('All day')}</span><span class="ag-w"><b>${esc(nameOf(p))}</b><small><em class="ag-src">${all ? `<i style="background:${FD}"></i>` : ''}${t('Plan')}</em>${p.hour != null ? note(p.hour) : ''}</small></span></div>` })),
      ...ext.map((e) => { const s = Date.parse(e.s), i = e.a ? null : slotOf(s); return { key: e.a ? -1 : new Date(s).getHours() * 100 + new Date(s).getMinutes() / 0.6 - 100, html: `<div class="ag-row ext${all ? ' tagged' : ''}" style="--xc:${dotColor(e.c)}"><span class="ag-t">${e.a ? t('All day') : `${clock(s)}<br><small>${clock(Date.parse(e.e))}</small>`}</span><span class="ag-w"><b>${esc(e.t || t('Busy'))}</b><small><em class="ag-src">${all ? `<i style="background:${extColor(e.c)}"></i>` : ''}${esc(names[e.c] || t('Calendar'))}</em>${i != null ? note(i) : ''}</small></span></div>` }; }),
    ].sort((a, b) => a.key - b.key);
    return items.length ? items.map((r) => r.html).join('') : `<p class="muted ag-empty">${t('Nothing on this day.')}</p>`;
  };
  const head = `<div class="ag-h"><div><p class="label">${esc(fmt(d, 'full'))}</p>${x ? `<b><img src="${cup(cupOf(x.level.k)).art}" alt="" width="22" height="22">${esc(level(x.level.k).word)} · ${x.score}</b>` : ''}</div><a class="ag-go" href="#/today?d=${d}">${t('Open this day')} ›</a></div>`;
  const foot = `<div class="ag-foot"><button class="linkbtn" id="agPlan">＋ ${t('Plan on this day')}</button>${(cal.extCals || []).length ? '' : `<button class="linkbtn" id="agExt">${CAL_ICON} ${t('Show your other calendars here')}</button>`}</div>`;
  box.innerHTML = `<div class="agenda">${head}<div class="ag-list">${rows([])}</div>${foot}</div>`;
  $('#agPlan', box).addEventListener('click', () => planSheet(d));
  $('#agExt', box)?.addEventListener('click', () => extSheet());
  if (!S.me && !S.guest) return;
  try { const h = await hoursOf(d); if (selDay === d && $('#agenda .ag-list')) $('#agenda .ag-list').innerHTML = rows(h); } catch { /* the list still shows without hour colors */ }
}

// ---------- connect a calendar: paste its private iCal link, or upload an .ics file ----------
const ago = (iso) => { if (!iso) return ''; const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 1 ? t('just now') : m < 60 ? t('{n} min ago', { n: m }) : m < 1440 ? t('{n} h ago', { n: Math.round(m / 60) }) : fmt(new Date(iso).toISOString().slice(0, 10), 'md'); };
async function extSheet() {
  if (needAccount(t('Create a free account to see your other calendars here.'))) return;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Calendar')}</p>
    <h2 class="h1">${t('Your other calendars')}</h2>
    <p class="muted plan-note">${t('See your meetings and trips next to how each day and hour treats you. Read-only: Flow Day never changes them. Disconnect any time and they are deleted here.')}</p>
    <div id="extList">${loading(60)}</div>
    <p class="label plan-group">${t('Paste a calendar link')}</p>
    <div class="ext-add"><input id="extUrl" type="url" inputmode="url" autocomplete="off" placeholder="https://… .ics ${t('or')} webcal://…"><button class="btn sm" id="extGo">${t('Connect')}</button></div>
    <details class="ext-how"><summary>${t('Where do I find the link?')}</summary>
      <p><b>Google</b> · ${t('Google Calendar on a computer → Settings → pick the calendar → "Secret address in iCal format" → copy.')}</p>
      <p><b>Apple / iCloud</b> · ${t('Calendar app → tap ⓘ next to the calendar → turn on Public Calendar → Share Link.')}</p>
      <p><b>Outlook</b> · ${t('Outlook on the web → Settings → Calendar → Shared calendars → Publish a calendar → copy the ICS link.')}</p>
      <p class="small">${t('It updates every few hours. Keep the link private: anyone who has it can see that calendar.')}</p></details>
    <p class="label plan-group">${t('Or upload a file')}</p>
    <label class="btn sm ghost ext-file">${t('Choose an .ics file')}<input id="extFile" type="file" accept=".ics,text/calendar" hidden></label>
    <p class="small muted">${t('A file is a one-time copy. Upload it again to update.')}</p>`, 'plansheet extsheet');
  const list = async () => {
    const box = $('#extList'); if (!box) return;
    let r; try { r = await api('GET', 'extcals'); } catch (e) { box.innerHTML = failed(e.message); return; }
    if (cal) cal.extCals = r.list;
    box.innerHTML = r.list.length ? `<div class="ext-cals">${r.list.map((c) => `<div class="ext-cal" data-id="${c.id}" style="--xc:${c.color}"><button class="ext-sw" data-sw aria-label="${t('Change color')}"></button><div><b>${esc(c.name)}</b><small>${c.error ? `<em class="err">${t("Couldn't update")}</em> · ` : ''}${t('{n} events', { n: c.n })} · ${c.kind === 'url' ? t('updated {when}', { when: ago(c.syncedAt) }) : t('file')}</small></div>
      ${c.kind === 'url' ? `<button class="iconbtn" data-sync aria-label="${t('Refresh')}">↻</button>` : ''}<button class="iconbtn" data-del aria-label="${t('Disconnect {name}', { name: esc(c.name) })}">×</button></div>`).join('')}</div>` : `<p class="small muted">${t('No calendars connected yet.')}</p>`;
    $$('[data-sw]', box).forEach((b) => b.addEventListener('click', () => {
      const row = b.closest('.ext-cal'), open = row.nextElementSibling?.classList.contains('ext-pal');
      $$('.ext-pal', box).forEach((x) => x.remove()); if (open) return;
      row.insertAdjacentHTML('afterend', `<div class="ext-pal">${r.colors.map((c) => `<button style="background:${c}" data-c="${c}" aria-label="${c}"${c === getComputedStyle(row).getPropertyValue('--xc').trim() ? ' aria-pressed="true"' : ''}></button>`).join('')}</div>`);
      $$('.ext-pal [data-c]', box).forEach((x) => x.addEventListener('click', async () => { try { await api('PUT', `extcals/${row.dataset.id}`, { color: x.dataset.c }); buzz(5); await reload(); } catch (e) { toast(e.message); } }));
    }));
    $$('[data-sync]', box).forEach((b) => b.addEventListener('click', async () => { b.disabled = true; try { await api('POST', `extcals/${b.closest('.ext-cal').dataset.id}/refresh`); await reload(); } catch (e) { toast(e.message); } b.disabled = false; }));
    $$('[data-del]', box).forEach((b) => b.addEventListener('click', async () => { if (!confirm(t('Disconnect this calendar? Its events are deleted from Flow Day.'))) return; try { await api('DELETE', `extcals/${b.closest('.ext-cal').dataset.id}`); track('us_ext_del'); await reload(); } catch (e) { toast(e.message); } }));
  };
  const reload = async () => { await list(); hoursCache.clear(); await loadMonth(); };
  $('#extGo').addEventListener('click', async () => {
    const url = $('#extUrl').value.trim(); if (!url) { $('#extUrl').focus(); return; }
    const b = $('#extGo'); b.disabled = true; b.textContent = t('Connecting…');
    try { const r = await api('POST', 'extcals', { url, tz }); track('us_ext_add', { kind: 'url' }); toast(t('Connected · {name}', { name: r.cal.name })); $('#extUrl').value = ''; await reload(); } catch (e) { toast(e.message); }
    if ($('#extGo')) { b.disabled = false; b.textContent = t('Connect'); }
  });
  $('#extFile').addEventListener('change', async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    if (f.size > 4e6) { toast(t('That file is too big.')); return; }
    try { const r = await api('POST', 'extcals/file', { ics: await f.text(), name: f.name.replace(/\.ics$/i, '').slice(0, 40), tz }); track('us_ext_add', { kind: 'file' }); toast(t('Added · {name}', { name: r.cal.name })); await reload(); } catch (e) { toast(e.message); }
    ev.target.value = '';
  });
  list();
}

// the selected day is outlined, and its plans and events show under the month
function markSel() { $$('#cal button').forEach((b) => b.classList.toggle('sel', b.dataset.d === selDay)); agendaBox(); }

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
  const plan = (k) => (gated() ? openGate('plan', t('Pick what you’re planning and we’ll find your best day for it.'), 'calendar') : planSheet(null, k));
  $$('[data-q]', box).forEach((b) => b.addEventListener('click', () => plan(b.dataset.q)));
  $('#ctaPlan').addEventListener('click', () => plan());
}

function plansBox() {
  const box = $('#plans'); if (!box) return;
  const mine = (cal?.plans || []).filter((pl) => pl.date && pl.date >= localDay()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
  // to-dos: no day yet. Tick one off and it moves into Done; "Pick a day" makes it a plan
  const todos = (cal?.plans || []).filter((pl) => !pl.date && !pl.done), done = (cal?.plans || []).filter((pl) => !pl.date && pl.done).reverse().slice(0, 20);
  const row = (pl) => `<div class="todo${pl.done ? ' done' : ''}" data-tid="${pl.id}"><button class="tick" aria-pressed="${pl.done}" aria-label="${pl.done ? t('Not done yet') : t('Done')}"></button>
    <span><b>${esc(nameOf(pl))}</b>${!pl.done && S.C.pickTypes[pl.type] ? `<small>${esc(short(S.C.pickTypes[pl.type]))}</small>` : ''}</span>${pl.done ? `<button class="tdel" aria-label="${t('Remove')}">×</button>` : `<button class="linkbtn tday">${t('Pick a day')}</button>`}</div>`;
  const todoHtml = todos.length || done.length ? `<div id="todos"><h2 class="h3 plans-h">${t('To-do')}</h2><div class="todos">${todos.map(row).join('') || `<p class="small muted">${t('All done ✦')}</p>`}</div>
    ${done.length ? `<details class="todo-done"><summary>${t('Done · {n}', { n: done.length })}</summary><div class="todos">${done.map(row).join('')}</div></details>` : ''}</div>` : '';
  box.innerHTML = todoHtml + (mine.length ? `<h2 class="h3 plans-h">${t('Your plans')}</h2><div class="stickers">${mine.map((pl) => `
    <div class="sticker" data-pid="${pl.id}"><a href="#/today?d=${pl.date}"><small>${fmt(pl.date, 'md')} · ${pl.hour != null ? hourRange(pl.hour) : t('All day')}</small><b>${esc(nameOf(pl))}</b></a>
      ${pl.id != null ? `<button class="replan" aria-label="${t('Change the day or time of {what}', { what: esc(nameOf(pl)) })}">✎</button><button class="unplan" aria-label="${t('Remove {what} on {date}', { what: esc(nameOf(pl)), date: fmt(pl.date, 'md') })}">×</button>` : ''}</div>`).join('')}</div>` : '');
  const tid = (b) => +b.closest('.todo').dataset.tid;
  $$('.todo .tick', box).forEach((b) => b.addEventListener('click', () => tickTodo(tid(b))));
  $$('.todo .tday', box).forEach((b) => b.addEventListener('click', () => moveSheet(tid(b))));
  $$('.todo .tdel', box).forEach((b) => b.addEventListener('click', async () => { const id = tid(b); try { await api('DELETE', `plans/${id}`); } catch (e) { toast(e.message); return; } cal.plans = cal.plans.filter((x) => x.id !== id); plansBox(); }));
  $$('.unplan', box).forEach((b) => b.addEventListener('click', () => confirmRemove(b.closest('.sticker'))));
  $$('.replan', box).forEach((b) => b.addEventListener('click', () => moveSheet(+b.closest('.sticker').dataset.pid)));
}

async function tickTodo(id) {
  const pl = cal?.plans?.find((x) => x.id === id); if (!pl) return;
  const done = !pl.done;
  try { await api('PUT', `plans/${id}`, { done }); } catch (e) { toast(e.message); return; }
  cal.plans = cal.plans.map((x) => (x.id === id ? { ...x, done } : x));
  buzz(done ? 12 : 5); track('us_todo_done', { done }); if (done) toast(t('Done · {what}', { what: nameOf(pl) }));
  plansBox();
}
// ---------- move a plan: the best days for it, or any day and time you like ----------
const SLOTS = [3, 4, 5, 6, 7, 8, 9, 10, 11]; // 5–7 AM … 9–11 PM
const when = (date, hour) => `${fmt(date, 'full')} · ${hour != null ? hourRange(hour) : t('Any time')}`;
function moveSheet(id) {
  const pl = cal?.plans?.find((x) => x.id === id); if (!pl) return;
  const name = nameOf(pl), today = localDay();
  let touched = false;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${pl.date ? t('Change your plan') : t('To-do')}</p>
    <h2 class="h1">${pl.date ? t('Move {what}', { what: esc(whatOf(pl)) }) : t('Pick a day for {what}', { what: esc(whatOf(pl)) })}</h2>${pl.date ? `<p class="muted plan-note">${t('Now: {when}', { when: when(pl.date, pl.hour) })}</p>` : ''}
    ${S.C.pickTypes[pl.type] ? `<p class="label plan-group">${t('Best days for it')}</p><div id="moveOpts"></div>` : ''}
    <p class="label plan-group">${t('Or pick a day and time')}</p>
    <div class="movepick"><input type="date" id="mvDate" min="${today}" value="${pl.date && pl.date >= today ? pl.date : today}" aria-label="${t('Day')}">
      <select id="mvHour" aria-label="${t('Time')}"><option value="">${t('Any time')}</option>${SLOTS.map((i) => `<option value="${i}">${hourRange(i)}</option>`).join('')}</select></div>
    <p class="small" id="mvHint"></p>
    <button class="btn block" id="mvSave">${pl.date ? t('Save changes') : t('Save it')}</button>`, 'plansheet');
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
    <button class="btn sm" data-mv="${i}">${pl.date ? t('Move here') : t('Choose')}</button></div>`).join('') : `<p class="muted">${t('No clear standouts this month. Pick the day that suits you.')}</p>`;
  $$('[data-mv]', box).forEach((b) => b.addEventListener('click', () => { const p = list[+b.dataset.mv]; movePlan(pl, p.date, p.hours?.[0] ?? null); }));
}
async function movePlan(pl, date, hour) {
  if (date === pl.date && hour === pl.hour) { closeSheet(); return; }
  try { await api('PUT', `plans/${pl.id}`, { date, hour }); } catch (e) { toast(e.message); return; }
  const x = dayData(date);
  cal.plans = cal.plans.map((q) => (q.id === pl.id ? { ...q, date, hour, ...(x ? { ssG: x.ssG, level: x.level, score: x.score } : {}) } : q));
  closeSheet(); buzz(10); track('us_plan_move', { type: pl.type });
  const what = [nameOf(pl), fmt(date, 'md'), hour != null ? hourRange(hour) : ''].filter(Boolean).join(SEP);
  toast(pl.date ? t('Moved · {what}', { what }) : t('Saved · {what}', { what }));
  selDay = date;
  if (!date.startsWith(month)) { month = date.slice(0, 7); await loadMonth(); return; }
  markPlans(); markSel(); duoBox(); plansBox();
}
// tap × → the sticker asks "Remove this plan?" in place; Remove deletes it, Keep puts it back
function confirmRemove(el) {
  const id = +el.dataset.pid, pl = cal?.plans?.find((x) => x.id === id); if (!pl) return;
  buzz(5);
  el.classList.add('asking');
  el.innerHTML = `<small>${t('Remove this plan?')}</small><b>${esc(nameOf(pl))}</b><span class="ask"><button class="yes">${t('Remove')}</button><button class="no">${t('Keep')}</button></span>`;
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
function restorePlan({ date, type, own, period, hour }) {
  range = period;
  planSheet(date, type, own, hour);
}
function planSheet(date = null, type = null, ownName = null, chosenHour = null) {
  const x = date && dayData(date), low = x && x.level.k <= 2, owns = ownPlans();
  picked = null;
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${t('Plan something')}</p>
    <h2 class="h1">${date ? t("What's on {date}?", { date: fmt(date, 'md') }) : t('What are you planning?')}</h2>
    ${date ? `<p class="muted plan-note">${x ? `${level(x.level.k).word} ${x.score} · ${t('best {h}', { h: hourRange(bestHour(x).i) })}${zh ? '。' : '. '}` : ''}${low ? t('A cozy day: keep the plan simple and leave extra room.') : t('Pick one and it goes on your calendar.')}</p>`
      : `<div class="seg plan-range">${[['1m', t('Next 30 days')], ['3m', t('Next 3 months')]].map(([k, v]) => `<button data-r="${k}" aria-pressed="${range === k}">${v}</button>`).join('')}</div>`}
    ${S.C.pickGroups.groups.map(([g, ks]) => `<p class="label plan-group">${esc(g)}</p><div class="chips plan-types">${ks.filter((k) => S.C.pickTypes[k]).map((k) => `<button class="pill" data-pt="${k}" aria-pressed="${!ownName && type === k}">${esc(short(S.C.pickTypes[k]))}</button>`).join('')}</div>`).join('')}
    <p class="label plan-group">${t('Your own')}</p><div class="chips plan-types">${owns.map((o, i) => `<button class="pill" data-own="${i}" aria-pressed="false">${esc(o.name)}</button>`).join('')}<button class="pill plan-add" id="planOwn" aria-expanded="false">${t('＋ Write your own')}</button></div>
    <div id="ownBox" class="plan-own" hidden>
      <input class="input" id="ownName" maxlength="40" autocomplete="off" placeholder="${t('e.g. Visiting grandma')}" aria-label="${t('What is it?')}">
      <p class="label plan-group">${t('Which is it most like? We use it to pick your days.')} <span class="muted">${t('(Optional for a to-do)')}</span></p>
      <div class="chips plan-types">${Object.keys(S.C.pickTypes).map((k) => `<button class="pill" data-like="${k}" aria-pressed="false">${esc(short(S.C.pickTypes[k]))}</button>`).join('')}</div>
      <button class="btn block" id="ownGo" disabled>${date ? t('Save it') : t('Find my days')}</button>
      <button class="btn block ghost" id="ownTodo" disabled>${t('Just add it to my to-dos')}</button><p class="small muted plan-todo-note">${t('No day yet. When a day suits it, Today will say so.')}</p></div>
    <div id="planOpts"></div>`, 'plansheet');
  const pressed = (sel, b) => $$(sel).forEach((y) => y.setAttribute('aria-pressed', String(y === b)));
  const go = (k, own = null) => { if (date) savePlan(k, date, k === type && chosenHour != null ? chosenHour : x ? bestHour(x).i : null, own); else findDays(k, own); };
  $$('#sheet [data-r]').forEach((b) => b.addEventListener('click', () => { range = b.dataset.r; pressed('#sheet [data-r]', b); if (picked) findDays(picked.type, picked.own); }));
  $$('#sheet [data-pt], #sheet [data-own]').forEach((b) => b.addEventListener('click', () => {
    pressed('#sheet [data-pt], #sheet [data-own]', b); buzz(5);
    const o = b.dataset.own != null ? owns[+b.dataset.own] : null;
    go(o ? o.type : b.dataset.pt, o ? o.name : null);
  }));
  // write your own: name it, then say which kind of thing it's most like (a guess is ticked as you type)
  let like = null;
  const ok = () => { const named = $('#ownName').value.trim().length >= 2; $('#ownGo').disabled = !(like && named); if ($('#ownTodo')) $('#ownTodo').disabled = !named; };
  const setLike = (k) => { like = k; pressed('#sheet [data-like]', $(`#sheet [data-like="${k}"]`)); ok(); };
  $('#planOwn').addEventListener('click', () => { const box = $('#ownBox'), open = box.hidden; box.hidden = !open; $('#planOwn').setAttribute('aria-expanded', String(open)); if (open) { $('#ownName').focus(); box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } });
  $('#ownName').addEventListener('input', () => { const g = guessType($('#ownName').value); if (g && !likeSet) setLike(g); ok(); });
  let likeSet = false;
  $$('#sheet [data-like]').forEach((b) => b.addEventListener('click', () => { likeSet = true; setLike(b.dataset.like); buzz(5); }));
  $('#ownName').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('#ownGo').disabled) $('#ownGo').click(); });
  $('#ownTodo')?.addEventListener('click', () => addTodo($('#ownName').value.trim().slice(0, 40), like, date));
  $('#ownGo').addEventListener('click', () => { pressed('#sheet [data-pt], #sheet [data-own]', null); track('us_plan_own', { like }); go(like, $('#ownName').value.trim().slice(0, 40)); });
  if (ownName) {
    $('#ownBox').hidden = false;
    $('#planOwn').setAttribute('aria-expanded', 'true');
    $('#ownName').value = ownName;
    if (type) { likeSet = true; setLike(type); } else ok();
    $('#ownName').scrollIntoView({ block: 'center' });
  } else if (type && !date) findDays(type);
}
// the things you've written yourself before, newest first, so they're one tap next time
const ownPlans = () => { const seen = new Set(), out = [];
  for (const p of [...(cal?.plans || [])].reverse()) if (p.custom && S.C.pickTypes[p.type] && !seen.has(p.name.toLowerCase())) { seen.add(p.name.toLowerCase()); out.push({ name: p.name, type: p.type }); }
  return out.slice(0, 6); };
// a first guess at the kind of thing you typed: any word of an activity's name (or its Chinese key) in your text
function guessType(text) {
  const s = text.trim().toLowerCase(); if (s.length < 2) return null;
  for (const [k, label] of Object.entries(S.C.pickTypes)) {
    const words = [k, ...label.toLowerCase().replace(/^(a|an) /, '').split(/[^\p{L}]+/u).filter((w) => w.length >= 4 && !['with', 'your', 'talk'].includes(w))];
    if (words.some((w) => s.includes(w.toLowerCase()))) return k;
  }
  return null;
}
let runId = 0, picked = null;
async function findDays(type, own = null) {
  const id = ++runId, box = $('#planOpts'); if (!box) return;
  const reveal = () => box.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'instant' : 'smooth' });
  picked = { type, own };
  box.innerHTML = loading(120);
  let r;
  try { r = await data.pick(type, range); } catch (e) { if (id === runId && box.isConnected) { box.innerHTML = failed(e.message); reveal(); } return; }
  if (id !== runId || !box.isConnected) return;
  track('us_pick', { type, range, own: !!own });
  const list = r.picks.map((p) => ({ ...p, date: iso3(p) }));
  if (!list.length) { box.innerHTML = `<p class="muted">${t('No clear standouts in this range. Pick the day that suits you best.')}</p>`; reveal(); return; }
  box.innerHTML = `<p class="label plan-why">${t('Best days for {what}: days that clash with your chart are set aside first.', { what: esc(own || lower(S.C.pickTypes[type])) })}</p>${list.map((p, i) => {
    const h = p.hours?.[0], th = theme(p.ssG, toneOf(r.chart || cal?.chart, pillarOf(p.date).cn), p.date);
    return `<div class="planopt${i === 0 ? ' top' : ''}"><img src="${cup(cupOf(p.level.k)).art}" alt="" width="40" height="40">
      <div><b>${fmt(p.date)}${h != null ? ` · ${hourRange(h)}` : ''}</b><small>${i === 0 ? `${t('Top pick')} · ` : ''}${level(p.level.k).word} ${p.score} · ${esc(th.title)}</small></div>
      <button class="btn sm" data-save="${i}">${t('Choose')}</button></div>`; }).join('')}
    <button class="linkbtn plan-share" id="pickShare" type="button">${t('Send these days to someone')}</button>`;
  reveal();
  $('#pickShare').addEventListener('click', () => {
    const top = list[0], h = top.hours?.[0], what = own || lower(S.C.pickTypes[type]), dp = pillarOf(top.date);
    const when = `${fmt(top.date)}${h != null ? ` · ${hourRange(h)}` : ''}`;
    shareImage(() => drawCardPublic({ art: art(dp), el: elOf(you()), kicker: t('Best day for {what}', { what }), title: fmt(top.date, 'md'), sub: h != null ? hourRange(h) : level(top.level.k).word,
      meta: list.slice(1).map((p) => fmt(p.date, 'md')).join(zh ? '、' : ' · ') ? t('Also good: {days}', { days: list.slice(1).map((p) => fmt(p.date, 'md')).join(zh ? '、' : ' · ') }) : '',
      body: t('Flow Day picks the days that suit you for what you have planned.'), cta: t('When is your best day?') }), 'flowday-best-day.jpg', 'pick',
      { link: shareLink('', 'pick') + '#/calendar?t=' + encodeURIComponent(type), slug: dp.slug, text: t('My best day for {what}: {when}. Find yours on Flow Day.', { what, when }) });
  });
  $$('[data-save]', box).forEach((b) => b.addEventListener('click', () => { const p = list[+b.dataset.save]; savePlan(type, p.date, p.hours?.[0] ?? null, own); }));
}
// a to-do: something you'll do, no day yet (its kind is optional; with one, Today can say when a day suits it)
async function addTodo(name, type, sourceDate) {
  // The date belongs to the form to restore. A to-do itself is always undated.
  if (needAccount(t('Create a free account to save plans. They show here and in your phone calendar.'), 'calendar', { own: name, type, date: sourceDate, period: range }, restorePlan)) return;
  try {
    const r = await api('POST', 'plans', { name, type: type || '', custom: true, date: null, hour: null, reason: '' });
    closeSheet(); buzz(10); track('us_todo_add', { typed: !!type }); toast(t('Added to your to-dos · {what}', { what: name }));
    if (cal) cal.plans = [...(cal.plans || []), { ...r.plan, done: false }];
    plansBox(); $('#todos')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } catch (e) { toast(e.message); }
}
async function savePlan(type, date, hour, own = null) {
  if (needAccount(t('Create a free account to save plans. They show here and in your phone calendar.'), 'calendar', { own, type, date, hour, period: range }, restorePlan)) return;
  try {
    const r = await api('POST', 'plans', { name: own || S.C.pickTypes[type], type, date, hour, reason: '', custom: !!own });
    closeSheet(); buzz(10); track('us_plan_save', { type, own: !!own }); toast(t('Saved · {what}', { what: [own || short(S.C.pickTypes[type]), fmt(date, 'md'), hour != null ? hourRange(hour) : ''].filter(Boolean).join(SEP) }));
    if (cal) cal.plans = [...(cal.plans || []), withDay(r?.plan) || { name: own || S.C.pickTypes[type], type, date, hour, custom: !!own }];
    if (!date.startsWith(month)) { month = date.slice(0, 7); selDay = date; await loadMonth(); return; }
    selDay = date; markPlans(); markSel(); duoBox(); plansBox();
  } catch (e) { toast(e.message); }
}
