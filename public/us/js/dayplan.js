// A reason to come today, on For You: one card, one thing that is true today. Not a list of features to work through.
// In this order: 1. what has a date (a friend's birthday, a good day to travel, your best day, your days at work) 2. what is new (this month's song, this month at work)
// 3. what comes every week (your week at work on Mondays, this week's pouch before the weekend, your companion at least once) 4. a few things of the month (something for the home, a question on your mind)
// 5. every other day your companion has something going on: a story you make up together (js/story.js), and afterwards it asks what is on your mind.
// While the day's reason is about work or the home, that page opens with this month on top (leads()). The dates come from /api/month (rules, no AI; members only: others get the same card without the dates).
import { $, $$, esc, S, buzz, reduced, store, track, t, zh, LOCALE, MONTHS, localDay, hourRange, isMember, plusHidden, houseHidden, closeSheet } from './core.js';
import { pet, petName, petPic, openPet } from './pet.js';
import { giftIdea } from './friends.js';
import { seasonOf, songColors, elColor } from './songname.js';
import { PLANE, topEl } from './mapname.js';
import { loadStory, storyOn, openStory } from './story.js';
import { openChat } from './chat.js';
import { buyIdea } from './housebuy.js';
import { WEEK } from './career.js';

// id: the reason, a line more, the page, the part of the page it is about
export const DO = {
  'bday.soon': ['{name}’s birthday is in {n} days', 'Pick a gift while there’s time', 'friends', ''],
  'bday.eve': ['It’s {name}’s birthday tomorrow', 'There’s still time to find a gift', 'friends', ''],
  'bday.day': ['It’s {name}’s birthday today', 'Say happy birthday, with something that suits them', 'friends', ''],
  'map.soon': ['Best day to travel', '', 'map', '#mpMonths'],
  'map.eve': ['Best day to travel', '', 'map', '#mpMonths'],
  'best.eve': ['Your best day in {month}', '', 'calendar', ''],
  'best.day': ['Your best day in {month}', '', 'today', ''],
  'career.eve': ['Tomorrow is your best day to present', 'Go over your main points tonight', 'career', '.cr-mon'],
  'career.day': ['Today is your best day to present', 'Best at {hour}', 'career', '.cr-mon'],
  'career.money': ['A good day to talk money at work', 'A raise, a quote, a deal: bring it up at {hour}', 'career', '.cr-mon'],
  'career.slow': ['Go slow at work today', 'Leave the big talks and decisions for another day.', 'career', '.cr-mon'],
  'song.new': ['New for {month}', '', 'music', '#sgPlay'],
  'career.new': ['Your {month} at work is ready', 'The best days to present, to talk money, and to slow down', 'career', '.cr-mon,.cr-tease'],
  'career.week': ['At work this week, {day} is your best day', '', 'career', '.cr-mon'],
  'invite.a': ['The weekend is near: ask a friend over', 'Bring this week’s pouch along', 'luck?tab=grow&do=gift', ''],
  'invite.b': ['Ask {name} over this weekend?', 'Bring this week’s pouch along', 'luck?tab=grow&do=gift', ''],
  'invite.c': ['Is there a friend you haven’t seen for a while?', 'Send a pouch, an easy way to say hello', 'luck?tab=grow&do=gift', ''],
  'invite.free': ['Ask a friend to join you this weekend', 'You both see the painting your signs make', 'friends', '#invite'],
  'gift.last': ['Today is the last day for this week’s pouch', 'It’s gone tomorrow, when a new one comes', 'luck?tab=grow&do=gift', ''],
  'home.buy': ['Something small and new for your home?', 'This month: {item}', 'house', '#hsBuy'],
  'home.plan': ['Which side of your home is best this year?', 'Your floor plan shows it', 'house', ''],
  'read.a': ['Something you can’t work out?', 'Draw a lot and have it read for your question', 'oracle', ''],
  'read.b': ['Torn between two choices?', 'Draw a lot and have it read for your question', 'oracle', ''],
  'read.c': ['Anything worrying you about next month?', 'Draw a lot and have it read for your question', 'oracle', ''],
  'year.next': ['{month} is almost here', 'See what it’s good for', 'year', '#yrMon'],
  name: ['Your Chinese name is ready to choose', 'Three are waiting for you', 'name', ''],
};
// what your companion says on its days: the same ids as server/plays.js, which tells the AI how each story opens
export const PLAY = {
  letter: 'A letter came for me, and there’s no name on it. I haven’t dared to open it. Who do you think it’s from?',
  key: 'I found a little old key today. I’m sure it opens something wonderful. What do you think it opens?',
  rain: 'It started pouring and I’m stuck under a leaf. How do I get home without getting my head wet?',
  party: 'I’m giving a tiny party tonight. So far I have one chair. Who should come?',
  shop: 'I opened a tiny shop this morning. I forgot to decide what it sells. What should I put on the shelf?',
  dream: 'I had a very odd dream. I only remember the end: everybody was clapping. What do you think I did?',
  dark: 'I have to cross a very dark bit tonight. I’m not scared. Will you come, though? And what should we bring?',
  cook: 'I’m cooking for the first time, and something in the pot is humming. What do I add next?',
  map: 'I found half a treasure map! Where do you think the other half is?',
  knock: 'Somebody’s knocking. Three slow knocks. I’m hiding. Who do you think it is?',
  secret: 'I’ve kept a secret all week and I can’t any more. Promise me you won’t laugh?',
  race: 'I signed up for a race by mistake, and it starts very soon. What’s our plan?',
  kite: 'A kite landed on my home, with something written on it. What do you think it says?',
  photo: 'I’m having my portrait painted today. What face should I make?',
  neighbour: 'Somebody new moved in next door. I only saw a pair of tiny boots. Who do you think it is?',
  jar: 'I’ve saved up a whole jar of laughter. What should we use it on?',
  boat: 'I built a boat out of a leaf. It can’t sail without a name. What shall we call it?',
  star: 'Something shiny fell near my home last night, and it’s still warm. What is it?',
};
const NAME = () => ({ song: t('Soul Music'), year: t('My {y}', { y: 2027 }), read: t('Soul Guide'), invite: t('Match Profiles'), home: t('Home Harmony'), gift: t('Send Luck'), career: t('Career Compass'), map: t('Lucky Cities'), best: t('Calendar'), name: t('Chinese Name') });
const kind = (id) => id.split('.')[0], p2 = (n) => String(n).padStart(2, '0');
const day0 = (d) => Math.floor(Date.parse(d + 'T12:00:00Z') / 864e5), addDay = (d, n) => new Date((day0(d) + n) * 864e5).toISOString().slice(0, 10), lastOf = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate();

// ---------- the month, laid out ----------
// s: what each part last said (me.js sigState) with s.cal (/api/month) and s.shown (which news led on which day); returns { 1: {id, tag, …}, … }
export function layout(ym, s, pals, today) {
  const n = lastOf(ym), on = {}, cal = s.cal || {}, full = !!cal.full, now = today.slice(0, 7) === ym, d0 = now ? +today.slice(8) : 1, at = (d) => `${ym}-${p2(d)}`, inM = (d) => (d.startsWith(ym) ? +d.slice(8) : 0), mi = +ym.slice(0, 4) * 12 + +ym.slice(5);
  const set = (d, x) => { if (d >= 1 && d <= n && !on[d]) { on[d] = x; return true; } return false; };
  const near = (d, x) => [d - 1, d + 1].some((v) => on[v] && look(on[v].id) === look(x.id));
  // the free day nearest to the one wanted, not next to the same feature when that can be helped
  const put = (want, x, lo = 1, hi = n, strict = false) => { for (const loose of strict ? [0] : [0, 1]) for (let i = 0; i <= n; i++) for (const d of i ? [want + i, want - i] : [want]) if (d >= lo && d <= hi && !on[d] && (loose || !near(d, x))) return set(d, x); return false; };
  // 1. dates that won't wait
  if (full) {
    const by = {}; for (const b of cal.bdays || []) (by[b.date] ||= []).push(b);
    const all = Object.entries(by).map(([date, l]) => ({ date, kin: l[0].kin, want: l[0].want, name: l.map((x) => x.name).join(zh ? '、' : ' & ') }));
    for (const [id, back] of [['bday.eve', 1], ['bday.day', 0], ['bday.soon', 4]]) for (const b of all) set(inM(addDay(b.date, -back)), { id, tag: 'due', ...b });
    const trips = Object.values(cal.months || {}).map((m) => m.trip).filter(Boolean), work = cal.months?.[ym]?.work?.days || [];
    for (const d of trips) set(inM(addDay(d, -1)), { id: 'map.eve', tag: 'due', date: d });
    const rep = work.find((x) => x.k === 'report'), pay = work.find((x) => x.k === 'money'), tops = Object.values(cal.months || {}).map((m) => m.top).filter(Boolean);
    if (rep) { set(inM(addDay(rep.date, -1)), { id: 'career.eve', tag: 'due', ...rep }); set(inM(rep.date), { id: 'career.day', tag: 'due', ...rep }); }
    for (const d of tops) set(inM(d), { id: 'best.day', tag: 'due', date: d }) || set(inM(addDay(d, -1)), { id: 'best.eve', tag: 'due', date: d });
    if (pay) set(inM(pay.date), { id: 'career.money', tag: 'due', ...pay });
    const slow = cal.months?.[ym]?.work?.slow; if (slow) set(inM(slow), { id: 'career.slow', date: slow });
    // a good day to go somewhere, twelve days ahead; the first time you open the app if that is already past
    for (const d of trips) news(`trip:${d}`, addDay(d, -12), { id: 'map.soon', tag: 'due', date: d }, false, addDay(d, -2));
  }
  // 2. what is new, each once: on its own day, or the first day you come
  news(`song:${ym}`, at(1), { id: 'song.new', tag: 'new' }, now && !s.news?.song, at(n - 2)); // not in the last two days: the next one is about to come
  if (full || !plusHidden()) news(`career:${ym}`, at(2), { id: 'career.new', tag: 'new' }, now && s.seen?.career === `m${ym}`, at(n - 2));
  function news(key, from, x, seen, until) {
    x.key = key; const was = s.shown?.[key]; if (was) { set(inM(was), x); return; }
    const first = inM(from) || (now && from < at(1) ? 1 : 0); if (!first) return; // its day was last month: this month only if you never saw it
    if (seen) { if (first < d0) set(first, x); return; }
    for (let d = Math.max(first, d0); d <= n && (!until || at(d) <= until); d++) if (set(d, x)) return;
  }
  // 3. every week: your week at work, a friend before the weekend, your companion at least once
  const weeks = []; for (let d = 1; d <= n; d++) { const wd = (day0(at(d)) + 3) % 7; if (!weeks.length || wd === 0) weeks.push([d, d]); else weeks.at(-1)[1] = d; }
  const kin = pals.filter((p) => p.kin), nth = (l, i) => l[(mi + i) % l.length], plays = Object.keys(PLAY);
  const work = cal.months?.[ym]?.work;
  weeks.forEach(([a, b], i) => {
    const w = work?.weeks.find((x) => inM(x.from) >= a && inM(x.from) <= b); if (w && b - a > 3) put(a, { id: 'career.week', best: w.best, focus: w.k }, a, Math.min(b, a + 1), true);
    if (b - a < 2) return;
    const mine = now && a <= d0 && d0 <= b, pouch = s.member && !(mine && s.giftSent), who = nth(kin.length ? kin : [null], i);
    if (b - a > 3) put(Math.min(b, a + 4), { id: !pouch ? 'invite.free' : who && i % 2 ? 'invite.b' : i % 4 === 2 ? 'invite.c' : 'invite.a', name: who?.name }, a + 2, b, true); put(Math.min(b, a + 2), { id: 'pet.play' }, a, b);
  });
  // 4. a few things of the month, near their own date
  const rest = [!houseHidden() && [5, 'home.buy'], [10, 'read.a'], [20, 'read.b'], [28, 'read.c'], [n - 2, 'year.next'], !houseHidden() && !s.home?.read && [16, 'home.plan']].filter(Boolean);
  for (const [d, id] of rest) put(d, { id }, 1, n, true);
  // 5. and every other day, your companion; what it is up to goes by the date, so it stays the same all day
  for (let d = 1; d <= n; d++) { on[d] ||= { id: 'pet.play' }; if (on[d].id === 'pet.play') on[d].play = plays[day0(at(d)) % plays.length]; }
  if (now && s.gLeft === 0 && !/\.(eve|day|money)$/.test(on[d0].id)) on[d0] = { id: 'gift.last', tag: 'due' };
  if (now && s.name?.ready && !on[d0].tag) on[d0] = { id: 'name', tag: 'new' };
  return on;
}
const look = (id) => ({ invite: 'match', bday: 'match', gift: 'match' }[kind(id)] || kind(id));
function thing(s, pals) {
  const today = localDay(), ym = today.slice(0, 7), x = layout(ym, s, pals, today)[+today.slice(8)], k = kind(x.id), m = +ym.slice(5) - 1 + (x.id === 'year.next' ? 1 : 0);
  if (x.play) return { ...x, k, now: s.story, to: 'pet' };
  const [act, why, to, at] = DO[x.id], v = { month: MONTHS[(k === 'best' ? +x.date.slice(5, 7) - 1 : m) % 12], name: x.name || '', hour: x.hour != null ? hourRange(x.hour) : '', item: x.id === 'home.buy' ? buyIdea(ym, s.cal?.xi) : '', day: x.best ? new Date(x.best + 'T12:00:00').toLocaleDateString(LOCALE, { weekday: 'long' }) : '' };
  return { ...x, k, do: t(act, v), why: x.focus ? t(WEEK[x.focus][1]) : t(why, v), to, at, month: x.id === 'year.next' ? m % 12 : null };
}
const here = (e) => { if (!e) return; e.classList.add('dp-here'); setTimeout(() => e.classList.remove('dp-here'), 2600); };
// Chinese breaks between words, never inside one
const cut = (x) => { if (!zh || !Intl.Segmenter) return esc(x); return [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(x)].map((w) => (/^[的了吗，。？！]/.test(w.segment) ? '' : '<wbr>') + esc(w.segment)).join(''); };
// open it: the page, and once it is there, the part the day was about
async function go(x) {
  buzz(8); track('us_day_go', { k: x.k, id: x.play ? `pet.${x.play}` : x.id, member: isMember() });
  if (x.play) { closeSheet(); if (x.now !== 'done') { await loadStory(); if (storyOn()) return openStory(x.play); } return openChat({ from: 'story' }); }
  if (x.kin) store.set('giftOpen', x.kin); if (x.month != null) store.set('yearMonth', x.month);
  location.hash = '#/' + x.to; if (!x.at || x.kin) return;
  const page = location.hash; let n = 0;
  const wait = setInterval(() => { const e = $(x.at); if (location.hash !== page || ++n > 40) return clearInterval(wait); if (!e || !e.offsetParent) return; clearInterval(wait);
    setTimeout(() => { const r = e.getBoundingClientRect(); if (r.top < 60 || r.bottom > innerHeight - 90) scrollTo({ top: scrollY + r.top - 110, behavior: 'smooth' }); here(e); }, 450); }, 200);
}
const ARROW = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>', PLAY_ICON = '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
const PIC = { song: 'luck/sig-music', year: 'year/lamb', read: 'luck/oracle-tube', invite: 'luck/gift-pouch', home: 'luck/sig-home', gift: 'luck/gift-pouch', career: 'luck/sig-career', map: 'luck/sig-map', best: 'year/lamb', bday: 'luck/gift-box', name: 'luck/sig-name' };
const LOOK = { invite: 'gift', best: 'map', year: 'career', home: 'career' }; // the features without a card look of their own borrow the nearest one
const bars = (seed) => `<svg class="sl-bars" viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true">${Array.from({ length: 30 }, (_, i) => { const h = 6 + Math.abs(Math.sin(i * 1.7 + seed) * Math.cos(i * 0.6 + seed * 2)) * 32; return `<rect x="${i * 4}" y="${40 - h}" width="2.400" height="${h}" rx="1.200"/>`; }).join('')}</svg>`;
const sayOf = (x) => t(x.now === 'open' ? 'I’m still waiting for you. What happens next?' : x.now === 'done' ? 'That was today’s story. Anything you can’t decide? Ask me.' : PLAY[x.play]);
const PET_QS = ['What suits me today?', 'What should I watch out for today?', 'Which hours are best for me today?', 'What color should I wear today?', 'Any advice for work today?', 'How can I feel less tired?'];
// one wide card over the grid of features: what today is about
export function planCard(s, pals) {
  if (!s.cal) return '<div class="sg-lead sg-wait" aria-hidden="true"></div>'; // the first time this month: wait for its dates rather than show one thing and change it
  const x = thing(s, pals), d = localDay(); store.set('dayLead', { d, k: x.k });
  if (x.k === 'pet') return petCard(x);
  const pic = (inner = '') => `<span class="sl-pic"><img src="art/${PIC[x.k]}.webp" alt="">${inner}</span>`, go = (c = 'ink') => `<span class="sl-go ${c}" aria-hidden="true">${ARROW}</span>`;
  const card = (vis, eye, head, line, end, style = '') => `<button type="button" class="sg-lead sg-day sg-l-${LOOK[x.k] || x.k}" id="sigLead" data-k="${x.k}"${style ? ` style="${style}"` : ''}>${vis}<span class="sl-x">${eye ? `<small>${eye}</small>` : ''}<b>${cut(head)}</b><i>${esc(line)}</i></span>${end}</button>`;
  const name = esc(NAME()[x.k] || '');
  if (x.k === 'bday') { const n = { eve: 1, day: 0, soon: 4 }[x.id.split('.')[1]]; return card(pic(), '', x.id === 'bday.soon' ? t('{name}’s birthday is in {n} days', { name: x.name, n }) : x.do, x.want ? t('Gift idea: {idea}', { idea: giftIdea(x.want) }) : x.why, go()); }
  // a day with a date: the little calendar leaf
  if (x.k === 'map' || x.k === 'best') { const n = Math.round(day0(x.date) - day0(d)), at = new Date(x.date + 'T12:00:00'), mon = MONTHS[at.getMonth()];
    return card(pic(), `${x.k === 'map' ? PLANE : ''}${name}`, x.k === 'map' ? t('Best day to travel') : t('Your best day in {month}', { month: mon }), `${at.toLocaleDateString(LOCALE, { weekday: 'long' })} · ${n === 0 ? t('today') : n === 1 ? t('tomorrow') : t('in {n} days', { n })}`,
      `<span class="sl-cal" aria-hidden="true"><em>${zh ? mon : mon.slice(0, 3)}</em><b>${at.getDate()}</b></span>`, x.k === 'map' && s.map?.els ? `--c:${elColor(topEl(s.map.els))}` : ''); }
  if (x.k === 'song') return card(`${bars(+d.slice(5, 7))}${pic(`<em>${t('New')}</em>`)}`, name, seasonOf(s.member ? d.slice(0, 7) : s.song?.m || d.slice(0, 7)), s.member ? t('New for {month}', { month: MONTHS[+d.slice(5, 7) - 1] }) : t('Your first song'), `<span class="ms-go" aria-hidden="true">${PLAY_ICON}</span>`, s.song ? songColors(s.song.r) : '');
  if (x.k === 'invite' || x.k === 'gift') return card(pic(), `✦ ${name}`, x.do, x.why, `<span class="sl-pill">${x.id === 'invite.free' ? t('Invite') : t('Send luck')}</span>`);
  return card(pic(), `${x.k === 'read' || x.k === 'name' ? '' : '✦ '}${name}${x.tag === 'new' ? ` · ${t('New')}` : ''}`, x.do, x.why, go(x.k === 'read' ? 'gold' : 'ink'));
}
// your companion: it says what is going on, in its own words; the first answer opens the story, the other one asks it something
function petCard(x) {
  const p = pet(), n = Number(localDay().replaceAll('-', '')), done = x.now === 'done';
  const chips = [['go', done ? t('Ask about something') : x.now === 'open' ? t('Go on') : t('Go and see')], done ? ['buy', t('Show it a thing')] : ['q', t(PET_QS[n % PET_QS.length])]];
  return `<div class="sg-lead sg-l-pet" id="sigLead" data-k="pet" role="group" aria-label="${esc(petName(p))}">
      <button type="button" class="pl-pet" id="plPet" aria-label="${esc(t('Pat {name}', { name: petName(p) }))}">${petPic(p)}<span class="pl-love" aria-hidden="true"></span></button>
      <div class="pl-x">
        <small><b>${esc(petName(p))}</b><span class="ai-tag">AI</span><button type="button" class="pl-why" id="plWhy">${t('Why this one?')}</button></small>
        <button type="button" class="pl-say" id="plSay"><span class="pl-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="pl-txt" data-t="${esc(sayOf(x))}"></span></button>
        <div class="pl-qs">${chips.map(([k, l], i) => `<button type="button" data-c="${k}"${i ? '' : ' class="on"'}>${esc(l)}</button>`).join('')}</div>
      </div>
    </div>`;
}
const PET_TAPS = ['Hehe, that tickles.', 'Okay okay, I’m awake!', 'Tap me again, I don’t mind.', 'Ask me something, I’m all ears.'];
let taps = 0;
function bindPet(box, x) {
  const txt = $('.pl-txt', box), say = (line) => { clearInterval(box._ty); box.classList.remove('typing'); let i = 0; txt.textContent = ''; if (reduced()) { txt.textContent = line; return; } box._ty = setInterval(() => { txt.textContent = line.slice(0, ++i); if (i >= line.length) clearInterval(box._ty); }, 38); };
  box.classList.add('typing'); setTimeout(() => say(txt.dataset.t), reduced() ? 0 : 900);
  $('#plPet').addEventListener('click', (e) => { buzz(8); const b = e.currentTarget; b.classList.remove('hop'); void b.offsetWidth; b.classList.add('hop'); say(t(PET_TAPS[taps++ % PET_TAPS.length])); track('us_pet_pat', {}); });
  $('#plWhy').addEventListener('click', () => { track('us_pet_open', { from: 'lead' }); openPet(); });
  $('#plSay').addEventListener('click', () => go(x()));
  $$('[data-c]', box).forEach((b) => b.addEventListener('click', () => (b.dataset.c === 'go' ? go(x()) : openChat(b.dataset.c === 'buy' ? { from: 'pet', ask: 'buy' } : { from: 'pet', text: b.textContent }))));
}
// is this what today is about? Then its page opens with this month on top
export const leads = (k) => { const l = store.get('dayLead'); return l?.d === localDay() && l.k === k; };
// once everything has answered, a piece of news that leads today has had its day
export function planShown(s, pals) { if (!s.cal) return; const x = thing(s, pals); if (x.key && !s.shown[x.key]) store.set('planShown', { key: String(S.me.user.id), l: Object.fromEntries([...Object.entries(s.shown), [x.key, localDay()]].slice(-12)) }); }
export function bindPlan(state) { const e = $('#sigLead'), x = () => thing(...state()); if (!e || e.classList.contains('sg-wait')) return; e.dataset.k === 'pet' ? bindPet(e, x) : e.addEventListener('click', () => go(x())); }
