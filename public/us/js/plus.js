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
import { $, $$, esc, S, api, toast, openSheet, closeSheet, track, fmt, loading, t, zh, IN_APP, IN_APP_NAME } from './core.js';
import { needAccount, takeDraft } from './onboard.js';
import { feedbackSheet } from './settings.js';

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
  const a = m.access || {}, g = m.pay?.gumroad, ali = m.pay?.alipay;
  const status = (a.memberUntil
    ? `<h2 class="h3">${t("You're a member until {date}", { date: day(a.memberUntil) })}</h2><p class="small" style="margin:6px 0 0;color:var(--ink-2)">${t('Thank you for supporting Flow Day.')}</p>`
    : `<h2 class="h3">${t('What members get')}</h2>`) + perks(!!a.memberUntil);
  const planCard = (k) => {
    const rows = options(k, ali, g).map(o => `<span class="price-row"><span>${o.label}</span><b>${o.price}</b><small>${o.note}</small></span>`).join('');
    return `<button class="card plan" data-plan="${k}"><span class="pl-k">${k === 'yearly' ? t('Yearly') : t('Monthly')} ›</span>${rows}</button>`;
  };
  const plans = ali || g ? planCard('yearly') + planCard('monthly') : '';
  const paid = (m.orders || []).filter((o) => o.status === 'paid' || o.status === 'refunded' || o.status === 'test');
  view().innerHTML = `<div class="page plus">
    <div class="phead"><p class="eyebrow">${t('Membership')}</p><h1 class="h1">Flow Day Plus</h1></div>
    <div class="sec"><div class="card">${status}</div></div>
    ${plans ? `<div class="sec"><div class="sec-h"><h2 class="h3">${a.memberUntil ? t('Add more time') : t('Become a member')}</h2></div>${!S.me ? `<p class="hint">${t('Sign in to become a member.')}</p>` : ''}<div class="plans">${plans}</div>
      ${g ? currencyHelp() : ''}
      ${g ? `<p class="hint">${t('Card and PayPal payments are handled by Gumroad. To stop renewing, use “Manage membership” in your Gumroad receipt email.')}</p>` : ''}</div>`
      : `<div class="sec"><p class="hint">${t('Payments are not open yet.')}</p></div>`}
    ${paid.length ? `<div class="sec"><div class="sec-h"><h2 class="h3">${t('Payments')}</h2></div><div class="card linklist">${paid.map((o) => `<div class="setrow"><span>${day(o.paidAt || o.createdAt)} · ${o.provider === 'gumroad' ? 'Gumroad' : t('Alipay')}</span><small>${money(o.amountCents, o.currency)} · ${o.product === 'name' ? t('Chinese name') : o.days >= 365 ? t('1 year') : t('{n} days', { n: o.days })}${o.status === 'refunded' ? ' · ' + t('Refunded') : o.status === 'test' ? ' · ' + t('Test purchase') : ''}</small></div>`).join('')}</div></div>` : ''}
    ${S.me ? `<div class="sec"><p class="hint">${t('Questions about a payment? {link}', { link: `<button class="linkbtn" id="plusFeedback">${t('Send us feedback')}</button>` })}</p></div>` : ''}
  </div>`;
  $('#plusFeedback')?.addEventListener('click', feedbackSheet);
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

// what membership includes: the Chinese name (English and Spanish only) and extra questions for the Oracle now, more soon;
// everything else stays free in the beta
function perks(member) {
  const soon = [t('Deeper readings with friends'), t('A painting for your solar term')];
  return `<ul class="plus-perks">${!zh ? `<li><a href="#/name"><b>${t('Your Chinese name')}</b><span>${member ? t('Included · see yours') : t('Made for your birth chart, with your own seal')} ›</span></a></li>` : ''}
    <li><a href="#/oracle"><b>${t('Extra questions for the Oracle')}</b><span>${t("Up to three different matters a day, each with its own lot and the lot master's reading")} ›</span></a></li>
    ${soon.map((x) => `<li class="soon"><b>${x}</b><span>${t('Coming soon')}</span></li>`).join('')}</ul>
    <p class="small" style="margin:10px 0 0">${t('Everything else in Flow Day stays free during the beta.')}</p>`;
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
