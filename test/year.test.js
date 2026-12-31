// My 2027: one of ten cards by birthday, twelve months compared only with your own year, the best days for members
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const db = openDb(':memory:');
const server = createServer({ db, alipay: null, env: { BASE_PATH: '/', US_EDITION: '1', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1' } });
let base, cookie = '';
before(async () => { await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { await new Promise((r) => server.close(r)); });
const c = async (method, path, body) => {
  const r = await fetch(base + path, { method, headers: { cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const set = r.headers.getSetCookie?.() || []; if (set.length) cookie = set.map((x) => x.split(';')[0]).join('; ');
  return { status: r.status, data: await r.json().catch(() => null) };
};
const birth = { date: '1988-06-15', time: '08:00', gender: '女' };

test('a guest gets a card and twelve months, three smooth and two slow, without the best days', async () => {
  const { status, data } = await c('POST', '/api/us/guest/year', { birth });
  assert.equal(status, 200); assert.equal(data.y, 2027); assert.equal(data.ten, '七杀'); assert.ok(data.xi.length && data.ji.length && Number.isInteger(data.n)); assert.equal(data.months.length, 12);
  assert.equal(data.months.filter((m) => m.tag === 'good').length, 3); assert.equal(data.months.filter((m) => m.tag === 'slow').length, 2);
  assert.ok(data.months.every((m) => m.v >= 0 && m.v <= 100 && !m.best));
  assert.equal(Math.max(...data.months.map((m) => m.v)), 100); assert.equal(Math.min(...data.months.map((m) => m.v)), 0);
});
test('ten day stems, ten different cards', async () => {
  const got = new Set();
  for (let i = 1; i <= 10; i++) got.add((await c('POST', '/api/us/guest/year', { birth: { date: `1990-03-${String(i).padStart(2, '0')}` } })).data.ten);
  assert.equal(got.size, 10);
});
test('the best day of each month is for members only', async () => {
  assert.equal((await c('GET', '/api/year')).status, 401);
  await c('POST', '/api/auth/register', { username: 'year@example.com', password: 'Passw0rd!x', agree: true, birth });
  assert.ok((await c('GET', '/api/year')).data.months.every((m) => !m.best));
  db.run('UPDATE users SET member_until = ?', new Date(Date.now() + 864e5).toISOString());
  const { data } = await c('GET', '/api/year');
  assert.ok(data.months.every((m) => m.best.startsWith(`2027-${String(m.m).padStart(2, '0')}-`)));
});
test('the landing page carries the draw: same year as the page itself, words filled in, gone when the year is no longer new', async () => {
  const { landingHtml, DRAW } = await import('../public/us/js/landing.js'), js = fs.readFileSync(new URL('../public/us/js/yearcard.js', import.meta.url), 'utf8');
  assert.match(js, new RegExp(`YEAR = ${DRAW.year};`)); assert.equal(DRAW.until, `${DRAW.year}-03-01`);
  const x = { natureArt: 'art/nature/jimao-v1.webp', name: 'x', slug: 'x' }, now = Date.now, page = (d) => { Date.now = () => Date.parse(d); try { return landingHtml({ pillars: [] }, x); } finally { Date.now = now; } };
  assert.match(page('2027-01-05'), /id="ldDraw" href="#\/year" aria-label="Will 2027 be good to you\?"/); assert.doesNotMatch(page('2027-01-05'), /\{y\}/);
  assert.doesNotMatch(page('2027-03-02'), /ldDraw/);
});
test('a shared card opens with its own picture and leads to your own card', async () => {
  const src = fs.readFileSync(new URL('../public/us/js/year.js', import.meta.url), 'utf8'), keys = [...src.matchAll(/^ {2}..: \['([a-z]+)', 'The /gm)].map((m) => m[1]);
  assert.equal(keys.length, 10);
  const small = fs.readFileSync(new URL('../public/us/js/yearcard.js', import.meta.url), 'utf8'), pair = /(..): \['([a-z]+)', '(The [^']+)'/g; // Today's line names the same card as the page
  assert.deepEqual([...small.matchAll(pair)].map((m) => m.slice(1, 4)), [...src.matchAll(pair)].map((m) => m.slice(1, 4)));
  for (const k of keys) {
    const html = await (await fetch(`${base}/s/2027-${k}`)).text();
    assert.match(html, new RegExp(`art/year/og-${k}\\.jpg`)); assert.match(html, new RegExp(`#/year\\?c=${k}`));
    for (const f of [`${k}.webp`, `og-${k}.jpg`, `s-${k}.webp`]) assert.ok(fs.existsSync(new URL(`../public/us/art/year/${f}`, import.meta.url)), f);
  }
  assert.match(src, /shareLink\(`s\//); assert.match(src, /encodeURIComponent\(`s\//); // the US site's Caddy only lets listed paths through; /s/ is one of them
  assert.equal((await fetch(`${base}/s/2027-nothing`)).status, 404);
  assert.equal((await fetch(`${base}/api/qr.svg?p=s/2027-climber`)).status, 200);
});
