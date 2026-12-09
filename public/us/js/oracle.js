// Luck: two tabs, Ask the Oracle (this file) and Grow your luck (luck.js), with the progress strip under them.
// Ask the Oracle: the Daily Oracle (the English Guanyin oracle), in three steps. Same rules as the Chinese edition's 每日一签:
// 1. write what's on your mind (the server works out what it's about) → 2. a full-screen ritual: hold to shake the tube, a lot jumps out,
// then toss the moon blocks to confirm (one up one down = yes; both up = ask more clearly; both down = not yet;
// three "not yet" = rephrase) → 3. the reading. Every lot is kept in My lots to read again; a Lower lot can be burned
// (an old temple custom), which hides it from My lots and the monthly recap.
import { $, $$, esc, S, api, track, toast, buzz, sfx, reduced, localDay, fmt, loading, failed, elStyle, elOf, artOf, pillarOf, you, data, openSheet, closeSheet, t, zh, shareLink } from './core.js';
import { needAccount } from './onboard.js';
import { shareImage } from './share.js';
import { growHtml, bindGrow, loadLuck, luckStrip } from './luck.js';

const TUBE = 'art/luck/oracle-tube.webp', BLOCKS = 'art/luck/moon-blocks.webp';
// the moon blocks as they land: one up one down (yes), both flat up (ask again), both round up (not yet); held together before a toss
const LANDED = { sheng: BLOCKS, xiao: 'art/luck/jiao-both-flat.webp', yin: 'art/luck/jiao-both-round.webp' }, HELD = 'art/luck/jiao-held.webp';
const view = () => $('#view');
const O = () => S.C.oracle;
const lotEn = (no) => O().lots[String(no)];
let drawDay = null; // the day today's lot was drawn (a toss right after midnight still belongs to it)
let lots = []; // My lots, newest first
const LOWER = '下签';
const gcls = (g) => (g === '上签' ? 1 : g === LOWER ? 3 : 2);
// the lot number on its own ("No. 12"); Chinese reads it as 第 12 签 ("No. {n}" is taken by another screen)
const lotNo = (n) => (zh ? t('Lot No. {n}', { n }) : `No. ${n}`);

export async function pageOracle(tab) {
  const grow = tab === 'grow';
  view().innerHTML = `<div class="page oracle oracle2 luckpage" style="${elStyle(elOf(you()))}">
    <div class="orc-col">
      <div class="phead"><p class="eyebrow">${t('Luck')}</p><h1 class="h1">${t('Make your own luck')}</h1>
      <p class="sub">${t('Ask the Oracle one question, then grow your luck with small daily acts.')}</p></div>
      <div class="lk-seg" role="tablist"><button type="button" role="tab" id="tabAsk" aria-pressed="${!grow}">${t('Ask the Oracle')}</button><button type="button" role="tab" id="tabGrow" aria-pressed="${grow}">${t('Grow your luck')}</button></div>
    </div>
    <div class="orc-col" id="askSec"${grow ? ' hidden' : ''}>
      <section class="card orc" id="orc">${loading(260)}</section>
      <section class="mylots"><h2 class="h3">${t('My lots')}</h2><p class="muted">${S.me ? t('Every lot you draw is kept here. Tap one to read it again.') : t('Every lot you draw is kept here once you have a free account.')}</p><div class="lotrow" id="lotRow"></div></section>
    </div>
    <div class="lk-grow" id="growSec"${grow ? '' : ' hidden'}><div class="lk-strip" id="luckStrip"></div>${growHtml()}</div>
  </div>`;
  const pick = (g) => {
    $('#tabAsk').setAttribute('aria-pressed', String(!g)); $('#tabGrow').setAttribute('aria-pressed', String(g));
    $('#askSec').hidden = g; $('#growSec').hidden = !g; buzz(4);
    history.replaceState(null, '', g ? '#/oracle?tab=grow' : '#/oracle');
  };
  $('#tabAsk').addEventListener('click', () => pick(false));
  $('#tabGrow').addEventListener('click', () => pick(true));
  luckStrip(); bindGrow(); loadLuck();
  try {
    const td = S.today && S.today.date === localDay() ? S.today : await data.today(localDay());
    if (!$('#orc')) return;
    S.today = td; drawDay = td.date;
    render(td.draw);
  } catch (e) { $('#orc') && ($('#orc').innerHTML = failed(e.message)); }
  if (S.me) loadLots();
}

function render(d, fresh) {
  closeRitual();
  if (!d) return askView();
  if (d.status === 'pending') return waitingView(d);
  if (d.status === 'done') return d.burned ? burnedView() : readingView(d, fresh);
  if (d.status === 'reask') return askView(d, t('Three times "not yet". Put your question another way, then draw again.'));
  return closedView(d);
}

// ---- 1. what's on your mind ----
function askView(d, note) {
  $('#orc').innerHTML = `
    ${note ? `<p class="orc-note">${esc(note)}</p>` : ''}
    <div class="orc-hero"><img src="${TUBE}" alt="" width="64" height="64"><p>${t('Hold to shake the tube, then toss the moon blocks to confirm your lot.')}</p></div>
    <p class="orc-step">${t('Step 1 of 3')}</p>
    <label class="h3 orc-h" for="q">${t("What's on your mind?")}</label>
    <textarea class="input q" id="q" rows="2" maxlength="80" placeholder="${t('Ask about one thing')}">${esc(d?.question || '')}</textarea>
    <div class="ideas">${S.C.questions.map((x) => `<button type="button">${esc(x)}</button>`).join('')}</div>
    <button class="btn block orc-begin" id="begin">${t('Begin ›')}</button>
    <p class="hint orc-foot">${t('An old ritual from Chinese temples, for reflection, not prediction.')}</p>`;
  const ready = () => { $('#begin').disabled = !$('#q').value.trim(); };
  $$('.ideas button').forEach((b) => b.addEventListener('click', () => { $('#q').value = b.textContent; buzz(4); ready(); }));
  $('#q').addEventListener('input', ready); ready();
  $('#begin').addEventListener('click', () => {
    if (needAccount(t('Create a free account to draw your lot. My lots keeps every reading.'))) return;
    shakeStep($('#q').value.trim());
  });
}
// a lot is drawn but not confirmed yet (left mid-ritual): pick up where you left off
function waitingView(d) {
  $('#orc').innerHTML = `<div class="orc-hero"><img src="${BLOCKS}" alt="" width="64" height="64"><p>${d.question ? t('Lot {no} is waiting for “{q}”. Toss the moon blocks to confirm it.', { no: `<b>${lotNo(d.no)}</b>`, q: esc(d.question) }) : t('Lot {no} is waiting. Toss the moon blocks to confirm it.', { no: `<b>${lotNo(d.no)}</b>` })}</p></div>
    <button class="btn block" id="resume">${t('Toss the moon blocks ›')}</button>`;
  $('#resume').addEventListener('click', () => { openRitual(d.question); tossStep(d); });
}

// ---- 2. the ritual: full screen, hold to shake, then toss ----
function openRitual(q) {
  closeRitual();
  document.body.insertAdjacentHTML('beforeend', `<div class="ritual" id="ritual" role="dialog" aria-modal="true" aria-label="${t('Draw your lot')}">
    <div class="rt-bar"><div class="rt-dots"><i class="on"></i><i class="on"></i><i id="rtDot3"></i></div><button class="rt-x" id="rtClose" aria-label="${t('Close')}">×</button></div>
    <div class="rt-top"><p class="rt-q">${q ? `“${esc(q)}”` : t('Your question')}</p><p class="rt-hint" id="rtHint"></p></div>
    <div class="rt-stage" id="rtStage"></div>
    <div class="rt-act" id="rtAct"></div></div>`);
  document.body.style.overflow = 'hidden';
  $('#rtClose').addEventListener('click', () => { closeRitual(); if (S.today?.draw) render(S.today.draw); });
}
function closeRitual() { $('#ritual')?.remove(); document.body.style.overflow = ''; }
function shakeStep(q) {
  openRitual(q);
  $('#rtHint').textContent = t('Keep your question in mind and hold the button.');
  $('#rtStage').innerHTML = `<img class="rt-tube" id="rtTube" src="${TUBE}" alt="${t('Fortune tube')}"><div class="rt-stick" id="rtStick"></div>`;
  $('#rtAct').innerHTML = `<button class="hold rt-hold" id="hold"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" class="trk"/><circle cx="50" cy="50" r="46" class="fill" id="holdArc"/></svg><span>${t('Hold to shake')}</span></button>`;
  let shaking = false;
  $('#hold').addEventListener('pointerdown', () => { shaking = true; $('#rtTube').classList.add('shake'); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => $('#hold').addEventListener(ev, () => { if (shaking) $('#rtTube')?.classList.remove('shake'); }));
  holdButton($('#hold'), 1300, async () => {
    shaking = false; $('#rtTube').classList.add('shake'); buzz(30);
    try {
      drawDay = localDay();
      const r = await api('POST', 'draws/today', { date: drawDay, question: q || undefined });
      track('us_oracle_draw', { q: !!q });
      await wait(reduced() ? 0 : 900);
      if (!$('#ritual')) return;
      $('#rtTube').classList.remove('shake');
      const st = $('#rtStick'); st.textContent = lotNo(r.draw.no); st.classList.add('out'); sfx('clack'); buzz([20, 40, 20]);
      $('#rtHint').textContent = t('Lot No. {n} jumped out. Now ask the moon blocks if it is yours.', { n: r.draw.no });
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
  $('#rtHint').textContent = tries.length ? L[tries[tries.length - 1]].line : `${t('Lot No. {n}.', { n: d.no })}${zh ? '' : ' '}${L.ask}`;
  $('#rtStage').innerHTML = `<button class="rt-blocks" id="tossArea" aria-label="${t('Toss the moon blocks')}"><img id="rtBlocks" src="${tries.length ? LANDED[tries[tries.length - 1]] : HELD}" alt=""></button>`;
  $('#rtAct').innerHTML = `<div class="rt-tries" id="rtTries">${[0, 1, 2].map((i) => `<i class="${FACE[tries[i]] || ''}"></i>`).join('')}</div>
    <button class="btn block" id="toss">${t('Toss the blocks')}</button><p class="rt-rules">${esc(L.rules)}</p>`;
  let busy = false;
  const go = async () => {
    if (busy) return; busy = true; $('#toss').disabled = true;
    const area = $('#tossArea'); $('#rtBlocks').src = HELD; area.classList.remove('fly'); void area.offsetWidth; area.classList.add('fly'); buzz(15);
    let r;
    try { r = await api('POST', 'draws/today/toss', { date: drawDay || localDay() }); } catch (e) { toast(e.message); busy = false; $('#toss').disabled = false; return; }
    await wait(reduced() ? 0 : 950);
    if (!$('#ritual')) return;
    area.classList.remove('fly'); if (r.toss) $('#rtBlocks').src = LANDED[r.toss]; sfx('clack'); buzz(r.toss === 'sheng' ? [20, 60, 20] : 25);
    const all = r.draw.tosses || [];
    $$('#rtTries i').forEach((x, i) => { x.className = FACE[all[i]] || ''; });
    $('#rtHint').textContent = r.toss ? `${L[r.toss].name}${zh ? '：' : ': '}${L[r.toss].line}` : '';
    track('us_oracle_toss', { r: r.toss });
    S.today.draw = r.draw;
    if (r.draw.status === 'pending') { busy = false; $('#toss').disabled = false; $('#toss').textContent = t('Toss again'); return; }
    await wait(reduced() ? 0 : 1500);
    if ($('#ritual')) render(r.draw, true);
  };
  $('#toss').addEventListener('click', go);
  $('#tossArea').addEventListener('click', go);
}

// ---- 3. the reading: the verse, the answer to your question, every topic; a Lower lot can be burned ----
function readingView(d, fresh) {
  const en = lotEn(d.no), g = O().grades[d.grade] || d.grade;
  const tops = topicsOf(d);
  const main = mainTopic(d);
  const tt = O().topics[main?.key], adv = tt?.advice[String(main?.stars)];
  const stars = (n) => `<b class="stars">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></b>`;
  $('#orc').innerHTML = `
    <div class="reading reading2${d.grade === LOWER ? ' low' : ''}${fresh ? ' fresh' : ''}">
      <div class="rd-head"><span class="eyebrow">${t("Today's lot · No. {n}", { n: d.no })}</span><span class="chip grade g${gcls(d.grade)}">${g}</span></div>
      <h2 class="rd-title">${esc(en.title)}</h2>
      <div class="verse">${en.verse.map((l, i) => `<p style="--i:${i}">${esc(l)}</p>`).join('')}</div>
      <div class="answer2"><p class="eyebrow">${t('For your question')}${tt ? ` · ${tt.name}` : ''}</p>${d.question ? `<p class="aq">${esc(d.question)}</p>` : ''}
        <p>${esc(en.reading)}</p>
        ${main && tt ? `<div class="h3 astars"><span>${tt.name}</span>${stars(main.stars)}</div>${adv ? `<p>${esc(adv.say)}</p><ul>${adv.do.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}` : ''}</div>
      <div class="chips" style="margin-top:12px"><span class="chip kw">${esc(en.keyword)}</span></div>
      ${d.grade === LOWER ? `<div class="burnrow"><div><b>${t("Don't want to carry this one?")}</b><small>${t('An old temple custom: burn the lot and let it go.')}</small></div><button class="btn sm" id="burnToday">${t('Burn it')}</button></div>` : ''}
      <p class="label" style="margin:18px 0 0">${t('Every topic')}</p>
      <div class="tgrid">${tops.filter((x) => x !== main).map((x) => `<button data-k="${x.key}" aria-expanded="false"><span>${O().topics[x.key]?.name || x.key}</span>${stars(x.stars)}</button>`).join('')}</div>
      <div id="tdetail"></div>
      <button class="btn ghost block" id="shareLot" style="margin-top:14px">${t('Share this reading')}</button>
      <p class="hint" style="text-align:center">${t('Saved to My lots. One lot a day, come back tomorrow for a new one.')}</p>
    </div>`;
  if (fresh) { buzz([10, 40, 10]); setTimeout(() => sfx('chime'), 400); track('us_oracle_read', { no: d.no, grade: d.grade }); if (S.me) loadLots(); }
  $$('.tgrid button').forEach((b) => b.addEventListener('click', () => {
    const open = b.getAttribute('aria-expanded') !== 'true';
    $$('.tgrid button').forEach((x) => x.setAttribute('aria-expanded', String(x === b && open)));
    const tp = tops.find((x) => x.key === b.dataset.k), a = O().topics[tp.key]?.advice[String(tp.stars)];
    $('#tdetail').innerHTML = open && a ? `<div class="tdetail"><p><b>${O().topics[tp.key].name}${zh ? '：' : ':'}</b>${zh ? '' : ' '}${esc(a.say)}</p><ul>${a.do.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
    buzz(4);
  }));
  $('#burnToday')?.addEventListener('click', () => burn(drawDay || localDay()));
  $('#shareLot').addEventListener('click', () => {
    const p = pillarOf(localDay());
    shareImage(() => import('./share.js').then((m) => m.drawCardPublic({ art: artOf(p.cn), el: elOf(you()), kicker: t('Daily Oracle · {grade}', { grade: g }), title: en.title, sub: en.keyword, meta: t('Lot No. {n} · {date}', { n: d.no, date: fmt(localDay(), 'long') }), body: en.verse.join(' / ') })), `flowday-oracle-${d.no}.jpg`, 'oracle',
      { link: shareLink(`s/${p.slug}`, 'oracle'), slug: p.slug, text: t('I drew lot No. {n} on Flow Day today: “{title}”.', { n: d.no, title: en.title }) });
  });
}
function closedView(d) {
  $('#orc').innerHTML = `<div class="orc-hero"><img src="${BLOCKS}" alt="" width="64" height="64"><p>${t('Lot {no}', { no: `<b>${lotNo(d.no)}</b>` })}${d.question ? ` · “${esc(d.question)}”` : ''}</p></div>
    <p class="orc-note" style="text-align:center;margin:0">${O().jiao.closed}</p>`;
}

function burnedView() {
  $('#orc').innerHTML = `<div class="reading reading2 ash"><p class="eyebrow">${t("Today's lot")}</p><h2 class="rd-title">${t('Bad luck, sent away ✦')}</h2>
    <p class="muted" style="margin:6px 0 0;line-height:1.6">${t("Today's lot is gone, and so is the worry that came with it. Come back tomorrow for a new one.")}</p></div>`;
}
// topics with English text only; the one the server read from the question first, else Overall
const topicsOf = (x) => (x.topics || []).filter((t) => O().topics[t.key]);
const mainTopic = (x) => topicsOf(x).find((t) => t.asked) || topicsOf(x).find((t) => t.key === 'self') || topicsOf(x)[0];

// ---- My lots: every lot you drew, newest first; tap to read it again ----
async function loadLots() {
  try {
    ({ list: lots } = await api('GET', 'draws'));
    drawLots();
  } catch { $('#lotRow') && ($('#lotRow').innerHTML = ''); }
}
function drawLots() {
  if (!$('#lotRow')) return;
  $('#lotRow').innerHTML = lots.map((x, i) => { const en = lotEn(x.no); return `<button class="slip g${gcls(x.grade)}" data-i="${i}">
    <span class="sd">${x.day === localDay() ? t('Today') : fmt(x.day, 'md')} · ${lotNo(x.no)}</span><span class="chip grade g${gcls(x.grade)}">${O().grades[x.grade] || x.grade}</span>
    <b>${esc(en?.title || '')}</b>${x.question ? `<q>“${esc(x.question)}”</q>` : ''}</button>`; }).join('');
  $$('#lotRow .slip').forEach((b) => b.addEventListener('click', () => openLot(lots[+b.dataset.i])));
}
function openLot(x) {
  const en = lotEn(x.no), m = mainTopic(x), tt = O().topics[m?.key], adv = tt?.advice[String(m?.stars)];
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${x.day === localDay() ? t('Today') : fmt(x.day, 'long')} · ${t('Lot No. {n}', { n: x.no })}</p>
    <div class="lotsheet"><div class="rd-head"><h2 class="rd-title">${esc(en.title)}</h2><span class="chip grade g${gcls(x.grade)}">${O().grades[x.grade] || x.grade}</span></div>
    <div class="verse">${en.verse.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
    <div class="answer2"><p class="eyebrow">${t('For your question')}${tt ? ` · ${tt.name}` : ''}</p>${x.question ? `<p class="aq">${esc(x.question)}</p>` : ''}<p>${esc(en.reading)}</p>
      ${adv ? `<p>${esc(adv.say)}</p><ul>${adv.do.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}</div>
    ${x.grade === LOWER ? `<button class="btn block burnbtn" id="burnLot">${t('Burn this lot')}</button><p class="hint" style="text-align:center">${t("An old temple custom: burn a lot you don't want to carry, and let it go.")}</p>` : ''}</div>`, 'lotpanel');
  $('#burnLot')?.addEventListener('click', () => burn(x.day));
}

// ---- burning a Lower lot: the paper burns, a little grey cloud of bad luck flies off, "Bad luck, sent away!" ----
async function burn(day) {
  const x = lots.find((l) => l.day === day) || (S.today?.draw?.status === 'done' && day === (drawDay || localDay()) ? S.today.draw : null);
  if (!x) return;
  const en = lotEn(x.no);
  const sparks = Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * 6.283, r = 95 + (k % 3) * 28; return `<i class="spark" style="--x:${Math.round(Math.cos(a) * r)}px;--y:${Math.round(Math.sin(a) * r * 0.8)}px;--d:${(k % 4) * 0.06}s;--s:${20 + (k % 3) * 8}px">${k % 2 ? '✦' : '✧'}</i>`; }).join('');
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow" id="bwLabel">${t('Burning…')}</p>
    <div class="burnwrap" id="bw"><div class="paper"><b>${esc(en.title)}</b>${en.verse.map(esc).join('<br>')}</div>${[-40, -10, 20, 45, 5].map((dx, k) => `<i class="ember" style="left:${30 + k * 15}%;--x:${dx}px;animation-delay:${0.4 + k * 0.25}s"></i>`).join('')}</div>
    <div class="burned"><i class="glow"></i>${sparks}${[-50, -15, 20, 55].map((dx, k) => `<i class="puff" style="--x:${dx}px;--d:${k * 0.18}s"></i>`).join('')}
      <i class="cloud"><svg viewBox="0 0 80 52" width="76" height="50"><path d="M20 46a14 14 0 0 1-2-28 18 18 0 0 1 34-6 13 13 0 0 1 12 20 10 10 0 0 1-4 14z" fill="#8e8798"/><circle cx="31" cy="29" r="2.4" fill="#fff"/><circle cx="47" cy="29" r="2.4" fill="#fff"/><path d="M33 38q6-5 12 0" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg></i>
      <div class="sent">${t('Bad luck, sent away!').match(zh ? /[^，]+，?/g : /\S+/g).map((w, k) => `<span class="w" style="animation-delay:${0.15 + k * 0.16}s">${w}</span>`).join(zh ? '' : ' ')}</div>
      <div class="sub2">${t("You don't have to carry it.")}<br>${t('Tomorrow brings a new lot.')}</div></div>
    <button class="btn block" id="bDone" style="visibility:hidden">${t('Done')}</button>`, 'burnpanel');
  buzz([20, 80, 20]);
  const anim = wait(reduced() ? 0 : 2700);
  requestAnimationFrame(() => $('#bw')?.classList.add('burning'));
  try { await api('POST', 'draws/burn', { day }); } catch (e) { closeSheet(); toast(e.message); return; }
  track('us_oracle_burn', { no: x.no });
  lots = lots.filter((l) => l.day !== day); drawLots();
  if (S.today?.draw && day === (drawDay || S.today.date)) { S.today.draw.burned = true; burnedView(); }
  await anim;
  if (!$('#bw')) return;
  $('#bw').classList.add('done'); $('#bwLabel').textContent = t('Let it go'); buzz([15, 40, 15, 40, 30]); sfx('chime');
  $('#bDone').style.visibility = 'visible'; $('#bDone').addEventListener('click', () => closeSheet());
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
