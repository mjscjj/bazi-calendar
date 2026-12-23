import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

// createApp schedules its pending-work scan one second after startup. Keep
// the in-memory databases open until those callbacks have drained.
const fixtures = [];
after(async () => {
  await Promise.all(fixtures.map(x => x.ready));
  for (const { db } of fixtures) db.close();
});
const site = 'https://flowday.mindflow.zone';
const bundleId = 'zone.mindflow.flowday';
const time = Date.now(),
  week = 604800000;
const tx = (token, extra) =>
  JSON.stringify({
    environment: 'Production',
    bundleId,
    productId: bundleId + '.plus.monthly',
    type: 'Auto-Renewable Subscription',
    transactionId: '100',
    originalTransactionId: '100',
    signedDate: time,
    purchaseDate: time,
    expiresDate: time + week,
    appAccountToken: token,
    ...extra,
  });
const renew = (auto, signedDate, extra) =>
  JSON.stringify({ environment: 'Production', originalTransactionId: '100', autoRenewStatus: auto, signedDate, ...extra });
const note = (jws, renewal) =>
  JSON.stringify({ data: { environment: 'Production', signedTransactionInfo: jws, signedRenewalInfo: renewal } });

async function setup(t, real = false, PUBLIC_URL = site) {
  const db = openDb(':memory:');
  const server = createServer({
    db,
    gumroad: { plans: { monthly: { cents: 499 }, yearly: { cents: 2999 } } },
    env: { US_EDITION: '1', BASE_PATH: '/', PUBLIC_URL, COOKIE_SECURE: '0', MEMBER_FOR_ALL: '1', APPLE_IAP_ENABLED: '1' },
    verifyApple: real ? undefined : async (_, value) => JSON.parse(value),
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  fixtures.push({db, ready: new Promise(resolve => setTimeout(resolve,1000))});
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function login(username, register = true) {
    let cookie = '';
    async function request(path, body, status = 200, ua = 'test') {
      const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { cookie, 'content-type': 'application/json', 'user-agent': ua },
        body: JSON.stringify(body),
      });
      cookie = res.headers.get('set-cookie')?.split(';')[0] || cookie;
      const data = await res.json();
      assert.equal(res.status, status, JSON.stringify(data));
      return data;
    }
    await request('auth/' + (register ? 'register' : 'login'), { username, password: '12345678', agree: true });
    return request;
  }
  return { db, login };
}
const account = 'pay/apple/account',
  sync = 'pay/apple/sync',
  notify = 'pay/apple/notifications';
test('Apple: production verifier rejects forged input and never trusts Xcode', async t => {
  const { login } = await setup(t, true);
  const a = await login('test@example.com');
  for (const environment of ['Production', 'Sandbox', 'Xcode', 'LocalTesting']) {
    const fake = 'e30.' + Buffer.from(tx('fake', { environment })).toString('base64url') + '.fake';
    await a(sync, { jws: fake }, 400);
    await a(notify, { signedPayload: fake }, 400);
  }
  assert.equal((await a('membership')).apple.active, false);
});
test('Apple: US receipts cannot be processed by SG', async t => {
  const { login } = await setup(t, false, 'https://flowday-sg.mindflow.zone');
  await (
    await login('test@example.com')
  )(account, undefined, 404);
});
test('Apple: notification first, replay, account conflict, cancelled renewal, grace, refund and independent web term', async t => {
  const { db, login } = await setup(t);
  const a = await login('first@example.com'),
    b = await login('other@example.com');
  const { appAccountToken: token, userId } = await a(account);
  assert.equal(token, (await a(account)).appAccountToken);
  const jws = tx(token.toUpperCase());
  await a(notify, { signedPayload: note(jws, renew(1, time)) });
  await a(sync, { jws });
  await b(sync, { jws }, 409);
  await b(sync, { jws: tx((await b(account)).appAccountToken) }, 409);
  await a(sync, { jws: tx(token, { productId: 'unrelated' }) }, 400);
  await a(sync, { jws: tx(token, { bundleId: 'other' }) }, 400);
  await a(sync, { renewal: renew(0, time + 1) });
  await a(notify, { signedPayload: note(jws, renew(1, time)) });
  const m = await a('membership');
  assert.equal(m.apple.auto, false);
  assert.equal(m.apple.history.length, 1);
  assert.equal(m.access.memberUntil, new Date(time + week).toISOString());
  assert.equal((await b('membership')).access.memberUntil, null);
  assert.equal((await a('friends')).canKin, true);
  await a('pay/gumroad', { plan: 'monthly' }, 400);
  const web = new Date(time + 100000).toISOString();
  db.run('UPDATE users SET member_until=? WHERE id=?', web, userId);
  const next = { transactionId: '101', purchaseDate: time + 100, expiresDate: time + 2 * week, signedDate: time + 100 };
  await a(notify, { signedPayload: note(tx(null, next), renew(1, time + 100)) });
  assert.equal((await a('membership')).access.memberUntil, new Date(time + 2 * week).toISOString());
  await a(notify, { signedPayload: note(tx(null, { ...next, revocationDate: time + 101, signedDate: time + 101 })) });
  await a(sync, { jws: tx(null, next) });
  assert.equal((await a('membership')).access.memberUntil, m.access.memberUntil);
  await a(notify, { signedPayload: note(tx(token, { signedDate: time + 102, revocationDate: time + 102 })) });
  assert.equal((await a('membership')).access.memberUntil, web);
  const expired = tx(token, { transactionId: '102', originalTransactionId: '102', purchaseDate: time - 1000, expiresDate: time - 10 });
  await a(notify, {
    signedPayload: note(expired, renew(1, time + 200, { originalTransactionId: '102', gracePeriodExpiresDate: time + week })),
  });
  assert.equal((await a('membership')).apple.active, true);
  await a(sync, { renewal: renew(0, time + 300, { originalTransactionId: '102' }) });
  assert.equal((await a('membership')).apple.active, false);
});
test('Apple: sandbox is session-local, restored production name can be revoked', async t => {
  const { login } = await setup(t);
  const a = await login('test@example.com'),
    web = await login('test@example.com', false);
  const { appAccountToken: token } = await a(account);
  await a(sync, { jws: tx(token, { environment: 'Sandbox' }) });
  assert.equal((await a('membership')).apple.test, true);
  assert.equal((await web('membership')).access.memberUntil, null);
  const product = { type: 'Non-Consumable', productId: bundleId + '.name', expiresDate: undefined };
  await a(sync, { jws: tx(token, product) });
  assert.ok((await web('membership')).nameUnlocked);
  await a(notify, { signedPayload: note(tx(token, { ...product, revocationDate: time + 20, signedDate: time + 20 })) });
  assert.equal((await web('membership')).nameUnlocked, false);
  await a('me/delete', { password: '12345678' });
});

test('Apple: the yearly plan includes the Chinese name, the monthly one does not', async t => {
  const { login } = await setup(t);
  const a = await login('test@example.com');
  const { appAccountToken: token } = await a(account);
  await a(sync, { jws: tx(token) });
  let m = await a('membership');
  assert.equal(m.apple.active, true);
  assert.equal(m.name.member, false);
  await a(sync, { jws: tx(token, { productId: bundleId + '.plus.yearly', transactionId: '101', purchaseDate: time + 1, expiresDate: time + 52 * week }) });
  m = await a('membership');
  assert.equal(m.name.member, true);
});
test('Apple: bought again from another account, and after the first account was deleted', async t => {
  const { login } = await setup(t);
  const a = await login('first@example.com'), b = await login('second@example.com');
  const A = (await a(account)).appAccountToken, B = (await b(account)).appAccountToken;
  const old = tx(A, { purchaseDate: time - week, expiresDate: time - 1000 });
  await a(sync, { jws: old });
  // the lapsed subscription is bought again on the same iPhone from the other account
  const again = tx(B, { transactionId: '101' });
  await a(sync, { jws: again }, 409);
  await b(sync, { jws: again });
  await b(sync, { renewal: renew(1, time, { appAccountToken: B }) });
  await a(sync, { renewal: renew(0, time + 1) }, 409);
  assert.equal((await b('membership')).apple.active, true);
  assert.equal((await b('membership')).apple.auto, true);
  assert.equal((await a('membership')).apple.active, false);
  await b(sync, { jws: old }, 409);
  await a(notify, { signedPayload: note(tx(A, { purchaseDate: time - week, expiresDate: time - 1000, signedDate: time + 5, revocationDate: time + 5 }), renew(1, time + 5)) });
  assert.equal((await b('membership')).apple.active, true);
  // the account is deleted, the person signs up again: the purchase on the device is theirs once, renewals follow it
  await b('me/delete', { password: '12345678' });
  const c = await login('third@example.com'), d = await login('fourth@example.com');
  await c(sync, { jws: tx(null, { transactionId: '900', originalTransactionId: '900' }) }, 409);
  const name = tx(B, { transactionId: '500', originalTransactionId: '500', type: 'Non-Consumable', productId: bundleId + '.name', expiresDate: undefined });
  await c(sync, { jws: name });
  await d(sync, { jws: name }, 409);
  assert.ok((await c('membership')).nameUnlocked);
  const sub = { originalTransactionId: '700', transactionId: '700' };
  await c(sync, { jws: tx(B, sub) });
  await c(sync, { renewal: renew(1, time, { originalTransactionId: '700', appAccountToken: B }) });
  await c(notify, { signedPayload: note(tx(B, { ...sub, transactionId: '701', purchaseDate: time + 100, expiresDate: time + 2 * week }), renew(1, time + 100, { originalTransactionId: '700' })) });
  assert.equal((await c('membership')).access.memberUntil, new Date(time + 2 * week).toISOString());
});
test('Apple: only the app versions submitted with in-app purchase offer it', async t => {
  const { login } = await setup(t);
  const a = await login('seller@example.com');
  for (const [ua, on] of [['iPhone Mobile/15E148', false], ['iPhone Mobile/15E148 FlowDayCamera', true]]) {
    assert.equal((await a('me', undefined, 200, ua)).applePurchases, on);
    assert.equal((await a(account, undefined, 200, ua)).enabled, on);
  }
});
