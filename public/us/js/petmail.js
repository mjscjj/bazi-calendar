// Your companion goes out and writes home. On Today there is only a mailbox beside the date.
// It needs a whole four-leaf clover to go: the one from Grow your luck, four kind acts. No clover, no trip, and that is fine.
// It comes back with one letter, and nothing says which kind it is until it is opened: a postcard from a city, another companion it met
// (sixty of them, one for each day sign) with a gift, or only a mood. The server picks and keeps them (server/petmail.js); the words are in i18n/mail/<lang>.json.
import { $, $$, esc, S, api, t, lang, buzz, track, reduced, byGz, openSheet, closeSheet, toast } from './core.js';
import { early } from './i18n.js';
import { pet, petName, petSrc, petPic, species } from './pet.js';
import { openChat } from './chat.js';
import { loadStory, storyWaits, storyLine, storyWindow, openStory } from './story.js';
export const cityName = async (k) => { await texts(); return TX.cities[k][0]; };
import { loadLuck, kindSheet } from './luck.js';
import { WEAR } from './petwear.js';

const oops = () => t("Couldn't do that. Try again.");
let M = null, B = null, TX = null, slot = null, timer = 0; // M: your mail; B: who gives what, and where; TX: the words
const texts = async () => { if (!TX) { const [b, x] = await Promise.all([early('i18n/mail/base.json'), early(`i18n/mail/${lang}.json`)]); B = b; TX = x; } };
const set = (r) => { M = r; if (r.pet && S.me) S.me.pet = r.pet; return r; };
const load = async () => set(await api('GET', 'petmail'));
const isWear = (g) => !!WEAR[g], giftArt = (g) => `art/mail/${isWear(g) ? 'wear' : 'gift'}-${g}.webp`, giftName = (g) => (isWear(g) ? t(WEAR[g].n) : TX.gifts[g]);
const rare = (g) => (isWear(g) ? (WEAR[g].fest ? 2 : 1) : B.gifts[g]);
const giftTag = (g) => (WEAR[g]?.fest ? t(WEAR[g].fest) : [t('Everyday gift'), t('Magical gift'), t('One of a kind')][rare(g)]);
const on = (g) => M.wear[WEAR[g].body ? 'b' : 'h'] === g;
const me = (cls, w = M.wear) => { const p = pet(), h = petPic(p, cls, w); return h.startsWith('<img') ? `<span class="pw-box ${cls}">${petPic(p, '', w)}</span>` : h; };
const md = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()}`; };
const lit = () => M.leaves % M.per;
const daysTo = (iso) => Math.round((new Date(iso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);

export async function mountPetMail(root) {
  if (!pet() || !root) return; slot = root;
  try { await Promise.all([load(), loadStory()]); } catch { return; }
  if (slot.isConnected) { draw(); texts().catch(() => {}); }
}
// still on the page when it comes home: the letter arrives by itself
function draw() {
  if (!slot?.isConnected) return; drawBox(); status(); clearTimeout(timer);
  const ms = M.trip && Date.parse(M.trip.back) - Date.now(); if (M.trip && ms < 6 * 36e5) timer = setTimeout(() => { if (slot?.isConnected) load().then(draw, () => {}); }, Math.max(ms, 0) + 1500);
}
// where each of them is at home: the mailbox shows it there, and it leaves the way it moves
const HOMES = { pond: 'goldfish koi', lagoon: 'betta', branch: 'budgie cockatiel sparrow', stream: 'turtle', desert: 'tortoise gecko', burrow: 'hamster guineapig chinchilla', snow: 'husky samoyed', roof: 'orangecat ragdoll whitecat siamese russianblue blackcat bluecat', park: 'corgi shiba golden pug pomeranian poodle bichon bordercollie' };
const homeOf = (k) => Object.keys(HOMES).find((h) => HOMES[h].split(' ').includes(k)) || ''; // the bunny: the clover meadow
const isFish = (k) => ['pond', 'lagoon'].includes(homeOf(k)), moves = (k) => (isFish(k) ? 'swim' : homeOf(k) === 'branch' ? 'fly' : 'walk');
const scene = () => { const h = homeOf(pet().kind); return `<img class="pm-bg" src="art/mail/road${h ? '-' + h : ''}.webp" alt="" width="1200" height="800">`; };
// ---------- the mailbox by the date ----------
// it acts out what is going on, almost without words: a letter hops out of it, the companion peeks from behind it with the clover it has or still needs, or paw prints lead away
const mini = () => { const n = M.clovers ? M.per : lit(); return `<span class="lk-grow pm-clv" role="img" aria-label="${n}/${M.per}"><span class="lk-clover${M.clovers ? ' full' : ''}">${Array.from({ length: M.per }, (_, i) => `<i class="lk-leaf${i < n ? ' on' : ''}${i === n - 1 ? ' pop' : ''}" style="--r:${(360 / M.per) * i}deg"></i>`).join('')}<span class="lk-face"></span></span><b>${n}/${M.per}</b></span>`; };
const PAW = '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="16" rx="5.6" ry="4.8"/><circle cx="5" cy="10" r="2.3"/><circle cx="9.5" cy="6" r="2.4"/><circle cx="14.5" cy="6" r="2.4"/><circle cx="19" cy="10" r="2.3"/></svg>';
// what it leaves behind on the way out: paw prints, a bird's prints, or bubbles
const TRACK = { walk: PAW, fly: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21V4M12 13 5 6M12 13l7-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>', swim: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="rgba(190,230,245,.55)" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="9" r="2" fill="#fff"/></svg>' };
function drawBox() {
  const fresh = M.letters.filter((x) => !x.read).length, state = fresh ? 'mail' : M.trip ? 'away' : M.clovers ? 'ready' : 'need', name = petName();
  let b = $('#pmBox'); if (!b) { b = document.createElement('button'); b.type = 'button'; b.id = 'pmBox'; $('.tdhead')?.append(b); b.addEventListener('click', tapBox); }
  b.className = `pm-box pm-is-${state}`;
  b.setAttribute('aria-label', { mail: t('Mailbox: a new letter'), away: t('Mailbox: {name} is out', { name }), ready: t('Mailbox: {name} wants to go out', { name }), need: t('Mailbox') }[state]);
  b.innerHTML = `${state === 'mail' ? '<span class="pm-hopper"><img src="art/mail/envelope.webp" alt="" width="320" height="320"></span><i class="pm-tw a">✦</i><i class="pm-tw b">✦</i>' : ''}${state === 'ready' || state === 'need' ? `${me('pm-peek')}<span class="pm-think">${mini()}</span>` : ''}${state === 'away' ? `<span class="pm-paws pm-t-${moves(pet().kind)}">${TRACK[moves(pet().kind)].repeat(4)}</span>` : ''}
    <img class="pm-boxart" src="art/mail/box-full.webp" alt="" width="320" height="320">${fresh ? `<em>${fresh}</em>` : ''}`;
}
// a new letter opens right away; the first one leads on to the mailbox, where the clover is explained
async function tapBox() {
  buzz(6); const x = M.letters.find((v) => !v.read); track('us_petmail_box', { new: !!x });
  try { await texts(); } catch { toast(oops()); return; }
  if (x) letter(x, x.first ? () => setTimeout(box, 60) : null); else box();
}
const feed = async () => { try { await loadLuck(); } catch (e) { toast(oops()); return; } kindSheet(null, async () => { try { await load(); } catch {} draw(); setTimeout(box, 250); }); };
// where it is, in one line on the box you chat with it in; with a clover ready it can be sent off from here too
function status() {
  const f = $('.askbox-main'); if (!f || !M) return; const name = esc(petName()), v = { name, a: lit(), b: M.per };
  let p = $('.pm-stat', f); if (!p) { p = document.createElement('p'); p.className = 'pm-stat'; f.prepend(p); }
  storyWindow(); // goldfish have a story a day (story.js): until you have read today's, that is what the line is about
  if (storyWaits()) { const [a, go] = storyLine(); p.innerHTML = `${esc(a)} <button type="button">${go} ›</button>`; $('button', p).addEventListener('click', openStory); return; }
  const d = M.trip ? daysTo(M.trip.back) : 0;
  p.innerHTML = M.trip ? (d > 1 ? t('{name} went far this time. Back in a few days.', v) : d === 1 ? t('{name} is out, back tomorrow.', v) : t('{name} is out, back tonight.', v))
    : M.clovers ? `${t('{name} is ready to go', v)} <button type="button">${t('Send it off')} ›</button>` : `${t('{name} is home', v)} <button type="button">${t('Clover {a}/{b}', v)} ›</button>`;
  $('button', p)?.addEventListener('click', () => texts().then(() => box(), () => {}));
}
document.addEventListener('storied', () => petStatus());
export const petStatus = () => { if (pet()) status(); };
// it sets off right there in the mailbox's little scene, and the scene becomes "out"
async function leave(p) {
  const b = $('.pm-ask', p); b.disabled = true; let far;
  try { far = set(await api('POST', 'petmail/go')).far; } catch (e) { toast(oops()); try { await load(); draw(); box(); } catch { b.disabled = false; } return; }
  track('us_petmail_leave'); buzz([8, 30, 8]); draw(); if (!p.isConnected) return;
  const c = $('.pm-road', p); c.classList.add('pm-bye'); $('.pm-say', c).textContent = far ? t('Going far this time. Back in a few days!') : t('Thank you! I’ll write to you!');
  $('.pm-clv', c)?.remove(); $('.pm-walker', c).insertAdjacentHTML('beforeend', '<img class="pm-bg2" src="art/mail/bag.webp" alt="" width="320" height="320">');
  setTimeout(() => { if (p.isConnected && $('.pm-bye', p)) box(); }, reduced() ? 900 : 3400);
}

// ---------- one letter: a small card in the middle of the screen, out of its envelope ----------
// the photo keeps what it had on that day
const shot = (x) => { if (x.kind === 'mood') return `<span class="pm-paper${x.ref % 2 ? ' pm-night' : ''}"><span>${esc(mood(x.ref)[0])}</span>${me('pm-seal', x.w)}</span>`;
  const f = x.kind === 'friend' && B.friends[x.ref]; return `<span class="pm-photo${f ? ' pm-two' : ''}"><img class="pm-bg" src="art/mail/${f ? f[2] : x.ref}.webp" alt="" width="900" height="600" loading="lazy">${isFish(pet().kind) ? '<i class="pm-bub"></i>' : ''}${me('pm-me', x.w)}${f ? `${isFish(f[0]) ? '<i class="pm-bub pm-bub2"></i>' : ''}<img class="pm-fr" src="${petSrc(null, f[0], null)}" alt="" width="320" height="320">` : ''}</span>`; };
const nameOf = (x) => (x.kind === 'city' ? TX.cities[x.ref][0] : x.kind === 'friend' ? t('Met a friend: {animal}', { animal: species(B.friends[x.ref][0]) }) : t('A few words'));
// words about fur, paws and walking are told another way by a fish, a bird, or a turtle and its like (TX.alt, by letter)
const alt = (k) => TX.alt[{ swim: 'fish', fly: 'bird' }[moves(pet().kind)] || (['stream', 'desert'].includes(homeOf(pet().kind)) ? 'scale' : '')]?.[k];
const mood = (i) => { const m = TX.moods[i], a = alt('m' + i); return !a ? m : m[1] ? [m[0], m[1], a] : [a, '', '']; };
// a festival thing comes with its own words; everything else with its friend's
const words = (x) => (x.kind === 'city' ? alt(`${x.ref}.${x.low ? 3 : 2}`) || TX.cities[x.ref][x.low ? 3 : 2] : ((k) => alt(k) || TX.friends[k])(x.gift === B.friends[x.ref][1] ? x.ref : x.gift));
// writing back: three short lines to choose from, once per letter, and an answer from whoever the letter is about:
// the friend it met, or your own companion when it only wrote how it felt
const replies = (x) => (x.kind === 'friend' ? [[t('Thank you for the gift!'), t('You’re welcome. I saved it just for you.')], [t('Come and visit us!'), t('Yes! Next time I’ll come to you.')], [t('You’re so cute!'), t('Now I’m blushing…')]]
  : [[t('Sending you a hug'), t('Got it. So warm!')], [t('I’m glad you’re home'), t('Home is the best place.')], [t('I missed you too'), t('Then I’ll stay close today.')]]);
const talkOf = (x) => { const [a, b] = replies(x)[x.reply], f = x.kind === 'friend' && B.friends[x.ref][0]; return `<div class="pm-talk"><p class="you">${esc(a)}</p><p class="it">${f ? `<img src="${petSrc(null, f, null)}" alt="" width="320" height="320">` : me('pm-ta', x.w)}<span>${esc(b)}</span></p></div>`; };
async function letter(x, after) {
  const fresh = !x.read;
  if (fresh) { try { Object.assign(x, (await api('POST', `petmail/${x.id}/read`)).letter); } catch (e) { toast(oops()); return; } drawBox(); buzz([8, 40, 14]); track('us_petmail_open', { type: x.kind, id: String(x.ref) }); }
  const g = x.gift, m = x.kind === 'mood' && mood(x.ref);
  const inner = m ? `${shot(x)}<div class="pm-t">${m[1] ? `<small>${esc(m[1])}</small><p>${esc(m[2])}</p>` : ''}</div>`
    : `${shot(x)}${g ? `<span class="pm-gf pm-r${rare(g)}"><img src="${giftArt(g)}" alt="" width="320" height="320"></span>` : ''}<div class="pm-t"><b>${esc(nameOf(x))}</b><small>${g ? t('{who} gave you: {gift}', { who: esc(byGz(x.ref)?.name || ''), gift: esc(giftName(g)) }) : esc(TX.cities[x.ref][1])}</small><p>${esc(words(x))}</p></div>`;
  const p = openSheet(`<div class="pm-one${fresh && !reduced() ? ' pm-anim' : ''}"><img class="pm-shut" src="art/mail/envelope.webp" alt="" width="320" height="320"><article class="pm-letter"><button class="x" aria-label="${t('Close')}">×</button>${inner}
    <div id="pmReply">${x.reply != null ? talkOf(x) : ''}</div><footer><span>${esc(petName())} · ${md(x.at)}</span>${x.kind === 'city' ? `<a href="#/map" id="pmMap">${t('Does it suit me?')} ›</a>` : g && isWear(g) ? `<button type="button" id="pmWear">${on(g) ? t('Take it off') : t('Put it on')} ›</button>` : x.reply != null ? '' : `<button type="button" id="pmTalk">${t('Write back')} ›</button>`}</footer></article></div>`, 'pm-small', after || null);
  $('#pmWear', p)?.addEventListener('click', async () => { if (await dress(g, x.id)) letter(M.letters.find((v) => v.id === x.id) || x, after); });
  $('#pmTalk', p)?.addEventListener('click', () => pickReply(x, p)); $('#pmMap', p)?.addEventListener('click', () => { track('us_petmail_map', { id: x.ref }); closeSheet(); });
  p.addEventListener('click', (e) => { if (e.target === p) closeSheet(); });
}
function pickReply(x, p) {
  const box = $('#pmReply', p); buzz(6); $('#pmTalk', p).hidden = true;
  box.innerHTML = `<div class="pm-say3">${replies(x).map(([a], n) => `<button type="button" data-n="${n}">${esc(a)}</button>`).join('')}</div>`; box.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
  $$('[data-n]', box).forEach((b) => b.addEventListener('click', async () => {
    $$('button', box).forEach((e) => { e.disabled = true; });
    try { Object.assign(x, (await api('POST', `petmail/${x.id}/reply`, { n: +b.dataset.n })).letter); } catch { toast(oops()); $$('button', box).forEach((e) => { e.disabled = false; }); return; }
    track('us_petmail_reply', { type: x.kind, n: x.reply }); buzz([8, 40, 14]);
    if (box.isConnected) { box.innerHTML = talkOf(x); box.firstElementChild.classList.add('new'); box.scrollIntoView({ block: 'nearest' }); }
  }));
}
async function dress(k, id) {
  try { set(await api('POST', 'petmail/wear', { k, on: !on(k), letter: id })); } catch (e) { toast(oops()); return false; }
  buzz([8, 30, 8]); track('us_petmail_wear', { k: on(k) ? k : 'off' }); draw();
  const f = $('.askbox-h .pet-av'); if (f) f.outerHTML = petPic(pet(), 'pet-av'); return true;
}

// ---------- the mailbox: what it needs or where it is, every letter so far, and the gifts ----------
// while it is away, where it is now stays a secret; only when the letter should be here is told
const road = () => { const l = { walk: [t('I just passed a field that smells of honey.'), t('I’m having a snack under a tree. The clover is delicious.'), t('The wind is behind me today. Easy walking!')], fly: [t('I just flew over a field that smells of honey.'), t('I’m having a snack on a branch. The clover is delicious.'), t('The wind is behind me today. Easy flying!')], swim: [t('I just swam under a very long bridge.'), t('I’m having a snack under a lotus leaf. The clover is delicious.'), t('The current is with me today. Easy swimming!')] }[moves(pet().kind)];
  l.push(t('I already know what to write to you.')); return l[Math.floor(Date.now() / 108e5) % l.length]; };
function roadHtml() {
  const bg = scene(), go = `pm-m-${moves(pet().kind)}`;
  if (!M.trip) { const ok = M.clovers > 0, n = M.per - lit();
    return `<div class="pm-road pm-home ${go}${ok ? ' pm-ok' : ''}">${bg}<p class="pm-say">${ok ? t('The clover is ready! Can I go?') : t('I want to go out, but I need a clover to eat on the way.')}</p>${me('pm-walker')}${mini()}
    <div class="pm-sign"><b>${ok ? t('One trip, one letter') : n === 1 ? t('One more leaf') : t('{n} more leaves', { n })}</b><small>${ok ? t('It will write to you from there') : t('One kind act, one leaf')}</small></div><button type="button" class="pm-ask" id="pmOut">${ok ? t('Off you go') : t('Log a kind act')}</button></div>`; }
  const d = daysTo(M.trip.back);
  return `<div class="pm-road ${go}">${bg}<p class="pm-say">${road()}</p><span class="pm-walker pm-go2">${me('pm-w2')}<img class="pm-bg2" src="art/mail/bag.webp" alt="" width="320" height="320"></span>
    <div class="pm-sign"><b>${t('{name} is out', { name: esc(petName()) })}</b><small>${d > 1 ? t('It went far. A letter in a few days') : d === 1 ? t('The letter comes tomorrow') : t('The letter comes tonight')}</small></div><button type="button" class="pm-ask" id="pmAsk">${t('Text it')}</button></div>`;
}
function box(tab) {
  if (tab !== 'gift') tab = 'mail'; const mail = M.letters.filter((x) => x.read), gifts = mail.filter((x) => x.gift).filter((x, i, a) => a.findIndex((y) => y.gift === x.gift) === i);
  const p = openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h2 pm-h">${t('Mailbox')}</h2>${roadHtml()}
    <div class="pm-tabs" role="tablist"><button type="button" role="tab" data-t="mail" aria-selected="${tab === 'mail'}">${t('Letters')} ${mail.length}</button><button type="button" role="tab" data-t="gift" aria-selected="${tab === 'gift'}">${t('Gifts')} ${gifts.length}</button></div>
    ${tab === 'mail' ? (mail.length ? `<div class="pm-grid">${mail.map((x, n) => `<button type="button" data-i="${x.id}" style="--r:${[-1.5, 1.2, .8, -1, 1.4][n % 5]}deg">${shot(x)}<span><b>${esc(nameOf(x))}</b><time>${md(x.at)}</time></span></button>`).join('')}</div>` : `<p class="pm-none">${t('No letters yet. They will all be kept here.')}</p>`)
      : gifts.length ? `<div class="pm-gifts">${gifts.map((x) => `<button type="button" data-g="${x.id}" class="pm-r${rare(x.gift)}"><img src="${giftArt(x.gift)}" alt="" width="320" height="320"><b>${esc(giftName(x.gift))}</b>${isWear(x.gift) ? `<small>${on(x.gift) ? t('Wearing') : t('To wear')}</small>` : ''}</button>`).join('')}</div>` : `<p class="pm-none">${t('No gifts yet. Friends it meets may send one.')}</p>`}`, 'pm-panel');
  const by = (id) => M.letters.find((x) => x.id === +id);
  $('#pmAsk', p)?.addEventListener('click', () => openChat({ from: 'pet' }));
  $('#pmOut', p)?.addEventListener('click', () => (M.clovers ? leave(p) : feed()));
  $$('[data-i]', p).forEach((b) => b.addEventListener('click', () => letter(by(b.dataset.i)))); $$('[data-t]', p).forEach((b) => b.addEventListener('click', () => box(b.dataset.t))); $$('[data-g]', p).forEach((b) => b.addEventListener('click', () => gift(by(b.dataset.g))));
}
function gift(x) {
  const g = x.gift, w = isWear(g), r = rare(g);
  const p = openSheet(`<div class="pm-one"><article class="pm-letter pm-gcard"><button class="x" aria-label="${t('Close')}">×</button><div class="pm-big pm-r${r}">${w && on(g) ? me('pm-try') : `<img src="${giftArt(g)}" alt="" width="320" height="320">`}</div><div class="pm-t"><small class="pm-tag pm-r${r}">${giftTag(g)}</small><b>${esc(giftName(g))}</b></div>${w ? `<button type="button" class="btn block pm-put" id="pmPut">${on(g) ? t('Take it off') : t('Put it on {name}', { name: esc(petName()) })}</button>` : ''}
    <button type="button" class="pm-from" id="pmFrom">${shot(x)}<span><small>${t('It came with this letter')}</small><b>${esc(nameOf(x))} · ${md(x.at)}</b></span><u>›</u></button></article></div>`, 'pm-small');
  $('#pmPut', p)?.addEventListener('click', async () => { if (await dress(g)) gift(x); });
  $('#pmFrom', p).addEventListener('click', () => letter(x)); p.addEventListener('click', (e) => { if (e.target === p) closeSheet(); });
}
