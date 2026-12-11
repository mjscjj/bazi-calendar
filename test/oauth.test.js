// 用 Google / Apple 登录：新用户带着测过的生日建号、老邮箱账号直接进、没账号也没生日时回首页、取消和伪造的回跳不登录。
// Google 的换身份接口用假的 fetch 代替。
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const CLIENT = 'test-client.apps.googleusercontent.com';
const people = new Map(); // 授权码 → Google 账号
const apples = new Map(); // 授权码 → Apple 账号
const appleKey = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const APPLE = { APPLE_SERVICES_ID: 'zone.example.web', APPLE_TEAM_ID: 'TEAM123456', APPLE_KEY_ID: 'KEY1234567', APPLE_PRIVATE_KEY: appleKey.privateKey.export({ type: 'pkcs8', format: 'pem' }).replace(/\n/g, '\\n') };
const idToken = (c) => ['x', Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENT, exp: Date.now() / 1000 + 600, email_verified: true, ...c })).toString('base64url'), 'sig'].join('.');
const fakeFetch = async (url, opts) => {
  if (String(url) === 'https://appleid.apple.com/auth/token') {
    // the client secret must be a JWT signed with our Apple key, for our team and Services ID
    const f = new URLSearchParams(opts.body), [h, b, sig] = f.get('client_secret').split('.'), cl = JSON.parse(Buffer.from(b, 'base64url'));
    const good = crypto.verify('sha256', Buffer.from(`${h}.${b}`), { key: appleKey.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'))
      && cl.iss === APPLE.APPLE_TEAM_ID && cl.sub === APPLE.APPLE_SERVICES_ID && JSON.parse(Buffer.from(h, 'base64url')).kid === APPLE.APPLE_KEY_ID;
    const who = good && apples.get(f.get('code'));
    const tok = who && ['x', Buffer.from(JSON.stringify({ iss: 'https://appleid.apple.com', aud: APPLE.APPLE_SERVICES_ID, exp: Date.now() / 1000 + 600, email_verified: 'true', ...who })).toString('base64url'), 'sig'].join('.');
    return new Response(JSON.stringify(tok ? { id_token: tok } : { error: 'invalid_client' }), { status: tok ? 200 : 400 });
  }
  if (!String(url).startsWith('https://oauth2.googleapis.com/token')) return globalThis.fetch(url, opts);
  const code = new URLSearchParams(opts.body).get('code'), who = people.get(code);
  return new Response(JSON.stringify(who ? { id_token: idToken(who) } : { error: 'invalid_grant' }), { status: who ? 200 : 400 });
};
const db = openDb(':memory:');
const server = createServer({ db, alipay: null, fetch: fakeFetch, log: { info() {}, error() {} },
  env: { BASE_PATH: '/', US_EDITION: '1', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', GOOGLE_CLIENT_ID: CLIENT, GOOGLE_CLIENT_SECRET: 's', ...APPLE } });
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
  // Apple comes back with a form POST
  const apple = async (who, start = {}) => {
    const { url } = await (await req('POST', '/api/auth/apple/start', start)).json();
    const u = new URL(url), code = 'a' + Math.random();
    assert.equal(u.searchParams.get('response_mode'), 'form_post');
    apples.set(code, who);
    const r = await fetch(base + '/api/auth/apple/callback', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-For': ip, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') }, body: new URLSearchParams({ code, state: u.searchParams.get('state') }).toString() });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'), i = kv.indexOf('='), k = kv.slice(0, i), v = kv.slice(i + 1); if (v) jar.set(k, v); else jar.delete(k); }
    assert.equal(r.status, 302);
    return r.headers.get('location');
  };
  const me = async () => (await (await req('GET', '/api/me')).json());
  return { req, google, apple, me };
}
const birth = { date: '1994-06-02', cal: 'solar' };

test('the button shows only when Google is set up, and a new Google user gets an account with the birthday they found', async () => {
  const b = browser();
  assert.deepEqual((await b.me()).oauth, ['google', 'apple']);
  assert.equal(await b.google({ sub: 'g1', email: 'New@Gmail.com' }, { birth, agree: true, lang: 'zh', next: '#/friends' }), '/?auth=new&via=google#/friends');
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
  assert.equal(await b2.google({ sub: 'g1', email: 'new@gmail.com' }), '/?auth=ok&via=google#/today');
  assert.equal((await b2.me()).user.username, 'new@gmail.com');
  assert.equal((await b.req('POST', '/api/me/delete', { email: 'NEW@gmail.com' })).status, 200);
  assert.equal(db.get("SELECT COUNT(*) n FROM oauth_links").n, 0);
});

test('an email account signs in with Google of the same address, without a second account', async () => {
  const b = browser();
  assert.equal((await b.req('POST', '/api/auth/register', { username: 'old@example.com', password: 'password123', agree: true, birth })).status, 200);
  await b.req('POST', '/api/auth/logout', {});
  assert.equal(await b.google({ sub: 'g2', email: 'old@example.com' }, { birth: { date: '2001-01-01' }, agree: true }), '/?auth=ok&via=google#/today');
  const m = await b.me();
  assert.equal(m.user.username, 'old@example.com');
  assert.equal(m.user.birth.date, '1994-06-02'); // the account's own birthday, not the one on this phone
  assert.equal(db.get("SELECT COUNT(*) n FROM users WHERE username = 'old@example.com'").n, 1);
  // email sign-up never checks the address, so the first verified Google sign-in takes the account over: the password goes
  assert.equal(m.user.hasPassword, false);
});

test('someone who signed up with another person\'s email loses the account when the real owner signs in with Google', async () => {
  const attacker = browser(), owner = browser();
  assert.equal((await attacker.req('POST', '/api/auth/register', { username: 'victim@gmail.com', password: 'attacker-pw1', agree: true, birth })).status, 200);
  assert.equal(await owner.google({ sub: 'g7', email: 'victim@gmail.com' }), '/?auth=ok&via=google#/today');
  assert.equal((await owner.me()).user.username, 'victim@gmail.com');
  assert.equal((await attacker.me()).user, null); // the attacker's session is gone
  assert.equal((await attacker.req('POST', '/api/auth/login', { username: 'victim@gmail.com', password: 'attacker-pw1' })).status, 400); // and the password
  // once the account has a Google link, a later sign-in with Apple of the same verified email doesn't sign the owner out
  assert.equal(await owner.apple({ sub: 'a7', email: 'victim@gmail.com' }), '/?auth=ok&via=apple#/today');
  assert.equal((await owner.me()).user.username, 'victim@gmail.com');
});

test('no account and no birthday yet: back to the start; under 13: no account', async () => {
  assert.equal(await browser().google({ sub: 'g3', email: 'nobody@gmail.com' }), '/?auth=noaccount&via=google#/');
  assert.equal(await browser().google({ sub: 'g4', email: 'kid@gmail.com' }, { birth: { date: '2020-05-05' }, agree: true }), '/?auth=young&via=google#/');
  assert.equal(db.get("SELECT COUNT(*) n FROM users WHERE username IN ('nobody@gmail.com','kid@gmail.com')").n, 0);
});

test('cancelling, a reused or foreign state, and an unverified email do not sign in', async () => {
  const b = browser();
  const { url } = await (await b.req('POST', '/api/auth/google/start', { birth, agree: true })).json();
  const state = new URL(url).searchParams.get('state');
  // another browser can't finish this login (no matching cookie)
  people.set('x1', { sub: 'g5', email: 'x@gmail.com' });
  assert.equal((await browser().req('GET', `/api/auth/google/callback?code=x1&state=${state}`)).headers.get('location'), '/?auth=fail&via=google#/signin');
  assert.equal((await b.req('GET', `/api/auth/google/callback?code=x1&state=${state}`)).headers.get('location'), '/?auth=fail&via=google#/signin'); // used once already
  assert.equal((await b.req('GET', '/api/auth/google/callback?error=access_denied&state=zzz')).headers.get('location'), '/?auth=cancel&via=google#/signin');
  assert.equal(await b.google({ sub: 'g6', email: 'unverified@gmail.com', email_verified: false }, { birth, agree: true }), '/?auth=fail&via=google#/signin');
  assert.equal((await b.me()).user, null);
});

test('without Google keys there is no button and no start', async () => {
  const s2 = createServer({ db: openDb(':memory:'), alipay: null, env: { BASE_PATH: '/', US_EDITION: '1', COOKIE_SECURE: '0' } });
  await new Promise((r) => s2.listen(0, '127.0.0.1', r));
  const b2 = `http://127.0.0.1:${s2.address().port}`;
  assert.deepEqual((await (await fetch(b2 + '/api/me')).json()).oauth, []);
  assert.equal((await fetch(b2 + '/api/auth/google/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 404);
  await new Promise((r) => s2.close(r));
});

test('Apple: a new Apple ID (even a hidden relay email) gets an account; the same Apple ID signs back in', async () => {
  const b = browser();
  assert.equal(await b.apple({ sub: 'a1', email: 'x1y2@privaterelay.appleid.com' }, { birth, agree: true }), '/?auth=new&via=apple#/today');
  assert.equal((await b.me()).user.username, 'x1y2@privaterelay.appleid.com');
  const b2 = browser();
  assert.equal(await b2.apple({ sub: 'a1' }), '/?auth=ok&via=apple#/today'); // Apple sends the email only some of the time
  assert.equal((await b2.me()).user.username, 'x1y2@privaterelay.appleid.com');
  // cancelled on Apple's page
  const r = await fetch(base + '/api/auth/apple/callback', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'error=user_cancelled_authorize&state=zzz' });
  assert.equal(r.headers.get('location'), '/?auth=cancel&via=apple#/signin');
});
