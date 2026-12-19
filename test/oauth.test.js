// 用 Google / Apple / Facebook 登录：新用户带着测过的生日建号、老邮箱账号直接进、没账号也没生日时回首页、取消和伪造的回跳不登录。
// Google 的换身份接口用假的 fetch 代替。
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const CLIENT = 'test-client.apps.googleusercontent.com';
const people = new Map(); // 授权码 → Google 账号
const apples = new Map(); // 授权码 → Apple 账号
const fbs = new Map(); // 授权码 → Facebook 账号（Facebook 先换访问令牌，再用令牌查本人）
const FB = { FACEBOOK_APP_ID: '1234567890', FACEBOOK_APP_SECRET: 'fb-secret' };
const appleKey = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const revoked = [];
const APPLE = { APPLE_BUNDLE_ID: 'zone.example.app', APPLE_GRANT_KEY: crypto.randomBytes(32).toString('hex'), APPLE_SERVICES_ID: 'zone.example.web', APPLE_TEAM_ID: 'TEAM123456', APPLE_KEY_ID: 'KEY1234567', APPLE_PRIVATE_KEY: appleKey.privateKey.export({ type: 'pkcs8', format: 'pem' }).replace(/\n/g, '\\n') };
const idToken = (c) => ['x', Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: CLIENT, exp: Date.now() / 1000 + 600, email_verified: true, ...c })).toString('base64url'), 'sig'].join('.');
const googleKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
function nativeToken(nonce, claims = {}, key = googleKey.privateKey) {
  const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'RS256', kid: 'test-key' });
  const body = encode({ iss: 'https://accounts.google.com', aud: CLIENT, iat: now, exp: now + 300,
    sub: 'native-user', email: 'native@gmail.com', email_verified: true, nonce, ...claims });
  const jwt = `${header}.${body}`;
  return jwt + '.' + crypto.sign('sha256', Buffer.from(jwt), key).toString('base64url');
}
const fakeFetch = async (url, opts) => {
  if (String(url) === 'https://appleid.apple.com/auth/revoke') {
    revoked.push(new URLSearchParams(opts.body).get('token'));
    return new Response('');
  }
  if (String(url) === 'https://appleid.apple.com/auth/keys' || String(url) === 'https://www.googleapis.com/oauth2/v3/certs') {
    return Response.json({ keys: [{ ...googleKey.publicKey.export({ format: 'jwk' }), kid: 'test-key' }] });
  }
  const u = new URL(String(url));
  if (u.origin === 'https://graph.facebook.com') {
    const q = u.searchParams, json = (o, ok = true) => new Response(JSON.stringify(o), { status: ok ? 200 : 400 });
    if (u.pathname === '/oauth/access_token') {
      const good = q.get('client_id') === FB.FACEBOOK_APP_ID && q.get('client_secret') === FB.FACEBOOK_APP_SECRET && fbs.has(q.get('code'));
      return good ? json({ access_token: 'tok-' + q.get('code') }) : json({ error: { message: 'bad code' } }, false);
    }
    // /me must come with the app secret proof for that token
    const tok = q.get('access_token') || '', who = fbs.get(tok.slice(4));
    const proof = crypto.createHmac('sha256', FB.FACEBOOK_APP_SECRET).update(tok).digest('hex');
    return who && q.get('appsecret_proof') === proof ? json(who) : json({ error: { message: 'bad token' } }, false);
  }
  if (String(url) === 'https://appleid.apple.com/auth/token') {
    // the client secret must be a JWT signed with our Apple key, for our team and Services ID
    const f = new URLSearchParams(opts.body), [h, b, sig] = f.get('client_secret').split('.'), cl = JSON.parse(Buffer.from(b, 'base64url'));
    const good = crypto.verify('sha256', Buffer.from(`${h}.${b}`), { key: appleKey.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'))
      && cl.iss === APPLE.APPLE_TEAM_ID && cl.sub === f.get('client_id') && [APPLE.APPLE_SERVICES_ID, APPLE.APPLE_BUNDLE_ID].includes(cl.sub) && JSON.parse(Buffer.from(h, 'base64url')).kid === APPLE.APPLE_KEY_ID;
    const who = good && apples.get(f.get('code'));
    const tok = who && ['x', Buffer.from(JSON.stringify({ iss: 'https://appleid.apple.com', aud: cl.sub, exp: Date.now() / 1000 + 600, email_verified: 'true', ...who })).toString('base64url'), 'sig'].join('.');
    return new Response(JSON.stringify(tok ? { id_token: tok, refresh_token: `grant-${who.sub}` } : { error: 'invalid_client' }), { status: tok ? 200 : 400 });
  }
  if (!String(url).startsWith('https://oauth2.googleapis.com/token')) return globalThis.fetch(url, opts);
  const code = new URLSearchParams(opts.body).get('code'), who = people.get(code);
  return new Response(JSON.stringify(who ? { id_token: idToken(who) } : { error: 'invalid_grant' }), { status: who ? 200 : 400 });
};
const db = openDb(':memory:');
const server = createServer({ db, alipay: null, fetch: fakeFetch, log: { info() {}, error() {} },
  env: { BASE_PATH: '/', US_EDITION: '1', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', GOOGLE_CLIENT_ID: CLIENT, GOOGLE_CLIENT_SECRET: 's', ...APPLE, ...FB } });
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
    assert.equal(u.searchParams.get('prompt'), start.pick ? 'select_account' : null, 'the account picker only after signing out');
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
  const facebook = async (who, start = {}) => {
    const { url } = await (await req('POST', '/api/auth/facebook/start', start)).json();
    const u = new URL(url), code = 'f' + Math.random();
    assert.equal(u.origin + u.pathname, 'https://www.facebook.com/dialog/oauth');
    assert.equal(u.searchParams.get('scope'), 'email,public_profile');
    assert.equal(u.searchParams.get('auth_type'), 'rerequest'); // 上次没给邮箱的人会被重新问
    fbs.set(code, who);
    const r = await req('GET', `/api/auth/facebook/callback?code=${code}&state=${u.searchParams.get('state')}`);
    assert.equal(r.status, 302);
    return r.headers.get('location');
  };
  const me = async () => (await (await req('GET', '/api/me')).json());
  const start = async (args = {}) => (await req('POST', '/api/auth/google/start', { ...args, native: true })).json();
  const finish = async (idToken) => (await req('POST', '/api/auth/google/native', { idToken })).json();
  return { req, google, apple, facebook, me, start, finish };
}
const birth = { date: '1994-06-02', cal: 'solar' };

test('the button shows only when Google is set up, and a new Google user gets an account with the birthday they found', async () => {
  const b = browser();
  assert.deepEqual((await b.me()).oauth, ['google', 'apple', 'facebook']);
  assert.equal((await b.me()).emailLink, false); // this server has no way to send email, so no email-link button
  assert.equal(await b.google({ sub: 'g1', email: 'New@Gmail.com' }, { birth, agree: true, lang: 'zh', next: '#/friends' }), '/?auth=new&via=google#/friends');
  const m = await b.me();
  assert.equal(m.user.username, 'new@gmail.com');
  assert.equal(m.user.birth.date, '1994-06-02');
  assert.equal(m.user.lang, 'zh');
  assert.equal(m.user.hasPassword, false);
  // no password: email sign-in explains, and deleting the account asks for the email instead
  const pw = await (await b.req('POST', '/api/auth/login', { username: 'new@gmail.com', password: 'whatever1' })).json();
  assert.match(pw.message, /没有设密码/);
  assert.equal((await b.req('POST', '/api/me/delete', { email: 'other@gmail.com' })).status, 400);
  // the second time, the same Google account signs straight in
  const b2 = browser();
  assert.equal(await b2.google({ sub: 'g1', email: 'new@gmail.com' }), '/?auth=ok&via=google#/today');
  assert.equal((await b2.me()).user.username, 'new@gmail.com');
  assert.equal((await b.req('POST', '/api/me/delete', { email: 'NEW@gmail.com' })).status, 200);
  assert.equal(db.get("SELECT COUNT(*) n FROM oauth_links").n, 0);
});

test('Google shows its account picker only when this browser signed out before (pick)', async () => {
  const b = browser();
  assert.match(await b.google({ sub: 'gp1', email: 'pick@gmail.com' }, { birth, agree: true }), /auth=new/);
  assert.match(await browser().google({ sub: 'gp1', email: 'pick@gmail.com' }, { pick: true }), /auth=ok/);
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

test('no account and no birthday yet: the account is made and asks for the birthday next; under 13: no account', async () => {
  // tapped "Sign in" before finding their sign: one trip to Google is enough
  const b = browser();
  assert.equal(await b.google({ sub: 'g3', email: 'nobody@gmail.com' }), '/?auth=new&via=google#/today');
  const u = db.get("SELECT * FROM users WHERE username = 'nobody@gmail.com'");
  assert.ok(u); assert.equal(u.birth_date, null); assert.equal(u.pass_hash, '');
  const me = await (await b.req('GET', '/api/me')).json();
  assert.equal(me.user.username, 'nobody@gmail.com'); assert.equal(me.user.birth, null); // the page then asks for it (needbirth)
  const put = (who, date) => who.req('PUT', '/api/me/profile', { nickname: '', bio: '', birth: { date } });
  assert.equal((await put(b, '1994-06-02')).status, 200);
  assert.equal(db.get("SELECT birth_date FROM users WHERE username = 'nobody@gmail.com'").birth_date, '1994-06-02');
  // an account that has its birthday can't change it to under 13 (and stays)
  const older = await put(b, '2020-05-05');
  assert.equal(older.status, 400); assert.match((await older.json()).message, /13 岁/);
  assert.equal(db.get("SELECT birth_date FROM users WHERE username = 'nobody@gmail.com'").birth_date, '1994-06-02');
  // next time the same Google account signs straight in
  assert.equal(await browser().google({ sub: 'g3', email: 'nobody@gmail.com' }), '/?auth=ok&via=google#/today');
  // a new account whose first birthday says under 13: like signing up, it isn't kept — removed and signed out
  const k = browser();
  assert.equal(await k.google({ sub: 'g5', email: 'young@gmail.com' }), '/?auth=new&via=google#/today');
  const kid = await put(k, '2020-05-05');
  assert.equal(kid.status, 400); assert.equal((await kid.json()).error, 'young');
  assert.equal(db.get("SELECT COUNT(*) n FROM users WHERE username = 'young@gmail.com'").n, 0);
  assert.equal(db.get("SELECT COUNT(*) n FROM oauth_links WHERE sub = 'g5'").n, 0);
  assert.equal((await (await k.req('GET', '/api/me')).json()).user, null);
  assert.equal(await browser().google({ sub: 'g4', email: 'kid@gmail.com' }, { birth: { date: '2020-05-05' }, agree: true }), '/?auth=young&via=google#/');
  assert.equal(db.get("SELECT COUNT(*) n FROM users WHERE username = 'kid@gmail.com'").n, 0);
});

test('cancelling Google returns the guest to the current task without signing in', async () => {
  const b = browser();
  for (const start of [{ next: '#/plus' }, { next: '#/calendar', birth, agree: true }]) {
    const { url } = await (await b.req('POST', '/api/auth/google/start', start)).json();
    const state = new URL(url).searchParams.get('state');
    const response = await b.req('GET', '/api/auth/google/callback?error=access_denied&state=' + state);
    assert.equal(response.headers.get('location'), '/?auth=cancel&via=google' + start.next);
    assert.equal((await b.me()).user, null);
  }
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

test('Apple on the web keeps a sealed grant and revokes it when the account is deleted', async () => {
  const who = { sub: 'web-apple', email: 'web-apple@example.com' };
  const b = browser();
  assert.equal(await b.apple(who, { birth, agree: true }), '/?auth=new&via=apple#/today');
  const g = db.get('SELECT client, sealed FROM apple_grants WHERE sub=?', who.sub);
  assert.equal(g.client, APPLE.APPLE_SERVICES_ID);
  assert.ok(!g.sealed.includes('grant-'));
  assert.equal((await b.req('POST', '/api/me/delete', { email: who.email })).status, 200);
  assert.ok(revoked.includes('grant-' + who.sub));
  assert.ok(!db.get('SELECT * FROM apple_grants WHERE sub=?', who.sub));
});

test('Facebook: a new user gets an account; the same Facebook account signs back in', async () => {
  const b = browser();
  assert.equal(await b.facebook({ id: '9001', email: 'Fan@Example.com' }, { birth, agree: true }), '/?auth=new&via=facebook#/today');
  assert.equal((await b.me()).user.username, 'fan@example.com');
  const b2 = browser();
  assert.equal(await b2.facebook({ id: '9001', email: 'fan@example.com' }), '/?auth=ok&via=facebook#/today');
  assert.equal((await b2.me()).user.username, 'fan@example.com');
});

test('Facebook does not vouch for emails: it never signs into an existing account of the same email, and no email means no account', async () => {
  const owner = browser();
  assert.equal((await owner.req('POST', '/api/auth/register', { username: 'mine@example.com', password: 'password123', agree: true, birth })).status, 200);
  const other = browser();
  assert.equal(await other.facebook({ id: '9002', email: 'mine@example.com' }, { birth, agree: true }), '/?auth=exists&via=facebook#/signin');
  assert.equal((await other.me()).user, null);
  assert.equal((await owner.me()).user.hasPassword, true); // the owner keeps everything
  assert.equal(await browser().facebook({ id: '9003' }, { birth, agree: true }), '/?auth=noemail&via=facebook#/signin');
  assert.equal(db.get("SELECT COUNT(*) n FROM oauth_links WHERE provider = 'facebook' AND sub IN ('9002','9003')").n, 0);
});

test('an account someone made with Facebook and another person\'s email goes to the real owner on their first Google sign-in', async () => {
  const attacker = browser(), owner = browser();
  assert.equal(await attacker.facebook({ id: '9004', email: 'taken@gmail.com' }, { birth, agree: true }), '/?auth=new&via=facebook#/today');
  assert.equal(await owner.google({ sub: 'g9', email: 'taken@gmail.com' }), '/?auth=ok&via=google#/today');
  assert.equal((await owner.me()).user.username, 'taken@gmail.com');
  assert.equal((await attacker.me()).user, null); // signed out
  // and the Facebook link is gone, so that Facebook account can't get back in
  assert.equal(await browser().facebook({ id: '9004', email: 'taken@gmail.com' }), '/?auth=exists&via=facebook#/signin');
  assert.equal(db.get("SELECT COUNT(*) n FROM oauth_links WHERE provider = 'facebook' AND sub = '9004'").n, 0);
});

test('resetting the password by email proves the address, so a Facebook link someone made with it stops working', async () => {
  const attacker = browser();
  assert.equal(await attacker.facebook({ id: '9005', email: 'reset@gmail.com' }, { birth, agree: true }), '/?auth=new&via=facebook#/today');
  // the real owner gets the reset email and sets a password (the token is what the email link carries)
  const uid = db.get("SELECT id FROM users WHERE username = 'reset@gmail.com'").id, token = 'tok' + Math.random();
  db.run('INSERT INTO password_resets(token_hash, user_id, created_at, expires_at) VALUES(?,?,?,?)', crypto.createHash('sha256').update(token).digest('hex'), uid, new Date().toISOString(), new Date(Date.now() + 3600000).toISOString());
  const owner = browser();
  assert.equal((await owner.req('POST', '/api/auth/reset', { token, password: 'owner-pass1' })).status, 200);
  assert.equal((await attacker.me()).user, null);
  assert.equal(await browser().facebook({ id: '9005', email: 'reset@gmail.com' }), '/?auth=exists&via=facebook#/signin');
  assert.equal((await owner.req('POST', '/api/auth/login', { username: 'reset@gmail.com', password: 'owner-pass1' })).status, 200);
});

test('a turned-off account is not claimed by Google: it says disabled and keeps its password', async () => {
  const b = browser();
  assert.equal((await b.req('POST', '/api/auth/register', { username: 'off@gmail.com', password: 'password123', agree: true, birth })).status, 200);
  db.run("UPDATE users SET status = 'disabled' WHERE username = 'off@gmail.com'");
  assert.equal(await browser().google({ sub: 'g-off', email: 'off@gmail.com' }), '/?auth=disabled&via=google#/signin');
  assert.notEqual(db.get("SELECT pass_hash FROM users WHERE username = 'off@gmail.com'").pass_hash, '');
  assert.equal(db.get("SELECT COUNT(*) n FROM oauth_links WHERE sub = 'g-off'").n, 0);
});

test('an existing account that signs in with Google from a friend\'s invite link becomes their friend', async () => {
  const alice = browser();
  assert.equal((await alice.req('POST', '/api/auth/register', { username: 'inviter@example.com', password: 'password123', agree: true, nickname: 'Ali', birth })).status, 200);
  const code = (await (await alice.req('GET', '/api/me/invite')).json()).code;
  assert.equal(await browser().google({ sub: 'g-friend', email: 'friend@gmail.com' }, { birth, agree: true }), '/?auth=new&via=google#/today'); // has an account already
  const bob = browser();
  assert.equal(await bob.google({ sub: 'g-friend', email: 'friend@gmail.com' }, { invite: code, anonId: 'bob-phone' }), '/?auth=ok&via=google#/today');
  const names = (await (await alice.req('GET', '/api/friends')).json()).list.map((x) => x.name);
  assert.equal(names.length, 1);
});


test('native Google and browser OAuth share the same account, birth, language and destination', async () => {
  const app = browser(), web = browser();
  const { nonce, url } = await app.start({ birth, agree: true, lang: 'es', next: '#/friends' });
  assert.equal(url, undefined);
  assert.ok(nonce);
  const jwt = nativeToken(nonce);
  assert.equal((await web.finish(jwt)).auth, 'fail'); // different cookie jar
  assert.deepEqual(await app.finish(jwt), { auth: 'new', next: '#/friends', cleared: false });
  assert.equal((await app.finish(jwt)).auth, 'fail');
  const user = (await app.me()).user;
  assert.equal(user.birth.date, birth.date);
  assert.equal(user.lang, 'es');
  assert.equal(await web.google({ sub: 'native-user', email: 'native@gmail.com' }), '/?auth=ok&via=google#/today');
  assert.equal((await web.me()).user.username, user.username);
  const app2 = browser();
  assert.equal((await app2.finish(nativeToken((await app2.start()).nonce))).auth, 'ok');
  assert.equal((await app2.me()).user.birth.date, birth.date);
});

test('native Google rejects unsigned, forged, expired, wrong audience/issuer and mismatched challenges', async () => {
  const app = browser();
  const badKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  for (const claims of [{ aud: 'other' }, { iss: 'other' }, { exp: 1 }, { nonce: 'other' }, { sub: '' }]) {
    const { nonce } = await app.start();
    assert.equal((await app.finish(nativeToken(nonce, claims))).auth, 'fail');
  }
  const { nonce } = await app.start();
  assert.equal((await app.finish(nativeToken(nonce, {}, badKey))).auth, 'fail');
  await app.start();
  assert.equal((await app.finish(idToken({ sub: 'native-user' }))).auth, 'fail');
  const canceled = await app.start();
  await app.start();
  assert.equal((await app.finish(nativeToken(canceled.nonce))).auth, 'fail');
  assert.equal((await app.me()).user, null);
});

async function appleNative(b, who, link = false, override = {}) {
  const start = await b.req('POST', '/api/auth/apple/start', { native: true, link });
  const { nonce } = await start.json();
  const authorizationCode = crypto.randomUUID();
  apples.set(authorizationCode, who);
  const idToken = nativeToken(nonce, { iss: 'https://appleid.apple.com', aud: APPLE.APPLE_BUNDLE_ID, ...who, ...override });
  const finish = async () => (await (await b.req('POST', '/api/auth/apple/native', { idToken, authorizationCode })).json()).auth;
  return { finish, auth: await finish() };
}
test('native Apple requires app audience, matching nonce and exchange subject, rejects replay', async () => {
  const b = browser(), who = { sub: 'native-apple', email: 'native-apple@example.com' };
  assert.equal((await b.me()).appleNative, true);
  for (const bad of [{ nonce: 'wrong' }, { aud: APPLE.APPLE_SERVICES_ID }, { sub: 'different' }, { exp: 0 }])
    assert.equal((await appleNative(b, who, false, bad)).auth, 'fail');
  assert.equal((await b.me()).user, null);
  const r = await appleNative(b, who);
  assert.equal(r.auth, 'new');
  assert.equal(await r.finish(), 'fail');
  assert.deepEqual((await b.me()).linked, ['apple']);
  assert.ok(!db.get('SELECT sealed FROM apple_grants WHERE sub=?', who.sub).sealed.includes('grant-'));
  assert.equal((await b.req('POST', '/api/me/delete', { email: who.email })).status, 200);
  assert.ok(revoked.includes('grant-' + who.sub));
  assert.ok(!db.get('SELECT * FROM apple_grants WHERE sub=?', who.sub));
});

test('link hidden Apple email from verified Google session, never transfer a linked identity', async () => {
  const who = { sub: 'relay-sub', email: 'hidden@privaterelay.appleid.com' };
  const b = browser();
  await b.google({ sub: 'existing-for-apple', email: 'existing-apple@example.com' });
  const before = (await b.me()).user;
  const stale = await b.req('POST', '/api/auth/apple/start', { native: true, link: true, linkUid: before.id + 1 });
  assert.equal(stale.status, 409);
  assert.equal((await appleNative(b, who, true)).auth, 'linked');
  const next = browser();
  assert.equal((await appleNative(next, { sub: who.sub, email: null })).auth, 'ok');
  assert.equal((await next.me()).user.id, before.id);
  assert.equal((await next.me()).user.username, before.username);
  const other = browser();
  await other.google({ sub: 'conflict-for-apple', email: 'conflict-apple@example.com' });
  assert.equal((await appleNative(other, who, true)).auth, 'conflict');
  assert.notEqual((await other.me()).user.id, before.id);
});
