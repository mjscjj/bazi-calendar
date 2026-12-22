import { allowAI } from './ai-permissions.js';
import { hasStore, offer } from './storekit.js';
import { iosApp, plusHidden } from './core.js';
// Luck: two tabs, Ask the Oracle (this file) and Grow your luck (luck.js), with the progress strip under them.
// Ask the Oracle: the Daily Oracle (the English Guanyin oracle), in three steps. Same rules as the Chinese edition's 每日一签:
// 1. write what's on your mind (the server works out what it's about) → 2. a full-screen ritual: hold to shake the tube, a lot jumps out,
// then toss the moon blocks to confirm (one up one down = yes; both up = ask more clearly; both down = not yet;
// three "not yet" = rephrase) → 3. the reading. Every lot is kept in My lots to read again; a Lower lot can be burned
// (an old temple custom), which hides it from My lots and the monthly recap.
// One lot answers one matter. Paid members may ask about up to three different matters a day ("Ask about another matter"):
// each is a full draw of its own (question, shake, moon blocks, lot, reading), never the same question again. Everyone else gets a
// quiet "Ask about another matter" that explains the custom and points to membership. Members also get the lot master's reading of a lot
// (written once per lot, line by line, for their question and their day); follow-up questions go to Ask Flow Day (chat.js).
// A lot card carries the person's red name seal when they have chosen an unlocked Chinese name (name.js); never in Chinese,
// where the name feature isn't shown.
import { $, $$, esc, S, api, track, toast, buzz, sfx, reduced, localDay, fmt, loading, failed, elStyle, elOf, you, data, openSheet, closeSheet, t, zh, lang, shareLink } from './core.js';
import { needAccount, takeDraft } from './onboard.js';
import { shareImage } from './share.js';
import { growHtml, bindGrow, loadLuck, pouchReady, openPouch, breatheSheet, giftSendSheet } from './luck.js';
import { askBoxHtml, bindAskBox } from './chat.js';

const TUBE = 'art/luck/oracle-tube.webp', BLOCKS = 'art/luck/moon-blocks.webp';
// the moon blocks as they land: one up one down (yes), both flat up (ask again), both round up (not yet); held together before a toss
const LANDED = { sheng: BLOCKS, xiao: 'art/luck/jiao-both-flat.webp', yin: 'art/luck/jiao-both-round.webp' }, HELD = 'art/luck/jiao-held.webp';
const view = () => $('#view');
// Ask Flow Day (AI) is shown when the server has it on; a guest sees it too and is asked to make an account
const chatOn = () => !S.me || !!S.today?.chat?.on;
const O = () => S.C.oracle;
const lotEn = (no) => O().lots[String(no)];
let drawDay = null; // the day today's lot was drawn (a toss right after midnight still belongs to it)
let lots = []; // My lots, newest first
// today's matters (oldest first), and what this person may do: { max: matters a day, plus: real paid member, seal: chosen name or null }
const todayDraws = () => S.today?.draws || (S.today?.draw ? [S.today.draw] : []);
const info = () => S.today?.oracle || { max: 1, plus: false, seal: null };
// keep S.today in step after a draw or a toss: the latest matter is S.today.draw, every matter is in S.today.draws
function keep(d) {
  if (!S.today || !d) return;
  const all = todayDraws().filter((x) => (x.matter || 1) !== (d.matter || 1));
  S.today.draws = [...all, d].sort((a, b) => (a.matter || 1) - (b.matter || 1));
  S.today.draw = S.today.draws.at(-1);
}
const seal = () => (zh ? null : info().seal);
const sealImg = (cls, size) => (seal() ? `<img class="${cls}" src="../api/seal/${encodeURIComponent(seal())}.svg?size=${size}" alt="" aria-hidden="true">` : '');
const LOWER = '下签';
const gcls = (g) => (g === '上签' ? 1 : g === LOWER ? 3 : 2);
// the lot number on its own ("No. 12"); Chinese reads it as 第 12 签 ("No. {n}" is taken by another screen)
const lotNo = (n) => (lang === 'en' ? `No. ${n}` : t('Lot No. {n}', { n }));

export async function pageOracle(tab, act) { // act 'breathe': open Breathe at once (the way in from a song)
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
    <div class="lk-grow" id="growSec"${grow ? '' : ' hidden'}>${growHtml()}</div>
  </div>`;
  const pick = (g) => {
    $('#tabAsk').setAttribute('aria-pressed', String(!g)); $('#tabGrow').setAttribute('aria-pressed', String(g));
    $('#askSec').hidden = g; $('#growSec').hidden = !g; buzz(4);
    history.replaceState(null, '', g ? '#/oracle?tab=grow' : '#/oracle');
  };
  $('#tabAsk').addEventListener('click', () => pick(false));
  $('#tabGrow').addEventListener('click', () => pick(true));
  const loaded = loadLuck(); bindGrow();
  if (act === 'breathe') { history.replaceState(null, '', '#/oracle?tab=grow'); breatheSheet(); }
  if (act === 'gift') { history.replaceState(null, '', '#/oracle?tab=grow'); loaded.then(giftSendSheet); } // from the members' card: give this week's pouch
  try {
    const td = S.today && S.today.date === localDay() ? S.today : await data.today(localDay());
    if (!$('#orc')) return;
    if (td.draws?.length) td.draw = td.draws.at(-1); // one object per lot, so what a view learns (a reading is ready) stays with it
    S.today = td; drawDay = td.date;
    render(td.draw);
  } catch (e) { $('#orc') && ($('#orc').innerHTML = failed(e.message)); }
  if (S.me) loadLots();
}

function render(d, fresh) {
  closeRitual();
  if (!d) return askView();
  if (d.status === 'pending') waitingView(d);
  else if (d.status === 'done') d.burned ? burnedView(d) : readingView(d, fresh);
  else if (d.status === 'reask') askView(d, t('Three times "not yet". Put your question another way, then draw again.'));
  else closedView(d);
  mattersBar(d);
}
// several matters today: a quiet row of today's lots on top of the card, tap one to read it again
function mattersBar(d) {
  const all = todayDraws();
  if (all.length < 2 || !$('#orc')) return;
  $('#orc').insertAdjacentHTML('afterbegin', `<div class="orc-matters" role="group" aria-label="${t("Today's matters")}"><span>${t("Today's matters")}</span>${all.map((x) => `<button type="button" data-m="${x.matter}" aria-pressed="${x.matter === d.matter}">${x.status === 'reask' ? t('Matter {n}', { n: x.matter }) : lotNo(x.no)}</button>`).join('')}</div>`);
  $$('#orc .orc-matters button').forEach((b) => b.addEventListener('click', () => { const x = todayDraws().find((y) => y.matter === +b.dataset.m); if (x && x !== d) { buzz(4); render(x); } }));
}
// under a finished matter: a member may ask about another one (up to three a day); anyone else sees what the custom is and what membership adds
function moreHtml() {
  if (!S.me) return '';
  const all = todayDraws(), I = info(), last = all.at(-1);
  if (!last || !['done', 'closed'].includes(last.status)) return '';
  if (!I.plus) return plusHidden() ? '' : `<button type="button" class="orc-more-link" id="moreOffer">${t('Ask about another matter')} <span aria-hidden="true">›</span></button>`;
  if (all.length >= I.max) return `<p class="hint orc-more-done">${t("You've asked about {n} matters today. Come back tomorrow for new lots.", { n: I.max })}</p>`;
  return `<div class="orc-more"><div><b>${t('Ask about another matter')}</b><small>${t('{n} of {max} matters today', { n: all.length, max: I.max })}</small></div><button class="btn sm" id="moreGo">${t('Begin ›')}</button></div>`;
}
function bindMore() {
  $('#moreGo')?.addEventListener('click', () => { buzz(4); askView(null, null, todayDraws().length + 1); $('#orc').scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' }); });
  $('#moreOffer')?.addEventListener('click', () => plusOffer('more'));
}

// ---- 1. what's on your mind ----
// more = the number of a new matter (2 or 3) when a member asks about another matter today
// the same question again (case, spaces and punctuation aside) is not a new matter; the server checks the same way
const askKey = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
function askView(d, note, more) {
  const matter = more || d?.matter || 1, earlier = todayDraws().filter((x) => x.matter !== matter && x.question);
  $('#orc').innerHTML = `
    ${note ? `<p class="orc-note">${esc(note)}</p>` : ''}
    ${more ? `<div class="orc-another"><p class="eyebrow">${t('Another matter · {n} of {max}', { n: more, max: info().max })}</p>
      <p>${t('One lot answers one matter. Bring something different from what you asked earlier today, not the same question again.')}</p>
      ${earlier.length ? `<p class="orc-asked">${t('Asked today:')} ${earlier.map((x) => `<span>“${esc(x.question)}”</span>`).join(' ')}</p>` : ''}</div>`
    : `<div class="orc-hero"><img src="${TUBE}" alt="" width="64" height="64"><p>${t('Hold to shake the tube, then toss the moon blocks to confirm your lot.')}</p></div>`}
    <p class="orc-step">${t('Step 1 of 3')}</p>
    <label class="h3 orc-h" for="q">${more ? t('What is the other matter?') : t("What's on your mind?")}</label>
    <textarea class="input q" id="q" rows="2" maxlength="80" placeholder="${more ? t('A different matter from earlier today') : t('Ask about one thing')}">${esc(d?.question || '')}</textarea>
    <div class="ideas">${S.C.questions.filter((x) => !earlier.some((y) => askKey(y.question) === askKey(x))).map((x) => `<button type="button">${esc(x)}</button>`).join('')}</div>
    <button class="btn block orc-begin" id="begin">${t('Begin ›')}</button>
    ${more ? `<button type="button" class="orc-more-link" id="moreBack">${t("Back to today's lot")}</button>` : `<p class="hint orc-foot">${t('An old ritual from Chinese temples, for reflection, not prediction.')}</p>`}`;
  const draft = !more && takeDraft('oracle');
  if (draft) $('#q').value = draft.question;
  const ready = () => { $('#begin').disabled = !$('#q').value.trim(); };
  $$('.ideas button').forEach((b) => b.addEventListener('click', () => { $('#q').value = b.textContent; buzz(4); ready(); }));
  $('#q').addEventListener('input', ready); ready();
  $('#moreBack')?.addEventListener('click', () => render(S.today.draw));
  $('#begin').addEventListener('click', () => {
    if (needAccount(t('Create a free account to draw your lot. My lots keeps every reading.'), 'oracle', { question: $('#q').value })) return;
    const q = $('#q').value.trim();
    if (earlier.some((x) => askKey(x.question) === askKey(q))) { toast(t('You already asked about this today. One lot answers one matter: ask about something else.')); return; }
    if (more) track('us_oracle_more', { n: more });
    shakeStep(q, matter);
  });
}
// a lot is drawn but not confirmed yet (left mid-ritual): pick up where you left off
function waitingView(d) {
  $('#orc').innerHTML = `<div class="orc-hero"><img src="${BLOCKS}" alt="" width="64" height="64"><p>${d.question ? t('Lot {no} is waiting for “{q}”. Toss the moon blocks to confirm it.', { no: `<b>${lotNo(d.no)}</b>`, q: esc(d.question) }) : t('Lot {no} is waiting. Toss the moon blocks to confirm it.', { no: `<b>${lotNo(d.no)}</b>` })}</p></div>
    <button class="btn block" id="resume">${t('Toss the moon blocks ›')}</button>`;
  $('#resume').addEventListener('click', () => { openRitual(d.question, d.matter); tossStep(d); });
}

// ---- 2. the ritual: full screen, hold to shake, then toss ----
function openRitual(q, matter = 1) {
  closeRitual();
  document.body.insertAdjacentHTML('beforeend', `<div class="ritual" id="ritual" role="dialog" aria-modal="true" aria-label="${t('Draw your lot')}">
    <div class="rt-bar"><div class="rt-dots"><i class="on"></i><i class="on"></i><i id="rtDot3"></i></div><button class="rt-x" id="rtClose" aria-label="${t('Close')}">×</button></div>
    <div class="rt-top">${matter > 1 ? `<p class="rt-matter">${t('Another matter · {n} of {max}', { n: matter, max: info().max })}</p>` : ''}<p class="rt-q">${q ? `“${esc(q)}”` : t('Your question')}</p><p class="rt-hint" id="rtHint"></p></div>
    <div class="rt-stage" id="rtStage"></div>
    <div class="rt-act" id="rtAct"></div></div>`);
  document.body.style.overflow = 'hidden';
  $('#rtClose').addEventListener('click', () => { closeRitual(); render(S.today?.draw || null); });
}
function closeRitual() { $('#ritual')?.remove(); document.body.style.overflow = ''; }
function shakeStep(q, matter = 1) {
  openRitual(q, matter);
  $('#rtHint').textContent = t('Keep your question in mind and hold the button.');
  $('#rtStage').innerHTML = `<img class="rt-tube" id="rtTube" src="${TUBE}" alt="${t('Fortune tube')}"><div class="rt-stick" id="rtStick"></div>`;
  $('#rtAct').innerHTML = `<button class="hold rt-hold" id="hold"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" class="trk"/><circle cx="50" cy="50" r="46" class="fill" id="holdArc"/></svg><span>${t('Hold to shake')}</span></button>`;
  let shaking = false, rattle = 0;
  // the lots rattle in the tube for as long as it shakes (and stop with it, or when the ritual is closed)
  const quiet = () => { clearInterval(rattle); rattle = 0; };
  const noisy = () => { if (rattle) return; sfx('rattle'); rattle = setInterval(() => ($('#rtTube')?.classList.contains('shake') ? sfx('rattle') : quiet()), 340); };
  $('#hold').addEventListener('pointerdown', () => { shaking = true; $('#rtTube').classList.add('shake'); noisy(); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => $('#hold').addEventListener(ev, () => { if (shaking) { $('#rtTube')?.classList.remove('shake'); quiet(); } }));
  holdButton($('#hold'), 1300, async () => {
    shaking = false; $('#rtTube').classList.add('shake'); noisy(); buzz(30);
    try {
      drawDay = localDay();
      const r = await api('POST', 'draws/today', { date: drawDay, question: q || undefined, matter });
      track('us_oracle_draw', { q: !!q, matter });
      keep(r.draw); // keep it even if the ritual is closed while the tube shakes: the lot is waiting when they come back
      await wait(reduced() ? 0 : 900);
      if (!$('#ritual')) return;
      $('#rtTube').classList.remove('shake'); quiet();
      const st = $('#rtStick'); st.textContent = lotNo(r.draw.no); st.classList.add('out'); sfx('clack'); buzz([20, 40, 20]);
      $('#rtHint').textContent = t('Lot No. {n} jumped out. Now ask the moon blocks if it is yours.', { n: r.draw.no });
      await wait(reduced() ? 0 : 1400);
      if ($('#ritual')) tossStep(r.draw);
    } catch (e) {
      $('#rtTube')?.classList.remove('shake'); quiet();
      if (e.code === 'need_plus') { closeRitual(); render(S.today.draw); plusOffer('more'); return false; }
      toast(e.code === 'same_matter' ? t('You already asked about this today. One lot answers one matter: ask about something else.') : e.message);
      return false; // false: the hold button resets
    }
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
    try { r = await api('POST', 'draws/today/toss', { date: drawDay || localDay(), matter: d.matter || 1 }); } catch (e) { toast(e.message); busy = false; $('#toss').disabled = false; return; }
    await wait(reduced() ? 0 : 950);
    if (!$('#ritual')) return;
    area.classList.remove('fly'); if (r.toss) $('#rtBlocks').src = LANDED[r.toss]; sfx('clack'); buzz(r.toss === 'sheng' ? [20, 60, 20] : 25);
    const all = r.draw.tosses || [];
    $$('#rtTries i').forEach((x, i) => { x.className = FACE[all[i]] || ''; });
    $('#rtHint').textContent = r.toss ? `${L[r.toss].name}${zh ? '：' : ': '}${L[r.toss].line}` : '';
    track('us_oracle_toss', { r: r.toss });
    keep(r.draw);
    if (r.draw.status === 'pending') { busy = false; $('#toss').disabled = false; $('#toss').textContent = t('Toss again'); return; }
    await wait(reduced() ? 0 : 1500);
    if ($('#ritual')) render(r.draw, true);
  };
  $('#toss').addEventListener('click', go);
  $('#tossArea').addEventListener('click', go);
}

// ---- 3. the reading: one painting with one kind line, made to be shared; the old verse and its meaning under it ----
// The page reads top to bottom the way the visit went: what you asked, the lot that answered, the lot's own text, then (members) the lot
// master's reading of it and the follow-up box. The question is shown on the page only, never on the share image. A Lower lot can be let go (burned).
// what you asked stays covered until you tap the eye (someone may be looking over your shoulder; it is covered again each time the page is drawn)
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/><path class="eye-off" d="M4 4l16 16"/></svg>';
const askedHtml = (d) => (d.question ? `<div class="asked"><small>${t('You asked')}</small><p class="asked-q" hidden>“${esc(d.question)}”</p><span class="asked-dots" aria-hidden="true">${'•'.repeat(8)}</span><button type="button" class="asked-eye" aria-pressed="false" aria-label="${t('Show your question')}">${EYE}</button></div>` : '');
// the mark of the lot master's reading: a lotus opening on still water (five petals fan out from a closed bud)
const LOTUS = `<svg viewBox="0 0 60 60" aria-hidden="true"><ellipse class="lw lw2" cx="30" cy="50" rx="26" ry="5"/><ellipse class="lw lw1" cx="30" cy="50" rx="16" ry="3"/>${[-2, 2, -1, 1, 0].map((k) => `<path class="lp lp${Math.abs(k)}" style="--a:${k * 31}deg" d="M30 50C19.5 44 19 29.5 25.8 20.3c2.1-2.9 6.3-2.9 8.4 0C41 29.5 40.5 44 30 50z"/>`).join('')}<circle class="ls" cx="30" cy="11.5" r="1.6"/></svg>`;
const lotArt = (no) => `art/oracle/${no}.webp`;
// each sentence (in Chinese, each half around the comma) stays a block of its own, so a line never breaks as "pass. You / can rest now"
const lineHtml = (en) => en.line.split(zh ? /(?<=，)/ : /(?<=[.?!]) /).map((x) => `<span>${esc(x)}</span>`).join(zh ? '' : ' ');
const blessing = (no) => `<div class="bless"><img src="${lotArt(no)}" alt="" width="900" height="900">${sealImg('bless-seal', 160)}<p class="say">${lineHtml(lotEn(no))}</p></div>
  <button class="btn block share-lot" type="button">${t('Share')}</button>`;
const starsHtml = (n) => `<b class="stars">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></b>`;
function aboutLot(d) {
  const en = lotEn(d.no), main = mainTopic(d), tt = O().topics[main?.key], adv = tt?.advice[String(main?.stars)];
  return `<details class="aboutlot" open><summary><span><b>${t('About this lot')}</b><small>${lotNo(d.no)} · ${esc(en.title)}</small></span></summary>
    <span class="chip grade g${gcls(d.grade)}">${O().grades[d.grade] || d.grade}</span>
    <div class="verse">${en.verse.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
    <div class="answer2"><p>${esc(en.reading)}</p>
      ${main && tt ? `<div class="h3 astars"><span>${tt.name}</span>${starsHtml(main.stars)}</div>${adv ? `<p>${esc(adv.say)}</p><ul>${adv.do.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}` : ''}</div>
    <p class="label" style="margin:18px 0 0">${t('Every topic')}</p>
    <div class="tgrid">${topicsOf(d).filter((x) => x !== main).map((x) => `<button type="button" data-k="${x.key}" aria-expanded="false"><span>${O().topics[x.key]?.name || x.key}</span>${starsHtml(x.stars)}</button>`).join('')}</div>
    <div class="tdetails"></div></details>`;
}
function bindLot(root, d) {
  root.querySelector('.share-lot').addEventListener('click', () => {
    const en = lotEn(d.no);
    shareImage(() => import('./share.js').then((m) => m.drawBlessing({ art: lotArt(d.no), line: en.line, seal: seal() })), `flowday-oracle-${d.no}.jpg`, 'oracle', { link: shareLink('', 'oracle'), text: en.line });
  });
  root.querySelector('.asked-eye')?.addEventListener('click', (e) => {
    const b = e.currentTarget, on = b.getAttribute('aria-pressed') !== 'true', box = b.closest('.asked');
    b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? t('Hide your question') : t('Show your question'));
    box.querySelector('.asked-q').hidden = !on; box.querySelector('.asked-dots').hidden = on; buzz(4); if (on) track('us_oracle_asked_show');
  });
  root.querySelector('.aboutlot').addEventListener('toggle', (e) => { if (e.target.open) track('us_oracle_about', { no: d.no }); });
  const btns = [...root.querySelectorAll('.tgrid button')];
  // one topic is always open: the first by default, tap another to switch
  const pick = (b) => {
    btns.forEach((x) => x.setAttribute('aria-expanded', String(x === b)));
    const tp = topicsOf(d).find((x) => x.key === b.dataset.k), a = O().topics[tp.key]?.advice[String(tp.stars)];
    root.querySelector('.tdetails').innerHTML = a ? `<div class="tdetail"><p><b>${O().topics[tp.key].name}${zh ? '：' : ':'}</b>${zh ? '' : ' '}${esc(a.say)}</p><ul>${a.do.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
  };
  btns.forEach((b) => b.addEventListener('click', () => { if (b.getAttribute('aria-expanded') !== 'true') { pick(b); buzz(4); } }));
  if (btns[0]) pick(btns[0]);
}
function readingView(d, fresh) {
  const day = drawDay || localDay(), I = info();
  $('#orc').innerHTML = `
    <div class="reading reading3${fresh ? ' fresh' : ''}">
      ${askedHtml(d)}
      ${blessing(d.no)}
      ${aboutLot(d)}
      ${deepHtml(d)}
      ${chatOn() ? askBoxHtml('lot', d.matter) : ''}
      ${d.grade === LOWER ? burnHtml('burnToday') : ''}
      <p class="hint" style="text-align:center">${I.plus ? t('Saved to My lots.') : t('Saved to My lots. One lot a day, come back tomorrow for a new one.')}</p>
      ${moreHtml()}
    </div>`;
  if (fresh) { buzz([10, 40, 10]); setTimeout(() => sfx('chime'), 400); track('us_oracle_read', { no: d.no, grade: d.grade, matter: d.matter || 1 }); if (S.me) loadLots(); }
  bindLot($('#orc'), d);
  bindDeep($('#orc'), d, day);
  bindAskBox($('#orc'));
  bindMore();
  $('#burnToday')?.addEventListener('click', () => burn(day, d.matter || 1));
}
function closedView(d) {
  $('#orc').innerHTML = `<div class="orc-hero"><img src="${BLOCKS}" alt="" width="64" height="64"><p>${t('Lot {no}', { no: `<b>${lotNo(d.no)}</b>` })}${d.question ? ` · “${esc(d.question)}”` : ''}</p></div>
    <p class="orc-note" style="text-align:center;margin:0">${O().jiao.closed}</p>${moreHtml()}`;
  bindMore();
}

function burnedView() {
  const I = info(), left = I.plus && todayDraws().length < I.max;
  $('#orc').innerHTML = `<div class="reading reading2 ash"><p class="eyebrow">${t("Today's lot")}</p><h2 class="rd-title">${t('Bad luck, sent away ✦')}</h2>
    <p class="muted" style="margin:6px 0 0;line-height:1.6">${left ? t("This lot is gone, and so is the worry that came with it.") : t("Today's lot is gone, and so is the worry that came with it. Come back tomorrow for a new one.")}</p></div>${moreHtml()}`;
  bindMore();
}

// ---- the lot master's reading (members): the verse line by line, for their question and their day; written once per lot ----
// Follow-up questions go to Ask Flow Day, which reads this too. Others see the row with the way to
// membership; a lot that already has its reading stays readable after membership ends.
// "Advice for you": the verdict, where the moment leans on a four-step scale, four plain rows, and
// the minute it was worked out for. Nothing of how it was worked out is shown.
const ADV_ICON = {
  now: '<path d="M12 20v-8M12 12c0-3.5 2.2-6 6-6 0 3.8-2.4 6-6 6ZM12 15c0-2.6-1.7-4.5-5-4.5 0 2.8 1.9 4.5 5 4.5Z"/>',
  timing: '<path d="M7 4h10M7 20h10M8 4c0 4 8 4.5 8 8s-8 4-8 8M16 4c0 4-8 4.5-8 8s8 4 8 8"/>',
  who: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.6-3.600 3.400-5.5 7-5.5s6.400 1.900 7 5.5"/>',
  avoid: '<circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/>',
};
const whenText = (d) => new Intl.DateTimeFormat({ zh: 'zh-CN', 'zh-Hant': 'zh-TW', es: 'es' }[lang] || 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);
function adviceHtml(A) {
  const has = Number.isInteger(A.lean);
  const leans = [t('Hold'), t('Wait'), t('Small step'), t('Go')];
  const rows = [['now', t('Now')], ['timing', t('When')], ['who', t('Who')], ['avoid', t('Avoid')]];
  const at = A.at ? whenText(new Date(A.at.y, A.at.m - 1, A.at.d, A.at.h, A.at.min || 0)) : '';
  return `<div class="deep-adv"><div class="adv-top"><p>${t('Advice for you')}</p><b>${esc(A.headline)}</b>
      ${has ? `<div class="adv-lean" role="img" aria-label="${esc(t('Where this moment leans'))}: ${esc(leans[A.lean])}"><small>${t('Where this moment leans')}</small><ol>${leans.map((x, i) => `<li${i === A.lean ? ' class="on"' : ''} style="--i:${i}"><i></i><span>${x}</span></li>`).join('')}</ol></div>` : ''}</div>
    <dl>${rows.map(([k, h], i) => `<div class="adv-${k}" style="--i:${i}"><dt><svg viewBox="0 0 24 24" aria-hidden="true">${ADV_ICON[k].replace(/\.5/g, '.5')}</svg><span>${h}</span></dt><dd>${esc(A[k])}</dd></div>`).join('')}</dl>
    <p class="adv-src">${t('From a reading of the I Ching')}${at ? ` · ${esc(t('cast for {when}', { when: at }))}` : ''}</p></div>`;
}
// the clock on their wall, as the server needs it to work out the advice for this moment
const wallNow = () => { const n = new Date(), z = (x) => String(x).padStart(2, '0'); return `${n.getFullYear()}-${z(n.getMonth() + 1)}-${z(n.getDate())}T${z(n.getHours())}:${z(n.getMinutes())}`; };
function deepHtml(d) {
  if (!S.me || (!info().plus && !d.deep && plusHidden())) return '';
  const lock = !info().plus && !d.deep; // not a member: what it answers, and the way to membership
  return `<section class="deep" aria-live="polite"><button type="button" class="deep-row"><span class="deep-art">${LOTUS}</span>
    <span class="deep-tx"><b>${t("Flow Day Master's reading")}${lock ? `<em class="deep-tag">✦ ${t('Flow Day Signature')}</em>` : ''}</b><small>${(d.deep ? t('Move now, or wait? Your answer is ready.') : t('Move now, or wait? The answer is in this lot.')).split(/(?<=[?？]) ?/).map((x) => `<span>${esc(x)}</span>`).join(' ')}</small></span><i aria-hidden="true">›</i></button></section>`;
}
function bindDeep(root, d, day) {
  const box = root.querySelector('.deep'); if (!box) return;
  box.querySelector('.deep-row').addEventListener('click', async () => {
    if (!d.deep && !info().plus && hasStore()) {
      const inSheet = root.classList.contains('lotsheet');
      return offer(async () => {
        await refreshOracle();
        if (!$('#orc') || !info().plus) return;
        if (inSheet) openLot(d); else render(d);
        $(inSheet ? '.lotsheet .deep-row' : '#orc .deep-row')?.click();
      });
    }
    if (!d.deep && !info().plus) { track('us_plus_entry', { from: 'deep' }); location.hash = '#/plus'; return; }
    if (!d.deep && !await allowAI('lot')) return;
    if (!box.isConnected) return;
    buzz(4); track('us_oracle_deep', { no: d.no, cached: !!d.deep });
    // a new reading shows what is being done, step by step (and stays long enough to be read); a kept one just opens
    const fresh = !d.deep;
    box.innerHTML = fresh ? `<div class="deep-wait cast"><div class="cast-top"><span class="deep-art">${LOTUS}</span><p>${t('Flow Day Master is reading your lot…')}</p></div>
      <ol class="cast-steps"><li style="--i:0">${t('Noting this moment')}<b>${esc(whenText(new Date()))}</b></li><li style="--i:1">${t('Weighing it with your birthday')}</li><li style="--i:2">${t('Reading the four lines of your lot')}<span class="chat-wait"><i></i><i></i><i></i></span></li></ol></div>`
      : `<div class="deep-wait"><span class="deep-art">${LOTUS}</span><p>${t('Flow Day Master is reading your lot…')}</p><div class="chat-wait"><i></i><i></i><i></i></div></div>`;
    let r;
    try { [r] = await Promise.all([api('POST', 'draws/reading', { day, matter: d.matter || 1, at: wallNow() }), new Promise((ok) => setTimeout(ok, fresh ? 2800 : 0))]); } catch (e) {
      if (!box.isConnected) return;
      if (e.code === 'ai_permission') d.deep = false; // A saved reading can be in another language.
      box.outerHTML = deepHtml(d); bindDeep(root, d, day);
      if (e.code === 'need_plus') plusOffer('deep'); else toast(e.code === 'reading_failed' ? t('The reading could not be written just now. Please try again.') : e.message);
      return;
    }
    if (!box.isConnected) return;
    d.deep = true;
    // a reading has the line that is theirs, the four lines, and advice for what to do next (worked out on the server from the
    // moment they asked for it); ones written before that are kept as they were. Follow-ups go to the ask box under the slip.
    const R = r.reading, hl = R.heart ? R.heart.line - 1 : -1;
    box.innerHTML = `<div class="deep-card"><div class="deep-top"><span class="deep-art">${LOTUS}</span><div><p>${t("Flow Day Master's reading")}</p><b>${lotNo(d.no)} · ${esc(lotEn(d.no).title)}</b></div></div>
      <div class="deep-body"><p class="deep-open">${esc(R.opening)}</p>
      ${R.heart && R.lines[hl] ? `<div class="deep-heart"><h3 class="deep-h">${t('The line that is yours')}</h3><blockquote>${esc(R.lines[hl].verse)}</blockquote><p>${esc(R.heart.why)}</p></div>` : ''}
      <ol class="deep-lines">${R.lines.map((x, i) => `<li style="--i:${i}"${i === hl ? ' class="on"' : ''}><i>${i + 1}</i><p class="dv">${esc(x.verse)}</p><p>${esc(x.meaning)}</p></li>`).join('')}</ol>
      ${R.advice ? adviceHtml(R.advice)
      : R.heart ? `<div class="deep-sec"><h3 class="deep-h">${t('What you are really asking')}</h3><p>${esc(R.behind)}</p></div>
        <div class="deep-two"><div class="keep"><h3 class="deep-h">${t('Hold on to')}</h3><p>${esc(R.keep)}</p></div><div class="release"><h3 class="deep-h">${t('Let go of')}</h3><p>${esc(R.release)}</p></div></div>
        <div class="deep-sign"><h3 class="deep-h">${t('The sign to watch for')}</h3><p>${esc(R.sign)}</p></div>`
      : `<div class="deep-sec"><h3 class="deep-h">${t('For your question')}</h3><p>${esc(R.question)}</p></div>`}
      ${R.advice ? '' : `<p class="deep-step"><b>${t('One step')}</b>${esc(R.step)}</p>`}
      <p class="hint deep-foot">${t('One lot, one reading, kept here for you. Yours to weigh; the choice stays with you.')}</p></div></div>`;
  });
}

// ---- for everyone who isn't a paid member: what the custom is, and what membership adds (prices from the server) ----
const money = (cents, cur) => (cur === 'USD' ? 'US$' : '¥') + (cents / 100).toFixed(2).replace(/\.00$/, '');
async function refreshOracle() {
  try { S.today = await data.today(localDay()); }
  catch (e) { toast(e.message); }
}
async function plusOffer(from) {
  if (plusHidden()) return;
  if (hasStore()) return offer(async () => {
    await refreshOracle();
    if (!$('#orc')) return;
    render(S.today?.draw);
    if (from === 'more') $('#moreGo')?.click();
    else if (info().plus) $('#orc .deep-row')?.click();
  });
  track('us_oracle_more_offer', { from });
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><div class="moreoffer">
    <img src="${TUBE}" alt="" width="72" height="72">
    <p class="eyebrow">${from === 'deep' ? t("Flow Day Master's reading") : t('Ask about another matter')}</p>
    <h2 class="h1">${t('One lot, one matter')}</h2>
    <p>${t('At the temple, one lot answers one matter. You never draw again for the same question hoping for a better lot, but you may bring a different matter to the tube.')}</p>
    <ul><li>${t('Up to three different matters a day, each with its own lot and its own moon blocks')}</li><li>${t("Flow Day Master's reading of every lot: the line that is yours, and advice for what to do next")}</li></ul>
    <p class="mo-price" id="moPrice">&nbsp;</p>
    <a class="btn block" href="#/plus" id="moPlus">${t('See {brand}', { brand: t('Flow Day Signature') })}</a>
    <p class="hint">${t("Today's lot stays yours.")}</p></div>`, 'morepanel');
  $('#moPlus').addEventListener('click', () => closeSheet());
  if (iosApp()) { $('#moPrice').remove(); return; }
  try {
    const m = await api('GET', 'membership'), g = m.pay?.gumroad, ali = m.pay?.alipay;
    const usd = g?.monthly && money(g.monthly, 'USD'), cny = ali?.monthly && money(ali.monthly.cents, 'CNY'), price = (zh ? cny || usd : usd || cny) || null;
    if ($('#moPrice')) $('#moPrice').textContent = price ? t('{brand} from {price} a month', { brand: t('Flow Day Signature'), price }) : t('Payments are not open yet.');
  } catch { $('#moPrice')?.remove(); }
}
// topics with English text only; the one the server read from the question first, else Overall
const topicsOf = (x) => (x.topics || []).filter((t) => O().topics[t.key]);
const mainTopic = (x) => topicsOf(x).find((t) => t.asked) || topicsOf(x).find((t) => t.key === 'self') || topicsOf(x)[0];

// ---- My lots: every lot you drew, newest first; tap to read it again ----
async function loadLots() {
  try {
    const r = await api('GET', 'draws');
    lots = r.list;
    if (S.today && r.oracle) S.today.oracle = r.oracle;
    drawLots();
  } catch { $('#lotRow') && ($('#lotRow').innerHTML = ''); }
}
function drawLots() {
  if (!$('#lotRow')) return;
  $('#lotRow').innerHTML = lots.map((x, i) => `<button class="slip" data-i="${i}"><img src="${lotArt(x.no)}" alt="" loading="lazy">
    <span class="sd">${x.day === localDay() ? t('Today') : fmt(x.day, 'md')}${lots.some((y) => y !== x && y.day === x.day) ? ` · ${lotNo(x.no)}` : ''}</span><b>${esc(lotEn(x.no)?.line || '')}</b></button>`).join('');
  $$('#lotRow .slip').forEach((b) => b.addEventListener('click', () => openLot(lots[+b.dataset.i])));
}
function openLot(x) {
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${x.day === localDay() ? t('Today') : fmt(x.day, 'long')}</p>
    <div class="lotsheet">${askedHtml(x)}${blessing(x.no)}${aboutLot(x)}${deepHtml(x)}
    ${x.grade === LOWER ? burnHtml('burnLot') : ''}</div>`, 'lotpanel');
  bindLot($('#sheet .lotsheet'), x);
  bindDeep($('#sheet .lotsheet'), x, x.day);
  $('#burnLot')?.addEventListener('click', () => burn(x.day, x.matter || 1));
}

// the way to burn a Lower lot, under its reading: a small fire, the custom in a line, and what burning brings: a pouch of its own,
// on top of the weekly one (a Lower lot comes by chance, so it is never held against the week)
const FLAME = '<svg viewBox="0 0 48 56" aria-hidden="true"><path class="f1" d="M24 2c2 9 14 15 14 29a14 14 0 0 1-28 0c0-7 4-11 7-16 1 4 3 6 5 7-1-8 0-14 2-20z"/><path class="f2" d="M24 24c1 5 7 8 7 15a7 7 0 0 1-14 0c0-5 5-8 7-15z"/></svg>';
const burnHtml = (id) => `<div class="burnrow"><span class="burn-art">${FLAME}</span><div class="burn-tx"><b>${t('Burn this lot and let it go')}</b><small>${t('An old temple custom: burn the lot and leave it behind.')}</small></div>
  <p class="burn-perk"><img src="art/luck/lucky-pouch.webp" alt="" width="28" height="28"><span><b>${t('Send the bad luck off, welcome the good')}</b><small>${t('An extra lucky pouch comes with it.')}</small></span></p><button class="btn block" id="${id}">${t('Burn it')}</button></div>`;

// ---- burning a Lower lot: the paper burns, a little grey cloud of bad luck flies off, "Bad luck, sent away!" ----
async function burn(day, matter = 1) {
  const same = (l) => l.day === day && (l.matter || 1) === matter;
  const mine = day === (drawDay || localDay()) ? todayDraws().find((l) => (l.matter || 1) === matter && l.status === 'done') : null;
  const x = lots.find(same) || mine;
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
  try { await api('POST', 'draws/burn', { day, matter }); } catch (e) { closeSheet(); toast(e.message); return; }
  track('us_oracle_burn', { no: x.no, matter });
  lots = lots.filter((l) => !same(l)); drawLots();
  if (mine) { keep({ ...mine, burned: true }); render(todayDraws().find((l) => (l.matter || 1) === matter)); }
  await Promise.all([anim, loadLuck()]); // letting a Lower lot go can bring this week's pouch
  if (!$('#bw')) return;
  $('#bw').classList.add('done'); $('#bwLabel').textContent = t('Let it go'); buzz([15, 40, 15, 40, 30]); sfx('chime');
  const gift = pouchReady(); if (gift) $('#bDone').textContent = t('Open your lucky pouch');
  $('#bDone').style.visibility = 'visible'; $('#bDone').addEventListener('click', () => (gift ? openPouch() : closeSheet()));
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
