// 桌面小组件的数据：访客按生日、已登录按锁屏同一个只读令牌；内容要和 Today 页的同一天一致
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const db = openDb(':memory:');
const server = createServer({ db, alipay: null, env: { BASE_PATH: '/', US_EDITION: '1', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', MEMBER_FOR_ALL: '1', DAY_TZ: 'America/Chicago' } });
let base, cookie = '';
before(async () => { await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { await new Promise((r) => server.close(r)); db.close(); });
const c = async (method, path, body, jar = true) => {
  const r = await fetch(base + path, { method, headers: { ...(jar && cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc && jar) cookie = sc.split(';')[0];
  return { status: r.status, data: await r.json().catch(() => null) };
};
const birth = { date: '1992-03-14', time: '08:00', cal: 'solar' };
const tz = 'America/Chicago';
const todayIn = (z) => new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

function shape(d) {
  assert.equal(d.v, 1);
  assert.equal(d.days.length, 8);
  assert.equal(d.days[0].date, d.today);
  for (const x of d.days) {
    assert.ok(x.score >= 0 && x.score <= 100 && x.level >= 1 && x.level <= 5);
    assert.ok(['full', 'half', 'low'].includes(x.cup));
    assert.equal(x.hours.length, 12);
    assert.deepEqual(x.hours.map((h) => h.start), [23, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21]);
    assert.ok(x.best.start >= 7 && x.best.start <= 19 && x.easy.start >= 7 && x.easy.start <= 19);
    assert.ok(x.title && x.do.length && x.dont.length && x.sign.slug && x.sign.name);
  }
  assert.ok(d.words.best && d.words.windDown && d.cups.full);
}

test('a guest gets 8 days for the birthday they entered; nothing is stored', async () => {
  const before = db.get('SELECT count(*) n FROM users').n;
  const r = await c('POST', '/api/us/widget-data', { birth, tz, lang: 'en' }, false);
  assert.equal(r.status, 200);
  shape(r.data);
  assert.equal(r.data.today, todayIn(tz));
  assert.equal(r.data.you.name, 'Winter Garden');
  assert.equal(db.get('SELECT count(*) n FROM users').n, before);
  assert.equal((await c('POST', '/api/us/widget-data', { tz }, false)).status, 400);
  // the same birthday reads in Chinese when asked
  const zh = await c('POST', '/api/us/widget-data', { birth, tz, lang: 'zh' }, false);
  assert.equal(zh.data.you.name, '冬日花园');
  assert.equal(zh.data.words.best, '好时段');
});

test('signed in: the read-only lock screen token gives the same days as Today, and stops working once reset', async () => {
  assert.equal((await c('POST', '/api/auth/register', { username: 'widget@example.com', password: 'password123', agree: true, birth })).status, 200);
  const pushed = await c('POST', '/api/us/widget-data', { tz });
  shape(pushed.data);
  const { token } = (await c('GET', '/api/us/wallpaper-link')).data;
  const got = await c('GET', `/api/us/widget/${token}?tz=${encodeURIComponent(tz)}`, null, false);
  assert.equal(got.status, 200);
  assert.deepEqual(got.data.days, pushed.data.days);
  // matches the Today page for that day
  const day = (await c('GET', '/api/today?date=' + got.data.today)).data;
  const t = day.day || day;
  assert.equal(got.data.days[0].score, t.score);
  assert.equal(got.data.days[0].level, t.level.k);
  // a reset link cuts the widget off too
  const reset = await c('POST', '/api/us/wallpaper-link/reset', {});
  assert.equal(reset.status, 200, JSON.stringify(reset.data));
  assert.notEqual(reset.data.token, token);
  assert.equal((await c('GET', `/api/us/widget/${token}`, null, false)).status, 404);
  assert.equal((await c('GET', '/api/us/widget/short', null, false)).status, 404);
});
