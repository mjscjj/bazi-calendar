// Oracle: the Daily Oracle (the English Guanyin oracle), in three steps. Same rules as the Chinese edition's 每日一签:
// 1. write what's on your mind and pick what it's about → 2. a full-screen ritual: hold to shake the tube, a lot jumps out,
// then toss the moon blocks to confirm (one up one down = yes; both up = ask more clearly; both down = not yet;
// three "not yet" = rephrase) → 3. the reading, with the best day to act on it and a Plan it link into the Calendar.
import { $, $$, esc, S, api, store, track, toast, buzz, sfx, reduced, localDay, fmt, loading, failed, elStyle, elOf, artOf, pillarOf, you, data, MONTHS, WEEK, parse, level, hourRange } from './core.js';
import { needAccount } from './onboard.js';
import { shareImage } from './share.js';

const TUBE = 'art/luck/oracle-tube.webp', BLOCKS = 'art/luck/moon-blocks.webp';
const view = () => $('#view');
const O = () => S.C.oracle;
const lotEn = (no) => O().lots[String(no)];
let drawDay = null; // the day today's lot was drawn (a toss right after midnight still belongs to it)
const topicKey = () => store.get('oracleTopic')?.day === localDay() ? store.get('oracleTopic').key : null;

export async function pageOracle() {
  view().innerHTML = `<div class="page split oracle oracle2" style="${elStyle(elOf(you()))}">
    <div class="cols"><div>
      <p class="eyebrow">One question a day</p>
      <h1 class="h1" style="margin-top:2px">Daily Oracle</h1>
      <p class="muted" style="margin:4px 0 14px">Draw a lot, then toss the moon blocks to confirm it. An old ritual from Chinese temples, for reflection, not prediction.</p>
      <section class="card orc" id="orc">${loading(260)}</section>
    </div>
    <div id="orcSide">${S.me ? `<div class="card"><div class="sec-h"><h2 class="h3">Your oracle journal</h2></div><div id="journal">${loading(70)}</div></div>`
      : `<div class="card"><p class="eyebrow">How it works</p><ol class="steps" style="margin-top:8px"><li>Write your question and pick what it's about.</li><li>Hold to shake the tube. One of 100 lots jumps out.</li><li>Toss the moon blocks. One up, one down means yes, the lot is yours.</li></ol><p class="hint">Every lot you draw is kept in your journal once you have a free account.</p></div>`}</div></div>
  </div>`;
  try {
    const t = S.today && S.today.date === localDay() ? S.today : await data.today(localDay());
    if (!$('#orc')) return;
    S.today = t; drawDay = t.date;
    render(t.draw);
  } catch (e) { $('#orc') && ($('#orc').innerHTML = failed(e.message)); }
  if (S.me) loadJournal();
}

function render(d, fresh) {
  closeRitual();
  if (!d) return askView();
  if (d.status === 'pending') return waitingView(d);
  if (d.status === 'done') return readingView(d, fresh);
  if (d.status === 'reask') return askView(d, 'Three times "not yet". Put your question another way, then draw again.');
  return closedView(d);
}

// ---- 1. what's on your mind ----
function askView(d, note) {
  const topics = Object.entries(O().topics);
  $('#orc').innerHTML = `
    ${note ? `<p class="orc-note">${esc(note)}</p>` : ''}
    <div class="orc-hero"><img src="${TUBE}" alt="" width="64" height="64"><p>Hold to shake the tube, then toss the moon blocks to confirm your lot.</p></div>
    <p class="orc-step">Step 1 of 3</p>
    <label class="h3 orc-h" for="q">What's on your mind?</label>
    <textarea class="input q" id="q" rows="2" maxlength="80" placeholder="Ask about one thing">${esc(d?.question || '')}</textarea>
    <div class="ideas">${S.C.questions.map((x) => `<button type="button">${esc(x)}</button>`).join('')}</div>
    <p class="label orc-lab">It's about</p>
    <div class="chips topics">${topics.map(([k, t]) => `<button type="button" class="pill" data-k="${k}" aria-pressed="${topicKey() === k}">${t.name}</button>`).join('')}</div>
    <button class="btn block orc-begin" id="begin">Begin ›</button>`;
  const ready = () => { $('#begin').disabled = !($('#q').value.trim() || $('.topics .pill[aria-pressed=true]')); };
  $$('.ideas button').forEach((b) => b.addEventListener('click', () => { $('#q').value = b.textContent; buzz(4); ready(); }));
  $$('.topics .pill').forEach((b) => b.addEventListener('click', () => { const on = b.getAttribute('aria-pressed') !== 'true'; $$('.topics .pill').forEach((x) => x.setAttribute('aria-pressed', String(x === b && on))); buzz(4); ready(); }));
  $('#q').addEventListener('input', ready); ready();
  $('#begin').addEventListener('click', () => {
    if (needAccount('Create a free account to draw your lot. Your journal keeps every reading.')) return;
    const q = $('#q').value.trim(), k = $('.topics .pill[aria-pressed=true]')?.dataset.k || null;
    store.set('oracleTopic', { day: localDay(), key: k });
    shakeStep(q, k);
  });
}
// a lot is drawn but not confirmed yet (left mid-ritual): pick up where you left off
function waitingView(d) {
  $('#orc').innerHTML = `<div class="orc-hero"><img src="${BLOCKS}" alt="" width="64" height="64"><p>Lot <b>No. ${d.no}</b> is waiting${d.question ? ` for “${esc(d.question)}”` : ''}. Toss the moon blocks to confirm it.</p></div>
    <button class="btn block" id="resume">Toss the moon blocks ›</button>`;
  $('#resume').addEventListener('click', () => { openRitual(d.question); tossStep(d); });
}

// ---- 2. the ritual: full screen, hold to shake, then toss ----
function openRitual(q) {
  closeRitual();
  document.body.insertAdjacentHTML('beforeend', `<div class="ritual" id="ritual" role="dialog" aria-modal="true" aria-label="Draw your lot">
    <div class="rt-bar"><div class="rt-dots"><i class="on"></i><i class="on"></i><i id="rtDot3"></i></div><button class="rt-x" id="rtClose" aria-label="Close">×</button></div>
    <div class="rt-top"><p class="rt-q">${q ? `“${esc(q)}”` : 'Your question'}</p><p class="rt-hint" id="rtHint"></p></div>
    <div class="rt-stage" id="rtStage"></div>
    <div class="rt-act" id="rtAct"></div></div>`);
  document.body.style.overflow = 'hidden';
  $('#rtClose').addEventListener('click', () => { closeRitual(); if (S.today?.draw) render(S.today.draw); });
}
function closeRitual() { $('#ritual')?.remove(); document.body.style.overflow = ''; }
function shakeStep(q, k) {
  openRitual(q);
  $('#rtHint').textContent = 'Keep your question in mind and hold the button.';
  $('#rtStage').innerHTML = `<img class="rt-tube" id="rtTube" src="${TUBE}" alt="Fortune tube"><div class="rt-stick" id="rtStick"></div>`;
  $('#rtAct').innerHTML = `<button class="hold rt-hold" id="hold"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" class="trk"/><circle cx="50" cy="50" r="46" class="fill" id="holdArc"/></svg><span>Hold to shake</span></button>`;
  let shaking = false;
  $('#hold').addEventListener('pointerdown', () => { shaking = true; $('#rtTube').classList.add('shake'); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => $('#hold').addEventListener(ev, () => { if (shaking) $('#rtTube')?.classList.remove('shake'); }));
  holdButton($('#hold'), 1300, async () => {
    shaking = false; $('#rtTube').classList.add('shake'); buzz(30);
    try {
      drawDay = localDay();
      const r = await api('POST', 'draws/today', { date: drawDay, question: q || undefined });
      track('us_oracle_draw', { topic: k, q: !!q });
      await wait(reduced() ? 0 : 900);
      if (!$('#ritual')) return;
      $('#rtTube').classList.remove('shake');
      const st = $('#rtStick'); st.textContent = `No. ${r.draw.no}`; st.classList.add('out'); sfx('clack'); buzz([20, 40, 20]);
      $('#rtHint').textContent = `Lot No. ${r.draw.no} jumped out. Now ask the moon blocks if it is yours.`;
      S.today.draw = r.draw;
      await wait(reduced() ? 0 : 1400);
      if ($('#ritual')) tossStep(r.draw);
    } catch (e) { $('#rtTube')?.classList.remove('shake'); toast(e.message); return false; } // false: the hold button resets
  });
}
const FACE = { sheng: 'yes', xiao: 'ask', yin: 'no' };
function tossStep(d) {
  const L = O().jiao, tries = d.tosses || [];
  $('#rtDot3').classList.add('on');
  $('#rtHint').textContent = tries.length ? L[tries[tries.length - 1]].line : `Lot No. ${d.no}. ${L.ask}`;
  $('#rtStage').innerHTML = `<button class="rt-blocks" id="tossArea" aria-label="Toss the moon blocks"><img src="${BLOCKS}" alt=""></button>`;
  $('#rtAct').innerHTML = `<div class="rt-tries" id="rtTries">${[0, 1, 2].map((i) => `<i class="${FACE[tries[i]] || ''}"></i>`).join('')}</div>
    <button class="btn block" id="toss">Toss the blocks</button><p class="rt-rules">${esc(L.rules)}</p>`;
  let busy = false;
  const go = async () => {
    if (busy) return; busy = true; $('#toss').disabled = true;
    const area = $('#tossArea'); area.classList.remove('fly'); void area.offsetWidth; area.classList.add('fly'); buzz(15);
    let r;
    try { r = await api('POST', 'draws/today/toss', { date: drawDay || localDay() }); } catch (e) { toast(e.message); busy = false; $('#toss').disabled = false; return; }
    await wait(reduced() ? 0 : 950);
    if (!$('#ritual')) return;
    area.classList.remove('fly'); sfx('clack'); buzz(r.toss === 'sheng' ? [20, 60, 20] : 25);
    const all = r.draw.tosses || [];
    $$('#rtTries i').forEach((x, i) => { x.className = FACE[all[i]] || ''; });
    $('#rtHint').textContent = r.toss ? `${L[r.toss].name}: ${L[r.toss].line}` : '';
    track('us_oracle_toss', { r: r.toss });
    S.today.draw = r.draw;
    if (r.draw.status === 'pending') { busy = false; $('#toss').disabled = false; $('#toss').textContent = 'Toss again'; return; }
    await wait(reduced() ? 0 : 1500);
    if ($('#ritual')) render(r.draw, true);
  };
  $('#toss').addEventListener('click', go);
  $('#tossArea').addEventListener('click', go);
}

// ---- 3. the reading: the answer first, then the verse, every topic, and a day to act on it ----
function readingView(d, fresh) {
  const en = lotEn(d.no), g = O().grades[d.grade] || d.grade, asked = topicKey();
  const tops = (d.topics || []).slice().sort((a, b) => (b.key === asked) - (a.key === asked));
  const main = tops.find((t) => t.key === asked) || tops.find((t) => t.key === 'self') || tops[0];
  const tt = O().topics[main?.key], adv = tt?.advice[String(main?.stars)];
  const stars = (n) => `<b class="stars">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></b>`;
  $('#orc').innerHTML = `
    <div class="reading reading2${fresh ? ' fresh' : ''}">
      <div class="rd-head"><span class="eyebrow">Today's lot · No. ${d.no}</span><span class="chip grade g${d.grade === '上签' ? 1 : d.grade === '下签' ? 3 : 2}">${g}</span></div>
      <h2 class="rd-title">${esc(en.title)}</h2>
      <div class="verse">${en.verse.map((l, i) => `<p style="--i:${i}">${esc(l)}</p>`).join('')}</div>
      <div class="answer2"><p class="eyebrow">For your question${tt ? ` · ${tt.name}` : ''}</p>${d.question ? `<p class="aq">${esc(d.question)}</p>` : ''}
        <p>${esc(en.reading)}</p>
        ${main && tt ? `<div class="h3 astars"><span>${tt.name}</span>${stars(main.stars)}</div>${adv ? `<p>${esc(adv.say)}</p><ul>${adv.do.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}` : ''}</div>
      <div class="chips" style="margin-top:12px"><span class="chip kw">${esc(en.keyword)}</span></div>
      <div class="actcard" id="actCard"${S.C.pickFor[main?.key] ? '' : ' hidden'}><img id="actCup" src="${S.C.energyCups.full.art}" alt="" width="40" height="40"><div><b id="actDay">Best day to act on this</b><small id="actMeta">Finding it on your calendar…</small></div>
        <a class="btn sm" id="actLink" href="#/calendar${S.C.pickFor[main?.key] ? `?t=${encodeURIComponent(S.C.pickFor[main.key])}` : ''}">Plan it ›</a></div>
      <p class="label" style="margin:18px 0 0">Every topic</p>
      <div class="tgrid">${tops.filter((t) => t !== main).map((t) => `<button data-k="${t.key}" aria-expanded="false"><span>${O().topics[t.key]?.name || t.key}</span>${stars(t.stars)}</button>`).join('')}</div>
      <div id="tdetail"></div>
      <button class="btn ghost block" id="shareLot" style="margin-top:14px">Share this reading</button>
      <p class="hint" style="text-align:center">One lot a day. Come back tomorrow for a new one.</p>
    </div>`;
  if (fresh) { buzz([10, 40, 10]); setTimeout(() => sfx('chime'), 400); track('us_oracle_read', { no: d.no, grade: d.grade }); if (S.me) loadJournal(); }
  $$('.tgrid button').forEach((b) => b.addEventListener('click', () => {
    const open = b.getAttribute('aria-expanded') !== 'true';
    $$('.tgrid button').forEach((x) => x.setAttribute('aria-expanded', String(x === b && open)));
    const t = tops.find((x) => x.key === b.dataset.k), a = O().topics[t.key]?.advice[String(t.stars)];
    $('#tdetail').innerHTML = open && a ? `<div class="tdetail"><p><b>${O().topics[t.key].name}:</b> ${esc(a.say)}</p><ul>${a.do.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
    buzz(4);
  }));
  actDay(main?.key);
  $('#shareLot').addEventListener('click', () => {
    const p = pillarOf(localDay());
    shareImage(() => import('./share.js').then((m) => m.drawCardPublic({ art: artOf(p.cn), el: elOf(you()), kicker: `Daily Oracle · ${g}`, title: en.title, sub: en.keyword, meta: `Lot No. ${d.no} · ${fmt(localDay(), 'long')}`, body: en.verse.join(' / ') })), `flowday-oracle-${d.no}.jpg`, 'oracle');
  });
}
// the oracle says "act" or "wait" — this finds when: the best day ahead for that kind of thing
async function actDay(key) {
  const type = S.C.pickFor[key];
  if (!type) return;
  try {
    const r = await data.pick(type, '1m'), p = r.picks[0];
    if (!$('#actDay')) return;
    if (!p) { $('#actMeta').textContent = 'Pick the day that suits you on your calendar'; return; }
    const t = new Date(p.y, p.m - 1, p.d), cups = S.C.energyCups, c = Object.keys(cups).find((k) => cups[k].levels?.includes(p.level.k));
    $('#actDay').textContent = `Best day to act: ${WEEK[t.getDay()]}, ${MONTHS[t.getMonth()].slice(0, 3)} ${t.getDate()}`;
    $('#actMeta').textContent = `${p.hours?.[0] != null ? `${hourRange(p.hours[0])} · ` : ''}${level(p.level.k).word} ${p.score} · for ${S.C.pickTypes[type].charAt(0).toLowerCase() + S.C.pickTypes[type].slice(1)}`;
    if (c) $('#actCup').src = cups[c].art;
  } catch { $('#actMeta') && ($('#actMeta').textContent = 'Find it on your calendar'); }
}
function closedView(d) {
  $('#orc').innerHTML = `<div class="orc-hero"><img src="${BLOCKS}" alt="" width="64" height="64"><p>Lot <b>No. ${d.no}</b>${d.question ? ` · “${esc(d.question)}”` : ''}</p></div>
    <p class="orc-note" style="text-align:center;margin:0">${O().jiao.closed}</p>`;
}

async function loadJournal() {
  try {
    const { list } = await api('GET', 'draws');
    if (!$('#journal')) return;
    $('#journal').innerHTML = list.length ? list.slice(0, 30).map((x) => { const en = lotEn(x.no); return `<div class="jrow"><div class="jd"><b>${fmt(x.day, 'md')}</b><span>No. ${x.no}</span></div>
      <div><h3>${esc(en?.title || '')}</h3><p>${esc(en?.keyword || '')}${x.question ? ` · “${esc(x.question)}”` : ''}</p></div></div>`; }).join('')
      : '<p class="small" style="margin:0">Every lot you draw is kept here.</p>';
  } catch { $('#journal') && ($('#journal').innerHTML = ''); }
}

// ---- helpers ----
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function holdButton(btn, ms, done) {
  const arc = btn.querySelector('.fill'), c = 2 * Math.PI * 46;
  arc.style.strokeDasharray = `0 ${c}`;
  let t0 = 0, raf = 0, fired = false;
  const reset = () => { fired = false; btn.classList.remove('on', 'done'); arc.style.strokeDasharray = `0 ${c}`; };
  const fire = () => { fired = true; btn.classList.add('done'); Promise.resolve(done()).then((ok) => { if (ok === false) reset(); }); };
  const step = (t) => { const k = Math.min(1, (t - t0) / ms); arc.style.strokeDasharray = `${c * k} ${c}`; if (k >= 1) { fire(); return; } if (Math.round(k * 10) !== Math.round((k - 0.02) * 10)) buzz(3); raf = requestAnimationFrame(step); };
  const start = (e) => { e.preventDefault(); if (fired) return; t0 = performance.now(); btn.classList.add('on'); raf = requestAnimationFrame(step); };
  const stop = () => { if (fired) return; cancelAnimationFrame(raf); btn.classList.remove('on'); arc.style.strokeDasharray = `0 ${c}`; };
  btn.addEventListener('pointerdown', start); btn.addEventListener('pointerup', stop); btn.addEventListener('pointerleave', stop); btn.addEventListener('pointercancel', stop);
  btn.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !fired) fire(); });
}
