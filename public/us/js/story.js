// A story a day with your companion (server/story.js; for goldfish first).
// It is told a beat at a time on a small painted stage: the companion as it looks now, swimming in the scene. You answer by tapping or in your own words,
// and once a day it asks you along in something it is doing itself (wearing today's color, blowing slow bubbles…): a small note under its words opens that part
// of Flow Day. The story never waits for it, and picks up where it was when you come back.
import { $, $$, esc, S, api, t, buzz, track, reduced, openSheet, closeSheet, toast } from './core.js';
import { pet, petName, petPic, STORY_KINDS } from './pet.js';
import { wearHtml } from './petwear.js';
import { allowAI } from './ai-permissions.js';

const oops = () => t("Couldn't do that. Try again.");
let D = null;
export async function loadStory() { D = null; if (!S.me || !STORY_KINDS.includes(pet()?.kind)) return; try { const r = await api('GET', 'story'); D = r.on ? r : null; } catch {} }
const doneToday = () => !!D?.now?.done && D.now.today;
export const storyWaits = () => !!D && !doneToday();
// the line on the box: what happened last, so there is a reason to look
export const storyLine = () => { const l = D.past.at(-1); return D.now && !D.now.done && D.now.beats.length ? [t('{name} is waiting for you', { name: petName() }), t('Go on')] : l ? [l.hook, t('Go and see')] : [t('{name} found a strange note', { name: petName() }), t('Go and see')]; };
// the small round window on the box you chat with it in: its curtains are drawn while today's story waits
export function storyWindow() {
  const h = $('.askbox[data-from=day] .askbox-h'); if (!h) return; $('.pk-win', h)?.remove(); h.classList.toggle('pk-on', !!D); if (!D) { h.setAttribute('aria-hidden', 'true'); return; }
  h.removeAttribute('aria-hidden'); const b = document.createElement('button'), scene = D.now?.beats.at(-1)?.scene || 'home'; b.type = 'button'; b.className = `pk-win${doneToday() ? ' pk-open' : ''}`; b.setAttribute('aria-label', doneToday() ? t('Our story') : t('Peek at {name}', { name: petName() }));
  b.innerHTML = `<img class="pk-bg" src="${art(scene)}" alt="" width="900" height="900">${petPic(pet(), 'pk-pet')}<i></i><i></i>`; b.addEventListener('click', () => (doneToday() ? book() : openStory())); h.prepend(b);
}

const art = (s) => `art/story/bg-${s}.webp`, FEEL = { happy: '♪', curious: '?', scared: '!', sleepy: 'z', proud: '✦', sad: '…' };
let P = null, took = ''; // the open sheet, and what you did when it asked you along
export async function openStory() {
  if (!(await allowAI('story'))) return;
  track('us_story', { step: 'open' });
  P = openSheet(`<div class="st"><div class="st-stage"><img class="st-bg" src="${art('home')}" alt="" width="900" height="900"><span class="st-bub" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="st-fish"><span class="st-body"></span><em aria-hidden="true"></em></span><span class="st-pals"></span><p class="st-line" hidden></p><span class="st-dots" aria-hidden="true">${'<i></i>'.repeat(5)}</span></div>
    <div class="st-text" aria-live="polite"></div><div class="st-act"></div></div><button class="x" aria-label="${t('Close')}">×</button>`, 'st-panel', () => { P = null; document.dispatchEvent(new Event('storied')); });
  body('curious', null); const now = D?.now; if (now && !now.done && now.beats.length) { D.now = now; show(now); return; }
  await go('start');
}
async function go(path, body) {
  const p = P; $('.st-act', p).innerHTML = `<p class="st-wait"><i></i><i></i><i></i></p>`;
  try { const r = await api('POST', 'story/' + path, body || {}); D.now = r.now; } catch (e) { if (P === p) { if (e.code === 'ai_permission') { closeSheet(); toast(t('Couldn\'t do that. Try again.')); return; } toast(e.status === 429 ? t('That is all for today. Come back tomorrow.') : oops()); $('.st-act', p).innerHTML = `<button type="button" class="btn block">${t('Try again')}</button>`; $('.st-act .btn', p).addEventListener('click', () => go(path, body)); } return; }
  if (P !== p) return; if (D.now.care) care(); else show(D.now);
}
const say = (text) => { buzz(6); go('turn', { text, took }); took = ''; };
function show(now) {
  const b = now.beats.at(-1), n = now.beats.length, bg = $('.st-bg', P), fish = $('.st-fish', P);
  if (!bg.src.endsWith(art(b.scene))) { const x = bg.cloneNode(); x.src = art(b.scene); x.classList.add('new'); bg.after(x); setTimeout(() => bg.remove(), 900); }
  fish.className = `st-fish is-${b.mood} at-${n % 3}`; $('em', fish).textContent = FEEL[b.mood] || '';
  stage(b);
  $$('.st-dots i', P).forEach((e, i) => e.classList.toggle('on', i < n));
  const l = $('.st-line', P); l.hidden = false; l.textContent = b.line; l.classList.remove('pop'); void l.offsetWidth; l.classList.add('pop');
  $('.st-text', P).innerHTML = `${b.said ? `<p class="st-you">${esc(b.said)}</p>` : ''}<p class="st-nar">${esc(b.narration)}</p>`;
  if (now.done) end(now); else talk(b);
}
function talk(b) {
  const a = $('.st-act', P), v = b.invite && ALONG()[b.invite.kind];
  a.innerHTML = `${v ? `<button type="button" class="st-along${took ? ' ok' : ''}"><span>${v[0](b.invite)}</span><b>${v[1]}</b><u>${took ? '✓' : '›'}</u></button>` : ''}<form class="st-own"><input class="input" maxlength="80" autocomplete="off" placeholder="${esc(b.nudge || t('Or make something up…'))}" aria-label="${t('Or make something up…')}"><button class="askbox-go" aria-label="${t('Say it')}">↑</button></form><div class="st-ch"><small>${t('Or pick one')}</small>${b.choices.map((c) => `<button type="button">${esc(c)}</button>`).join('')}</div>`;
  $('.st-along', a)?.addEventListener('click', () => { buzz(6); track('us_story', { step: 'along', kind: b.invite.kind }); v[2](b.invite); });
  $$('.st-ch button', a).forEach((x) => x.addEventListener('click', () => say(x.textContent)));
  $('.st-own', a).addEventListener('submit', (e) => { e.preventDefault(); const v = $('input', a).value.trim(); if (v) say(v); });
}
// ---------- who is on stage: friends you made up, and what you put on it. Each is painted once, in the background, and stays yours ----------
const ART = {};
async function artOf(id, p) { for (let i = 0; i < 50 && P === p; i++) { if (ART[id]) return ART[id]; const { img, gone } = await api('GET', 'story/art/' + id).catch(() => ({})); if (img) return (ART[id] = img); if (gone) return null; await new Promise((r) => setTimeout(r, 3000)); } return null; }
function stage(b) {
  const p = P, box = $('.st-pals', p), want = (b.pals || []).map((x) => String(x.id));
  $$('[data-pal]', box).forEach((e) => { if (!want.includes(e.dataset.pal)) e.remove(); });
  (b.pals || []).forEach((x, i) => { let e = $(`[data-pal="${x.id}"]`, box); if (!e) { e = document.createElement('span'); e.dataset.pal = x.id; e.className = `st-pal s-${i}`; e.innerHTML = `<i class="st-egg"></i><b>${esc(x.name)}</b>`; box.append(e); }
    if (!$('img', e)) artOf(x.id, p).then((src) => { if (!src) { if (P === p) e.classList.add('st-none'); } else if (e.isConnected && !$('img', e)) { $('i', e)?.remove(); e.insertAdjacentHTML('afterbegin', `<img src="${src}" alt="">`); buzz([6, 20, 8]); } }); });
  body(b.mood, b.wear); if (b.wear && !ART[b.wear.id]) artOf(b.wear.id, p).then((src) => { const l = D?.now?.beats.at(-1); if (src && P === p && l) { body(l.mood, l.wear); $('.st-body', p).classList.add('pop'); } });
}
// how it looks now: plain, its whole body shows the feeling; dressed (by you, by a friend's gift or as a member), the face alone changes, laid over the picture of it dressed
const MOOD = ['sad', 'sleepy', 'scared', 'proud'];
function body(mood, w) {
  const p = pet(), q = p.wear?.h && p.outfit === 'crown' ? { ...p, outfit: null } : p, made = w && ART[w.id], dressed = made || q.wear?.b || q.outfit, face = MOOD.includes(mood) ? `art/story/goldfish-${mood}.webp` : '', im = (src, c = '') => `<img class="${c}" src="${src}" alt="" width="640" height="640">`;
  $('.st-body', P).innerHTML = (made ? im(made) : dressed ? petPic(q, 'st-pet', { b: q.wear?.b }) : im(face || 'art/story/goldfish-base.webp')) + (dressed && face && !w?.face ? im(face, 'st-face') : '') + (!made && q.wear?.h ? wearHtml(q.kind, q.wear.h) : '');
}
// ---------- when someone says they do not want to live, the story stops and this takes its place ----------
const LINES = { cn: ['12356', () => t('Mental health helpline, China')], us: ['988', () => t('Suicide & Crisis Lifeline, US: call or text, day and night')], sg: ['1767', () => t('Samaritans of Singapore, day and night')], es: ['024', () => t('Suicide helpline, Spain, day and night')], uk: ['116123', () => t('Samaritans, UK and Ireland, day and night'), '116 123'] };
const near = () => { let z = ''; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {} return /Shanghai|Urumqi|Chongqing|Harbin/.test(z) ? 'cn' : /Singapore/.test(z) ? 'sg' : /Madrid|Canary|Ceuta/.test(z) ? 'es' : /London|Belfast|Dublin/.test(z) ? 'uk' : /^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Detroit|Anchorage|Boise|Indiana|Kentucky)|Honolulu|^US\//.test(z) ? 'us' : ''; };
function care() {
  const k = near(), l = LINES[k];
  const p = openSheet(`<button class="x" aria-label="${t('Close')}">×</button><div class="st-care"><h2 class="h2">${t('Let’s stop the story here')}</h2><p>${t('Thank you for saying it. What you feel matters, and you don’t have to carry it alone.')}</p>
    ${l ? `<a class="btn block" href="tel:${l[0]}">${t('Call {n}', { n: l[2] || l[0] })}</a><small>${l[1]()}</small>` : ''}
    <a class="btn block ${l ? 'ghost' : ''}" href="https://findahelpline.com" target="_blank" rel="noopener">${l ? t('Other countries and ways to talk') : t('Find a helpline where you are')}</a>
    <p>${t('If you can, ask someone you trust to come and stay with you now. If you are in danger, call your local emergency number.')}</p></div>`, '', () => document.dispatchEvent(new Event('storied')));
  p.scrollTop = 0;
}
// ---------- asked along: the real thing opens over the story, and closing it brings you back ----------
const back = () => { const h = $('#sheet'), o = new MutationObserver(() => { if (h.hidden) { o.disconnect(); setTimeout(() => { if (h.hidden && /today/.test(location.hash || '#/today')) openStory(); }, 120); } }); o.observe(h, { attributes: true, attributeFilter: ['hidden'] }); };
const ALONG = () => ({
  wear: [(v) => `<i style="background:${v.hex}"></i>`, t('See what goes with it'), async () => { took = 'went to look at outfit ideas in that color (just looked; do not say what they wear)'; (await import('./wear.js')).openWear(); back(); }],
  breath: [() => '<em class="st-o"></em>', t('Breathe slowly with it'), async () => { took = 'breathed slowly along with it'; (await import('./luck.js')).breatheSheet(); back(); }],
  kind: [() => '☘', t('Tell it yours'), async () => { const L = await import('./luck.js'); try { await L.loadLuck(); } catch { toast(oops()); return; } L.kindSheet(null, (r) => { took = `told it about a kind thing they did today: ${r.deeds.list?.[0]?.text || ''}`; openStory(); }); }],
  city: [(v) => `<img src="art/mail/${v.city}.webp" alt="" width="900" height="600">`, t('See the postcard'), async (v) => { const { cityName } = await import('./petmail.js'), n = await cityName(v.city); took = `read the cousin's postcard from ${n}, one of the user's own lucky cities`; openSheet(`<button class="x" aria-label="${t('Close')}">×</button><div class="st-card"><img src="art/mail/${v.city}.webp" alt="" width="900" height="600"><b>${esc(n)}</b><small>${t('One of your lucky cities')}</small></div><a class="btn block" href="#/map">${t('Does it suit me?')}</a>`, ''); $('#sheet a.btn').addEventListener('click', () => closeSheet()); back(); }],
  hour: [() => '◷', t('See your good hours'), () => { closeSheet(); $('.sec-title.moments')?.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); }],
  lot: [() => '⌇', t('Draw one too'), () => { closeSheet(); location.hash = '#/oracle'; }],
});
// ---------- the end of today: its picture, what is waiting tomorrow, and what the story used, back in real life ----------
function end(now) {
  track('us_story', { step: 'end', n: now.n }); const a = $('.st-act', P), p = P;
  a.innerHTML = `<div class="st-pic pk-pol"><span class="pk-shot"><span class="st-dev">${t('Painting today for you…')}</span></span><b>${esc(now.title)}</b><time>${t('Day {n}', { n: now.n })}</time></div><p class="st-hook"><small>${t('Tomorrow')}</small>${esc(now.hook)}</p><button type="button" class="btn block" id="stBye">${t('See you tomorrow')}</button>`;
  $('#stBye', a).addEventListener('click', book);
  D.past = [...D.past.filter((x) => x.n !== now.n), { n: now.n, title: now.title, hook: now.hook }];
  (async () => { for (let i = 0; i < 60 && P === p; i++) { const { img, gone } = await api('GET', 'story/pic/' + now.n).catch(() => ({})); if (gone) { const s = $('.st-pic .pk-shot', p); if (s) s.innerHTML = `<img src="${art(now.beats.at(-1).scene)}" alt="" class="st-new">`; return; } if (img) { const s = $('.st-pic .pk-shot', p); if (s) s.innerHTML = `<img src="${img}" alt="" class="st-new">`; buzz([8, 30, 8]); return; } await new Promise((r) => setTimeout(r, 3000)); } })();
}
export async function book() {
  const l = [...D.past].reverse(); const p = openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h2">${t('Our story')}</h2><div class="pk-grid">${l.map((x, i) => `<div style="--r:${[-2.2, 1.6, 1.1, -1.4][i % 4]}deg"><span class="pk-pol"><span class="pk-shot" data-n="${x.n}"></span><b>${esc(x.title)}</b><time>${t('Day {n}', { n: x.n })}</time></span></div>`).join('')}</div><p class="st-hook"><small>${t('Tomorrow')}</small>${esc(l[0].hook)}</p>`, '', () => document.dispatchEvent(new Event('storied')));
  $$('[data-n]', p).forEach(async (e) => { const { img } = await api('GET', 'story/pic/' + e.dataset.n).catch(() => ({})); if (img) e.innerHTML = `<img src="${img}" alt="">`; });
}
