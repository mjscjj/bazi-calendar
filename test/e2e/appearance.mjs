// Local only. Settings → Appearance: light by default whatever the phone uses; light, dark and auto each stay chosen,
// shown and kept after a reload; tapping elsewhere never changes the choice; auto follows the phone.
//   PLAYWRIGHT_MODULE=… CHROME=… node test/e2e/appearance.mjs
import assert from 'node:assert/strict';
import { openDb } from '../../server/db.js';
import { createServer } from '../../server/app.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const server = createServer({ db: openDb(':memory:'), log: { info() {}, error: console.error }, env: { US_EDITION: '1', BASE_PATH: '/', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1' } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  await Promise.all(['light', 'dark'].map(async (phone) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: phone });
    const r = await ctx.request.post(base + '/api/auth/register', { data: { username: `look-${phone}@example.com`, password: 'Passw0rd!x', agree: true, birth: { date: '1992-03-14', cal: 'solar' } } });
    assert.equal(r.status(), 200);
    const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const open = async () => { await p.goto(base + '/#/settings'); await p.waitForSelector('[data-look]'); };
    const is = async (look, page, why) => assert.deepEqual(await p.evaluate(() => [[...document.querySelectorAll('[data-look][aria-pressed=true]')].map((x) => x.dataset.look).join(), document.documentElement.dataset.theme]), [look, page], `phone ${phone}: ${why}`);
    await open(); await is('light', 'light', 'light by default');
    for (const [look, page] of [['dark', 'dark'], ['auto', phone], ['light', 'light'], ['auto', phone]]) {
      await p.click(`[data-look=${look}]`); await is(look, page, `${look} chosen`);
      await p.click('h1'); await is(look, page, `${look} after tapping elsewhere`);
      await p.reload(); await p.waitForSelector('[data-look]'); await is(look, page, `${look} after a reload`);
    }
    await p.emulateMedia({ colorScheme: phone === 'dark' ? 'light' : 'dark' }); await p.waitForTimeout(200); await is('auto', phone === 'dark' ? 'light' : 'dark', 'auto follows the phone');
    // the first paint already has the chosen look, before the app's code runs
    await p.click('[data-look=dark]'); let first = null;
    await p.route(/\/us\.js/, async (r) => { first = await p.evaluate(() => document.documentElement.dataset.theme || ''); await r.continue(); });
    await p.reload(); await p.waitForSelector('[data-look]'); assert.equal(first, 'dark', `phone ${phone}: dark from the first paint`);
    assert.deepEqual(errors, []); await ctx.close(); console.log('phone', phone, 'ok');
  }));
} finally { await browser.close(); server.close(); }
