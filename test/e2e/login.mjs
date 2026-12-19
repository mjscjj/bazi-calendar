// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs CHROME=/path/to/chrome node test/e2e/login.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { openDb } from '../../server/db.js';
import { createServer } from '../../server/app.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const db = openDb(':memory:');
let code;
const server = createServer({ db, alipay: null,
  env: { GENDER_OPTIONAL: '1', US_EDITION: '1', BASE_PATH: '/', COOKIE_SECURE: '0', RESEND_API_KEY: 'fake', GOOGLE_CLIENT_ID: 'google', GOOGLE_CLIENT_SECRET: 'test',
    APPLE_TEAM_ID: 'team', APPLE_KEY_ID: 'kid', APPLE_BUNDLE_ID: 'test', APPLE_GRANT_KEY: '0'.repeat(64),
    APPLE_PRIVATE_KEY: crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' }) },
  fetch: async (url, opts) => {
    assert.equal(String(url), 'https://api.resend.com/emails');
    code = JSON.parse(opts.body).text.match(/^\d{6}$/m)[0];
    return Response.json({ id: 'fake' });
  } });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  for (const [mode, lang] of [['web', 'en'], ['ios', 'zh'], ['old', 'es'], ['android', 'zh-Hant']]) {
    const p = await browser.newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    const errors = [];
    p.setDefaultTimeout(6000);
    p.on('pageerror', e => errors.push(e.message));
    if (mode !== 'web') await p.addInitScript(mode => {
      const plugin = { signIn: async () => { window.calls = (window.calls || 0) + 1; return { canceled: true }; } };
      window.Capacitor = { isNativePlatform: () => true, Plugins: {
        FlowDayGoogle: mode !== 'old' && plugin, FlowDayApple: mode === 'ios' && plugin,
      } };
    }, mode);
    const base = 'http://127.0.0.1:' + server.address().port + '/?lang=' + lang;
    await p.goto(base + '#/signin');
    await p.waitForSelector('[data-oauth=email]');
    const ids = await p.locator('[data-oauth]').evaluateAll(bs => bs.map(b => b.dataset.oauth));
    assert.deepEqual(ids, mode === 'ios' ? ['apple', 'google', 'email'] : mode === 'old' ? ['email'] : ['google', 'email']);
    if (mode === 'ios') {
      for (const via of ['apple', 'apple', 'google']) {
        await p.click('[data-oauth=' + via + ']');
        await p.waitForSelector('[data-oauth=' + via + ']:enabled');
      }
      assert.equal(await p.evaluate(() => window.calls), 3);
    }
    await p.click('summary');
    assert.ok(await p.isVisible('#signin [name=pw]'));
    await p.route('**/api/auth/login', r => r.abort('internetdisconnected'));
    await p.fill('#signin [name=email]', mode + '@example.com');
    await p.fill('#signin [name=pw]', 'test-password');
    await p.click('#signin button[type=submit]');
    await p.waitForSelector('#signin .err:not(:empty)');
    assert.ok(await p.isEnabled('#signin button[type=submit]'));
    assert.doesNotMatch(await p.textContent('#signin .err'), /Failed to fetch|NetworkError/);
    assert.equal(await p.inputValue('#signin [name=email]'), mode + '@example.com');
    await p.unroute('**/api/auth/login');
    await p.click('[data-oauth=email]');
    assert.equal(await p.isVisible('#useLink'), mode === 'web');
    await p.fill('#askCode [name=email]', mode + '@example.com');
    await p.click('#askCode button[type=submit]');
    await p.waitForSelector('[name=otp]');
    assert.ok(await p.isDisabled('#resend'));
    await p.reload();
    await p.waitForSelector('[name=otp]');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + mode + '.png' });
    await p.fill('[name=otp]', code === '123456' ? '012345' : '123456');
    await p.waitForSelector('.email-code .err:not(:empty)');
    await p.fill('[name=otp]', code.slice(0, 3) + ' ' + code.slice(3));
    await p.waitForFunction(() => !sessionStorage.getItem('fd.pendingEmail'));
    const me = await p.evaluate(async () => (await fetch('/api/me')).json());
    assert.equal(me.user.username, mode + '@example.com');
    if (mode === 'ios') {
      const email = 'bind-apple@example.com';
      const created = await p.request.post(base.split('?')[0] + 'api/auth/register', {
        data: { username: email, password: 'login-test', agree: true, birth: { date: '1994-06-02', cal: 'solar' } },
      });
      assert.ok(created.ok());
      await p.goto(base + '#/settings');
      await p.reload();
      await p.click('[data-a=methods]');
      await p.click('#verifyForApple');
      assert.equal(await p.inputValue('#askCode [name=email]'), email);
      assert.equal(await p.isEditable('#askCode [name=email]'), false);
      await p.click('#askCode button[type=submit]');
      await p.waitForSelector('[name=otp]');
      await p.reload();
      await p.waitForSelector('[name=otp]');
      assert.equal(await p.locator('#changeEmail, #useLink').count(), 0);
      await p.fill('[name=otp]', code);
      await p.waitForFunction(() => window.calls === 1); // native prompt automatically follows verification
      await p.click('[data-a=methods]');
      await p.click('#linkApple'); // cancellation permits retry without a second verification
      await p.waitForFunction(() => window.calls === 2);
      const after = await p.evaluate(async () => (await fetch('/api/me')).json());
      assert.equal(after.user.username, email);
      assert.deepEqual(after.linked, ['email']);
    }
    if (mode === 'ios') {
      await p.goto(base + '#/settings');
      await p.reload();
      await p.route('**/api/auth/logout', r => r.abort('internetdisconnected'));
      await p.click('[data-a=out]');
      await p.waitForSelector('#toast.on');
      assert.match(await p.textContent('#toast'), /退出登录尚未确认/);
      assert.ok(await p.isEnabled('[data-a=out]'));
      assert.ok((await (await p.request.get(base.split('?')[0] + 'api/me')).json()).user);
      await p.unroute('**/api/auth/logout');
      await p.click('[data-a=out]');
      await p.waitForSelector('#birthForm');
      assert.ok(!(await (await p.request.get(base.split('?')[0] + 'api/me')).json()).user);
    }
    assert.deepEqual(errors, []);
    console.log(mode, lang, 'OK');
    await p.close();
  }
} finally {
  await browser.close();
  await new Promise(r => server.close(r));
  db.close();
}
