// Flow Day (US): plans keep long activity names and only upcoming plans count toward the limit; an existing account that
// signs in from a friend's invite link gets connected; your own invite link says so; the Oracle reads Spanish and Traditional
// Chinese questions; the calendar feed starts the day before (so people west of DAY_TZ still have today in the evening)
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';
import { loadContent, makeContent } from '../server/content.js';

const db = openDb(':memory:');
const server = createServer({ db, alipay: null, log: { info() {}, error() {} }, env: { BASE_PATH: '/', US_EDITION: '1', MEMBER_FOR_ALL: '1', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1' } });
let base, ipSeq = 0;
before(async () => { await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { await new Promise((r) => server.close(r)); db.close(); });
const birth = { date: '1992-03-14', cal: 'solar' };
function browser() {
  let cookie = ''; const ip = `10.7.0.${++ipSeq}`;
  return async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { cookie, 'X-Forwarded-For': ip, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, data: await r.json().catch(() => null) };
  };
}

test('a plan keeps a long activity name, and past plans do not count toward the 50', async () => {
  const c = browser();
  assert.equal((await c('POST', '/api/auth/register', { username: 'plans@example.com', password: 'password123', agree: true, birth })).status, 200);
  const long = await c('POST', '/api/plans', { name: 'A party or get-together', type: '聚会', date: '2099-1-2' });
  assert.equal(long.status, 200);
  assert.equal(long.data.plan.name, 'A party or get-together');
  assert.equal((await c('POST', '/api/plans', { name: 'Un compromiso o propuesta de matrimonio', type: '订婚', date: '2099-1-3' })).status, 200);
  // 60 plans that are already over: they don't show and can't be deleted, so they must not block new ones
  const uid = db.get("SELECT id FROM users WHERE username = 'plans@example.com'").id;
  for (let i = 1; i <= 60; i++) db.run('INSERT INTO plans(user_id, name, type, date, created_at) VALUES(?,?,?,?,?)', uid, 'old', '出行', `2020-1-${(i % 28) + 1}`, new Date().toISOString());
  assert.equal((await c('POST', '/api/plans', { name: 'Trip', type: '出行', date: '2099-2-1' })).status, 200);
  // upcoming ones still have a limit
  for (let i = 0; i < 47; i++) db.run('INSERT INTO plans(user_id, name, type, date, created_at) VALUES(?,?,?,?,?)', uid, 'soon', '出行', '2099-3-1', new Date().toISOString());
  const full = await c('POST', '/api/plans', { name: 'One more', type: '出行', date: '2099-4-1' });
  assert.equal(full.status, 400);
  assert.match(full.data.message, /计划太多/);
});

test('an existing account that signs in from a friend\'s invite link becomes their friend; the anonymous "opened" card goes', async () => {
  const alice = browser(), bob = browser(), anonId = 'anon-bob-phone';
  assert.equal((await alice('POST', '/api/auth/register', { username: 'alice@example.com', password: 'password123', agree: true, nickname: 'Alice', birth })).status, 200);
  const code = (await alice('GET', '/api/me/invite')).data.code;
  assert.equal((await browser()('POST', '/api/auth/register', { username: 'bob@example.com', password: 'password123', agree: true, nickname: 'Bob', birth: { date: '1990-07-04' } })).status, 200);
  // Bob, signed out on a new phone, opens Alice's link and sees their painting as a guest
  assert.equal((await bob('POST', '/api/pair', { code, birth: { date: '1990-07-04' }, anonId })).status, 200);
  assert.equal((await alice('GET', '/api/friends')).data.opened.length, 1);
  // then signs in with his existing account
  assert.equal((await bob('POST', '/api/auth/login', { username: 'bob@example.com', password: 'password123', invite: code, anonId })).status, 200);
  const f = (await alice('GET', '/api/friends')).data;
  assert.deepEqual(f.list.map((x) => x.name), ['Bob']);
  assert.equal(f.opened.length, 0);
  assert.deepEqual((await bob('GET', '/api/friends')).data.list.map((x) => x.name), ['Alice']);
  // a wrong or own code at sign-in never blocks signing in
  assert.equal((await browser()('POST', '/api/auth/login', { username: 'alice@example.com', password: 'password123', invite: code })).status, 200);
  assert.equal((await browser()('POST', '/api/auth/login', { username: 'alice@example.com', password: 'password123', invite: 'ZZZZZ' })).status, 200);
  // opening your own link: a clear message, not "expired"
  const own = await alice('POST', '/api/friends/link', { code });
  assert.equal(own.status, 400);
  assert.match(own.data.message, /自己的邀请链接/);
});

test('the Oracle finds the topic of Spanish, Traditional Chinese and study questions', () => {
  const C = makeContent(loadContent());
  const cases = { '¿Acepto el nuevo trabajo?': 'work', '¿Esta relación avanzará?': 'love', '¿Debería mudarme este año?': 'move', '¿Es una buena inversión?': 'money',
    '¿Cómo me reconcilio con un amigo?': 'dispute', '¿Dónde lo dejé?': 'find', '我的財運如何': 'money', '最近戀愛順利嗎': 'love', '該不該離職': 'work',
    'Will I pass my exam?': 'work', 'How is my luck this month?': 'self', '我这个月运势怎么样': 'self', '工作顺利吗': 'work' };
  for (const [q, want] of Object.entries(cases)) assert.equal(C.lotTopicOf(q), want, q);
});

test('the calendar feed starts with yesterday, so today is still there late in the evening west of DAY_TZ', async () => {
  const c = browser();
  assert.equal((await c('POST', '/api/auth/register', { username: 'feed@example.com', password: 'password123', agree: true, birth })).status, 200);
  const path = new URL((await c('GET', '/api/me/calendar-feed')).data.url).pathname;
  const ics = await (await fetch(base + path)).text();
  const days = [...ics.matchAll(/UID:day-(\d{8})-/g)].map((m) => m[1]);
  assert.equal(days.length, 61);
  const d = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
  const now = Date.now();
  assert.ok(d(days[0]) < now - 12 * 3600e3 && d(days[1]) <= now + 14 * 3600e3, `starts the day before today: ${days[0]}`);
});
