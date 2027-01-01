// Only the iPhone shell owns StoreKit. Web checkout stays in plus.js.
import { $, $$, S, api, esc, openSheet, closeSheet, toast, t, lang, iosApp, loading } from './core.js';
import { needAccount } from './onboard.js';

const plugin = () => iosApp() && window.Capacitor?.Plugins?.FlowDayPurchase;
const nativeStore = () => typeof plugin()?.products === 'function';
export const hasStore = () => nativeStore() && S.applePurchases;
export const BRAND = () => t('Flow Day Signature');
const ids = {
  yearly: 'zone.mindflow.flowday.plus.yearly',
  monthly: 'zone.mindflow.flowday.plus.monthly',
  name: 'zone.mindflow.flowday.name',
};
const label = k => (k === 'name' ? t('Your Chinese Name') : k === 'yearly' ? t('Yearly') : t('Monthly'));
const date = value => new Date(value).toLocaleDateString(lang, { year: 'numeric', month: 'short', day: 'numeric' });
const active = m => Date.parse(m.access.memberUntil) > Date.now();
// What was asked for is theirs: membership, the Chinese name (bought once, or included with a yearly plan), or the
// year report (here only with the yearly plan, so a member on another plan can still buy it).
const owned = (m, what) => (what === 'report' ? m.reportUnlocked || m.report?.member : what ? m.nameUnlocked || m.name?.member : active(m));
const owner = () => S.me?.user.id;
const wrongAccount = () => t('This purchase is linked to a different Flow Day account. Sign in with that account.');
const waiting = () => t('Your purchase is syncing. No need to pay again.');
const unavailable = () => t('App Store purchases are unavailable right now.');
// what the App Store asks for a year, in this person's currency; null when it can't say
export const yearlyPrice = async () => { try { return (await plugin().products()).products.find(p => p.id === ids.yearly)?.displayPrice || null; } catch { return null; } };
let listening = false,
  busy = false,
  syncing = null,
  pending = null;
const sending = new Map();

async function membership(uid) {
  const m = await api('GET', 'membership');
  if (uid !== owner() || m.userId !== uid) throw new Error('Account changed');
  S.me.access = m.access;
  S.me.appleSubscription = !!m.apple?.active;
  return m;
}

// A retry uses the unfinished transaction in StoreKit, never another purchase.
// The native transaction is finished only after the server commits this exact ID.
function deliver(tx) {
  if (sending.has(tx.jws)) return sending.get(tx.jws);
  const job = (async () => {
    const r = await api('POST', 'pay/apple/sync', { jws: tx.jws });
    if (!r.transactionId || r.transactionId !== tx.transactionId) throw new Error('Transaction mismatch');
    await plugin()
      .finish({ transactionId: r.transactionId })
      .catch(() => {});
  })().finally(() => sending.delete(tx.jws));
  sending.set(tx.jws, job);
  return job;
}

async function updateRenewal() {
  const r = await plugin().renewal();
  if (r?.jws) await api('POST', 'pay/apple/sync', { renewal: r.jws });
}
function resume(m) {
  const p = pending;
  if (!p || owner() !== p.uid || !owned(m, p.name)) return false;
  pending = null;
  if (!location.hash.startsWith('#/oracle')) S.today = null;
  if (location.hash === p.hash && p.panel.isConnected) {
    closeSheet();
    toast(t('Unlocked'));
    window.dispatchEvent(new Event('flowday:badge'));
    p.done();
  } else window.dispatchEvent(new Event('flowday:membership'));
  return true;
}
let retryTimer,
  retryCount = 0;
function retry() {
  if (retryTimer || retryCount >= 6) return;
  retryTimer = setTimeout(
    () => {
      retryTimer = null;
      syncStore();
    },
    Math.min(60000, 2000 * 2 ** retryCount++),
  );
}
async function reconcile(uid, restore) {
  const { transactions } = await plugin().transactions({ restore });
  let other = false,
    failed = false;
  for (const tx of transactions) {
    if (uid !== owner()) return;
    try {
      await deliver(tx);
    } catch (e) {
      if (e.code === 'apple_account') other = true;
      else failed = true;
    }
  }
  await updateRenewal().catch(() => {});
  const old = S.me?.access?.memberUntil;
  const m = await membership(uid);
  m.unresolved = failed ? waiting() : other ? wrongAccount() : null;
  if (failed) retry();
  else retryCount = 0;
  const resumed = resume(m);
  if (restore && !resumed)
    toast(
      failed ? waiting() : other ? wrongAccount() : active(m) || m.nameUnlocked ? t('Purchases restored.') : t('No purchases to restore.'),
    );
  if (!resumed && (old !== m.access.memberUntil || restore)) {
    if ($('#sheet').hidden) S.today = null;
    window.dispatchEvent(new Event('flowday:membership'));
  }
  return m;
}
export async function syncStore(restore = false) {
  if (!nativeStore() || !owner()) return;
  const uid = owner();
  if (!listening) {
    listening = true;
    plugin().addListener('transaction', async tx => {
      if (!owner()) return;
      try {
        await deliver(tx);
        await syncStore();
      } catch (e) {
        if (e.code !== 'apple_account') retry();
      }
    });
    window.addEventListener('online', () => syncStore());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !busy) syncStore();
    });
  }
  if (syncing) {
    const previous = await syncing;
    if (!restore && previous?.userId === uid) return previous;
  }
  if (uid !== owner()) return;
  const job = reconcile(uid, restore).catch(() => {
    if (restore) toast(unavailable());
    else retry();
  });
  syncing = job;
  try {
    return await job;
  } finally {
    if (syncing === job) syncing = null;
  }
}

export function offer(done, name = false) {
  if (needAccount(t('Sign in to become a member.'), 'plus')) return;
  if (busy) return;
  const panel = openSheet(
    `<button class="x" aria-label="${t('Close')}">×</button><div class="iap-content">${loading(200)}</div>`,
    'iap-panel',
  );
  const root = $('.iap-content', panel);
  const uid = owner(),
    hash = location.hash;
  async function load() {
    const m = (await syncStore()) || (await membership(uid));
    if (!panel.isConnected || uid !== owner()) return;
    if (owned(m, name)) {
      closeSheet();
      done();
      return;
    }
    if (m.unresolved) {
      root.innerHTML = `<p role="status">${esc(m.unresolved)}</p>`;
      return;
    }
    if (pending?.uid === uid) {
      pending = { ...pending, panel, done, hash, name };
      root.innerHTML = `<p role="status">${pending.approval ? t('Waiting for approval.') : waiting()}</p>`;
      if (!pending.approval) retry();
      return;
    }
    const a = await api('GET', 'pay/apple/account');
    if (!panel.isConnected || owner() !== uid) return;
    if (!a.enabled || a.userId !== uid) throw new Error('Unavailable');
    const { products } = await plugin().products();
    if (!panel.isConnected || uid !== owner()) return;
    const report = name === 'report', gum = report && m.orders?.some(o => o.product === 'member' && o.status === 'paid' && o.provider === 'gumroad');
    const items = (report ? ['yearly'] : name ? ['name', 'yearly'] : ['yearly', 'monthly'])
      .map(k => ({ k, p: products.find(p => p.id === ids[k]) }))
      .filter(x => x.p?.displayPrice);
    if (!items.length) throw new Error('No products');
    root.innerHTML = `<h2 class="h1">${report ? t('Go yearly, read it all') : name ? t('Your Chinese Name') : BRAND()}</h2>
      <p class="muted">${report ? t('A year of membership, with your full Deep Reading. We start writing as soon as you’ve paid.') : name ? t('Buy it once, or get it with a yearly membership.') : t('Ask more, see everything, and get something new every month.')}</p>
      <fieldset aria-label="${t('Choose your plan')}">${items
        .map(
          ({ k, p }, i) => `<label>
        <input type="radio" name="iap" value="${k}" ${i ? '' : 'checked'}>
        <span>${k === 'name' ? t('One-time purchase') : label(k)}</span>
        <strong>${esc(p.displayPrice)}</strong></label>`,
        )
        .join('')}</fieldset>
      ${gum ? `<p class="hint">${t('Card and PayPal payments are handled by Gumroad. To stop renewing, use “Manage membership” in your Gumroad receipt email.')}</p>` : ''}
      <button class="btn block" id="iapBuy"></button><p class="hint" role="status"></p>
      <div class="iap-links"><button class="linkbtn" id="iapRestore">${t('Restore purchases')}</button>
      <a href="#/terms">${t('Terms of Use')}</a><a href="#/privacy">${t('Privacy Policy')}</a></div>`;
    const button = $('#iapBuy', root),
      status = $('[role=status]', root);
    const selected = () => $('input:checked', root).value;
    const refresh = () => {
      const k = selected();
      button.textContent = k === 'name' ? t('Buy once') : t('Subscribe');
      status.textContent =
        k === 'name'
          ? t('One payment, yours to keep')
          : k === 'monthly'
            ? t('Renews monthly; cancel any time')
            : t('Renews yearly; cancel any time');
    };
    refresh();
    root.onchange = refresh;
    $('#iapRestore', root).onclick = async () => {
      const current = await syncStore(true);
      if (current && panel.isConnected && owned(current, name)) {
        closeSheet();
        done();
      }
    };
    button.onclick = async () => {
      if (busy || owner() !== uid) return;
      busy = true;
      const k = selected();
      $$('button,input', root).forEach(b => (b.disabled = true));
      let purchased = false;
      try {
        const now = await membership(uid);
        if (!panel.isConnected) return;
        if (owned(now, name)) {
          closeSheet();
          done();
          return;
        }
        const tx = await plugin().purchase({ productId: ids[k], appAccountToken: a.appAccountToken });
        if (tx.status === 'canceled') return;
        if (!['success', 'pending'].includes(tx.status)) throw new Error('No transaction');
        if (owner() !== uid) return;
        pending = { uid, hash, panel, done, name, approval: tx.status === 'pending' };
        if (tx.status === 'pending') {
          status.textContent = t('Waiting for approval.');
          button.disabled = true;
          return;
        }
        purchased = true;
        status.textContent = waiting();
        await deliver(tx);
        const confirmed = await membership(uid);
        if (!resume(confirmed) && pending?.panel === panel) {
          pending = null;
          status.textContent = t('No active purchase found.');
        }
        updateRenewal()
          .then(() => {
            if (owner() === uid && location.hash.startsWith('#/plus')) window.dispatchEvent(new Event('flowday:membership'));
          })
          .catch(() => {});
      } catch (e) {
        if (e.code === 'apple_account') {
          pending = null;
          status.textContent = wrongAccount();
        } else if (purchased) {
          status.textContent = waiting();
          retry();
        } else status.textContent = unavailable();
      } finally {
        busy = false;
        if (pending?.panel !== panel) $$('button,input', root).forEach(b => (b.disabled = false));
        else $('#iapRestore', root).disabled = false;
      }
    };
  }
  load().catch(() => {
    root.innerHTML = `<p class="muted">${unavailable()}</p><button class="btn block">${t('Restore purchases')}</button>`;
    $('button', root).onclick = async () => {
      const m = await syncStore(true);
      if (m && panel.isConnected && owned(m, name)) {
        closeSheet();
        done();
      }
    };
  });
}

export function membershipCard(m) {
  const a = m.apple,
    native = hasStore(),
    member = m.access && active(m);
  const gum = member && !a?.active && m.orders?.find(o => o.product === 'member' && o.status === 'paid')?.provider === 'gumroad';
  const next = a?.nextPlan && a.nextPlan !== a.plan && a.auto;
  const money = (amount, currency) =>
    amount != null && currency ? esc(new Intl.NumberFormat(lang, { style: 'currency', currency }).format(amount / 1000)) : '';
  const history = a?.history
    ?.map(x => {
      const amount = money(x.price, x.currency);
      return `<div class="setrow"><span>${date(x.date)} · ${label(x.plan)}</span><small>${x.test ? t('Test purchase') : amount} ${x.revoked ? t('Revoked') : ''}</small></div>`;
    })
    .join('');
  return `<section class="card iap">
    ${a?.retry ? `<p>${t('Check your payment method with Apple.')}</p>` : ''}
    ${
      a?.active
        ? `<h3 class="h3">Apple · ${label(a.plan)}</h3>
      <p>${a.auto === true && !a.retry ? t('Renews on {date}', { date: date(a.until) }) : a.auto === false ? t('Renewal off. Access until {date}.', { date: date(a.until) }) : t("You're a member until {date}", { date: date(a.until) })}</p>
      ${a.auto && a.renewalPrice != null ? `<p>${t('Renewal price')} · ${money(a.renewalPrice, a.renewalCurrency)}</p>` : ''}
      ${next ? `<p>${t('Next plan')} · ${label(a.nextPlan)}</p>` : ''}`
        : ''
    }
    ${gum ? `<p>${t('Card and PayPal payments are handled by Gumroad. To stop renewing, use “Manage membership” in your Gumroad receipt email.')}</p>` : ''}
    ${!member && native ? `<button class="btn block" id="iapOffer">${t('Choose your plan')}</button>` : ''}
    ${nativeStore() && a?.plan ? `<button class="btn block" id="iapManage">${t('Manage subscription')}</button>` : ''}
    ${nativeStore() && S.me ? `<button class="linkbtn" id="iapCardRestore">${t('Restore purchases')}</button>` : ''}
    ${history ? `<details><summary>Apple · ${t('Payments')}</summary>${history}</details>` : ''}
    ${!native && !member ? `<p class="hint">${t('Payments are not open yet.')}</p>` : ''}
  </section>`;
}

export function bindCard(refresh) {
  $('#iapOffer')?.addEventListener('click', () => offer(refresh));
  $('#iapCardRestore')?.addEventListener('click', () => syncStore(true));
  $('#iapManage')?.addEventListener('click', async e => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      const uid = owner();
      await plugin().manage();
      if (!button.isConnected || owner() !== uid) return;
      await syncStore();
      // The first signed renewal after dismissal can still describe the previous plan.
      await new Promise(resolve => setTimeout(resolve, 1500));
      if (!button.isConnected || owner() !== uid) return;
      await updateRenewal();
      if (button.isConnected && owner() === uid) refresh();
    } catch {
      toast(unavailable());
    } finally {
      button.disabled = false;
    }
  });
}
