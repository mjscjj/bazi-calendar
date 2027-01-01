// Friends: your people, how each of you is doing today, and who to reach; the painting each pair makes;
// inviting; and the pair page after opening a friend's link.
import { byToday, reachOne, SOON } from './friendorder.js';
import { mid } from './artsize.js';
import { $, $$, esc, S, api, store, track, toast, buzz, fmt, byGz, signName, aSign, elOf, art, elStyle, level, loading, failed, openSheet, closeSheet, shareLink, ageOf, you, t, zh, lang, WEEK_LONG, EL, shishen, isMember, plusHidden, upsell, localDay, unmask } from './core.js';
import { sendPairCard, sendDayCard } from './share.js';
import { needAccount } from './onboard.js';
import { dateField, pickDate } from './pickers.js';
import { canNativeShare, nativeShare } from './native.js';

const view = () => $('#view');
// a pair share sends my invite link (the friend sees our painting once they add a birthday); without an account, my sign
const pairShare = () => ({ kind: 'pair', link: S.me?.user?.inviteCode ? shareLink(`i/${S.me.user.inviteCode}`, 'pair') : you() ? shareLink(`s/${you().slug}`, 'pair') : shareLink('', 'pair'),
  text: t('Every pair of signs makes its own painting. Want to see ours?') });
const realName = (n) => (!n || /\*/.test(n) || (!zh && /[一-鿿]/.test(n)) ? '' : n); // no first name yet: the server shows a masked email
const known = (f) => (f.noted ? f.name : realName(f.name)); // the name I gave them, or their own
const nameOf = (f) => known(f) || (/\*/.test(f.name || '') ? unmask(f.name) : t('Friend'));
const bestDate = (b) => b.date || `${b.y}-${String(b.m).padStart(2, '0')}-${String(b.d).padStart(2, '0')}`;
// what a pair page shows. The two of you are read by the Ten Gods, but the page only says the plain name (pairRoles.role), both ways: what my friend's stem is to mine, and mine to
// theirs (content.json pairRoles). The painting's file name holds both stems (jia-yi.webp); the one that isn't mine is theirs
const REVERSE = { 比肩: '比肩', 劫财: '劫财', 食神: '偏印', 偏印: '食神', 伤官: '正印', 正印: '伤官', 偏财: '七杀', 七杀: '偏财', 正财: '正官', 正官: '正财' };
export function pairEn(pr, mine, name) {
  const file = String(pr.art || '').split('/').pop(), c = Object.values(S.C.pairs).find((x) => x.art === file) || {};
  const [a, b] = file.replace('.webp', '').split('-'), me = mine === b ? b : a, them = me === a ? b : a;
  const A = S.C.stems[me], B = S.C.stems[them], ten = shishen(A.cn, B.cn), back = REVERSE[ten], R = S.C.pairRoles, put = (x) => putName(x, name);
  const both = R[ten].plural || R[ten].role; // the two of you share one role: Equals, Friendly Rivals (content pairRoles.plural)
  const step = (EL.indexOf(B.element) - EL.indexOf(A.element) + 5) % 5, [X, Y] = [t(A.element), t(B.element)];
  const rel = [t('You are both {a}', { a: X }), t('{a} nourishes {b}', { a: X, b: Y }), t('{a} shapes {b}', { a: X, b: Y }), t('{a} shapes {b}', { a: Y, b: X }), t('{a} nourishes {b}', { a: Y, b: X })][step];
  const why = [`${rel}${zh ? '，' : ', '}${A.polarity === B.polarity ? t('and both are {p}.', { p: t(A.polarity) }) : t('and yin meets yang.')}`,
    ten === back ? t('Read from your birthdays, you two are {a}.', { a: both }) : put(t('Read from your birthdays, {n} is your {a}, and you are {n}’s {b}.', { a: R[ten].role, b: R[back].role, n: '{n}' })),
    pr.kind === '合' ? t('You are also one of the five most natural matches: being together feels easy.') : ''].filter(Boolean).join(zh ? '' : ' ');
  return { name: c.name || '', friend: name, art: mid(`art/nature-pairs/${file}`), me, them, meLeft: c.left === me, mutual: ten === back, role: ten === back ? both : R[ten].role, backRole: R[back].role, why,
    title: put(R[ten].title), toYou: put(R[ten].toYou), toThem: put(R[back].toThem || ''), tryIt: put(R[ten].try),
    share: R[ten].share, sub: `${A.image} + ${B.image}`, shareBody: ten === back ? t('We are {a}.', { a: both }) : putName(t('{n} is my {a}. I’m {n}’s {b}.', { a: R[ten].role, b: R[back].role, n: '{n}' }), name || (zh ? '' : lang === 'en' ? 'my friend' : t('my friend'))).replace(/^my/, 'My') };
}
// the relationship card to show off: a stamp for the kind of pair, both of you, what you are to each other, how well you click
// (set by the kind of pair, always warm), the best day, and a QR code to my invite
const STAMP = { 合: 'Born to click', 同: 'Side by side', 我生: 'Got your back', 生我: 'Got my back', 我克: 'Push each other up', 克我: 'Push each other up' };
const CLICK = { 合: 98, 我生: 94, 生我: 94, 同: 91, 我克: 87, 克我: 87 };
// the lucky colour whose shade is closest to the element's colour on the card (Metal → Silver gray, not Ivory)
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const luckyName = (el) => { const E = S.C.elements[el], c = hexRgb(E.color), d = (h) => hexRgb(h).reduce((a, v, i) => a + (v - c[i]) ** 2, 0); return [...E.lucky].sort((x, y) => d(x[1]) - d(y[1]))[0][0]; };
function pairCardOf(e, pr, name, best) {
  const A = S.C.stems[e.me], B = S.C.stems[e.them], code = S.me?.user?.inviteCode, mine = you();
  const nm = (k) => putName(t(k, { name: '{n}' }), name);
  return { art: e.art, name, label: nm('For {name}'), sendLabel: nm('Send to {name}'), meEl: A.element, themEl: B.element, stamp: STAMP[pr.kind] && t(STAMP[pr.kind]),
    title: e.mutual ? t('We’re {role}', { role: e.role }) : t('You’re my {role}', { role: e.role }), sub: e.mutual ? '' : t('And I’m your {role}', { role: e.backRole }),
    signer: realName(S.me?.user?.nickname) || t('Me'),
    lucky: pr.lucky?.length ? pr.lucky : [A.element, B.element], luckyLabel: t('Our lucky colors'), luckyNames: (pr.lucky?.length ? pr.lucky : [A.element, B.element]).map(luckyName),
    scoreLabel: t('How well we click'), score: (CLICK[pr.kind] || 90) + (A.polarity !== B.polarity ? 1 : 0),
    best: best ? [t('Our best day'), `${fmt(bestDate(best), 'md')} ${WEEK_LONG[new Date(bestDate(best) + 'T12:00:00').getDay()]}`] : null,
    cta: nm('{name}, scan to see our painting'), ctaSub: t('See what we are to each other, and our best days together.'),
    qr: code ? `i/${code}` : mine ? `s/${mine.slug}` : null };
}
// the invitation for our sync day, to that one friend
function sendDay(e, pr, name, best) {
  const d = bestDate(best), c = pairCardOf(e, pr, name, best), nm = (k, x = {}) => putName(t(k, { ...x, name: '{n}' }), name);
  sendDayCard({ art: e.art, label: c.label, lucky: c.lucky, luckyNames: c.luckyNames, title: nm('{name}, shall we meet up?'), dayLabel: t('Our best day'),
    date: fmt(d, 'md'), week: WEEK_LONG[new Date(d + 'T12:00:00').getDay()], why: t('Of the next two weeks, the day that flows best for both of us.'),
    wearLabel: t('Wear our lucky colors'), cta: nm('{name}, scan to see our day'), ctaSub: t('See what we are to each other, and our best days together.'), qr: c.qr },
    { ...pairShare(), kind: 'together', text: nm('{name}, our best day in the next two weeks is {date}. Shall we meet up?', { date: fmt(d, 'full') }) });
}
// sending it to that one friend: the message goes with the image
const sendTo = (e, pr, name, best) => sendPairCard(pairCardOf(e, pr, name, best), { ...pairShare(), text: putName(t('{name}, I made our relationship card. Take a look!', { name: '{n}' }), name) });
// {n} → the friend's name; without one, "your friend" / TA (capitalized where a sentence starts). Latin names get spaces inside Chinese
function putName(x, name) {
  const n = name || (zh ? 'TA' : lang === 'en' ? 'your friend' : t('your friend')), latin = zh && /^[\x20-\x7e]+$/.test(n);
  const out = x.replace(/\{n\}/g, latin ? ` ${n} ` : n);
  return zh ? out.replace(/ +(?=[，。、？！：“”])|^ +| +$/g, '').replace(/([，。、？！：“”]) +/g, '$1') : name ? out : out.replace(/(^|[.?!¿¡] )(\p{Ll})/gu, (m, a, c) => a + c.toUpperCase()).replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}
// the two of you under the painting in the order you stand in it, then what you are to each other, why, and one thing to try
function duoHtml(e, name) {
  const who = (k, label) => { const st = S.C.stems[k]; return `<div style="${elStyle(st.element)}"><span class="label">${esc(label)}</span><b>${t(st.polarity)}${zh ? '' : ' '}${t(st.element)}</b><span class="label">${st.image}</span><small>${st.traits.slice(0, 2).join(zh ? '、' : ', ')}</small></div>`; };
  const both = [who(e.me, t('You')), who(e.them, name)];
  const way = (label, ten, text) => `<div><p class="way"><span>${esc(label)}</span><b>${esc(ten)}</b></p><p>${esc(text)}</p></div>`;
  return `<div class="pairduo">${(e.meLeft ? both : both.reverse()).join('<i>+</i>')}</div>
    <div class="pairways">${e.mutual ? way(t('You two are'), e.role, e.toYou) : way(putName(t('{name} is your', { name: '{n}' }), e.friend), e.role, e.toYou) + way(putName(t('You are {name}’s', { name: '{n}' }), e.friend), e.backRole, e.toThem)}</div>
    <div class="card pairwhy"><p class="label">${t('Where this comes from')}</p><p>${esc(e.why)}</p><p class="label">${t('Try this')}</p><p>${esc(e.tryIt)}</p></div>`;
}

// today's score for each of you: a number out of 100 and the day's word (Steady, Smooth…), only for friends who signed up
// "an excellent day" in English, and a space between a Latin name and the Chinese after it
const dayLine = (name, word) => t('{name} is having a {level} day', { name: zh && /[\w.]$/.test(name) ? `${name} ` : name, level: word }).replace(/ a (?=excellent)/, ' an ');
const scoreChip = (who, x) => `<span class="lv${x.k}"><i class="lvdot"></i>${esc(who)} <b>${x.s ?? ''}</b> ${level(x.k).word}</span>`;
const scoreBox = (who, x) => `<div class="lv${x.k}"><span>${esc(who)}</span><b>${x.s ?? '–'}</b><i>${level(x.k).word}</i></div>`;

export async function pageFriends() {
  const p = you();
  view().innerHTML = `<div class="page split" style="${elStyle(elOf(p))}">
    <div class="cols"><div>
      <div class="phead"><p class="eyebrow">${t('Friends')}</p><h1 class="h1">${t('You and your friends')}</h1>
      <p class="sub">${t('Send a friend your link. Once they add their birthday, you’ll both see the painting you make together, how each other’s day is going, and good days to meet up.')}</p></div>
      <button class="btn block" id="invite">${t('Invite a friend')}</button>
      <p class="hint kin-note" id="inviteGift" hidden></p>
      <div id="kinBox"><button class="btn ghost block kin-add" id="addKin">${t('Add by birthday')}</button>
      <p class="hint kin-note">${t('No invite needed: enter their birthday and see how you two fit.')}</p></div>
      <div id="reach"></div>
    </div>
    <div id="flist">${S.me ? loading(160) : ''}</div></div></div>`;
  $('#invite').addEventListener('click', inviteSheet);
  $('#addKin').addEventListener('click', () => (needAccount(t('Create a free account to save Match Profiles.')) ? null : kinSheet()));
  if (!S.me) { $('#flist').innerHTML = emptyHtml(); return; }
  try {
    const { list: real, opened = [], kin = [], canKin, inviteDays } = await api('GET', 'friends');
    // the free one is used: the way to add more is membership
    if (!canKin && !isMember() && $('#kinBox')) $('#kinBox').innerHTML = upsell(t('Add up to 50 people by birthday'), 'friends');
    if (!plusHidden() && inviteDays && $('#inviteGift')) { $('#inviteGift').hidden = false; $('#inviteGift').textContent = t('When a friend joins and comes back another day, you both get {n} days of membership.', { n: inviteDays }); }
    const list = byToday([...kin, ...real]);
    const ok = list.filter((f) => f.pair);
    if (!$('#flist')) return;
    if (!ok.length && !opened.length) { $('#flist').innerHTML = emptyHtml(); return; }
    const top = reachOne(real, Math.floor(Date.parse(localDay()) / 864e5), known); // in the server's order, so the turns don't depend on today's
    if (top) {
      const e = pairEn(top.pair, p.stem, known(top));
      $('#reach').innerHTML = `<button class="card reach-card" data-f="${list.indexOf(top)}"><img src="${e.art}" alt="" width="76" height="76"><span><small>${t('Reach out today')}</small><b>${dayLine(esc(nameOf(top)), level(top.today.them.k).word.toLowerCase())}</b><em>${!known(top) ? t('Not sure who? Open to see, and give them a name.') : top.today.me.k >= 4 ? t('So are you — do something together.') : t('A good day to ask them for help.')}</em></span><i class="go" aria-hidden="true">›</i></button>`;
    }
    $('#flist').innerHTML = (real.length && !S.me.user.nickname ? `<button class="card fr-me" id="myName"><span><b>${t('Your friends can’t see your name yet')}</b><em>${t('Add it, so they know it’s you.')}</em></span><u>${t('Add my name')}</u></button>` : '') + (ok.length ? `<div class="card"><div class="sec-h"><h2 class="h3">${t(ok.length === 1 ? '{n} friend' : '{n} friends', { n: ok.length })}</h2></div>${ok.map((f) => { const e = pairEn(f.pair, p.stem, known(f)); return `
      <button class="friend" data-f="${list.indexOf(f)}" style="width:100%;border-left:0;border-right:0;border-bottom:0;background:none;text-align:left;cursor:pointer;font:inherit;color:inherit;padding-left:0;padding-right:0${f === ok[0] ? ';border-top:0' : ''}">
        <img src="${e.art}" alt="" width="56" height="56"><div><h3>${esc(nameOf(f))}${!known(f) && f.uid ? `<span class="fr-name" role="button" tabindex="0" data-n="${list.indexOf(f)}">✎ ${t('Name them')}</span>` : `<span class="kin-badge${f.kin ? '' : ' inv'}">${f.kin ? t('By birthday') : t('Joined by invite')}</span>`}</h3><p>${esc(e.title)}</p>
        ${f.today ? `<p class="today2"><em>${t('Today’s score')}</em>${scoreChip(t('Me'), f.today.me)}${scoreChip(nameOf(f), f.today.them)}</p>` : ''}</div>${f.gift ? `<span class="gf-mini" role="button" tabindex="0" data-g="${list.indexOf(f)}" aria-label="${t('Gift guide')}"><img src="art/luck/gift-box.webp" alt="" width="34" height="34">${f.gift.bday && f.gift.bday.in <= SOON ? `<em>${f.gift.bday.in === 0 ? t('Today') : t(f.gift.bday.in === 1 ? '{n} day' : '{n} days', { n: f.gift.bday.in })}</em>` : ''}</span>` : ''}<span class="go">›</span></button>`; }).join('')}</div>` : '') + openedHtml(opened, p, ok.length);
    $$('[data-f]').forEach((b) => b.addEventListener('click', () => friendSheet(list[+b.dataset.f])));
    $$('[data-g]').forEach((b) => { const go = (e) => { e.stopPropagation(); track('us_gift_from', { at: 'list' }); openGift(list[+b.dataset.g]); }; b.addEventListener('click', go); b.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(e); }); });
    $$('[data-n]').forEach((b) => { const go = (e) => { e.stopPropagation(); nameFriend(list[+b.dataset.n]); }; b.addEventListener('click', go); b.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(e); }); });
    $('#myName')?.addEventListener('click', async () => { if (await askName()) pageFriends(); });
    // from the birthday reminder on Today: straight to that friend's guide
    const want = store.get('giftOpen'); if (want) { store.del('giftOpen'); const f = list.find((x) => x.kin === want && x.gift); if (f) openGift(f); }
    $$('[data-o]').forEach((b) => b.addEventListener('click', () => friendSheet({ name: '', pair: opened[+b.dataset.o].pair, opened: true })));
  } catch (e) { $('#flist').innerHTML = failed(e.message); }
}
// friends who opened my link and saw our painting but haven't signed up: only the painting and the day they opened it
function openedHtml(opened, p, after) {
  if (!opened.length) return '';
  return `<div class="card"${after ? ' style="margin-top:12px"' : ''}><div class="sec-h"><h2 class="h3">${t('{n} opened your link', { n: opened.length })}</h2></div>${opened.map((f, i) => { const e = pairEn(f.pair, p.stem, ''); return `
    <button class="friend" data-o="${i}" style="width:100%;border-left:0;border-right:0;border-bottom:0;background:none;text-align:left;cursor:pointer;font:inherit;color:inherit;padding-left:0;padding-right:0${i ? '' : ';border-top:0'}">
      <img src="${e.art}" alt="" width="56" height="56"><div><h3>${t('A friend')}</h3><p>${esc(e.title)}</p><p class="small" style="margin:2px 0 0">${t('Opened your link · {date}', { date: fmt(f.at.slice(0, 10), 'md') })}</p></div><span class="go">›</span></button>`; }).join('')}
    <p class="hint" style="margin:10px 0 0">${t('Once they sign up, you’ll see their day next to yours and your best days to do things together.')}</p></div>`;
}
// no friends yet: show what a pair painting looks like, and what you get
function emptyHtml() {
  const p = you(), pair = Object.values(S.C.pairs)[7];
  return `<div class="card empty"><h2 class="h2">${t('See what you make together')}</h2>
    <div class="sample"><img src="${art(p)}" alt=""><img src="${mid(`art/nature-pairs/${pair.art}`)}" alt=""><img src="${art(S.C.pillars[(p.no + 22) % 60])}" alt=""></div>
    <ul class="perks"><li>${t('The painting the two of you make, and what it says about you')}</li><li>${t("Each friend's day next to yours — who to reach today")}</li><li>${t('The best day in the next two weeks to do something together')}</li></ul>
    <p class="hint">${t('Friends see your sign and your painting — never your birthday.')}</p></div>`;
}
export async function inviteSheet() {
  if (needAccount(t('Create a free account to invite friends — you both see the painting your signs make.'))) return;
  if (!S.me.user.nickname && !(await askName())) return;
  let code;
  try { code = (await api('GET', 'me/invite')).code; } catch (e) { toast(e.message); return; }
  const p = you(), url = shareLink(`i/${code}`, 'invite');
  const text = t("I'm {sign} — {name}. What painting do we make together?", { sign: zh ? p.cn : aSign(p), name: p.name });
  track('us_invite', { sign: p.slug });
  // the link alone, as in luck.js shareGift: one message, and the preview says the rest
  if (canNativeShare() && await nativeShare({ url })) return;
  if (navigator.share) { try { await navigator.share({ url }); return; } catch (x) { if (x.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast(t('Link copied — paste it to a friend')); } catch { prompt(t('Copy this link'), url); }
}

// one name in a small sheet; save() stores it. Resolves true once saved, false when closed
function nameSheet({ title, hint, place, value = '', max, must = true, button, save }) {
  return new Promise((done) => {
    openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${title}</h2><p class="muted" style="margin:0 0 12px">${hint}</p>
      <form id="anForm"><input class="input" name="n" maxlength="${max}" autocomplete="off" placeholder="${place}" value="${esc(value)}"${must ? ' required' : ''}><p class="err"></p><button class="btn block" type="submit" style="margin-top:10px">${button}</button></form>`, '', () => done(false));
    $('#anForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const n = e.target.n.value.trim(); if (must && !n) return;
      try { await save(n); done(true); closeSheet(); }
      catch (x) { e.target.querySelector('.err').textContent = x.message; }
    });
  });
}
// friends see your first name next to the painting: ask before the first invite, and on this page while it's missing
const askName = () => nameSheet({ title: t('What should friends call you?'), hint: t("They'll see it next to the painting you make together."), place: t('Your first name'), max: 12, button: t('Continue'),
  save: async (n) => { await api('PUT', 'me/profile', { nickname: n, bio: S.me.user.bio || '', birth: S.me.user.birth }); S.me.user.nickname = n; } });
// what little I can go on to tell who a friend without a name is
const clue = (f) => { const d = fmt(f.at.slice(0, 10), 'md'), x = /^(.)\*\*$/u.exec(f.name || '')?.[1]; return x ? t('Their account starts with “{x}” · you connected on {date}', { x: esc(x), date: d }) : t('You connected on {date}', { date: d }); };
async function nameFriend(f) {
  const ok = await nameSheet({ title: t('What do you call this friend?'), hint: `${known(f) ? '' : `${clue(f)}<br>`}${t('Only you can see it.')}`, place: t('Their name or a nickname'), value: known(f), max: 20, must: !f.noted, button: t('Save'),
    save: (n) => api('PUT', 'friends/name', { id: f.uid, name: n }) });
  if (ok) { track('us_friend_name'); toast(t('Saved')); pageFriends(); }
}
function friendSheet(f) {
  const p = you(), e = pairEn(f.pair, p.stem, known(f)), name = nameOf(f);
  buzz(5); track('us_friend_open');
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><div class="pairhead"><p class="label">${t('You & {name}', { name: esc(name) })}${f.uid && known(f) ? ` <button class="fr-name" id="fName">✎ ${t('Rename')}</button>` : ''}</p><h2 class="h1">${esc(e.title)}</h2></div>
    ${f.uid && !known(f) ? `<button class="fr-who" id="fName"><span><b>${t('This friend hasn’t added a name')}</b><em>${clue(f)}</em></span><u>✎ ${t('Name them')}</u></button>` : ''}
    <div class="art" style="margin-top:12px"><img src="${e.art}" alt="${esc(e.name)}" width="1200" height="800"></div>
    ${duoHtml(e, name)}
    ${f.opened ? `<div class="card" style="margin-top:12px"><p class="small" style="margin:0">${t('This friend opened your link and saw this painting. Once they sign up, you’ll see their day next to yours and your best days to do things together.')}</p></div>` : ''}
    <div class="card" style="margin-top:12px${f.opened ? ';display:none' : ''}">${f.today ? `<p class="label">${t('Today’s score')}</p><div class="score2">${scoreBox(t('Me'), f.today.me)}${scoreBox(name, f.today.them)}</div>
      <p class="small" style="margin:8px 0 12px">${t('0–100: how smoothly each of your days flows today, read from your own birthday.')}</p>` : ''}
      ${f.pair.best ? `<p class="label">${t('Best day to do something together')}</p><h3 class="h3" style="margin-top:2px">${fmt(bestDate(f.pair.best), 'full')}</h3><p class="small" style="margin:2px 0 0">${t('The day in the next two weeks that is strongest for both of you.')}</p>` : ''}</div>
    <button class="btn block" id="fShare" style="margin-top:12px">${esc(putName(t('Send {name} our card', { name: '{n}' }), name))}</button>
    ${f.pair.best ? `<button class="btn ghost block" id="fBest" style="margin-top:12px">${esc(putName(t('Send {name} our best day', { name: '{n}' }), name))}</button>` : ''}
    ${f.gift ? `<button class="gf-entry" id="fGift"><img src="art/luck/gift-box.webp" alt="" width="64" height="64"><span><em>${t('Gift guide')}</em><b>${esc(putName(t('What to give {name}', { name: '{n}' }), name))}</b><small>${t('What they like, and gifts that suit them')}</small></span><i class="go">›</i></button>` : ''}
    ${f.kin ? `<button class="linkbtn kin-del" id="fDel">${t('Remove this profile')}</button>` : ''}`);
  $('#fName')?.addEventListener('click', () => nameFriend(f));
  $('#fDel')?.addEventListener('click', async () => {
    if (!confirm(t('Remove {name} from your Match Profiles?', { name }))) return;
    try { await api('DELETE', `kin/${f.kin}`); closeSheet(); pageFriends(); } catch (x) { toast(x.message); }
  });
  $('#fGift')?.addEventListener('click', () => giftSheet(f, e, name));
  $('#fBest')?.addEventListener('click', () => sendDay(e, f.pair, name, f.pair.best));
  $('#fShare').addEventListener('click', () => sendTo(e, f.pair, name, f.pair.best));
}

const openGift = (f) => giftSheet(f, pairEn(f.pair, you().stem, known(f)), nameOf(f));
// the birthday reminder (Today, and the members' card on You): whose birthday, how soon, and one gift that suits them
export const bdayWhen = (b) => { const name = esc(b.name); return b.in === 0 ? t('Today is {name}’s birthday', { name }) : b.in === 1 ? t('{name}’s birthday is tomorrow', { name }) : t('{name}’s birthday is in {n} days', { name, n: b.in }); };
export const giftIdea = (el) => t(GIFTS[el].ideas[0]);
// a birthday is brought up three times: within two weeks, again five days before, and on the day. Each time is its own
// piece of news (dismissing or opening one leaves the next); bdayOf names the birthday itself (the profile and the year it falls in)
export const bdayOf = (b) => `${b.kin}|${new Date(Date.now() + b.in * 864e5).getFullYear()}`;
export const bdayKey = (b) => `${bdayOf(b)}|${b.in === 0 ? 'day' : b.in <= 5 ? 'five' : 'early'}`;
// The gift guide: what this friend is like (their sign's nature), gifts that suit them (things of the one or two elements
// that help them most, in three sizes), what to go easy on (the element that weighs on them), a colour to wrap it in, and
// when to give it (your best day together; for a Match Profile, how far off their birthday is). Members only.
const TASTE = { 甲: 'Likes things that last and get better with time. Quality over novelty.', 乙: 'Notices the small, pretty details. Charm matters more than price.',
  丙: 'Loves a gift that is fun to open and to show. Go bright and generous.', 丁: 'Treasures the personal touch: something that shows you listened.',
  戊: 'Prefers the solid and useful: something they will reach for every week.', 己: 'Feels cared for through comfort: food, home, things made by hand.',
  庚: 'Respects what is well made and to the point. No frills.', 辛: 'Has an eye for the refined. Small, polished, beautifully packed.',
  壬: 'Wants room to roam. An experience beats an object.', 癸: 'Moved by the quiet and thoughtful. A handwritten note says as much as the gift.' };
const GIFTS = {
  Wood: { feel: 'Something that grows', brings: 'fresh energy and room to grow', ideas: ['A little plant or fresh flowers', 'A beautiful book or a linen throw', 'A day outdoors: a garden, a hike, a class to learn something new'], easy: 'more plants and books than they have room for' },
  Fire: { feel: 'Something that glows', brings: 'warmth and a spark', ideas: ['A scented candle', 'A warm lamp or a bright scarf', 'A night out: a show, a concert, a dinner to remember'], easy: 'anything loud, flashy or fiery' },
  Earth: { feel: 'Something that comforts', brings: 'calm and a sense of home', ideas: ['Good chocolate or something homemade', 'A handmade mug or bowl', 'A cosy thing for home: a soft blanket, a cooking class'], easy: 'heavy, bulky things and too many sweets' },
  Metal: { feel: 'Something finely made', brings: 'clarity and polish', ideas: ['A fine pen or a keyring', 'A piece of jewellery or a watch strap', 'Something made to last: good headphones, a chef’s knife'], easy: 'cold gadgets and stiff, formal things' },
  Water: { feel: 'Something that flows', brings: 'ease and inspiration', ideas: ['A special tea, coffee or wine', 'A perfume or a bath set', 'A getaway: a weekend by the water, a spa day'], easy: 'drinks and anything dark or moody' },
};
const SIZES = ['A small thing', 'A proper gift', 'Something special'];
function giftSheet(f, e, name) {
  const g = f.gift, B = S.C.stems[e.them], put = (x) => esc(putName(x, name)), month = (m, d) => fmt(`2024-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, 'md');
  track('us_gift_open', { kin: !!f.kin });
  const card = (el) => { const G = GIFTS[el], E = S.C.elements[el], lucky = E.lucky[0];
    return `<article class="gf-card" style="${elStyle(el)}"><header><img src="art/luck/gift-${el.toLowerCase()}.webp" alt="" width="84" height="84"><div><em>${esc(t(el))}</em><h3>${t(G.feel)}</h3><p>${put(t('Brings {name} {what}.', { name: '{n}', what: t(G.brings) }))}</p></div></header>
      <ul>${G.ideas.map((x, i) => `<li><span>${t(SIZES[i])}</span><b>${t(x)}</b></li>`).join('')}</ul>
      <p class="gf-wrap"><i style="background:${lucky[1]}"></i>${t('Wrap it in {color}', { color: `<b>${esc(t(lucky[0]))}</b>` })}</p></article>`; };
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button>
    <div class="gf">
      <header class="gf-hd"><img src="art/luck/gift-box.webp" alt="" width="120" height="120"><div><p class="eyebrow">${t('Gift guide')}</p><h2 class="h1">${put(t('What to give {name}', { name: '{n}' }))}</h2></div></header>
      <section class="gf-like" style="${elStyle(B.element)}"><p class="label">${put(t('What {name} is like', { name: '{n}' }))}</p><h3><i></i>${esc(B.image)}<small>${t(B.polarity)}${zh ? '' : ' '}${t(B.element)}</small></h3><div class="chips">${B.traits.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</div><p>${t(TASTE[B.cn])}</p></section>
      <p class="label gf-l">${t('Gifts that suit them')}</p>
      ${g.want.map(card).join('')}
      ${g.skip ? `<p class="gf-easy" style="${elStyle(g.skip)}"><b>${t('Go easy on')}</b>${zh ? '' : ' '}${t(GIFTS[g.skip].easy)}${zh ? '。' : '.'}</p>` : ''}
      <section class="gf-when"><p class="label">${t('When to give it')}</p>
          ${g.bday ? `<div class="gf-day"><b>${g.bday.in === 0 ? t('Today') : g.bday.in}</b><span>${g.bday.in === 0 ? put(t('It is {name}’s birthday', { name: '{n}' })) : t(g.bday.in === 1 ? 'day to their birthday · {date}' : 'days to their birthday · {date}', { date: month(g.bday.m, g.bday.d) })}</span></div>` : ''}
          ${f.pair.best ? `<div class="gf-day soft"><b>${fmt(bestDate(f.pair.best), 'md')}</b><span>${t('Your best day together in the next two weeks: a good day to hand it over')}</span></div>` : ''}</section>
      <p class="hint" style="text-align:center">${put(t('Read from {name}’s birthday. A guide, not a rule: you know them best.', { name: '{n}' }))}</p>
      <button class="btn ghost block" id="gfBack">${put(t('Back to you and {name}', { name: '{n}' }))}</button>
    </div>`, 'gfs');
  $('#gfBack').addEventListener('click', () => friendSheet(f));
}

// Match Profiles: add anyone by name and birthday (one for free, up to 50 for members). It stays in your account; they get no message
function kinSheet(name = '', date = '') {
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">✦ ${t('Match Profiles')}</p><h2 class="h1">${t('Who do you want to check?')}</h2>
    <p class="muted" style="margin:0 0 12px">${t('Just their birthday. They won’t be told, and only you can see it.')}</p>
    <form id="kinForm"><input class="input" name="n" maxlength="20" placeholder="${t('Their name or a nickname')}" value="${esc(name)}" required>
      <div style="margin-top:10px">${dateField('kinDate', date)}</div><p class="err"></p>
      <button class="btn block" type="submit" style="margin-top:10px">${t('See how we fit')}</button></form>`);
  if (!date) $('#kinDate').textContent = t('Select their birthday');
  // the birthday wheel is its own sheet: come back here with what was typed
  $('#kinDate').addEventListener('click', async () => {
    const n = $('#kinForm').n.value, v = await pickDate(date || null, { title: t('Their birthday') });
    kinSheet(n, v || date);
  });
  $('#kinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = e.target.querySelector('.err'), date = $('#kinDate').dataset.v;
    if (!date) { err.textContent = t('Pick their birthday'); return; }
    try { const f = await api('POST', 'kin', { name: e.target.n.value.trim(), date }); track('us_kin_add'); closeSheet(); await pageFriends(); friendSheet(f); }
    catch (x) { err.textContent = x.message; }
  });
}
// ---------- a pair painting: #/pair/CODE (after opening an invite) ----------
export function pagePair(code, reveal) {
  const pv = store.get('pairPreview');
  if (!pv || pv.code !== code) { location.hash = S.me ? '#/friends' : '#/'; return; }
  const r = store.get('reveal');
  if (!S.me && !S.guest && !r) { location.hash = `#/i/${encodeURIComponent(code)}`; return; } // no birthday yet: start from the invite
  const mineGz = you()?.cn || r?.gz, mine = mineGz ? byGz(mineGz) : null, them = pv.them ? byGz(pv.them) : null;
  const real = realName(pv.who), e = pairEn(pv.pair, mine?.stem, real), name = nameOf({ name: pv.who }), who = esc(name);
  const young = !S.me && r && ageOf(r.birth.date) < 13;
  view().innerHTML = `<div class="page wide pair${reveal ? ' reveal merge' : ''}">
    <div class="pairhead"><p class="label">${t('You & {name}', { name: who })}</p><h1 class="display">${esc(e.title)}</h1></div>
    <div class="left"><div class="mergebox">${mine && them ? (e.meLeft ? [mine, them] : [them, mine]).map((x, i) => `<img class="m${i + 1}" src="${art(x)}" alt="">`).join('') : ''}<div class="art"><img src="${e.art}" alt="${esc(e.name)}" width="1200" height="800"></div></div></div>
    <div class="right after">${duoHtml(e, name)}
      ${pv.best ? `<div class="card" style="margin-top:14px"><p class="label">${t('Best day to do something together')}</p><h3 class="h3" style="margin-top:4px">${fmt(bestDate(pv.best), 'full')}</h3></div>` : ''}
      <div class="btns">${S.me ? `<a class="btn block" href="#/friends">${t('See all my friends')}</a>` : young ? `<p class="hint">${t('Flow Day accounts are for ages 13 and up.')}</p>`
        : `<a class="btn block" href="#/today">${t('See my day today')}</a><button class="btn ghost block" id="pairSignup">${t('Save this painting — free account')}</button>`}
        <button class="btn ghost block" id="pairShare">${esc(putName(t('Send {name} our card', { name: '{n}' }), name))}</button></div></div></div>`;
  $('#pairSignup')?.addEventListener('click', () => needAccount(t('Save your sign and your painting with {name} — and see their day next to yours.', { name: real || t('your friend') }), 'friends'));
  $('#pairShare').addEventListener('click', () => sendTo(e, pv.pair, name, pv.best));
  if (reveal) setTimeout(() => buzz(16), 1200);
}
