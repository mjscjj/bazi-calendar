import { membershipCard, bindCard, hasStore } from './storekit.js';
import { iosApp } from './core.js';
// Flow Day Plus: #/plus. During the beta every feature is open to everyone (the server's MEMBER_FOR_ALL), so membership is
// a way to support Flow Day; the member time is real (users.member_until) and shown here. Two ways to pay, whichever this copy
// of the site has (/api/membership → pay). The page offers two plans, yearly and monthly; picking one asks how to pay when
// there are two ways, and goes straight on when there is one:
//   Gumroad: card or PayPal in US dollars, renews until cancelled from the Gumroad receipt. Opens Gumroad's checkout in a new
//            tab; Gumroad tells our server (Ping), and this page polls the order until it's paid. Gumroad shows prices in
//            the buyer's local currency (yen from Japan, say) and charges in dollars, so the choice says so.
//   Alipay (the Singapore copy): yuan, 30 or 365 days at a time, no renewal. A QR code on a computer; on a phone, a button
//            into the Alipay app; inside WeChat and other app browsers, a hint to open the page in a real browser first.
// New paid features (your Chinese name first) ignore the beta's everyone-is-a-member: they need real paid membership or a
// one-time purchase. buyOnce() runs the same checkout for a one-time purchase (see name.js).
import { $, $$, esc, S, api, toast, openSheet, openHelp, closeSheet, track, fmt, loading, t, zh, IN_APP, IN_APP_NAME, you, elOf, elStyle, art } from './core.js';
import { needAccount, takeDraft } from './onboard.js';
import { feedbackSheet } from './settings.js';
import { petSrc, petName, openPet } from './pet.js';

const view = () => $('#view');
const money = (cents, cur) => (cur === 'USD' ? 'US$' : '¥') + (cents / 100).toFixed(2).replace(/\.00$/, '');
const day = (iso) => fmt(String(iso).slice(0, 10), 'long');
const PHONE = matchMedia('(pointer: coarse)').matches;

export async function pagePlus() {
  let m = { pay: S.guestPay };
  if (S.me) {
    view().innerHTML = `<div class="page"><div class="phead"><p class="eyebrow">${t('Membership')}</p><h1 class="h1">Flow Day Plus</h1></div>${loading(260)}</div>`;
    const skeleton = view().querySelector('.skeleton');
    try { m = await api('GET', 'membership'); } catch (x) {
      if (skeleton.isConnected) skeleton.outerHTML = `<p class="muted">${esc(x.message)}</p>`;
      return;
    }
    if (!skeleton.isConnected) return;
  }
  if (iosApp()) m.pay = null;
  const a = m.access || {}, g = m.pay?.gumroad, ali = m.pay?.alipay;
  const member = Date.parse(a.memberUntil) > Date.now(), mine = m.mine, p = you();
  // what a month costs on the yearly plan, in the currency this reader will most likely pay in
  const cny = zh && ali, perMonth = cny ? money(Math.round(ali.yearly.cents / 12), 'CNY') : g ? money(Math.round(g.yearly / 12), 'USD') : null;
  const teasers = mine ? [[t('Lucky element'), elName(mine.luck)], [t('Lucky direction'), dirName(mine.luck)], [t('Lucky numbers'), luckyNums(mine.luck)]] : [];
  const hero = `<div class="card nat-hero sig-look">
    <div class="nat-portrait${member ? ' on' : ''}">${p ? `<img src="${art(p)}" alt="">` : ''}<span class="nat-star" aria-hidden="true">✦</span></div>
    <p class="nat-brand"><span aria-hidden="true">✦</span> ${BRAND()}</p>
    <h2 class="nat-h">${member ? t("You're a {brand} member", { brand: BRAND() }) : t('Made from your birthday. Waiting for you to open it.')}</h2>
    <p class="nat-sub">${member ? t('Yours until {date}. Everything below is open to you.', { date: day(a.memberUntil) }) : p ? t('Your music, your map, your readings: already made for {name}.', { name: esc(p.name) }) : t('Your music, your map, your readings: shaped by the day you were born.')}</p>
    ${teasers.length ? `<div class="nat-chips">${teasers.map(([k, v], i) => (i === 2 ? `<button type="button" id="natNums" aria-haspopup="dialog"><small>${k}<i class="nat-q" aria-hidden="true">?</i></small><b>${v}</b></button>` : `<span><small>${k}</small><b>${v}</b></span>`)).join('')}</div>` : ''}
    ${!member && (ali || g) ? `<a class="btn block nat-cta" href="#plusPlans">${t('Unlock {brand}', { brand: BRAND() })}</a>${perMonth ? `<p class="nat-price">${t('From {p} a month, paid yearly · cancel any time', { p: perMonth })}</p>` : ''}` : ''}
  </div>`;
  const planCard = (k) => {
    const rows = options(k, ali, g).map(o => `<span class="price-row"><span>${o.label}</span><b>${o.price}</b><small>${o.note}</small></span>`).join('');
    const save = k === 'yearly' && (g ? Math.round((1 - g.yearly / (g.monthly * 12)) * 100) : ali ? Math.round((1 - ali.yearly.cents / (ali.monthly.cents * 12)) * 100) : 0);
    return `<button class="card plan${k === 'yearly' ? ' best' : ''}" data-plan="${k}">${k === 'yearly' ? `<span class="pl-ribbon">${t('Most loved')}</span>` : ''}<span class="pl-k">${k === 'yearly' ? t('Yearly') : t('Monthly')}${save > 0 ? ` <em class="pl-save">${t('Save {n}%', { n: save })}</em>` : ''}</span>${k === 'yearly' && perMonth ? `<span class="pl-per">${t('About {p} a month', { p: perMonth })}</span>` : ''}${rows}</button>`;
  };
  const plans = ali || g ? planCard('yearly') + planCard('monthly') : '';
  const paid = (m.orders || []).filter((o) => o.status === 'paid' || o.status === 'refunded' || o.status === 'test');
  view().innerHTML = `<div class="page plus" style="${p ? elStyle(elOf(p)) : ''}">
    <div class="sec">${hero}</div>
    ${iosApp() || m.apple?.active ? membershipCard(m) : ''}
    <div class="sec"><div class="sec-h"><h2 class="h3">${member ? t('Open to you') : t('What {brand} opens', { brand: BRAND() })}</h2></div>${showcase(member, mine)}</div>
    ${plans ? `<div class="sec" id="plusPlans"><div class="sec-h"><h2 class="h3">${member ? t('Add more time') : t('Choose your plan')}</h2></div>${!S.me ? `<p class="hint">${t('Sign in to become a member.')}</p>` : ''}<div class="plans">${plans}</div>
      <ul class="nat-trust"><li>${t('Cancel any time')}</li><li>${t('Secure checkout')}</li><li>${t('Readings you get stay yours')}</li></ul>
      ${g ? currencyHelp() : ''}
      ${g ? `<p class="hint">${t('Card and PayPal payments are handled by Gumroad. To stop renewing, use “Manage membership” in your Gumroad receipt email.')}</p>` : ''}</div>`
      : iosApp() || m.apple?.active ? '' : `<div class="sec"><p class="hint">${t('Payments are not open yet.')}</p></div>`}
    <div class="sec"><details class="pcmp-wrap"><summary>${t('Compare Free and {brand}', { brand: BRAND() })}</summary>${compare(member)}</details></div>
    ${onceSec(member, g, ali)}
    ${paid.length ? `<div class="sec"><div class="sec-h"><h2 class="h3">${t('Payments')}</h2></div><div class="card linklist">${paid.map((o) => `<div class="setrow"><span>${day(o.paidAt || o.createdAt)} · ${o.provider === 'gumroad' ? 'Gumroad' : t('Alipay')}</span><small>${money(o.amountCents, o.currency)} · ${o.product === 'name' ? t('Chinese name') : o.days >= 365 ? t('1 year') : t('{n} days', { n: o.days })}${o.status === 'refunded' ? ' · ' + t('Refunded') : o.status === 'test' ? ' · ' + t('Test purchase') : ''}</small></div>`).join('')}</div></div>` : ''}
    ${S.me ? `<div class="sec"><p class="hint">${t('Questions about a payment? {link}', { link: `<button class="linkbtn" id="plusFeedback">${t('Send us feedback')}</button>` })}</p></div>` : ''}
  </div>`;
  bindCard(pagePlus);
  $('.nat-cta')?.addEventListener('click', (e) => { e.preventDefault(); $('#plusPlans')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); track('us_plus_cta'); });
  $('#plusFeedback')?.addEventListener('click', feedbackSheet);
  $('#natNums')?.addEventListener('click', () => numsHelp(mine.luck));
  $('.nat-card.nat-pet')?.addEventListener('click', () => { track('us_pet_open', { from: 'plus' }); openPet(); });
  // Mark the previous choice, but leave checkout to a fresh tap after sign-in.
  const selected = takeDraft('plus')?.plan;
  view().querySelectorAll('[data-plan]').forEach(b => {
    if (selected !== b.dataset.plan) return;
    b.setAttribute('aria-current', 'true');
    b.focus({ preventScroll: true });
    b.scrollIntoView({ block: 'nearest' });
  });
  view().querySelectorAll('[data-plan]').forEach((b) => b.addEventListener('click', (event) => {
    if (needAccount(t('Sign in to become a member.'), 'plus', { plan: b.dataset.plan })) return;
    view().querySelector('[data-plan][aria-current]')?.removeAttribute('aria-current');
    guardSecondTap(event);
    choose(b.dataset.plan, ali, g);
  }));
}

// The membership's name, and the names of what it opens. One place, so the page, the badge and the table agree.
export const BRAND = () => hasStore() ? 'Flow Day Plus' : t('Flow Day Signature');
const ELS = () => [t('Wood'), t('Fire'), t('Earth'), t('Metal'), t('Water')];
export const elName = (i) => ELS()[i] ?? '';
// a lucky direction from the first favorable element (wood east, fire south, metal west, water north, earth the two corners)
const DIRS = () => [t('East'), t('South'), t('Northeast & Southwest'), t('West'), t('North')];
const dirName = (i) => DIRS()[i] ?? '';
// your lucky numbers: the old River Chart pairs for your lucky element (wood 3·8, fire 2·7, earth 5·0, metal 4·9, water 1·6).
// They stay the same every day, unlike the day's lucky colors on Today
const NUMS = ['3 · 8', '2 · 7', '5 · 10', '4 · 9', '1 · 6'];
const luckyNums = (i) => NUMS[i] ?? '';
// where the numbers come from, with all five pairs and yours marked (River Chart order: water, fire, wood, metal, earth)
function numsHelp(i) {
  openHelp(t('Your lucky numbers'), `<p>${t('They come from the River Chart (Hetu), one of the oldest diagrams in Chinese thought. It gives the numbers 1 to 10 to the five elements: the first number is where an element begins, the second, five later, is where it grows full.')}</p>
    <p>${t('Yours follow your lucky element, {el}, so they stay the same every day.', { el: elName(i) })}</p>
    <ul class="nat-nums">${[4, 1, 0, 3, 2].map((k) => `<li${k === i ? ' class="on"' : ''}><span>${elName(k)}</span><b>${NUMS[k]}</b></li>`).join('')}</ul>`);
  track('us_plus_nums');
}
const CHECK = '<i class="pc-yes" aria-label="✓">✓</i>';
const LOCK = '<svg class="pc-no" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
// what membership opens, each with the member card's own picture and, where we know it, a line that's already about you.
// Guests see the member card's two marks: a lock where nothing is free, "Trial" where part of it is free to try
function showcase(member, mine) {
  const pic = (k) => `<img class="si-pic" src="art/luck/${k}.webp" alt="" width="46" height="46">`, pet = S.me?.pet;
  const cards = [
    ...(pet ? [['pet', `<img class="si-pic" src="${petSrc(pet)}" alt="" width="46" height="46">`, t('Companion Pet'), t('Picked from your birthday. Choose from three, and dress it up.'), t('With you now: {name}', { name: esc(petName(pet)) }), '', 1]] : []),
    ['song', pic('sig-music'), t('Soul Music'), t('Music written from your birthday, new every month.'), mine ? t('Tuned to your lucky {el}', { el: elName(mine.luck) }) : '', '#/music', 0],
    ['map', pic('sig-map'), t('Lucky Cities'), t('Where to travel and when, starting from your city.'), mine ? t('Your direction: {dir}', { dir: dirName(mine.luck) }) : '', '#/map', 0],
    ['read', pic('oracle-tube'), t('Soul Guide'), t('Bring three matters a day. Each one gets a deep look, just for you.'), t('3 readings a day'), '#/oracle', 1],
    ['match', pic('sig-match'), t('Match Profiles'), t('Add anyone by their birthday and see how you fit. No invite needed.'), '', '#/friends', 1],
    ['home', pic('sig-home'), t('Home Harmony'), t('A few changes to your layout, and life runs smoother. Your floor plan scored, with what to move.'), '', '#/house', 1],
    ['career', pic('sig-career'), t('Career Compass'), t('The fields that suit you, how you like to work, and your best year to change jobs.'), '', '#/career', 0],
    ...(zh ? [] : [['name', pic('sig-name'), t('Your Chinese Name'), t('A real name made from your birthday, brushed and sealed, with a matching avatar.'), '', '#/name', 0]]),
  ];
  const tag = (trial) => (member ? `<span class="nat-tag on">✦ ${t('Unlocked')}</span>` : trial ? `<span class="nat-tag try">${t('Trial')}</span>` : `<span class="nat-tag lock">${LOCK}</span>`);
  return `<div class="nat-grid">${cards.map(([k, vis, name, line, mineLine, href, trial]) => `<${href ? `a href="${href}"` : 'div'} class="card nat-card nat-${k}">
    <span class="si-c nat-ic si-${k}">${vis}</span>${tag(trial)}
    <b>${name}</b><small>${line}</small>${mineLine ? `<em>${mineLine}</em>` : ''}</${href ? 'a' : 'div'}>`).join('')}</div>`;
}
// Free and the membership side by side, for the careful reader (folded away under the cards)
function compare(member) {
  const rows = [
    ...(S.me?.pet ? [[t('Companion Pet'), t('One, named by you'), t('Three to choose, with outfits')]] : []),
    [t('Soul Guide'), t('1 matter a day'), t('3 a day, each read for you')],
    [t('Match Profiles'), t('Invite them first'), t('Add anyone by birthday')],
    [t('Lucky Cities'), t('Your direction'), t('Places to go and the best days')],
    [t('Soul Music'), t('The recipe only'), t('A new song every month')],
    ...(zh ? [] : [[t('Your Chinese Name'), t('Surname only'), t('Included, with avatar and wallpaper')]]),
    [t('Home Harmony'), '—', t('Your floor plan scored, with what to move')],
    [t('Career Compass'), t('Your talent type'), t('Fields, work style and your best year to move')],
    [t('Everything else'), CHECK, CHECK],
  ];
  const cell = (v) => (v === LOCK || v === CHECK ? v : `<span>${v}</span>`);
  return `<div class="card pcmp${member ? ' on' : ''}" role="table">
    <div class="pc-head" role="row"><span role="columnheader"></span><span role="columnheader">${t('Free')}</span><span role="columnheader" class="pc-plus">${BRAND()}</span></div>
    ${rows.map(([name, free, plus]) => `<div class="pc-row" role="row"><div class="pc-what" role="rowheader"><b>${name}</b></div><span class="pc-free" role="cell">${cell(free)}</span><span class="pc-mine" role="cell">${cell(plus)}</span></div>`).join('')}
  </div>`;
}
// one-time buys for people who'd rather not subscribe; members already have both
function onceSec(member, g, ali) {
  if (member || !(g || ali)) return '';
  // Home Harmony is part of membership only, not sold on its own
  const items = zh ? [] : [[t('Your Chinese Name'), 'US$9.99', '#/name', '']];
  if (!items.length) return '';
  return `<div class="sec"><div class="sec-h"><h2 class="h3">${t('Rather buy just one?')}</h2></div><div class="card linklist">
    ${items.map(([name, price, href, note]) => `<${href ? `a href="${href}"` : 'div'} class="setrow"><span>${name}</span><small>${note ? `${note} · ` : ''}${price}${href ? ' ›' : ''}</small></${href ? 'a' : 'div'}>`).join('')}</div>
    <p class="hint">${items.length > 1 ? t('Bought once, yours to keep. Members get both included.') : t('Bought once, yours to keep. Members get it included.')}</p></div>`;
}

function options(k, ali, g) {
  const alipay = ali && { key: 'alipay', label: t('Alipay'), price: money(ali[k].cents, 'CNY'), note: t('{n} days, one payment, no renewal', { n: ali[k].days }) };
  const card = g && { key: 'gumroad', label: t('Card or PayPal'), price: money(g[k], 'USD'), note: k === 'yearly' ? t('Renews yearly; cancel any time') : t('Renews monthly; cancel any time') };
  return (zh ? [alipay, card] : [card, alipay]).filter(Boolean);
}

// Inside the channel picker use a disclosure so reading the note keeps the selection.
const currencyHelp = () => `<details class="currency-help"><summary class="help-link">${t('Why a different currency?')}</summary><p class="small">${t('Gumroad may show local currency. For example, ¥ can mean Japanese yen (JPY). Check the currency and total at checkout, or switch to USD.')}</p></details>`;

// A second tap in the same spot can land on the new backdrop, or even a payment button.
function guardSecondTap(first) {
  if (!first.detail) return; // keyboard
  const sheet = $('#sheet');
  const guard = e => {
    if (e.detail && Math.hypot(e.clientX - first.clientX, e.clientY - first.clientY) < 16) {
      e.preventDefault(); e.stopPropagation();
    }
  };
  // An intervening click (for example Close) ends this gesture, even within 350 ms.
  sheet.addEventListener('click', guard, { capture: true, once: true });
  setTimeout(() => sheet.removeEventListener('click', guard, true), 350);
}

function choose(plan, ali, g) {
  const ways = options(plan, ali, g);
  if (ways.length === 1) return pay(plan, ways[0]);
  const rows = ways.map(o => `<button class="card plan" data-way="${o.key}"><span class="pl-k">${o.label}</span><span class="pl-p"><b>${o.price}</b></span><small>${o.note}</small></button>`);
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><p class="eyebrow">${plan === 'yearly' ? t('Yearly') : t('Monthly')}</p><h2 class="h1">${t('How would you like to pay?')}</h2>
    <div class="plus"><div class="plans" style="margin-top:12px">${rows.join('')}</div>${currencyHelp()}</div>`);
  ways.forEach(o => $(`#sheet [data-way="${o.key}"]`).onclick = (e) => { guardSecondTap(e); pay(plan, o); });
}

// waiting for an order to be paid: poll while the page is visible, and right away when coming back to it
let timer = null, current = null; // current = { no, kind, onPaid, checking }
function stopWatch() { clearInterval(timer); timer = null; current = null; document.removeEventListener('visibilitychange', onVisible); }
function onVisible() { if (document.visibilityState === 'visible' && current) check(false); }
function watch(no, kind = 'member', onPaid = null) {
  stopWatch(); current = { no, kind, onPaid, checking: false };
  timer = setInterval(() => { if (document.visibilityState === 'visible') check(false); }, 3000);
  document.addEventListener('visibilitychange', onVisible);
}
async function check(manual) {
  if (!current) return;
  const attempt = current, { no } = attempt;
  if (attempt.checking) { if (manual) toast(t("We haven't received the payment yet. If you just paid, give it a few seconds.")); return; }
  attempt.checking = true;
  try {
    const d = await api('GET', `pay/orders/${no}${manual ? '?force=1' : ''}`);
    if (current !== attempt) return;
    if (d.order.status === 'paid' || d.order.status === 'test') { // test: the seller's own test purchase on Gumroad
      stopWatch(); track('us_pay_success', { provider: d.order.provider, days: d.order.days, product: attempt.kind });
      if (attempt.kind !== 'member') { closeSheet(); attempt.onPaid?.(); return; }
      if (S.me && d.access) S.me.access = d.access; // Settings shows the new member date without a reload
      openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('Thank you!')}</h2>
        <p class="muted">${d.access?.memberUntil ? t("You're a member until {date}", { date: day(d.access.memberUntil) }) : ''}</p>
        <button class="btn block" style="margin-top:14px" id="plusDone">${t('Done')}</button>`);
      $('#plusDone').addEventListener('click', closeSheet);
      if (location.hash.startsWith('#/plus')) pagePlus();
    } else if (d.order.status === 'closed') {
      stopWatch();
      openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('This payment timed out')}</h2><p class="muted">${t('Nothing was charged. You can start again.')}</p>`);
    } else if (manual) toast(t("We haven't received the payment yet. If you just paid, give it a few seconds."));
  } catch (x) { if (manual && current === attempt) toast(x.message); } finally { attempt.checking = false; }
}
const waitingSheet = (title, body) => {
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${title}</h2>${body}
    <button class="btn ghost block" style="margin-top:12px" id="plusCheck">${t("I've paid")}</button>`, '', stopWatch);
  $('#plusCheck').addEventListener('click', () => check(true));
};

// Each request owns its loading panel. Closing it or replacing it cancels any UI effects,
// even when the server returns the same pending Alipay order on a retry.
// a one-time purchase (kind 'name'): way = { key: 'gumroad' | 'alipay', label, price, note }; onPaid runs once it's paid
export const buyOnce = (kind, way, onPaid) => pay(null, way, kind, onPaid);
async function pay(plan, way, kind = 'member', onPaid = null) {
  if (iosApp()) return toast(t('Payments are not open yet.'));
  if ($('#sheet .preparing')) return;
  const card = way.key === 'gumroad', once = kind !== 'member';
  if (!card && IN_APP) { toast(t("Alipay can't open inside {app}. Open this page in your phone's browser first.", { app: IN_APP_NAME || t('this app') })); return; }
  track('us_pay_start', { provider: way.key, plan, product: kind });
  let w = card && !PHONE ? window.open('', '_blank') : null;
  const summary = `<p class="plus-amt">${way.price}</p><p class="muted">${way.label} · ${way.note}</p>`;
  const panel = openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h2" role="status">${t('Preparing checkout…')}</h2>${summary}`, 'preparing', () => w?.close());
  let d;
  try {
    d = once ? (card ? await api('POST', 'pay/gumroad', { product: kind }) : await api('POST', 'pay/orders', { product: kind }))
      : card ? await api('POST', 'pay/gumroad', { plan }) : await api('POST', 'pay/orders', { product: 'member', plan });
  } catch (x) {
    if (panel.isConnected) { closeSheet(); toast(x.message); }
    return;
  }
  if (!panel.isConnected) return;
  const o = d.order;
  if (!o || !(card ? d.url : o.qr)) { closeSheet(); toast(t('Payments are not open yet.')); return; }
  watch(o.outTradeNo, kind, onPaid);
  if (card) {
    const tab = w; w = null; // keep the checkout tab when swapping panels
    waitingSheet(t('Finish paying on Gumroad'), `${summary}<p class="muted">${once ? t('Your names unlock here as soon as Gumroad confirms the payment.') : t('Your membership starts here as soon as Gumroad confirms the payment.')}</p>
      <a class="btn block" href="${esc(d.url)}" target="_blank" rel="noopener" style="margin-top:14px">${t('Open Gumroad checkout')}</a>`);
    if (tab && !tab.closed) tab.location.href = d.url;
    else if (!PHONE && !tab) location.href = d.url;
    return;
  }
  const scheme = 'alipays://platformapi/startapp?saId=10000007&qrcode=' + encodeURIComponent(o.qr);
  waitingSheet(t('Pay with Alipay'), `<p class="plus-amt">${money(o.amountCents, 'CNY')}</p><p class="muted" style="text-align:center">${once ? t('Your Chinese name · one payment') : o.days >= 365 ? t('1 year of membership · no renewal') : t('{n} days of membership · no renewal', { n: o.days })}</p>`
    + (PHONE
      ? `<a class="btn block" href="${esc(scheme)}" style="margin-top:14px">${t('Open Alipay to pay')}</a><p class="hint" style="text-align:center">${t('Not opening? {link}', { link: `<a href="${esc(o.qr)}">${t('Try this link')}</a>` })}</p>`
      : `<div class="plus-qr" aria-label="${t('Alipay QR code')}">${o.qrSvg}</div><p class="hint" style="text-align:center">${t('Scan with Alipay on your phone. The code works for 10 minutes.')}</p>`));
}
