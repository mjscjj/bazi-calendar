// Flow Day Signature, the membership (MEMBER_FOR_ALL=1 only turns the old site-wide lock off): every feature has a free part. The membership page
// gets the ways this copy can take money and the real paid-until date; one Gumroad product serves both copies, so the copy
// that receives Gumroad's Ping keeps its own orders (SXT…) and forwards the other copy's (SXS…).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';
import { makeGumroad } from '../server/gumroad.js';
import { bearing, distance, placeForZone, searchPlaces, PLACES, cityElements, cityMatch, dirsOf } from '../server/lucky-map.js';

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

test('Soul Music: members get a song from their lucky elements (the month gets 10%, or 5% when it works against them); everyone has their first one', async () => {
  const c = client(usBase);
  await c('POST', '/api/auth/register', { username: 'song@example.com', password: 'song-pass1', agree: true, birth });
  // without membership: the song of the month they joined, in full, and only that one, however long ago it was
  const joined = new Date(Date.now() - 70 * 864e5).toISOString();
  usDb.run("UPDATE users SET created_at = ? WHERE username = 'song@example.com'", joined);
  const free = (await c('GET', '/api/music')).data, f = free.recipe;
  assert.equal(free.full, false); assert.equal(free.month, joined.slice(0, 7)); assert.deepEqual(free.months.map((x) => x.month), [free.month]);
  assert.equal(typeof f.seed, 'number'); assert.equal(f.shares.reduce((a, b) => a + b, 0), 100);
  assert.equal((await c('GET', '/api/music?m=' + new Date().toISOString().slice(0, 7))).data.month, free.month, 'this month is for members');
  usDb.run("UPDATE users SET member_until = '2999-01-01T00:00:00.000Z' WHERE username = 'song@example.com'");
  const mine = (await c('GET', '/api/music')).data, r = mine.recipe;
  assert.equal(mine.full, true); assert.ok(mine.months.length >= 2); assert.equal(mine.months[0].month, mine.month);
  assert.ok(mine.lucky.length >= 2 && mine.me >= 0 && mine.me < 5);
  assert.deepEqual([r.lead, r.second, r.third], [mine.lucky[0], mine.lucky[1], mine.lucky[2] ?? null]);
  assert.deepEqual([r.lead, r.second, r.third], [f.lead, f.second, f.third]); assert.equal(r.shares[2] > 0, r.third !== null);
  assert.deepEqual((await c('GET', '/api/music?m=' + free.month)).data.recipe, f, 'the first song stays the same');
  assert.equal(typeof r.seed, 'number'); assert.equal(r.weeks.length, 4); assert.ok([-1, 0, 1].includes(r.mood));
  assert.ok(r.guest >= 0 && r.guest < 5 && [0, 1].includes(r.yang) && ['east', 'west'].includes(r.style));
  for (const x of mine.months) assert.deepEqual(Object.keys(x).sort(), ['guest', 'month', 'yang']);
  const past = await Promise.all(mine.months.map(async (x) => (await c('GET', '/api/music?m=' + x.month)).data));
  mine.months.forEach((x, i) => { assert.equal(past[i].month, x.month); assert.equal(past[i].recipe.shares[3], mine.lucky.includes(x.guest) ? 10 : 5, x.month); }); // the month: 10, or 5 when it works against this person
  assert.notEqual(past[1].recipe.seed, r.seed);
  assert.equal((await c('GET', '/api/music?m=1999-01')).data.month, mine.month); // months outside the wall fall back to this month
});

test('Lucky Map: places lie in the lucky directions from the home city; members get them all and the days, others one place and the city that suits them best', async () => {
  // directions are compass ones (a constant heading), so due east stays east across the date line; distances are great-circle
  assert.equal(Math.round(bearing({ lat: 0, lng: 0 }, { lat: 0, lng: 10 })), 90);
  assert.equal(Math.round(bearing({ lat: 0, lng: 170 }, { lat: 0, lng: -170 })), 90);
  assert.equal(Math.round(bearing({ lat: 10, lng: 0 }, { lat: 20, lng: 0 })), 0);
  const sh = placeForZone('Asia/Shanghai'), tokyo = searchPlaces('tokyo')[0];
  assert.equal(sh.n, 'Shanghai'); assert.equal(placeForZone('Nowhere/At_All'), null); assert.equal(placeForZone('constructor'), null);
  assert.ok(Math.abs(distance(sh, tokyo) - 1760) < 30); assert.ok(Math.abs(bearing(sh, tokyo) - 74) < 3);
  assert.equal(searchPlaces('上海')[0].id, sh.id); assert.equal(searchPlaces('são paulo')[0].n, searchPlaces('sao paulo')[0].n); assert.deepEqual(searchPlaces('   '), []);

  const c = client(usBase);
  await c('POST', '/api/auth/register', { username: 'map@example.com', password: 'map-pass1', agree: true, birth });
  assert.equal((await c('GET', '/api/map')).data.home.guessed, true);
  // choosing where you set off from
  const hits = (await c('GET', '/api/places?q=shangh')).data.list;
  assert.equal(hits[0].id, sh.id);
  assert.equal((await c('PUT', '/api/map/home', { id: 1 })).status, 400);
  assert.equal((await c('PUT', '/api/map/home', { id: sh.id })).status, 200);
  // without membership: the directions, how many places there are, one of them in full, and the one city that suits them best
  const free = (await c('GET', '/api/map')).data;
  assert.equal(free.full, false); assert.equal(free.home.id, sh.id); assert.equal(free.home.guessed, false); assert.equal(free.dirs[0].rank, 0);
  assert.equal(free.best, undefined); assert.equal(free.months, undefined);
  for (const b of free.bands) { assert.equal(b.places, undefined); assert.equal(typeof b.count, 'number'); assert.equal(b.dots, undefined); } // how many, never where
  assert.ok(free.guide.live[0].n && free.guide.live[0].score >= 68); assert.equal(free.guide.live.length, 1); assert.deepEqual(free.guide.care, []);
  assert.ok(free.sample.n && free.sample.score >= 18);
  for (const id of [free.guide.live[0].id, free.sample.id]) assert.ok((await c('GET', '/api/map/city?id=' + id)).data.city.score >= 18, 'these two open in full');
  usDb.run("UPDATE users SET member_until = '2999-01-01T00:00:00.000Z' WHERE username = 'map@example.com'");
  const mine = (await c('GET', '/api/map')).data;
  assert.equal(mine.full, true); assert.equal(mine.home.id, sh.id);
  // every place is inside one of the directions (22.5° either side), inside its band, named, scored, and never the home city or a repeat
  const seen = new Set();
  for (const b of mine.bands) for (const p of b.places) {
    assert.ok(mine.dirs.some((d) => d.deg === p.dir && d.el === p.el && d.rank === p.rank && Math.abs(((p.deg - d.deg + 540) % 360) - 180) <= 23), `${p.n} at ${p.deg}°`);
    assert.ok(p.km >= b.min - 1 && p.km <= b.max, `${p.n} at ${p.km} km`); assert.ok(p.n); assert.notEqual(p.id, sh.id);
    assert.ok(p.score >= 18 && p.score <= 99); assert.equal(p.els.reduce((x, y) => x + y, 0), 100);
    assert.ok(!seen.has(p.id)); seen.add(p.id);
  }
  assert.ok(seen.size >= 4);
  // the teaser counted the same places, and its example is one of them
  assert.equal(free.bands.reduce((n, b) => n + b.count, 0), seen.size); assert.ok(seen.has(free.sample.id));
  assert.equal(mine.months.length, 12); assert.ok(mine.best.length >= 1 && mine.best.length <= 3);
  for (const d of mine.best) assert.match(d.date, /^\d{4}-\d{2}-\d{2}$/);
  for (const m of mine.months) for (const d of m.days) assert.ok(d >= 1 && d <= 31);
});

test('Lucky Map: a city has its own elements (climate, land, water) and a match with you; only members see the match for other cities', async () => {
  const of = (q) => PLACES.find((p) => p.id === searchPlaces(q)[0].id), top = (p) => { const e = cityElements(p).els; return e.indexOf(Math.max(...e)); };
  // elements: 0 wood, 1 fire, 2 earth, 3 metal, 4 water. Each city's shares add up to 100
  for (const p of PLACES) assert.equal(cityElements(p).els.reduce((a, b) => a + b, 0), 100, p.n);
  // a well-known city is read first by the life people lead there (finance, trade…), then by its climate, land and water: Singapore is water and metal, with some wood from its greenery, not fire
  assert.equal(top(of('singapore')), 4); { const sg = cityElements(of('singapore')).els; assert.ok(sg[4] > sg[3] && sg[3] >= 30 && sg[0] >= 10 && sg[1] < 20, String(sg)); } assert.equal(top(of('lhasa')), 2); assert.equal(top(of('las vegas')), 1); assert.equal(top(of('phoenix')), 3);
  assert.deepEqual(['shanghai', 'lhasa', 'singapore', 'harbin', 'phoenix'].map((q) => cityElements(of(q)).icon), ['wave', 'mountain', 'palm', 'river', 'desert']);
  assert.deepEqual(cityElements(of('shanghai')).why.map((w) => `${w[0]}:${w[1]}`), ['life:finance', 'life:trade', 'life:show', 'climate:humid', 'green:leafy', 'water:sea+river']);
  assert.deepEqual(cityElements(of('lhasa')).why.at(-1), ['land', 'plateau', [3, 2], 3651]);
  // the match: someone lucky in water and metal and drained by earth and fire fits Harbin (water and metal) far better than Chengdu (wood, fire and earth);
  // swap the lists and it turns around. A city in the main lucky direction gets a little more than the same city would elsewhere
  const sh = of('shanghai'), harbin = of('harbin'), chengdu = of('chengdu'), dirs = dirsOf([4, 3]);
  const a = cityMatch(harbin, sh, [4, 3], [2, 1], dirs), b = cityMatch(chengdu, sh, [4, 3], [2, 1], dirs);
  assert.ok(a.score >= b.score + 30, `${a.score} vs ${b.score}`);
  assert.ok(cityMatch(chengdu, sh, [2, 1], [4, 3], dirsOf([2, 1])).score > cityMatch(harbin, sh, [2, 1], [4, 3], dirsOf([2, 1])).score + 20);
  assert.deepEqual(a.dir, { el: 4, rank: 0, deg: 0 }); assert.equal(a.score, cityMatch(harbin, sh, [4, 3], [2, 1], []).score + 10);
  assert.ok(a.good.some((x) => x[0] === 4)); assert.ok(a.good.every((x) => [4, 3].includes(x[0]))); assert.ok(b.bad.some((x) => x[0] === 1)); assert.ok(b.bad.every((x) => [2, 1].includes(x[0])));
  // the score comes with its sum, line by line, and the lines add up to it
  for (const x of [a, b]) { assert.equal(x.sum.base + x.sum.parts.reduce((n, r) => n + r[3], 0) + x.sum.dir, x.sum.total); assert.equal(x.score, Math.max(18, Math.min(99, x.sum.total))); }
  assert.equal(a.sum.dir, 10);
  assert.equal(cityMatch(sh, sh, [4, 3], [2, 1], dirs).km, 0); assert.equal(cityMatch(sh, sh, [4, 3], [2, 1], dirs).dir, null);

  const c = client(usBase);
  await c('POST', '/api/auth/register', { username: 'city@example.com', password: 'city-pass1', agree: true, birth });
  await c('PUT', '/api/map/home', { id: sh.id });
  assert.equal((await c('POST', '/api/map/cities', { id: 1 })).status, 400);
  // not a member: your own city in full, another city without its score
  const t1 = (await c('POST', '/api/map/cities', { id: harbin.id })).data.city;
  assert.equal(t1.locked, true); assert.equal(t1.score, undefined); assert.equal(t1.sum, undefined); assert.equal(t1.good, undefined); assert.equal(t1.els.reduce((x, y) => x + y, 0), 100);
  assert.equal((await c('GET', `/api/map/city?id=${chengdu.id}`)).data.city.locked, true); assert.ok((await c('GET', `/api/map/city?id=${sh.id}`)).data.city.score >= 18); // looking doesn't add it
  const free = (await c('GET', '/api/map')).data;
  assert.equal(free.mine.id, sh.id); assert.ok(free.mine.score >= 18); assert.deepEqual(free.cities.map((x) => [x.id, x.locked, x.score]), [[harbin.id, true, undefined]]);
  // a few well-known cities to try: named, and never the home city or one already kept
  assert.ok(free.ideas.length >= 4 && free.ideas.every((x) => x.n && x.id !== sh.id && x.id !== harbin.id));
  usDb.run("UPDATE users SET member_until = '2999-01-01T00:00:00.000Z' WHERE username = 'city@example.com'");
  // a member: scores for all; the newest first, adding one again moves it to the front, the home city isn't listed twice, and at most 12 are kept
  assert.ok((await c('POST', '/api/map/cities', { id: chengdu.id })).data.city.score >= 18);
  await c('POST', '/api/map/cities', { id: harbin.id }); await c('POST', '/api/map/cities', { id: sh.id });
  assert.deepEqual((await c('GET', '/api/map')).data.cities.map((x) => x.id), [harbin.id, chengdu.id]);
  assert.equal((await c('DELETE', `/api/map/cities/${harbin.id}`)).status, 200); await c('DELETE', `/api/map/cities/${sh.id}`);
  assert.deepEqual((await c('GET', '/api/map')).data.cities.map((x) => x.id), [chengdu.id]);
  for (const p of PLACES.slice(100, 115)) await c('POST', '/api/map/cities', { id: p.id });
  assert.equal((await c('GET', '/api/map')).data.cities.length, 12);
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
