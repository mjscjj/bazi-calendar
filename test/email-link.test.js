// 邮件登录链接：填邮箱 → 收信 → 点信里的链接（网页再 POST token）就登录；没账号但测过生日的点了就建号。
// 发信接口（Resend）用假的 fetch 代替，发出的信记在 mails 里。
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const mails = [];
const fakeFetch = async (url, opts) => {
  if (String(url) === 'https://api.resend.com/emails') {
    assert.equal(opts.headers.Authorization, 'Bearer re_test');
    mails.push(JSON.parse(opts.body));
    return new Response('{"id":"m1"}', { status: 200 });
  }
  return globalThis.fetch(url, opts);
};
const db = openDb(':memory:');
const server = createServer({ db, alipay: null, fetch: fakeFetch, log: { info() {}, error() {} },
  env: { BASE_PATH: '/', US_EDITION: '1', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', RESEND_API_KEY: 're_test' } });
let base, ipSeq = 0;
before(async () => { await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { await new Promise((r) => server.close(r)); db.close(); });

function browser(lang = 'en') {
  const jar = new Map(), ip = `10.8.0.${++ipSeq}`;
  const req = async (method, path, body) => {
    const r = await fetch(base + path, { method, headers: { 'X-Forwarded-For': ip, 'X-Lang': lang, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'), i = kv.indexOf('='), k = kv.slice(0, i), v = kv.slice(i + 1); if (v) jar.set(k, v); else jar.delete(k); }
    return { status: r.status, data: await r.json() };
  };
  // ask for a link; returns the token from the email that was sent
  const ask = async (email, extra = {}) => {
    const n = mails.length, r = await req('POST', '/api/auth/email-link', { email, ...extra });
    assert.equal(r.status, 200); assert.deepEqual(r.data, { ok: true, mail: true });
    assert.equal(mails.length, n + 1); const m = mails.at(-1);
    assert.equal(m.to, email.trim().toLowerCase());
    const link = m.text.match(/https:\S+#\/mail\/([\w-]+)/);
    assert.ok(link, m.text); assert.ok(m.html.includes(link[0]));
    return link[1];
  };
  const finish = async (token) => (await req('POST', '/api/auth/email-link/finish', { token })).data;
  const me = async () => (await req('GET', '/api/me')).data;
  return { req, ask, finish, me };
}
const birth = { date: '1994-06-02', cal: 'solar' };

test('the button shows when the site can send email; a new email with a birthday gets an account, no password, and the link works once', async () => {
  const b = browser();
  assert.equal((await b.me()).emailLink, true);
  const tok = await b.ask(' New@Example.com ', { birth, agree: true, next: '#/friends' });
  assert.equal(mails.at(-1).subject, 'Your Flow Day sign-in link');
  assert.deepEqual(await b.finish(tok), { auth: 'new', next: '#/friends', cleared: false });
  const m = await b.me();
  assert.equal(m.user.username, 'new@example.com'); assert.equal(m.user.birth.date, birth.date); assert.equal(m.user.hasPassword, false);
  // the same link again, even in another browser, does nothing
  const other = browser();
  assert.equal((await other.finish(tok)).auth, 'expired');
  assert.equal((await other.me()).user, null);
  // a password sign-in on this account says it has no password
  assert.match((await other.req('POST', '/api/auth/login', { username: 'new@example.com', password: 'whatever1' })).data.message, /没有设密码/);
  // next time: a fresh link signs straight in
  assert.equal((await other.finish(await other.ask('new@example.com'))).auth, 'ok');
  assert.equal((await other.me()).user.username, 'new@example.com');
});

test('no account and no birthday yet: the link makes the account, which asks for the birthday next', async () => {
  const b = browser();
  assert.deepEqual(await b.finish(await b.ask('nobody@example.com')), { auth: 'new', next: '#/today', cleared: false });
  assert.equal(db.get("SELECT birth_date FROM users WHERE username = 'nobody@example.com'").birth_date, null);
  const m = await b.me();
  assert.equal(m.user.username, 'nobody@example.com'); assert.equal(m.user.birth, null);
});

test('an existing password account: the first link proves the email, turns off the old password and signs out other devices', async () => {
  const owner = browser(), squatter = browser();
  assert.equal((await squatter.req('POST', '/api/auth/register', { username: 'mine@example.com', password: 'squatter1', agree: true, birth })).status, 200);
  assert.ok((await squatter.me()).user);
  assert.deepEqual(await owner.finish(await owner.ask('mine@example.com')), { auth: 'ok', next: '#/today', cleared: true });
  assert.equal((await owner.me()).user.username, 'mine@example.com');
  assert.equal((await squatter.me()).user, null); // signed out
  assert.equal((await squatter.req('POST', '/api/auth/login', { username: 'mine@example.com', password: 'squatter1' })).status, 400);
  // from now on links just sign in
  assert.equal((await browser().finish(await owner.ask('mine@example.com'))).cleared, false);
});

test('a password set through the reset email is kept when that person later uses a sign-in link', async () => {
  const b = browser();
  await b.req('POST', '/api/auth/register', { username: 'reset@example.com', password: 'first-pass1', agree: true, birth });
  const n = mails.length;
  await b.req('POST', '/api/auth/reset-request', { email: 'reset@example.com' });
  assert.equal(mails.length, n + 1);
  const rt = mails.at(-1).text.match(/#\/reset\/([\w-]+)/)[1];
  assert.equal((await b.req('POST', '/api/auth/reset', { token: rt, password: 'second-pass2' })).status, 200);
  assert.deepEqual(await b.finish(await b.ask('reset@example.com')), { auth: 'ok', next: '#/today', cleared: false });
  assert.equal((await browser().req('POST', '/api/auth/login', { username: 'reset@example.com', password: 'second-pass2' })).status, 200);
});

test('an old or already-replaced link does nothing; the same answer for emails with and without accounts', async () => {
  const b = browser();
  const t1 = await b.ask('late@example.com', { birth, agree: true });
  db.run("UPDATE email_logins SET expires_at = '2000-01-01T00:00:00.000Z' WHERE email = 'late@example.com'");
  assert.equal((await b.finish(t1)).auth, 'expired');
  assert.equal((await b.finish('not-a-real-token')).auth, 'expired');
  // two links asked for: using one ends the other
  const a1 = await b.ask('late@example.com', { birth, agree: true }), a2 = await b.ask('late@example.com', { birth, agree: true });
  assert.equal((await b.finish(a2)).auth, 'new');
  assert.equal((await browser().finish(a1)).auth, 'expired');
  assert.equal((await b.req('POST', '/api/auth/email-link', { email: 'not an email' })).status, 400);
});

test('a turned-off account is not signed in by a link and keeps its password', async () => {
  const b = browser();
  await b.req('POST', '/api/auth/register', { username: 'off@example.com', password: 'off-pass12', agree: true, birth });
  db.run("UPDATE users SET status = 'disabled' WHERE username = 'off@example.com'");
  const o = browser();
  assert.equal((await o.finish(await o.ask('off@example.com'))).auth, 'disabled');
  assert.equal((await o.me()).user, null);
  assert.notEqual(db.get("SELECT pass_hash FROM users WHERE username = 'off@example.com'").pass_hash, '');
});

test('the email is in the account\'s language, else the one chosen on the page', async () => {
  await browser('es').ask('es@example.com', { birth, agree: true });
  assert.equal(mails.at(-1).subject, 'Tu enlace para entrar a Flow Day');
  await browser('zh-Hant').ask('tw@example.com');
  assert.equal(mails.at(-1).subject, '你的 Flow Day 登入連結');
  const b = browser('zh');
  assert.equal((await b.finish(await b.ask('zh@example.com', { birth, agree: true, lang: 'zh' }))).auth, 'new');
  await browser('en').ask('zh@example.com');
  assert.equal(mails.at(-1).subject, '你的 Flow Day 登录链接');
});

test('too many links for one address are refused', async () => {
  const b = browser();
  for (let i = 0; i < 5; i++) await b.ask('spam@example.com');
  assert.equal((await browser().req('POST', '/api/auth/email-link', { email: 'spam@example.com' })).status, 429);
});

async function requestCode(b, email, extra = {}) {
  const { data, status } = await b.req('POST', '/api/auth/email-code', { email, ...extra });
  assert.equal(status, 200);
  assert.equal(data.mail, true);
  const code = mails.at(-1).text.match(/^\d{6}$/m)[0];
  assert.ok(mails.at(-1).html.includes(code));
  const row = db.get('SELECT * FROM email_codes WHERE email=?', email.toLowerCase());
  assert.notEqual(row.request_hash, data.request);
  assert.equal(row.digest.length, 64);
  return { code, email, request: data.request };
}
const verify = async (b, data) => (await b.req('POST', '/api/auth/email-code/finish', data)).data.auth;

test('code signs up with guest details, is single-use and invalidates old links', async () => {
  const b = browser('zh-Hant'), email = 'code@example.com';
  assert.equal((await b.me()).emailCode, true);
  const link = await b.ask(email);
  const data = await requestCode(b, email, { birth, agree: true, next: '#/calendar' });
  assert.match(mails.at(-1).subject, /驗證碼/);
  assert.equal(await verify(b, { ...data, email: 'someone@example.com' }), 'expired');
  const r = await b.req('POST', '/api/auth/email-code/finish', data);
  assert.deepEqual(r.data, { auth: 'new', next: '#/calendar', cleared: false });
  assert.equal((await b.me()).user.birth.date, birth.date);
  assert.equal(await verify(browser(), data), 'expired');
  assert.equal((await b.finish(link)).auth, 'expired');
});

test('resend cooldown, replacement, five attempts, expiry and email quota', async () => {
  const b = browser('es'), email = 'limited-code@example.com';
  const first = await requestCode(b, email);
  assert.match(mails.at(-1).subject, /código/);
  const ask = () => b.req('POST', '/api/auth/email-code', { email });
  // Even enough early retries to exceed the IP cap must not consume the hourly budget.
  for (let i = 0; i < 11; i++) assert.equal((await ask()).status, 429);
  const advance = ms => db.run('UPDATE email_codes SET sent_at=sent_at-? WHERE email=?', ms, email);
  advance(61000);
  const next = await requestCode(b, email);
  assert.equal(await verify(b, first), 'expired');
  for (let i = 1; i <= 5; i++) {
    const code = next.code === '000000' ? '000001' : '000000';
    assert.equal(await verify(b, { ...next, code }), i === 5 ? 'expired' : 'incorrect');
  }
  assert.equal(await verify(b, next), 'expired');
  advance(61000);
  const late = await requestCode(b, email);
  advance(600001);
  assert.equal(await verify(b, late), 'expired');
  await requestCode(b, email);
  advance(61000);
  await requestCode(b, email); // fifth accepted send
  advance(61000);
  assert.equal((await ask()).status, 429);
  assert.equal((await b.me()).user, null);
});

test('email code reuses a verified account without changing its profile', async () => {
  const b = browser(), email = 'reuse-code@example.com';
  await b.finish(await b.ask(email, { birth, agree: true }));
  const uid = (await b.me()).user.id;
  const other = browser();
  assert.equal(await verify(other, await requestCode(other, email.toUpperCase())), 'ok');
  assert.equal((await other.me()).user.id, uid);
  assert.equal((await other.me()).user.birth.date, birth.date);
});

test('Apple verification is tied to the signed-in email and cannot change the account', async () => {
  const b = browser(), email = 'bind-code@example.com', other = 'other-bind-code@example.com';
  const register = username => b.req('POST', '/api/auth/register', { username, password: 'account-test', agree: true, birth });
  await register(email);
  const linkUid = (await b.me()).user.id, n = mails.length;
  assert.equal((await b.req('POST', '/api/auth/email-code', { email: other, linkUid })).status, 400);
  assert.equal(mails.length, n);
  const data = await requestCode(b, email, { linkUid });
  assert.equal(await verify(b, data), 'expired'); // a binding request cannot be redeemed as a normal login
  assert.equal((await browser().req('POST', '/api/auth/email-code/finish', { ...data, linkUid })).status, 401);
  await register(other); // another tab changed the session
  assert.equal((await b.req('POST', '/api/auth/email-code/finish', { ...data, linkUid })).status, 400);
  assert.equal((await b.me()).user.username, other);
  await b.req('POST', '/api/auth/login', { username: email, password: 'account-test' });
  assert.equal(await verify(b, { ...data, linkUid }), 'ok');
  const after = await b.me();
  assert.equal(after.user.id, linkUid);
  assert.deepEqual(after.linked, ['email']);
  assert.equal(await verify(b, { ...data, linkUid }), 'expired');
});
