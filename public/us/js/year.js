// My 2027: ten cards, one of them yours (by what the year's stem is to your day stem). It lies face down; a tap turns it.
// Under it: what is in and out for you, how the twelve months rise and fall, and what each month is good for.
// Anyone can turn a card and see their year's shape with a birthday alone; one month's advice is open as a taste, the
// other eleven open in the iPhone app or with a free account. The best day of each month is for members.
import { $, $$, esc, S, api, store, track, toast, t, zh, lang, you, art, iosApp, isMember, plusHidden, reduced, buzz, sfx, loading, failed, fmt, shareLink, SITE, MONTHS, LOCALE, EL, openHelp } from './core.js';
import { dateField, wireDateField } from './pickers.js';
import { startReveal, needAccount } from './onboard.js';
import { shareImage, CJK } from './share.js';
import { LOCK } from './gate.js';

import { YEAR } from './yearcard.js';
// ten god -> [picture, name, one line, deep color, lighter color, in, out, in by element, out by element
// (wood, fire, earth, metal, water)]; the order gives the number on the card. Everyone sees one line of the card's own
// and two of their elements': what fuels them for In, what drains them for Out (picks)
export const CARDS = {
  比肩: ['ride', 'The Ride-or-Die', 'Better with your people', '#0d3a3b', '#23706a', ['group chats that act', 'road trips', 'sharing the load'], ['doing it all alone', 'keeping score', 'flaking'],
    ['a class together', 'hosting dinner', 'a weekly catch-up', 'saying what you need', 'last-minute trips'],
    ['planning for everyone', 'group chat drama', 'always the same bar', 'splitting every cent', '“whatever you want”']],
  劫财: ['contender', 'The Contender', 'You run faster next to someone', '#45130a', '#8f3519', ['friendly rivals', 'early starts', 'a real budget'], ['lending “just this once”', 'comparing', 'late-night carts'],
    ['learning from the best', 'a loud cheer squad', 'boring basics', 'one clear goal', 'a smart plan B'],
    ['too many races', 'picking fights', 'sulking after a loss', 'winning every argument', 'checking their page']],
  食神: ['foodie', 'The Foodie', 'A year to enjoy things slowly', '#0b2a20', '#1d5a42', ['long dinners', 'hobbies', 'second dessert'], ['desk lunches', 'rushing', 'guilt'],
    ['a balcony garden', 'cooking for friends', 'Sunday soup', 'the good plates', 'long baths'],
    ['ten new hobbies', 'eating standing up', 'one more episode', 'counting every bite', '3 p.m. iced coffee']],
  伤官: ['headliner', 'The Headliner', 'Your voice gets louder', '#3d0a1e', '#7d1a3c', ['posting it', 'loud outfits', 'saying it first'], ['the drafts folder', '“no worries!”', 'dimming down'],
    ['a new project', 'the front row', 'practice, practice', 'a strong opinion', 'telling stories'],
    ['starting, not finishing', 'replying while mad', 'waiting to be picked', 'editing it 40 times', 'vague posts']],
  偏财: ['explorer', 'The Adventurer', 'New people, new doors', '#08343c', '#16707a', ['side quests', 'saying hi first', 'one-way tickets'], ['the same old route', 'ten plans at once', '“maybe later”'],
    ['a new language', 'talking to strangers', 'a travel fund', 'packing light', 'getting a bit lost'],
    ['38 saved reels', 'saying yes too fast', 'the couch', 'planning every minute', 'vanishing mid-plan']],
  正财: ['gardener', 'The Gardener', 'Small efforts add up', '#26300c', '#5b6a1e', ['slow and steady', 'a savings jar', 'homemade lunch'], ['get-rich-quick', 'impulse buys', 'skipping steps'],
    ['tiny daily habits', 'asking for a raise', 'an emergency fund', 'clearing out closets', 'a side gig'],
    ['hot stock tips', 'flash sales', 'keeping every box', 'skipping lunch to save', '“I’ll pay you back”']],
  七杀: ['climber', 'The Climber', 'More challenges, more growth', '#0e1a3d', '#26396f', ['hard things', 'asking for more', 'one good ally'], ['playing it safe', 'yes to everything', '1 a.m. spirals'],
    ['a tough teacher', 'big asks', 'eight hours of sleep', 'a hard deadline', 'a calm voice'],
    ['a new goal every week', 'running on anger', 'carrying it all', 'being hard on yourself', 'worst-case movies']],
  正官: ['captain', 'The Captain', 'People count on you, and it shows', '#10263f', '#2b5680', ['clear plans', 'being on time', 'taking the wheel'], ['winging it', 'cutting corners', 'pleasing everyone'],
    ['teaching someone', 'speaking up first', 'keeping promises', 'a firm no', 'listening first'],
    ['too many meetings', 'bossing people around', '“we’ve always done it”', 'correcting typos', 'avoiding the talk']],
  偏印: ['nightowl', 'The Night Owl', 'Odd ideas, good ones', '#1e1240', '#44297d', ['odd ideas', 'time alone', 'finishing it'], ['small talk', '12 open tabs', 'explaining it'],
    ['a weird class', 'showing a friend', 'one notebook', 'a finished draft', 'late-night walks'],
    ['ten half-read books', 'midnight texts', 'staying in all week', '“it’s not ready”', 'sleeping at 4 a.m.']],
  正印: ['nester', 'The Nester', 'Rest, learn, and let people help', '#3a1026', '#7a2f52', ['early nights', 'asking for help', 'good books'], ['running on empty', 'proving yourself', 'doomscrolling'],
    ['a houseplant', 'candles at dinner', 'a home-cooked week', 'a clean desk', 'an afternoon nap'],
    ['five online courses', 'back-to-back plans', 'cancelling on friends', 'perfect-home photos', 'rereading old texts']],
};
const KEYS = Object.keys(CARDS), ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
// what a month is good for, by what its stem is to yours: [title, a line, the line for one of your slower months]
const MONTH = {
  比肩: ['Do it with a friend', 'A good month to team up, train together or split a project.', 'Don’t compare yourself with others. Go at your own pace.'],
  劫财: ['Watch your spending', 'Others push you to do better. Keep an eye on the money.', 'Hold off on lending money and on big purchases.'],
  食神: ['Enjoy yourself', 'Good for hobbies, long meals and making things for fun.', 'Keep your plans light, eat well and rest.'],
  伤官: ['Say it out loud', 'Good for posting, pitching and sharing your ideas.', 'Write it down, sleep on it, then send it.'],
  偏财: ['Try something new', 'Good for side projects, trips and meeting new people.', 'Turn down a few offers. One good one is enough.'],
  正财: ['Build your savings', 'Good for budgets, pay talks and steady work.', 'Look at the bills first and skip impulse buys.'],
  七杀: ['Take on the hard one', 'Good for the challenge you have been putting off.', 'There is more pressure. Do one big thing at a time.'],
  正官: ['Get noticed at work', 'Good for interviews, reviews and asking for more.', 'Stick to the plan and don’t promise too much.'],
  偏印: ['Go deep', 'Good for studying, research and time alone.', 'Stuck in your head? Talk it through with someone.'],
  正印: ['Recharge', 'Good for learning, resting and asking for help.', 'Look after yourself first. The rest can wait.'],
};
// the three lines of each list, always the same for the same chart (r.n)
export function picks(r) {
  const c = CARDS[r.ten], two = (els, list, n) => { const e = els.length > 2 ? els.filter((_, i) => i !== n % els.length) : els; return e.slice(0, 2).map((i) => list[i]); };
  const three = (core, els, list, n) => { const own = two(els, list, n), i = n % core.length; return [...core.slice(i), ...core.slice(0, i)].slice(0, 3 - own.length).concat(own); };
  return [three(c[5], r.xi, c[7], r.n), three(c[6], r.ji, c[8], Math.floor(r.n / 3))];
}
// the little question mark: where the card, the lists and the bars come from
function why(r) {
  const els = (l) => `<span>${l.map((e) => `<img src="art/luck/el-${EL[e].toLowerCase()}.webp" alt="">${t(EL[e])}`).join('</span><span>')}</span>`, p = (h, x) => `<div class="yr-why"><h3>${h}</h3><p>${x}</p></div>`;
  openHelp(t('Where does this come from?'), p(t('Your card'), t('{y} is a year of Fire. How Fire meets the element of the day you were born picks your card.', { y: YEAR }))
    + p(t('In and Out'), t('The first line comes from your card, the other two from your own elements.')) + (S.me ? `<dl class="yr-els"><dt>${t('Help you')}</dt><dd>${els(r.xi)}</dd><dt>${t('Tire you')}</dt><dd>${els(r.ji)}</dd></dl>` : '')
    + p(t('The twelve months'), t('Every day is scored for your birthday, as in your calendar. A bar is the month’s average.'))
    + `<p class="small">${t('We wrote the lines, with a little humor. Not a prediction.')}</p>`);
  track('us_year', { step: 'why' });
}
const view = () => $('#view');
const pic = (k) => `art/year/${k}.webp`;
const tint = (c) => `--yc:${c[3]};--yc2:${c[4]}`;
const face = (ten) => { const c = CARDS[ten]; return `<span class="yc-num">${ROMAN[KEYS.indexOf(ten)]}</span><span class="yc-art"><img src="${pic(c[0])}" alt=""><b${zh ? ' class="z"' : ''}>${t(c[1])}</b></span>`; };
const BACK = `<span class="yc-back"><i></i><img src="art/year/lamb.webp" alt=""><b>${YEAR}</b></span>`;
const PEEK = 'art/year/peek.webp', HIDDEN = '<span class="yc-back q"><i></i><b>?</b></span>'; // before the draw no other card is shown: seeing them would spoil it
const iphone = () => /iphone|ipod/i.test(navigator.userAgent);
const store_ = () => (!iosApp() && S.appStore) || '';
const mon = (m) => (zh ? `${m}月` : MONTHS[m - 1]);

export async function pageYear(friend, go) { // go: they already tapped to turn it (on Today), so it turns by itself
  const fr = KEYS.find((k) => CARDS[k][0] === friend);
  if (!you()) return ask(fr);
  const v = view(); v.innerHTML = `<div class="page yr">${loading(520)}</div>`;
  let r; try { r = await (S.me ? api('GET', 'year') : api('POST', 'us/guest/year', { birth: S.guest.birth })); } catch (e) { if (v.querySelector('.yr')) v.innerHTML = `<div class="page">${failed(e.message)}</div>`; return; }
  if (!v.querySelector('.page.yr')) return; // left the page while it was on its way
  draw(r, fr, go);
}

// no birthday yet, e.g. from a friend's link: the friend's card, and a face-down one that is yours
function ask(fr) {
  const c = CARDS[fr] || CARDS.七杀;
  view().innerHTML = `<div class="page yr"><div class="yr-stage" style="${tint(c)}">
      <h1>${fr ? t('Your friend is {card}. Which one are you?', { card: t(c[1]) }) : t('Will {y} be good to you?', { y: YEAR })}</h1>
      ${fr ? `<div class="yr-two"><div class="yc mini">${face(fr)}</div><div class="yc mini">${HIDDEN}</div></div>` : `<div class="yr-one"><div class="yc">${HIDDEN}<img src="${PEEK}" alt=""></div></div>`}
      <form id="yrForm"><p>${fr ? t('There are ten cards. Your birthday picks yours.') : t('Your best month, when to slow down, and what to do more. All from your birthday.')}</p>${dateField('yrDay')}<button class="btn block" type="submit">${t('Get my card')}</button><p class="err"></p></form></div></div>`;
  track('us_year', { step: 'ask', friend: !!fr });
  const f = $('#yrForm'), d = $('#yrDay'); let busy = false;
  const go = async () => {
    if (!d.dataset.v) { d.click(); return; }
    if (busy) return; busy = true;
    try {
      await startReveal({ date: d.dataset.v }, { quick: true, stay: true });
      if (!S.guest) throw new Error(t('Flow Day is for ages 13 and up.'));
      window.dispatchEvent(new Event('sixty:auth')); // the top bar and tabs now know who you are; this page is drawn again
    } catch (x) { busy = false; f.querySelector('.err').textContent = x.message; }
  };
  wireDateField(d); f.addEventListener('submit', (e) => { e.preventDefault(); go(); });
}

function draw(r, fr, go) {
  const c = CARDS[r.ten], seen = store.get('yearSeen') === r.ten, name = t(c[1]), [ins, outs] = picks(r);
  const open = iosApp() || !!S.me, top = r.months.filter((m) => m.tag === 'good').sort((a, b) => b.v - a.v)[0];
  view().innerHTML = `<div class="page yr">
    <div class="yr-stage${seen ? ' up' : ''}" id="yrStage" style="${tint(c)}">
      <p class="yr-eye">${fr && fr !== r.ten ? t('Your friend is {card}. You are…', { card: t(CARDS[fr][1]) }) : fr ? t('You and your friend got the same card') : t('My {y}', { y: YEAR })}</p>
      <button type="button" class="yc big" id="yrCard" aria-label="${t('Turn over your card')}"><span class="yc-rays" aria-hidden="true"></span><span class="yc-deal" aria-hidden="true">${[-2, -1, 1, 2].map((i) => `<i style="--i:${i}"></i>`).join('')}</span><span class="yc-in"><span class="yc-f">${BACK}</span><span class="yc-f yc-front">${face(r.ten)}</span></span><span class="yc-sparks" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--a:${i * 20}deg;--d:${120 + (i * 37) % 90}px;--w:${(i % 4) * 40}ms"></i>`).join('')}</span></button>
      <p class="yr-tap">${t('Tap to turn it over')}</p>
      <div class="yr-face"><p class="yr-line">${t(c[2])}</p>
        <div class="yr-io"><button type="button" class="yr-q" id="yrWhy" aria-haspopup="dialog" aria-label="${t('Where does this come from?')}"><i>?</i></button><div><h2>${t('In')}</h2>${ins.map((x) => `<p>${t(x)}</p>`).join('')}</div><div class="o"><h2>${t('Out')}</h2>${outs.map((x) => `<p>${t(x)}</p>`).join('')}</div></div>
        <button type="button" class="btn block yr-share" id="yrShare">${t('Share my card')}</button></div>
    </div>
    <div class="yr-rest" id="yrRest"${seen ? '' : ' hidden'}>
      <h2 class="yr-h">${t('Will {y} be good to you?', { y: YEAR })}</h2><p class="yr-trend">${trend(r.months)}</p>
      <div class="card yr-chart"><div class="yr-bars">${r.months.map((m) => `<button type="button" class="${m.tag}" data-m="${m.m}" aria-label="${mon(m.m)} · ${tag(m)}"><span>${m.tag === 'good' ? '<img src="art/luck/clover-full.webp" alt="">' : ''}<i style="--h:${22 + Math.round(m.v * 1.04)}px;--n:${m.m}"></i></span>${m.m}</button>`).join('')}</div>
        <div class="yr-key"><span class="good">${t('Smoothest')}</span><span>${t('In between')}</span><span class="slow">${t('Take it slower')}</span></div>
        <div class="yr-mon" id="yrMon" aria-live="polite"></div></div>
      ${plusHidden() ? '' : report()}
      ${open ? '' : more()}${open && store_() && iphone() ? appCard() : ''}
      <p class="hint">${t('Each month is compared with your own year, not with anyone else’s. For reflection and fun, not a prediction.')}</p>
    </div></div>`;
  const month = (m, tap) => {
    const x = r.months.find((y) => y.m === m), M = MONTH[x.ten], free = open || m === top.m;
    $$('.yr-bars button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.m === m)));
    $('#yrMon').innerHTML = `<p class="yr-mh"><b>${mon(m)}</b><em class="${x.tag}">${tag(x)}</em></p>` + (free ? `<h3>${t(M[0])}</h3><p>${t(x.tag === 'slow' ? M[2] : M[1])}</p>${x.best ? `<a class="yr-best" href="#/today?d=${x.best}">✦ ${t('Best day: {d}', { d: fmt(x.best) })} ›</a>` : S.me && !plusHidden() ? `<a class="yr-best" href="#/plus" data-up="year">✦ ${t('See the best day of this month')} ›</a>` : ''}`
      : `<button type="button" class="yr-lock" id="yrLock">${LOCK}<span>${t('What {month} is good for', { month: mon(m) })}</span><i>›</i></button>`);
    $('#yrLock')?.addEventListener('click', () => { track('us_year', { step: 'lock', m }); $('#yrMore').scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' }); });
    if (tap) { buzz(6); track('us_year', { step: 'month', m }); }
  };
  const asked = store.get('yearMonth'); store.del('yearMonth'); month(asked == null ? top.m : asked + 1); $$('.yr-bars button').forEach((b) => b.addEventListener('click', () => month(+b.dataset.m, true)));
  const flip = () => {
    const st = $('#yrStage'); if (st.classList.contains('up')) return;
    new Image().src = PEEK; // the share page's little helper
    st.classList.add('up', 'pop'); buzz(18); sfx('chime'); store.set('yearSeen', r.ten); track('us_year', { step: 'flip', card: c[0] });
    setTimeout(() => { const e = $('#yrRest'); if (e) e.hidden = false; }, reduced() ? 0 : 1300);
  };
  $('#yrCard').addEventListener('click', flip);
  if (go && !seen) { $('#yrStage').classList.add('auto'); setTimeout(flip, reduced() ? 0 : 1500); }
  $('#yrWhy').addEventListener('click', () => why(r));
  $('#yrShare').addEventListener('click', () => shareImage(() => drawYear(r.ten, ins, outs), `flowday-${YEAR}.jpg`, 'year', { link: shareLink(`s/${YEAR}-${c[0]}`, 'year'), text: t('My {y} card is {card}. Which one are you?', { y: YEAR, card: name }),
    title: t('You got {a}. What will they get?', { a: name }), peek: PEEK }));
  $('#yrJoin')?.addEventListener('click', () => { track('us_year', { step: 'signup' }); needAccount(t('See what each month of your {y} is good for.', { y: YEAR }), 'year'); });
  $('.yr-rep')?.addEventListener('click', () => track('us_year', { step: 'report' }));
  $$('.yr-app').forEach((a) => a.addEventListener('click', () => track('us_year', { step: 'app' })));
  track('us_year', { step: 'open', card: c[0], friend: !!fr });
}
const tag = (m) => (m.tag === 'good' ? t('Smoothest') : m.tag === 'slow' ? t('Take it slower') : t('In between'));
function trend(ms) {
  const avg = (a) => a.reduce((s, m) => s + m.v, 0) / a.length, d = avg(ms.slice(6)) - avg(ms.slice(0, 6)), mid = avg(ms.slice(4, 8)) - avg([...ms.slice(0, 4), ...ms.slice(8)]);
  const names = (k) => { const l = ms.filter((m) => m.tag === k).map((m) => mon(m.m)); try { return new Intl.ListFormat(LOCALE, { type: 'conjunction' }).format(l); } catch { return l.join(', '); } };
  return `<b>${d > 12 ? t('It gets easier in the second half.') : d < -12 ? t('It starts strong, so begin early.') : mid > 12 ? t('The middle of the year is your high point.') : mid < -12 ? t('Strong at both ends, quieter in the middle.') : t('Ups and downs, with a few high points.')}</b> ${t('Kindest to you: {good}. Take it slower: {slow}.', { good: names('good'), slow: names('slow') })}`;
}
// the way to the rest: the app on an iPhone, a free account anywhere else (there is no app for other phones)
function more() {
  const app = store_(), first = app && iphone();
  const get = `<a class="${first ? 'btn block' : 'yr-link'} yr-app" href="${esc(app)}" target="_blank" rel="noopener">${first ? t('Get the free app') : t('On iPhone? Get the app')}</a>`;
  const join = `<button type="button" class="${first ? 'yr-link' : 'btn block'}" id="yrJoin">${first ? t('Or continue here with a free account') : t('Open it with a free account')}</button>`;
  return `<div class="yr-more" id="yrMore"><img src="art/year/lamb.webp" alt=""><h2>${t('Want the other 11 months?')}</h2><p>${first ? t('See what each month is good for in the app. It’s free.') : t('See what each month is good for. It’s free.')}</p>
      ${first ? get + join : join + (app ? get : '')}${first ? `<small>${t('Pick the same birthday in the app and your card will be there.')}</small>` : ''}</div>`;
}
// the written report (report.js): its way in sits right under the twelve bars, where people start asking why
const report = () => `<a class="yr-rep" href="#/report"><img src="${art(you())}" alt=""><span><small>${t('Your {y} Deep Reading', { y: YEAR })}</small><b>${S.me?.report ? t('Your Deep Reading is here whenever you want it') : t('Which months go well, why, and how to live them')}</b>
    ${S.me?.report ? '' : `<u><i>${t('Who you are')}</i><i>${t('Work, money, love, rest')}</i><i>${t('All 12 months')}</i><i>${t('Your best days')}</i></u>`}<em>${S.me?.report ? t('Open my Deep Reading') : t('Read the opening free')} ›</em></span></a>`;
const appCard = () => `<div class="yr-more"><img src="art/year/lamb.webp" alt=""><h2>${t('Take your {y} with you', { y: YEAR })}</h2><p>${t('A note every morning: how your day looks and your best hours.')}</p><a class="btn block yr-app" href="${esc(store_())}" target="_blank" rel="noopener">${t('Get the free app')}</a></div>`;

// ---------- the picture to share, 1080 × 1920 ----------
const img = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
async function drawYear(ten, ins, outs) {
  const c = CARDS[ten], W = 1080, H = 1920, GOLD = '#e9c87d', CREAM = '#fff4d8';
  await Promise.all(['900 96px Nunito', '800 40px Nunito', '700 44px Nunito'].map((f) => document.fonts.load(f)));
  const [pc, logo] = await Promise.all([img(pic(c[0])), img('logo-96.png')]); let qr = null; try { qr = await img(`../api/qr.svg?p=${encodeURIComponent(`s/${YEAR}-${c[0]}`)}${lang !== 'en' ? '&lang=' + lang : ''}`); } catch {}
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'); x.imageSmoothingQuality = 'high';
  const rr = (a, b, w, h, r) => { x.beginPath(); x.roundRect(a, b, w, h, r); }, fit = (s, w, size, max, fam = `Nunito${CJK}`) => { do { x.font = `${w} ${size}px ${fam}`; size -= 2; } while (x.measureText(s).width > max && size > 20); };
  const bg = x.createRadialGradient(W / 2, 700, 100, W / 2, 800, 1250); bg.addColorStop(0, c[4]); bg.addColorStop(.8, c[3]); x.fillStyle = bg; x.fillRect(0, 0, W, H);
  x.textAlign = 'center'; x.fillStyle = '#ffe7b0'; x.font = `800 42px Nunito${CJK}`; x.letterSpacing = '8px'; x.fillText(t('My {y}', { y: YEAR }).toUpperCase(), W / 2 + 4, 172); x.letterSpacing = '0px';
  const CW = 750, CH = 1056, X = (W - CW) / 2, Y = 232; // the card
  x.save(); x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 70; x.shadowOffsetY = 34; rr(X, Y, CW, CH, 48); x.fillStyle = GOLD; x.fill(); x.restore();
  rr(X + 8, Y + 8, CW - 16, CH - 16, 41); x.fillStyle = c[3]; x.fill();
  x.save(); rr(X + 26, Y + 26, CW - 52, CH - 52, 28); x.clip(); const iw = CW - 52; x.drawImage(pc, X + 26, Y + 26, iw, iw * 1.5);
  const g = x.createLinearGradient(0, Y + CH - 330, 0, Y + CH - 26); g.addColorStop(0, c[3] + '00'); g.addColorStop(.55, c[3]); x.fillStyle = g; x.fillRect(X + 26, Y + CH - 330, iw, 304); x.restore();
  x.fillStyle = '#ffe7b0'; fit(t(c[1]), 900, 96, iw - 60); if (zh) x.letterSpacing = '10px'; x.fillText(t(c[1]), W / 2 + (zh ? 5 : 0), Y + CH - 74); x.letterSpacing = '0px';
  const n = ROMAN[KEYS.indexOf(ten)]; x.font = '900 46px Nunito'; const nw = x.measureText(n).width + 78; rr(W / 2 - nw / 2, Y - 32, nw, 74, 37); x.fillStyle = c[3]; x.fill(); x.lineWidth = 6; x.strokeStyle = GOLD; x.stroke(); x.fillStyle = '#ffe9b8'; x.fillText(n, W / 2, Y + 24);
  x.textAlign = 'left'; // in and out
  [[96, 'In', ins, 0], [560, 'Out', outs, 1]].forEach(([l, h, list, out]) => {
    x.fillStyle = GOLD; x.font = `800 34px Nunito${CJK}`; x.letterSpacing = zh ? '3px' : '6px'; x.fillText(t(h).toUpperCase(), l, 1392); x.letterSpacing = '0px'; x.fillStyle = 'rgba(233,200,125,.45)'; x.fillRect(l, 1412, 424, 3);
    list.forEach((s, i) => { const s2 = t(s), y = 1474 + i * 64; x.globalAlpha = out ? .62 : 1; x.fillStyle = CREAM; fit(s2, 700, 44, 424); x.fillText(s2, l, y); if (out) x.fillRect(l, y - 14, x.measureText(s2).width, 3); x.globalAlpha = 1; });
  });
  const Q = 132, FY = 1700; x.save(); rr(96, FY + 34, 64, 64, 16); x.clip(); x.drawImage(logo, 96, FY + 34, 64, 64); x.restore(); // what it is and how to get yours
  x.fillStyle = '#ffe7b0'; fit(t('Which card are you?'), 800, 46, 620); x.fillText(t('Which card are you?'), 182, FY + 62); x.fillStyle = 'rgba(255,244,216,.75)'; x.font = '700 30px Nunito'; x.fillText(SITE, 182, FY + 106);
  if (qr) { rr(W - 96 - Q, FY, Q, Q, 18); x.fillStyle = '#fff'; x.fill(); x.drawImage(qr, W - 96 - Q + 8, FY + 8, Q - 16, Q - 16); }
  return cv;
}
