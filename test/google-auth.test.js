// 用 Google 登录：新用户带着测过的生日建号、老邮箱账号直接进、没账号也没生日时回首页、取消和伪造的回跳不登录。
// Google 的换身份接口用假的 fetch 代替。
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const CLIENT = 'test-client.apps.googleusercontent.com';
const people = new Map(); // 授权码 → Google 账号
const idToken = (c) => ['x', Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENT, exp: Date.now() / 1000 + 600, email_verified: true, ...c })).toString('base64url'), 'sig'].join('.');
const fakeFetch = async (url, opts) => {
  if (!String(url).startsWith('https://oauth2.googleapis.com/token')) return globalThis.fetch(url, opts);
  const code = new URLSearchParams(opts.body).get('code'), who = people.get(code);
  return new Response(JSON.stringify(who ? { id_token: idToken(who) } : { error: 'invalid_grant' }), { status: who ? 200 : 400 });
};
const db = openDb(':memory:');
const server = createServer({ db, alipay: null, fetch: fakeFetch, log: { info() {}, error() {} },
  env: { BASE_PATH: '/', US_EDITION: '1', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', GOOGLE_CLIENT_ID: CLIENT, GOOGLE_CLIENT_SECRET: 's' } });
let base, ipSeq = 0;
before(async () => { await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { await new Promise((r) => server.close(r)); db.close(); });

function browser() {
  const jar = new Map(), ip = `10.9.0.${++ipSeq}`;
  const req = async (method, path, body) => {
    const r = await fetch(base + path, { method, redirect: 'manual', headers: { 'X-Forwarded-For': ip, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'), i = kv.indexOf('='), k = kv.slice(0, i), v = kv.slice(i + 1); if (v) jar.set(k, v); else jar.delete(k); }
    return r;
  };
  // 点「用 Google 继续」→ 在 Google 选了账号 → 跳回来；返回最终跳到的地址
  const google = async (who, start = {}) => {
    const { url } = await (await req('POST', '/api/auth/google/start', start)).json();
    const u = new URL(url), code = 'c' + Math.random();
    assert.equal(u.searchParams.get('redirect_uri'), 'https://flowday.mindflow.zone/api/auth/google/callback');
    people.set(code, who);
    const r = await req('GET', `/api/auth/google/callback?code=${code}&state=${u.searchParams.get('state')}`);
    assert.equal(r.status, 302);
    return r.headers.get('location');
  };
  const me = async () => (await (await req('GET', '/api/me')).json());
  return { req, google, me };
}
const birth = { date: '1994-06-02', cal: 'solar' };

test('the button shows only when Google is set up, and a new Google user gets an account with the birthday they found', async () => {
  const b = browser();
  assert.equal((await b.me()).google, true);
  assert.equal(await b.google({ sub: 'g1', email: 'New@Gmail.com' }, { birth, agree: true, lang: 'zh', next: '#/friends' }), '/?auth=new#/friends');
  const m = await b.me();
  assert.equal(m.user.username, 'new@gmail.com');
  assert.equal(m.user.birth.date, '1994-06-02');
  assert.equal(m.user.lang, 'zh');
  assert.equal(m.user.hasPassword, false);
  // no password: email sign-in explains, and deleting the account asks for the email instead
  const pw = await (await b.req('POST', '/api/auth/login', { username: 'new@gmail.com', password: 'whatever1' })).json();
  assert.match(pw.message, /Google/);
  assert.equal((await b.req('POST', '/api/me/delete', { email: 'other@gmail.com' })).status, 400);
  // the second time, the same Google account signs straight in
  const b2 = browser();
  assert.equal(await b2.google({ sub: 'g1', email: 'new@gmail.com' }), '/?auth=ok#/today');
  assert.equal((await b2.me()).user.username, 'new@gmail.com');
  assert.equal((await b.req('POST', '/api/me/delete', { email: 'NEW@gmail.com' })).status, 200);
  assert.equal(db.get("SELECT COUNT(*) n FROM oauth_links").n, 0);
});

test('an email account signs in with Google of the same address, without a second account', async () => {
  const b = browser();
  assert.equal((await b.req('POST', '/api/auth/register', { username: 'old@example.com', password: 'password123', agree: true, birth })).status, 200);
  await b.req('POST', '/api/auth/logout', {});
  assert.equal(await b.google({ sub: 'g2', email: 'old@example.com' }, { birth: { date: '2001-01-01' }, agree: true }), '/?auth=ok#/today');
  const m = await b.me();
  assert.equal(m.user.username, 'old@example.com');
  assert.equal(m.user.birth.date, '1994-06-02'); // the account's own birthday, not the one on this phone
  assert.equal(m.user.hasPassword, true);
  assert.equal(db.get("SELECT COUNT(*) n FROM users WHERE username = 'old@example.com'").n, 1);
});

test('no account and no birthday yet: back to the start; under 13: no account', async () => {
  assert.equal(await browser().google({ sub: 'g3', email: 'nobody@gmail.com' }), '/?auth=noaccount#/');
  assert.equal(await browser().google({ sub: 'g4', email: 'kid@gmail.com' }, { birth: { date: '2020-05-05' }, agree: true }), '/?auth=young#/');
  assert.equal(db.get("SELECT COUNT(*) n FROM users WHERE username IN ('nobody@gmail.com','kid@gmail.com')").n, 0);
});

test('cancelling, a reused or foreign state, and an unverified email do not sign in', async () => {
  const b = browser();
  const { url } = await (await b.req('POST', '/api/auth/google/start', { birth, agree: true })).json();
  const state = new URL(url).searchParams.get('state');
  // another browser can't finish this login (no matching cookie)
  people.set('x1', { sub: 'g5', email: 'x@gmail.com' });
  assert.equal((await browser().req('GET', `/api/auth/google/callback?code=x1&state=${state}`)).headers.get('location'), '/?auth=fail#/signin');
  assert.equal((await b.req('GET', `/api/auth/google/callback?code=x1&state=${state}`)).headers.get('location'), '/?auth=fail#/signin'); // used once already
  assert.equal((await b.req('GET', '/api/auth/google/callback?error=access_denied&state=zzz')).headers.get('location'), '/?auth=cancel#/signin');
  assert.equal(await b.google({ sub: 'g6', email: 'unverified@gmail.com', email_verified: false }, { birth, agree: true }), '/?auth=fail#/signin');
  assert.equal((await b.me()).user, null);
});

test('without Google keys there is no button and no start', async () => {
  const s2 = createServer({ db: openDb(':memory:'), alipay: null, env: { BASE_PATH: '/', US_EDITION: '1', COOKIE_SECURE: '0' } });
  await new Promise((r) => s2.listen(0, '127.0.0.1', r));
  const b2 = `http://127.0.0.1:${s2.address().port}`;
  assert.equal((await (await fetch(b2 + '/api/me')).json()).google, false);
  assert.equal((await fetch(b2 + '/api/auth/google/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404);
  await new Promise((r) => s2.close(r));
});
