// The year report: #/report, the written version of My 2027. Anyone with an account reads the opening free (the year on
// one page, the year day by day, the start of who you are and one check against the past); the rest is written after one
// payment or with the yearly membership. The server writes in the background (server/report.js), so this page asks how
// far it is and can be left at any time. The words come from the server in the language it was written in; everything
// else here is t().
import { $, $$, esc, S, api, t, zh, lang, track, toast, you, art, loading, failed, LOCALE, MONTHS, iosApp, plusHidden, isMember } from './core.js';
import { mid } from './artsize.js';
import { allowAI } from './ai-permissions.js';
import { needAccount } from './onboard.js';
import { editBirth } from './settings.js';
import { buyOnce } from './plus.js';
import { hasStore, offer, yearlyPrice, BRAND } from './storekit.js';
import { YEAR } from './yearcard.js';

const KIND = 'report' + YEAR, here = () => location.hash.startsWith('#/report'), view = () => $('#view');
const EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'], STEM = Object.fromEntries([...'甲乙丙丁戊己庚辛壬癸'].map((c, i) => [c, 'jia yi bing ding wu ji geng xin ren gui'.split(' ')[i]]));
const LEVEL = (s) => (s >= 82 ? 5 : s >= 69 ? 4 : s >= 52 ? 3 : s >= 41 ? 2 : 1);
const LEVELS = () => ['', t('Lie low'), t('Take care'), t('Steady'), t('Good'), t('Great')];
const USE = () => ({ meet: t('Interviews and talks'), deal: t('Signing and deals'), launch: t('Launches and first steps'), people: t('Dates and family'), travel: t('Travel'), move: t('Moving house') });
const TOPIC = () => ({ work: t('Work'), money: t('Money'), love: t('Love'), wellbeing: t('Body and mind') });
const date = (d, o = { month: 'short', day: 'numeric', weekday: 'short' }) => new Date(d + 'T12:00:00').toLocaleDateString(LOCALE, o);
const range = (a, b) => `${date(a, { month: 'short', day: 'numeric' })} – ${date(b, { month: 'short', day: 'numeric' })}`;
const clock = (r) => { const [a, b] = r.split('–').map((x) => parseInt(x, 10)); if (zh) return `${a}–${b} 点`; const h = (x) => new Date(2027, 0, 1, x % 24).toLocaleTimeString(LOCALE, { hour: 'numeric' }); return `${h(a)} – ${h(b)}`; };
const P = (l) => l.map((x) => `<p>${esc(x)}</p>`).join('');
const why = (x) => (x ? `<details class="rp-why"><summary>${t('Why we say this')}</summary><p>${esc(x)}</p></details>` : '');
const money = (c, cur) => (c / 100).toLocaleString(LOCALE, { style: 'currency', currency: cur });
let st = null, timer = null;

export async function pageReport() {
  clearTimeout(timer);
  if (!S.me) { st = null; intro(); track('us_report', { step: 'guest' }); return; }
  view().innerHTML = `<div class="page rp">${loading(440)}</div>`;
  try { st = await api('GET', 'report'); } catch (e) { if (here()) view().innerHTML = `<div class="page">${failed(e.message)}</div>`; return; }
  if (!here()) return;
  draw(); track('us_report', { step: 'open', status: st.report?.status || 'none', unlocked: st.unlocked });
}
function draw() {
  clearTimeout(timer);
  const r = st.report;
  if (!r) return intro();
  if (!r.open) { r.status === 'failed_start' ? broken() : writing(); } else paper(r);
  if (['start', 'full'].includes(r.status) || (r.status === 'ready' && st.unlocked)) timer = setTimeout(poll, 5000);
}
async function poll() {
  if (!here() || !S.me) return;
  const was = st.report, y = scrollY;
  try { st = await api('GET', 'report'); } catch { timer = setTimeout(poll, 8000); return; }
  if (!here()) return;
  if (st.report?.status === was?.status) { bar(); timer = setTimeout(poll, 5000); return; } // nothing new to read: only the bar moves
  draw(); if (was?.open) scrollTo(0, y); // they are reading: stay where they are
}

// ---------- before it is written ----------
const pic = () => { const p = you(); return p ? art(p) : 'art/year/lamb.webp'; };
const price = () => { const o = st?.offer || {}; return iosApp() ? '' : zh && o.alipay != null ? money(o.alipay, 'CNY') : o.gumroad != null ? money(o.gumroad, 'USD') : ''; };
function intro() {
  const u = S.me?.user.birth, missing = S.me && u && !u.time;
  const row = (k, v, f) => `<button type="button" class="setrow rp-b" data-f="${f}"><span>${k}</span><small>${esc(v)} ›</small></button>`;
  view().innerHTML = `<div class="page rp">
    <header class="rp-hero"><img src="${pic()}" alt=""><p class="rp-ey">${t('My {y}', { y: YEAR })}</p><h1>${t('Your {y} Deep Reading', { y: YEAR })}</h1><p class="rp-lead">${t('Written for your birthday alone: what kind of year it is, why, and how to live it month by month.')}</p></header>
    <ul class="rp-has"><li><b>${t('Who you are')}</b>${t('What drives you, and a few checks against your past to see if we read you right.')}</li><li><b>${t('Work, money, love, rest')}</b>${t('What matters most this year, and when.')}</li><li><b>${t('All 12 months')}</b>${t('What each one is for, what to leave alone, and its best days.')}</li><li><b>${t('Your best days')}</b>${t('Your best days for interviews, signing, launches, dates, travel and moving')}</li></ul>
    ${u ? `<div class="sec-h"><h2 class="h3">${t('We write it from this')}</h2></div><div class="card linklist">${row(t('Birthday'), date(u.date, { year: 'numeric', month: 'long', day: 'numeric' }), 'date')}${row(t('Birth time'), u.time || t('Not added'), 'time')}${u.time ? row(t('Birth city'), u.city || t('Not added'), 'city') : ''}${row(t('Sex at birth'), u.gender ? (u.gender === '男' ? t('Male') : t('Female')) : t('Not added'), 'sex')}</div>
      ${missing ? `<p class="rp-note">${st.hours != null && st.hours < 10 ? t('Your birth time matters here. Depending on the hour, the advice for your year could turn around. Ask a parent or check your birth certificate if you can.') : t('A birth time makes it more exact. If you don’t know it, we can still write your report.')}</p>` : ''}${!u.gender ? `<p class="hint">${t('Sex at birth is only used to work out your ten-year chapters. Without it, that part is left out.')}</p>` : ''}` : ''}
    ${S.me && !st.on ? `<p class="hint">${t('Reports are not available right now.')}</p>` : `<button class="btn block rp-go" id="rpGo">${S.me && st.unlocked ? t('Write my Deep Reading') : t('Read the opening free')}</button><p class="hint" style="text-align:center">${S.me && st.unlocked ? t('Yours already. It takes about six minutes to write.') : price() ? t('The opening is free and takes about two minutes. The full Deep Reading is {p}, or comes with the yearly membership.', { p: price() }) : t('The opening is free and takes about two minutes.')}</p>`}</div>`;
  $$('[data-f]').forEach((b) => b.addEventListener('click', async () => { await editBirth(b.dataset.f); if (here()) pageReport(); }));
  $('#rpGo')?.addEventListener('click', () => start());
}
async function start(again) {
  if (needAccount(t('Your Deep Reading is kept with your account.'), 'report')) return;
  if (!await allowAI('report') || !here()) return;
  const b = $('#rpGo') || $('#rpAgain'); if (b) b.disabled = true;
  try { st = await api('POST', 'report', again ? { again: true } : {}); } catch (e) { if (b) b.disabled = false; toast(e.message); return; }
  track('us_report', { step: again ? 'again' : 'start', time: !!S.me.user.birth?.time });
  if (S.me) S.me.report = true;
  if (here()) { draw(); scrollTo(0, 0); }
}

// ---------- while it is being written ----------
const FREE = 4, ALL = 16; // steps the server goes through, for the bar only
const share = () => Math.min(96, Math.round((st.report.step / (st.unlocked ? ALL : FREE)) * 100));
const barHtml = (title, line) => `<div class="rp-wait" role="status"><b>${title}</b><i><u id="rpBar" style="width:${Math.max(6, share())}%"></u></i><small>${line}</small></div>`;
function bar() { const b = $('#rpBar'); if (b) b.style.width = Math.max(6, share()) + '%'; }
function writing() {
  view().innerHTML = `<div class="page rp"><header class="rp-hero"><img src="${pic()}" alt=""><h1>${t('Your {y} Deep Reading', { y: YEAR })}</h1></header>
    ${barHtml(st.unlocked ? t('Writing your Deep Reading…') : t('Writing your opening…'), st.unlocked ? t('About six minutes in all. The first pages show up sooner. You can leave this page and come back.') : t('About two minutes. You can leave this page and come back.'))}
    ${heat(st.report)}</div>`;
  wire();
}
function broken() {
  view().innerHTML = `<div class="page rp"><div class="card"><h2 class="h2">${t('We couldn’t finish writing')}</h2><p class="muted">${t('Something went wrong on our side. What is already written is saved, so trying again is quick.')}</p><button class="btn block" id="rpRetry">${t('Try again')}</button></div></div>`;
  $('#rpRetry').addEventListener('click', () => start());
}

// ---------- the year, one square a day ----------
function heat(r, good = {}) {
  const by = Object.fromEntries(r.page.days.map((d) => [d[0], d])), first = r.page.days[0][0], last = r.page.days.at(-1)[0], L = LEVELS(); let rows = '', y = +first.slice(0, 4), m = +first.slice(5, 7);
  while (`${y}-${String(m).padStart(2, '0')}` <= last.slice(0, 7)) {
    const ym = `${y}-${String(m).padStart(2, '0')}`;
    rows += `<div class="rp-hr"><b>${zh ? m + '月' : MONTHS[m - 1].slice(0, 3)}</b>${Array.from({ length: 31 }, (_, i) => { const k = `${ym}-${String(i + 1).padStart(2, '0')}`, d = by[k]; return d ? `<button type="button" class="l${LEVEL(d[2])}${good[k] ? ' g' : ''}" data-d="${k}" aria-label="${date(k)} ${L[LEVEL(d[2])]}"></button>` : '<i></i>'; }).join('')}</div>`;
    m++; if (m > 12) { m = 1; y++; }
  }
  return `<section id="rp-year"><h2>${t('Your year, one square a day')}</h2><p class="rp-sub">${t('Tap any day to see how it looks.')}</p><div class="rp-heat">${rows}</div><div class="rp-leg">${[5, 4, 3, 2, 1].map((k) => `<span><i class="l${k}"></i>${L[k]}</span>`).join('')}</div><div class="rp-tip" id="rpTip" aria-live="polite"></div></section>`;
}
function wire() {
  const box = $('.rp-heat'); if (!box) return;
  const r = st.report, by = Object.fromEntries(r.page.days.map((d) => [d[0], d])), good = goodDays(r), L = LEVELS();
  const show = (k) => {
    const d = by[k], g = good[k]; $$('.rp-heat .on').forEach((x) => x.classList.remove('on')); box.querySelector(`[data-d="${k}"]`)?.classList.add('on');
    $('#rpTip').innerHTML = `<b>${date(k, { weekday: 'long', month: 'long', day: 'numeric' })} · ${L[LEVEL(d[2])]}</b><span>${g ? esc(g.text.replace(/[.。]$/, '')) + (zh ? '。' : '. ') : d[2] >= 69 ? t('A good day for something you care about.') + ' ' : d[2] >= 52 ? t('An ordinary day. Carry on.') : t('Go slower, and leave the big things for another day.')}${d[2] >= 69 ? t('Best hours: {h}', { h: clock(d[4]) }) : ''}</span>`;
  };
  box.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) show(b.dataset.d); });
  show(Object.keys(good)[0] || r.page.days.reduce((a, d) => (d[2] > a[2] ? d : a))[0]);
}
const months = (r) => r.full?.months || []; // the days worth keeping come with the months
const goodDays = (r) => Object.fromEntries(months(r).flatMap((m) => m.days).sort((a, b) => (a.date < b.date ? -1 : 1)).map((d) => [d.date, d]));

// ---------- the report ----------
function month(r, m) {
  const f = r.page.months[m.n - 1], by = Object.fromEntries(r.page.days.map((d) => [d[0], d])), a = STEM[r.page.dm], b = STEM[f.gz[0]], key = S.C.pairs[`${a}-${b}`] ? `${a}-${b}` : `${b}-${a}`, pair = S.C.pairs[key];
  const LV = { great: t('Great'), good: t('Good'), hard: t('Hard going') };
  return `<article class="rp-mon" id="rp-m${m.n}"><img src="${mid('art/nature-pairs/' + key + '.webp')}" alt="${esc(pair?.name || '')}" loading="lazy" width="1024" height="683"><div><p class="rp-mt"><span>${range(f.from, f.to)}</span><em class="${m.level}">${LV[m.level]}${m.note ? ' · ' + esc(m.note) : ''}</em></p><h3>${esc(m.title)}</h3>${P(m.body.split(/\n+/))}
    <dl class="rp-do"><dt>${t('Do')}</dt><dd>${esc(m.do)}</dd><dt class="no">${t('Careful')}</dt><dd>${esc(m.hold)}</dd></dl>
    <ul class="rp-days">${m.days.slice().sort((x, y) => (x.date < y.date ? -1 : 1)).map((d) => `<li><b>${date(d.date)}</b><span>${esc(d.text)}</span>${d.uses.some((u) => ['meet', 'deal', 'launch'].includes(u)) ? `<small>${clock(by[d.date][3])}</small>` : ''}</li>`).join('')}</ul>
    <p class="rp-low">${t('{d}: the lowest day of this stretch. Nothing big.', { d: date(f.low) })}</p></div></article>`;
}
function paper(r) {
  const o = r.full || r.open, full = r.full, pg = r.page, L = r.lang !== lang ? ` lang="${r.lang}"` : '', good = goodDays(r), top = Math.max(...pg.elements.map((e) => e[1]));
  const by = {}; for (const [k, d] of Object.entries(good)) for (const u of d.uses) (by[u] ||= []).push(k);
  const sign = Object.values(S.C.pillars).find((p) => p.slug === pg.slug), dec = pg.decade && Object.values(S.C.pillars).find((p) => p.slug === pg.decade.slug);
  const list = (h, l, c = '') => `<div class="${c}"><h4>${h}</h4><ul>${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  const nav = full ? `<nav class="rp-nav" aria-label="${t('Parts of the report')}">${[['top', t('The year')], ['who', t('You')], ['four', t('Four things')], ['months', t('Months')], ['days', t('Best days')]].map(([k, v]) => `<button type="button" data-to="rp-${k}">${v}</button>`).join('')}</nav>` : '';
  view().innerHTML = `<div class="page rp"${L}>
    <header class="rp-hero" id="rp-top"><img src="${art(sign)}" alt=""><p class="rp-ey">${S.me.user.nickname ? t('{name}’s {y}', { name: esc(S.me.user.nickname), y: YEAR }) : t('My {y}', { y: YEAR })}</p><h1>${o.title.map(esc).join('<br>')}</h1><p class="rp-sign">${esc(sign.name)}</p><p class="rp-ex">${t('From {a} to {b}', { a: date(pg.days[0][0], { month: 'short', day: 'numeric', year: 'numeric' }), b: date(pg.days.at(-1)[0], { month: 'short', day: 'numeric', year: 'numeric' }) })}</p></header>
    ${r.stale ? `<p class="rp-note">${t('Your birth details have changed since this was written.')} ${r.gensLeft ? `<button class="linkbtn" id="rpAgain">${t('Write it again')}</button>` : ''}</p>` : ''}
    ${nav}
    <section><h2>${t('The year on one page')}</h2><div class="rp-text">${P(o.overview)}</div>
      ${full ? `<div class="rp-words">${o.words.map((w) => `<div><b>${esc(w.word)}</b><span>${esc(w.text)}</span></div>`).join('')}</div><div class="rp-two">${list(t('Worth doing'), o.do)}${list(t('Best left alone'), o.dont, 'no')}</div>` : ''}</section>
    ${heat(r, good)}
    <section id="rp-past"><h2>${t('First, check us against your past')}</h2><p class="rp-sub">${t('We worked these out from your birthday. You know if they happened.')}</p>${o.past.map((x) => `<div class="rp-past"><b>${x.year}</b><div><p>${esc(x.text)}</p>${why(x.why)}</div></div>`).join('')}${o.more ? '' : `<p class="rp-note">${t('If most of these missed, take the rest with a grain of salt and check your birth time. A miss is a miss; no need to find excuses for us.')}</p>`}</section>
    <section id="rp-who"><h2>${esc(o.who.title)}</h2><p class="rp-lead">${esc(o.who.lead)}</p>
      <h4 class="rp-elh">${t('Your five elements')}</h4><div class="rp-els">${pg.elements.slice().sort((a, b) => b[1] - a[1]).map(([e, n]) => `<div><b>${t(e)}</b><i><u style="width:${(n / top) * 100}%;background:${S.C.elements[e].color}"></u></i><span>${n}%</span></div>`).join('')}</div><p class="rp-sub">${esc(o.elements_note)}</p>
      ${o.who.points.map((x) => `<div class="rp-pt"><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p>${why(x.why)}</div>`).join('')}</section>
    ${full ? '' : next(r)}
    ${full ? `<section id="rp-four"><h2>${t('Four things this year')}</h2>${o.topics.map((x) => `<article class="rp-top"><span>${TOPIC()[x.name]}</span><h3>${esc(x.title)}</h3>${P(x.body)}${x.timeline.length ? `<ol>${x.timeline.map((y) => `<li><b>${esc(y.when)}</b>${esc(y.text)}</li>`).join('')}</ol>` : ''}${x.say ? `<blockquote><small>${t('Words you can use')}</small>${esc(x.say)}</blockquote>` : ''}${why(x.why)}</article>`).join('')}</section>
    <section id="rp-months"><h2>${t('Month by month')}</h2><p class="rp-sub">${t('These months follow the sun, so each one starts between the 5th and the 9th.')}</p>${o.months.map((m) => month(r, m)).join('')}</section>
    <section id="rp-days"><h2>${t('Pick a day by what you need')}</h2><p class="rp-sub">${t('Each one suits your birthday, and the traditional almanac has nothing against it.')}</p><div class="rp-uses">${Object.entries(USE()).filter(([u]) => by[u]).map(([u, h]) => `<div><h4>${h}</h4><ul>${by[u].map((k) => `<li>${date(k)}</li>`).join('')}</ul></div>`).join('')}</div>${iosApp() ? '' : `<button class="btn ghost block" id="rpIcs">${t('Save all {n} days to my calendar', { n: Object.keys(good).length })}</button>`}</section>
    <section><h2>${t('Who can help you this year')}</h2>${o.helpers.map((x) => `<div class="rp-pt"><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></div>`).join('')}<dl class="rp-dl"><dt>${t('Colors')}</dt><dd>${esc(o.colors)}</dd><dt>${t('Places')}</dt><dd>${esc(o.places)}</dd><dt>${t('Less of')}</dt><dd>${esc(o.avoid)}</dd></dl></section>
    ${o.decade && dec ? `<section><img class="rp-wide" src="${art(dec)}" alt="" loading="lazy" width="1024" height="683"><p class="rp-ey">${t('Your ten years, {a} to {b}', { a: pg.decade.from, b: pg.decade.to })}</p><h2>${esc(o.decade.title)}</h2><div class="rp-text">${P(o.decade.body)}</div>${why(o.decade.why)}</section>` : ''}
    <section><h2>${t('For a tired day')}</h2><div class="rp-card"><small>${YEAR}</small><h3>${esc(o.card_title)}</h3><ol>${o.card.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div></section>
    <section><h2>${t('What to ask next')}</h2><p class="rp-sub">${t('Tap one to ask it in the chat.')}</p><div class="rp-ask">${o.ask.map((x) => `<button type="button" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div></section>` : ''}
    <section id="rp-how">${o.more ? '' : `<h2>${t('How we worked this out')}</h2><p>${esc(o.strength)}</p><p>${pg.hour && !r.birth.city ? '' : pg.hour ? t('Your birth time was turned into true local sun time first, because the chart follows the sun and not the clock.') + ' ' : t('No birth time was given, so the hour is left out of your chart.') + ' '}${pg.agree === false ? t('We worked out your strength in two ways, and this time they disagree. Take this report as one of two possible readings.') : pg.agree ? t('We worked out your strength in two ways, and they agree.') : ''}</p><p>${t('We tested both ways against 272 charts in a classic Chinese text that says plainly whether each one is strong or weak. They agree with the book about 75 to 80 percent of the time.')}</p>`}
      <p class="rp-note">${t('This is a traditional way of looking at a life. There is no scientific evidence that it predicts the future. Use it to plan and reflect; for health, money, law and big decisions, trust professionals and your own judgment.')}</p>${r.lang !== lang && r.gensLeft && !r.stale && ['ready', 'done'].includes(r.status) ? `<p class="hint"><button class="linkbtn" id="rpAgain">${t('Write it again in this language')}</button></p>` : ''}</section></div>`;
  wire();
  $('#rpAgain')?.addEventListener('click', () => start(true));
  $('#rpRetry')?.addEventListener('click', () => start());
  $('#rpIcs')?.addEventListener('click', () => ics(r, good));
  $$('[data-to]').forEach((b) => b.addEventListener('click', () => $('#' + b.dataset.to).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })));
  pay();
  $$('[data-q]').forEach((b) => b.addEventListener('click', async () => { track('us_report', { step: 'ask' }); (await import('./chat.js')).openChat({ from: 'report', text: b.dataset.q }); }));
}

// ---------- the rest, still on its way; and paying ----------
function next(r) {
  if (r.status === 'failed_full') return `<div class="rp-gate"><h2>${t('We couldn’t finish writing')}</h2><p>${t('Something went wrong on our side. What is already written is saved, so trying again is quick.')}</p><button class="btn block" id="rpRetry">${t('Try again')}</button></div>`;
  if (st.unlocked || r.status === 'full') return barHtml(t('Writing the rest of your report…'), t('About five minutes. You can leave this page and come back.'));
  if (plusHidden()) return '';
  const m = r.open.more || {}, n = (m.past || 0) + (m.points || 0);
  return `<section class="rp-gate" id="rpGate"><h2>${t('The rest of your {y}', { y: YEAR })}</h2><ul>${n ? `<li>${t('{n} more things about you and your past', { n })}</li>` : ''}<li>${t('Work, money, love, body and mind: what matters most, and when')}</li><li>${t('All 12 months, each with what to do and what to leave')}</li><li>${t('Your best days for interviews, signing, launches, dates, travel and moving')}</li></ul><div class="plans" id="rpWays"></div><p class="hint" style="text-align:center">${t('Written in about five minutes, yours to keep.')}</p></section>`;
}
function pay() {
  const box = $('#rpWays'); if (!box) return;
  const o = st.offer || {}, once = iosApp() ? [] : [o.gumroad != null && { key: 'gumroad', label: t('Card or PayPal'), price: money(o.gumroad, 'USD'), note: t('One payment, yours to keep') }, o.alipay != null && { key: 'alipay', label: t('Alipay'), price: money(o.alipay, 'CNY'), note: t('One payment, yours to keep') }].filter(Boolean);
  if (zh) once.reverse();
  // in the app the yearly plan is bought right here: the membership page has nothing to sell to someone who is a member already
  const store = hasStore(), yearly = store || (!iosApp() && o.membership), member = isMember();
  const y = o.yearly || {}, cost = store ? '' : zh && y.alipay != null ? money(y.alipay, 'CNY') : y.gumroad != null ? money(y.gumroad, 'USD') : y.alipay != null ? money(y.alipay, 'CNY') : '';
  const go = `<span>${member ? t('Go yearly and read it all') : t('Join and read it all')}</span><em aria-hidden="true">›</em>`;
  box.innerHTML = (yearly ? `<div class="rp-up"><div class="rp-up-top"><div class="rp-book" aria-hidden="true"><i></i><i></i><span><img src="${pic()}" alt=""><b>${YEAR}</b></span></div>
      <div><small>✦ ${BRAND()} · ${t('Yearly')}</small><h3>${t('Your full Deep Reading comes with it')}</h3><p class="rp-cost" id="rpCost"${cost ? '' : ' hidden'}>${t('{p} a year', { p: `<b>${cost}</b>` })}</p></div></div>
      <ul><li>${t('The whole {y} Deep Reading, yours to keep', { y: YEAR })}</li><li>${t('A year of everything members get')}</li></ul>
      ${store ? `<button type="button" class="rp-up-go" id="rpYear">${go}</button>` : `<a class="rp-up-go" href="#/plus" data-up="report">${go}</a>`}
      ${member ? `<p class="rp-plan">${t('Your membership isn’t the yearly one, so the Deep Reading isn’t in it yet.')}</p>` : ''}</div>` : member ? `<p class="rp-plan">${t('Your membership isn’t the yearly one, so the Deep Reading isn’t in it yet.')}</p>` : '')
    + (once.length ? `<div class="rp-once">${yearly ? `<small>${t('Only want the Deep Reading?')}</small>` : ''}${once.map((w) => `<button type="button" data-way="${w.key}"><span>${w.label}</span><b>${w.price}</b></button>`).join('')}<small>${t('One payment, yours to keep')}</small></div>` : '');
  if (store) yearlyPrice().then((p) => { const el = $('#rpCost'); if (p && el) { $('b', el).textContent = p; el.hidden = false; } });
  if (!once.length && !yearly) box.insertAdjacentHTML('beforeend', `<p class="hint">${iosApp() ? t('You can’t upgrade in this version of the app. Update Flow Day, then try again.') : t('Unlocking opens soon.')}</p>`);
  const paid = () => { track('us_report', { step: 'paid' }); if (S.me) S.me.report = true; if (here()) pageReport(); else location.hash = '#/report'; };
  $('#rpYear', box)?.addEventListener('click', async () => { if (!await allowAI('report') || !here()) return; track('us_report', { step: 'buy', way: 'apple' }); offer(paid, 'report'); });
  $$('[data-way]', box).forEach((b) => b.addEventListener('click', async () => { const w = once.find((x) => x.key === b.dataset.way); if (!await allowAI('report') || !here()) return; track('us_report', { step: 'buy', way: w.key }); buyOnce(KIND, w, paid); }));
}
function ics(r, good) {
  const e = (s) => s.replace(/([\\,;])/g, '\\$1').replace(/\n/g, ' '), c = (k) => k.replaceAll('-', ''), nx = (k) => new Date(Date.parse(k + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//Flow Day//${YEAR}//EN`, ...Object.entries(good).flatMap(([k, d]) => ['BEGIN:VEVENT', `UID:${c(k)}@report.flowday`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;VALUE=DATE:${c(k)}`, `DTEND;VALUE=DATE:${c(nx(k))}`, `SUMMARY:✦ ${e(d.text)}`, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body + '\r\n'], { type: 'text/calendar' })); a.download = `flowday-${YEAR}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); track('us_report', { step: 'ics' });
}
