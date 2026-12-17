// Flow Day Plus during the beta (MEMBER_FOR_ALL=1): every feature stays open, but paying is open too. The membership page
// gets the ways this copy can take money and the real paid-until date; one Gumroad product serves both copies, so the copy
// that receives Gumroad's Ping keeps its own orders (SXT…) and forwards the other copy's (SXS…).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';
import { makeGumroad } from '../server/gumroad.js';

const SECRET = 'test-secret', PRODUCT = 'PROD==';
const quiet = { info() {}, error() {} };
const gumroadOf = () => { const g = makeGumroad({ GUMROAD_PRODUCT_ID: PRODUCT, GUMROAD_PRODUCT_URL: 'https://seller.gumroad.com/l/mindflow', GUMROAD_PING_SECRET: SECRET }); g.sale = async () => null; return g; };
const fakeAlipay = { appId: 'app', async precreate({ outTradeNo }) { return `https://qr.alipay.com/fake-${outTradeNo}`; }, async query() { return { exists: false }; }, async cancel() { return true; }, verifyNotify() { return true; } };
const forwarded = [];
let us, sg, off, other, usBase, sgBase, offBase, usDb, sgDb;

async function start(env, alipay = null) {
  const db = openDb(':memory:');
  const s = createServer({ db, alipay, gumroad: gumroadOf(), log: quiet, env: { BASE_PATH: '/', US_EDITION: '1', MEMBER_FOR_ALL: '1', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', ...env } });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { s, db, base: `http://127.0.0.1:${s.address().port}` };
}
before(async () => {
  other = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { forwarded.push(new URLSearchParams(b)); res.end('ok'); }); });
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  ({ s: us, db: usDb, base: usBase } = await start({ GUMROAD_FORWARD_URL: `http://127.0.0.1:${other.address().port}/api/pay/gumroad/ping` }));
  ({ s: sg, db: sgDb, base: sgBase } = await start({ GUMROAD_ORDER_PREFIX: 'SXS', DEFAULT_LANG: 'zh' }, fakeAlipay));
  ({ s: off, base: offBase } = await start({ PAY_OFF: '1' }));
});
after(() => { for (const s of [us, sg, off, other]) { s.closeAllConnections?.(); s.close(); } });

function client(base) {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Forwarded-For': '10.7.0.' + Math.floor(Math.random() * 200) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.getSetCookie();
    if (sc.length) cookie = sc.map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ') || cookie;
    return { status: res.status, data: await res.json().catch(() => null) };
  };
}
async function ping(base, fields, headers = {}) {
  const body = new URLSearchParams({ product_id: PRODUCT, resource_name: 'sale', ...fields }).toString(), t = String(Math.floor(Date.now() / 1000));
  const v1 = crypto.createHmac('sha256', SECRET).update(t + '.' + body).digest('hex');
  const r = await fetch(base + '/api/pay/gumroad/ping', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Gumroad-Signature': `t=${t},v1=${v1}`, ...headers }, body });
  await new Promise((res) => setTimeout(res, 80));
  return r.status;
}
const birth = { date: '1990-03-14', cal: 'solar' };

test('guests see this site’s prices but membership records and checkout still require sign-in', async () => {
  for (const base of [usBase, sgBase, offBase]) {
    const c = client(base);
    const m = (await c('GET', '/api/me')).data;
    assert.equal(m.user, null);
    assert.equal(m.orders, undefined);
    assert.deepEqual(m.pay.gumroad, base === offBase ? null : { monthly: 499, yearly: 2999 });
    assert.deepEqual(m.pay.alipay, base === sgBase ? { monthly: { cents: 1200, days: 30 }, yearly: { cents: 6800, days: 365 } } : false);
    assert.equal((await c('GET', '/api/membership')).status, 401);
    if (base !== offBase) assert.equal((await c('POST', '/api/pay/gumroad', { plan: 'monthly' })).status, 401);
  }
});

test('the US copy: everything stays open, Gumroad is offered, and a paid year shows on the membership page', async () => {
  const c = client(usBase);
  await c('POST', '/api/auth/register', { username: 'plus@example.com', password: 'plus-pass1', agree: true, birth });
  let m = (await c('GET', '/api/membership')).data;
  assert.equal(m.access.mode, 'member'); assert.equal(m.access.beta, true); assert.equal(m.access.memberUntil, null);
  assert.deepEqual(m.pay, { alipay: false, gumroad: { monthly: 499, yearly: 2999 } });
  const g = (await c('POST', '/api/pay/gumroad', { plan: 'yearly' })).data;
  assert.match(g.order.outTradeNo, /^SXT/);
  assert.equal(new URL(g.url).searchParams.get('ref'), g.order.outTradeNo);
  assert.equal(await ping(usBase, { sale_id: 'S1', 'url_params[ref]': g.order.outTradeNo, recurrence: 'yearly', price: '2999', subscription_id: 'SUB1' }), 200);
  assert.equal((await c('GET', `/api/pay/orders/${g.order.outTradeNo}`)).data.order.status, 'paid');
  m = (await c('GET', '/api/membership')).data;
  assert.equal(m.access.mode, 'member'); assert.equal(m.access.beta, true);
  assert.ok(Math.abs(m.access.daysLeft - 365) <= 1, String(m.access.daysLeft));
  assert.equal((await c('GET', '/api/me')).data.access.memberUntil, m.access.memberUntil);
  assert.equal(m.orders[0].status, 'paid');
});

test('Soul Music: members get a song from their lucky elements (the month gets 10%, or 5% when it works against them); others only a teaser', async () => {
  const c = client(usBase);
  await c('POST', '/api/auth/register', { username: 'song@example.com', password: 'song-pass1', agree: true, birth });
  // open-to-all beta or not, an unpaid account gets a teaser: the elements and their shares (enough for the song's name),
  // and nothing a browser could write the song from
  const free = (await c('GET', '/api/music?m=2020-01')).data, f = free.recipe;
  assert.equal(free.full, false); assert.deepEqual(free.months, []);
  assert.deepEqual(Object.keys(f).sort(), ['guest', 'lead', 'm', 'season', 'second', 'shares', 'third', 'yang']);
  assert.equal(f.shares.reduce((a, b) => a + b, 0), 100);
  usDb.run("UPDATE users SET member_until = '2999-01-01T00:00:00.000Z', created_at = ? WHERE username = 'song@example.com'", new Date(Date.now() - 70 * 864e5).toISOString());
  const mine = (await c('GET', '/api/music')).data, r = mine.recipe;
  assert.equal(mine.full, true); assert.ok(mine.months.length >= 2); assert.equal(mine.months[0].month, mine.month);
  assert.ok(mine.lucky.length >= 2 && mine.me >= 0 && mine.me < 5);
  assert.deepEqual([r.lead, r.second, r.third], [mine.lucky[0], mine.lucky[1], mine.lucky[2] ?? null]);
  assert.deepEqual([r.lead, r.second, r.third, r.shares], [f.lead, f.second, f.third, f.shares]); assert.equal(r.shares[2] > 0, r.third !== null); // the teaser told the truth
  assert.equal(typeof r.seed, 'number'); assert.equal(r.weeks.length, 4); assert.ok([-1, 0, 1].includes(r.mood));
  assert.ok(r.guest >= 0 && r.guest < 5 && [0, 1].includes(r.yang) && ['east', 'west'].includes(r.style));
  for (const x of mine.months) assert.deepEqual(Object.keys(x).sort(), ['guest', 'month', 'yang']);
  const past = await Promise.all(mine.months.map(async (x) => (await c('GET', '/api/music?m=' + x.month)).data));
  mine.months.forEach((x, i) => { assert.equal(past[i].month, x.month); assert.equal(past[i].recipe.shares[3], mine.lucky.includes(x.guest) ? 10 : 5, x.month); }); // the month: 10, or 5 when it works against this person
  assert.notEqual(past[1].recipe.seed, r.seed);
  assert.equal((await c('GET', '/api/music?m=1999-01')).data.month, mine.month); // months outside the wall fall back to this month
});

test('the Singapore copy offers Alipay too, and its Gumroad orders (SXS) reach it through the US copy', async () => {
  const c = client(sgBase);
  await c('POST', '/api/auth/register', { username: 'sg@example.com', password: 'plus-pass1', agree: true, birth });
  assert.deepEqual((await c('GET', '/api/membership')).data.pay, { alipay: { monthly: { cents: 1200, days: 30 }, yearly: { cents: 6800, days: 365 } }, gumroad: { monthly: 499, yearly: 2999 } });
  // the yearly Alipay plan: ¥68 for 365 days, one payment
  const y = (await c('POST', '/api/pay/orders', { product: 'member', plan: 'yearly' })).data;
  assert.equal(y.order.amountCents, 6800); assert.equal(y.order.days, 365);
  const a = (await c('POST', '/api/pay/orders', { product: 'member' })).data;
  assert.equal(a.order.amountCents, 1200); assert.equal(a.order.days, 30);
  assert.match(a.order.qr, /^https:\/\/qr\.alipay\.com\//); assert.ok(a.order.qrSvg.includes('<svg'));
  const g = (await c('POST', '/api/pay/gumroad', { plan: 'monthly' })).data;
  assert.match(g.order.outTradeNo, /^SXS/);
  // Gumroad pings the US copy: it forwards the SXS order and doesn't book it
  forwarded.length = 0;
  assert.equal(await ping(usBase, { sale_id: 'S2', 'url_params[ref]': g.order.outTradeNo, recurrence: 'monthly', price: '499', subscription_id: 'SUB2' }), 200);
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(forwarded.map((p) => p.get('sale_id')), ['S2']);
  assert.equal(usDb.get("SELECT COUNT(*) n FROM orders WHERE trade_no = 'S2'").n, 0);
  // what the Singapore copy does with it when it arrives
  assert.equal(await ping(sgBase, Object.fromEntries(forwarded[0])), 200);
  assert.equal(sgDb.get("SELECT status FROM orders WHERE trade_no = 'S2'").status, 'paid');
  assert.ok((await c('GET', '/api/membership')).data.access.memberUntil);
});

test('the seller\'s own Gumroad test purchase turns membership on but is kept out of paid orders and revenue', async () => {
  const c = client(usBase);
  await c('POST', '/api/auth/register', { username: 'seller-test@example.com', password: 'plus-pass1', agree: true, birth });
  const g = (await c('POST', '/api/pay/gumroad', { plan: 'monthly' })).data;
  assert.equal(await ping(usBase, { sale_id: 'T1', 'url_params[ref]': g.order.outTradeNo, recurrence: 'monthly', price: '499', subscription_id: 'SUBT', test: 'true' }), 200);
  assert.equal((await c('GET', `/api/pay/orders/${g.order.outTradeNo}`)).data.order.status, 'test');
  assert.ok((await c('GET', '/api/membership')).data.access.memberUntil);
  assert.equal(usDb.get("SELECT COUNT(*) n FROM orders WHERE status = 'paid' AND trade_no = 'T1'").n, 0);
  // refunding a test purchase takes its days back like any other
  assert.equal(await ping(usBase, { sale_id: 'T1', resource_name: 'refund', subscription_id: 'SUBT' }), 200);
  assert.equal((await c('GET', '/api/membership')).data.access.memberUntil, null);
});

test('a Ping one copy forwarded is never forwarded again, so two copies that both forward cannot bounce it', async () => {
  forwarded.length = 0;
  assert.equal(await ping(usBase, { sale_id: 'L1', 'url_params[ref]': 'SXS-nobody', recurrence: 'monthly', price: '499' }, { 'X-Flowday-Forwarded': '1' }), 200);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(forwarded.length, 0);
  assert.equal(await ping(usBase, { sale_id: 'L2', 'url_params[ref]': 'SXS-nobody', recurrence: 'monthly', price: '499' }), 200);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(forwarded.length, 1, 'a Ping straight from Gumroad is still forwarded');
});

test('with payments switched off the page says so and nothing can be bought', async () => {
  const c = client(offBase);
  await c('POST', '/api/auth/register', { username: 'off@example.com', password: 'plus-pass1', agree: true, birth });
  assert.deepEqual((await c('GET', '/api/membership')).data.pay, { alipay: false, gumroad: null });
  assert.equal((await c('POST', '/api/pay/gumroad', { plan: 'monthly' })).status, 503);
});
