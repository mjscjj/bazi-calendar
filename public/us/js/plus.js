// Flow Day Plus: #/plus. During the beta every feature is open to everyone (the server's MEMBER_FOR_ALL), so membership is
// a way to support Flow Day; the member time is real (users.member_until) and shown here. Two ways to pay, whichever this copy
// of the site has (/api/membership → pay). The page offers two plans, yearly and monthly; picking one asks how to pay when
// there are two ways, and goes straight on when there is one:
//   Gumroad: card or PayPal in US dollars, renews until cancelled from the Gumroad receipt. Opens Gumroad's checkout in a new
//            tab; Gumroad tells our server (Ping), and this page polls the order until it's paid. Gumroad shows prices in
//            the buyer's local currency (yen from Japan, say) and charges in dollars, so the choice says so.
//   Alipay (the Singapore copy): yuan, 30 or 365 days at a time, no renewal. A QR code on a computer; on a phone, a button
//            into the Alipay app; inside WeChat and other app browsers, a hint to open the page in a real browser first.
import { $, $$, esc, S, api, toast, openSheet, closeSheet, track, fmt, loading, t, zh, IN_APP, IN_APP_NAME } from './core.js';
import { needAccount } from './onboard.js';

const view = () => $('#view');
const money = (cents, cur) => (cur === 'USD' ? '$' : '¥') + (cents / 100).toFixed(2).replace(/\.00$/, '');
const day = (iso) => fmt(String(iso).slice(0, 10), 'long');
const PHONE = matchMedia('(pointer: coarse)').matches;

export async function pagePlus() {
  if (!S.me) { view().innerHTML = '<div class="page"></div>'; needAccount(t('Sign in to become a member.')); return; }
  view().innerHTML = `<div class="page"><div class="phead"><p class="eyebrow">${t('Membership')}</p><h1 class="h1">Flow Day Plus</h1></div>${loading(260)}</div>`;
  let m;
  try { m = await api('GET', 'membership'); } catch (x) { view().querySelector('.skeleton').outerHTML = `<p class="muted">${esc(x.message)}</p>`; return; }
  const a = m.access || {}, g = m.pay?.gumroad, ali = m.pay?.alipay;
  const status = a.memberUntil
    ? `<h2 class="h3">${t("You're a member until {date}", { date: day(a.memberUntil) })}</h2><p class="small" style="margin:6px 0 0;color:var(--ink-2)">${t('Thank you for supporting Flow Day.')}</p>`
    : `<h2 class="h3">${t('Everything in Flow Day is free during the beta')}</h2><p class="small" style="margin:6px 0 0;color:var(--ink-2)">${t('If you enjoy it, becoming a member helps us keep painting. Your member time starts the day you pay and carries over when member-only features arrive.')}</p>`;
  // the price shown first: yuan for Chinese readers where Alipay is offered, else dollars; the other currency underneath
  const cny = ali && (zh || !g);
  const save = (y, mo) => Math.round((1 - y / (mo * 12)) * 100);
  const planCard = (k) => {
    const per = k === 'yearly' ? t('/ year') : t('/ month');
    const main = cny ? money(ali[k].cents, 'CNY') : money(g[k], 'USD');
    const other = cny && g ? t('or {price} by card or PayPal', { price: `${money(g[k], 'USD')} ${per}` }) : !cny && ali ? t('or {price} with Alipay', { price: `${money(ali[k].cents, 'CNY')} ${per}` }) : '';
    const off = k === 'yearly' ? (cny ? save(ali.yearly.cents, ali.monthly.cents) : save(g.yearly, g.monthly)) : 0;
    return `<button class="card plan" data-plan="${k}"><span class="pl-k">${k === 'yearly' ? t('Yearly') : t('Monthly')}${off > 0 ? ` <em>${t('Save {n}%', { n: off })}</em>` : ''}</span>
      <span class="pl-p"><b>${main}</b> ${per}</span>${other ? `<small>${other}</small>` : ''}</button>`;
  };
  const plans = ali || g ? planCard('yearly') + planCard('monthly') : '';
  const paid = (m.orders || []).filter((o) => o.status === 'paid' || o.status === 'refunded' || o.status === 'test');
  view().innerHTML = `<div class="page plus">
    <div class="phead"><p class="eyebrow">${t('Membership')}</p><h1 class="h1">Flow Day Plus</h1></div>
    <div class="sec"><div class="card">${status}</div></div>
    ${plans ? `<div class="sec"><div class="sec-h"><h2 class="h3">${a.memberUntil ? t('Add more time') : t('Become a member')}</h2></div><div class="plans">${plans}</div>
      ${g ? `<p class="hint">${t('Card and PayPal payments are handled by Gumroad. To stop renewing, use “Manage membership” in your Gumroad receipt email.')}</p>` : ''}</div>`
      : `<div class="sec"><p class="hint">${t('Payments are not open yet.')}</p></div>`}
    ${paid.length ? `<div class="sec"><div class="sec-h"><h2 class="h3">${t('Payments')}</h2></div><div class="card linklist">${paid.map((o) => `<div class="setrow"><span>${day(o.paidAt || o.createdAt)}</span><small>${money(o.amountCents, o.currency)} · ${o.days >= 365 ? t('1 year') : t('{n} days', { n: o.days })}${o.status === 'refunded' ? ' · ' + t('Refunded') : o.status === 'test' ? ' · ' + t('Test purchase') : ''}</small></div>`).join('')}</div></div>` : ''}
    <div class="sec"><p class="hint">${t('Questions about a payment? {link}', { link: `<a href="#/settings">${t('Send us feedback')}</a>` })}</p></div>
  </div>`;
  view().querySelectorAll('[data-plan]').forEach((b) => b.addEventListener('click', () => choose(b.dataset.plan, ali, g)));
}

// a plan is picked: with two ways to pay, ask which; with one, go on
function choose(plan, ali, g) {
  if (!ali) return payGumroad(plan);
  if (!g) return payAlipay(plan);
  const per = plan === 'yearly' ? t('/ year') : t('/ month');
  const way = (k, title, price, note) => `<button class="card plan" data-way="${k}"><span class="pl-k">${title}</span><span class="pl-p"><b>${price}</b> ${per}</span><small>${note}</small></button>`;
  const alipayWay = way('alipay', t('Alipay'), money(ali[plan].cents, 'CNY'), t('{n} days, one payment, no renewal', { n: ali[plan].days }));
  const cardWay = way('gumroad', t('Card or PayPal'), money(g[plan], 'USD'), plan === 'yearly' ? t('Renews yearly; cancel any time') : t('Renews monthly; cancel any time'));
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${t('How would you like to pay?')}</h2>
    <div class="plus"><div class="plans" style="margin-top:12px">${zh ? alipayWay + cardWay : cardWay + alipayWay}</div></div>
    <p class="hint">${t('Card and PayPal go through Gumroad. It may show the price in your local currency (yen ¥ from Japan, for example) and charges the dollar amount; you can switch the currency to USD on its checkout page.')}</p>`);
  $$('#sheet [data-way]').forEach((b) => b.addEventListener('click', () => (b.dataset.way === 'alipay' ? payAlipay(plan) : payGumroad(plan))));
}

// waiting for an order to be paid: poll while the page is visible, and right away when coming back to it
let timer = null, current = null;
function stopWatch() { clearInterval(timer); timer = null; current = null; document.removeEventListener('visibilitychange', onVisible); }
function onVisible() { if (document.visibilityState === 'visible' && current) check(false); }
function watch(no) {
  stopWatch(); current = no;
  timer = setInterval(() => { if (document.visibilityState === 'visible') check(false); }, 3000);
  document.addEventListener('visibilitychange', onVisible);
}
let checking = false;
async function check(manual) {
  if (!current) return;
  if (checking) { if (manual) toast(t("We haven't received the payment yet. If you just paid, give it a few seconds.")); return; }
  checking = true;
  const no = current; // the answer only counts for the order still being waited on (the sheet may have moved on to another)
  try {
    const d = await api('GET', `pay/orders/${no}${manual ? '?force=1' : ''}`);
    if (current !== no) return;
    if (d.order.status === 'paid' || d.order.status === 'test') { // test: the seller's own test purchase on Gumroad
      stopWatch(); track('us_pay_success', { provider: d.order.provider, days: d.order.days });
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
  } catch (x) { if (manual && current === no) toast(x.message); } finally { checking = false; }
}
const waitingSheet = (title, body) => {
  openSheet(`<button class="x" aria-label="${t('Close')}">×</button><h2 class="h1">${title}</h2>${body}
    <button class="btn ghost block" style="margin-top:12px" id="plusCheck">${t("I've paid")}</button>`, '', stopWatch);
  $('#plusCheck').addEventListener('click', () => check(true));
};

async function payGumroad(plan) {
  track('us_pay_start', { provider: 'gumroad', plan });
  const w = PHONE ? null : window.open('', '_blank'); // a computer: Gumroad in a new tab (opened now, before the await, so it isn't blocked)
  let d;
  try { d = await api('POST', 'pay/gumroad', { plan }); } catch (x) { w?.close(); toast(x.message); return; }
  watch(d.order.outTradeNo);
  waitingSheet(t('Finish paying on Gumroad'), `<p class="muted">${t('Your membership starts here as soon as Gumroad confirms the payment.')}</p>
    <a class="btn block" href="${esc(d.url)}" target="_blank" rel="noopener" style="margin-top:14px">${t('Open Gumroad checkout')}</a>`);
  if (w) w.location.href = d.url;
  else if (!PHONE) location.href = d.url;
}

async function payAlipay(plan = 'monthly') {
  track('us_pay_start', { provider: 'alipay', plan });
  if (IN_APP) { toast(t("Alipay can't open inside {app}. Open this page in your phone's browser first.", { app: IN_APP_NAME || t('this app') })); return; }
  let d;
  try { d = await api('POST', 'pay/orders', { product: 'member', plan }); } catch (x) { toast(x.message); return; }
  const o = d.order;
  if (!o?.qr) { toast(t('Payments are not open yet.')); return; }
  watch(o.outTradeNo);
  const scheme = 'alipays://platformapi/startapp?saId=10000007&qrcode=' + encodeURIComponent(o.qr);
  waitingSheet(t('Pay with Alipay'), `<p class="plus-amt">${money(o.amountCents, 'CNY')}</p><p class="muted" style="text-align:center">${o.days >= 365 ? t('1 year of membership · no renewal') : t('{n} days of membership · no renewal', { n: o.days })}</p>`
    + (PHONE
      ? `<a class="btn block" href="${esc(scheme)}" style="margin-top:14px">${t('Open Alipay to pay')}</a><p class="hint" style="text-align:center">${t('Not opening? {link}', { link: `<a href="${esc(o.qr)}">${t('Try this link')}</a>` })}</p>`
      : `<div class="plus-qr" aria-label="${t('Alipay QR code')}">${o.qrSvg}</div><p class="hint" style="text-align:center">${t('Scan with Alipay on your phone. The code works for 10 minutes.')}</p>`));
}
