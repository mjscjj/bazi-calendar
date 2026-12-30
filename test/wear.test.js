// 今天穿什么：每个人、每种天气、每个场合都有图；天气问得到用真的，问不到就估
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';
import { summary, guess, bandOf } from '../server/wear.js';

const ART = new URL('../public/us/art/wear/', import.meta.url), SRC = fs.readFileSync(new URL('../public/us/js/wear.js', import.meta.url), 'utf8');
const PAIRS = ['sm', 'mh', 'hs', 'jt', 'js', 'mt', 'hj', 'jm', 'ts', 'sh'];
const hours = (from, n, f) => Array.from({ length: n }, (_, i) => ({ time: new Date(from + i * 3600000).toISOString(), data: { instant: { details: { air_temperature: f(i).c } }, next_1_hours: { summary: { symbol_code: f(i).s || 'cloudy' }, details: { precipitation_amount: f(i).mm || 0 } } } }));

let server, base, db, sky, hits = [], sick = false, n = 0;
before(async () => {
  sky = http.createServer((q, r) => { hits.push([q.url, q.headers]); if (sick) { r.writeHead(500); return r.end(); } r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ properties: { timeseries: hours(Math.floor(Date.now() / 3600000) * 3600000, 48, () => ({ c: 25, mm: 1 })) } })); });
  await new Promise((ok) => sky.listen(0, '127.0.0.1', ok));
  db = openDb(':memory:'); server = createServer({ db, env: { BASE_PATH: '', COOKIE_SECURE: '0', DAY_TZ: 'America/Chicago', WEATHER_UA: 'test', WEATHER_URL: `http://127.0.0.1:${sky.address().port}/w` }, log: { info() {}, error() {} } });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok)); base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); sky.close(); });
const CITY = { 'Asia/Singapore': '新加坡', 'America/New_York': 'New York' };
async function join(tz) {
  let cookie = ''; const ip = `10.8.0.${++n}`, name = 'wear' + n;
  const c = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, 'X-TZ': c.tz || tz, cookie }, body: body && JSON.stringify(body) }); const set = r.headers.getSetCookie(); if (set.length) cookie = set.map((x) => x.split(';')[0]).join('; '); return { status: r.status, data: await r.json() }; };
  assert.equal((await c('POST', '/api/auth/register', { username: name, password: '12345678', agree: true, birth: { date: '1988-06-15', time: '08:00', gender: '女' } })).status, 200);
  if (CITY[tz]) { const id = (await c('GET', '/api/places?q=' + encodeURIComponent(CITY[tz]))).data.list[0].id; assert.equal((await c('PUT', '/api/wear/city', { id })).status, 200); }
  return { c, uid: db.get('SELECT id FROM users WHERE username = ?', name).id };
}

test('十种风格 × 三个场合 × 三种天气 × 两套 × 女装男装，图和染色的位置都在；配饰也在', () => {
  for (const p of PAIRS) for (const k of ['work', 'easy', 'date']) for (const b of ['cold', 'cool', 'hot']) for (const v of ['', '2']) for (const m of ['', '-m']) for (const x of ['.webp', '.m.webp']) assert.ok(fs.existsSync(new URL(`${p}-${k}-${b}${v}${m}${x}`, ART)), `${p}-${k}-${b}${v}${m}${x}`);
  const items = [...SRC.match(/const ITEM = \{(.+?)\};/)[1].matchAll(/(\w+):/g)].map((x) => x[1]); assert.equal(items.length, 14);
  for (const i of items) for (const x of ['.webp', '.m.webp']) assert.ok(fs.existsSync(new URL(`x-${i}${x}`, ART)), i);
});

test('天气：只看今天白天剩下的钟点，晚上看接下来 12 小时；估的时候南北半球相反', () => {
  const at = Date.parse('2026-12-30T01:00:00Z'); // 上海早上 9 点
  const day = summary(hours(at, 40, (i) => ({ c: i < 13 ? 3 + i / 2 : -20, s: 'fair_day' })), 'Asia/Shanghai', at);
  assert.deepEqual(day, { band: 'cold', lo: 3, hi: 9, rain: false, sky: 'sun' });
  const night = summary(hours(at + 13 * 3600000, 30, () => ({ c: 15, mm: 0.3 })), 'Asia/Shanghai', at + 13 * 3600000);
  assert.deepEqual([night.band, night.rain, night.sky], ['cool', true, 'rain']);
  assert.equal(summary([], 'Asia/Shanghai', at), null);
  assert.deepEqual([[31.2, 1], [31.2, 7], [1.3, 12], [40.7, 1], [-33.9, 1], [-33.9, 7]].map(([l, m]) => bandOf(guess(l, m))), ['cold', 'hot', 'hot', 'cold', 'hot', 'cool']);
});

test('同一座城市只问一次，只发经纬度；问不到就估冷热，不给度数', async () => {
  const a = await join('Asia/Singapore'), b = await join('Asia/Singapore'); hits = [];
  const [x, y] = await Promise.all([a.c('GET', '/api/wear'), b.c('GET', '/api/wear')]);
  assert.equal(hits.length, 1); assert.match(hits[0][0], /^\/w\?lat=-?\d+\.\d\d&lon=-?\d+\.\d\d$/); assert.equal(hits[0][1].cookie, undefined); assert.equal(hits[0][1]['user-agent'], 'test');
  assert.deepEqual([x.data.real, x.data.lo, x.data.band, x.data.rain, x.data.city.n], [true, 25, 'hot', true, 'Singapore']); assert.deepEqual(x.data, y.data);
  sick = true; const c = await join('America/New_York'), z = await c.c('GET', '/api/wear'); sick = false;
  assert.equal(z.data.real, false); assert.equal(z.data.lo, undefined); assert.ok(['cold', 'cool', 'hot'].includes(z.data.band));
});

test('没选过城市：不猜，不问天气，给几座本国的大城市让他选', async () => {
  const { c } = await join('America/Chicago'); hits = [];
  const r = (await c('GET', '/api/wear')).data;
  assert.equal(r.city, null); assert.equal(r.band, undefined); assert.equal(hits.length, 0); assert.ok(r.cities.length === 8 && r.cities.every((x) => x.cc === 'US' && x.id));
});

test('去旅行：手机换了时区就再问一次，选了当地的城市就按当地天气；常住的城市不变；回来也会问', async () => {
  const { c, uid } = await join('Asia/Singapore'), home = db.get('SELECT home_place h FROM users WHERE id = ?', uid).h, get = async () => (await c('GET', '/api/wear')).data;
  assert.equal((await get()).city.n, 'Singapore');
  c.tz = 'Europe/London'; let r = await get(); assert.deepEqual([r.city, r.moved, r.cities[0].n, r.cities[1].n], [null, true, 'Singapore', 'London']);
  hits = []; assert.equal((await c('PUT', '/api/wear/city', { id: r.cities[1].id })).status, 200);
  r = await get(); assert.equal(r.city.n, 'London'); assert.match(hits[0][0], /lat=51\.5/); assert.equal(db.get('SELECT home_place h FROM users WHERE id = ?', uid).h, home);
  c.tz = 'Asia/Singapore'; r = await get(); assert.deepEqual([r.moved, r.cities.map((x) => x.n)], [true, ['London', 'Singapore']]);
  assert.equal((await c('PUT', '/api/wear/city', { id: home })).status, 200); assert.equal((await get()).city.n, 'Singapore');
});
