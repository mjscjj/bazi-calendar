// Run against a local US_EDITION server with Google configured (dummy ID/secret suffice).
// Tests routing and retry without opening a real account picker. Server verification is in oauth.test.js.
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const base = new URL(process.argv[2]);
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  for (const mode of ['web', 'old', 'android', 'ios']) {
    const page = await browser.newPage(mode === 'android' || mode === 'old' ? { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel; wv)' } : {});
    page.setDefaultTimeout(6000);
    if (mode !== 'web') await page.addInitScript((mode) => {
      window.picks = [];
      window.Capacitor = { isNativePlatform: () => true, Plugins: {} };
      if (mode !== 'old') window.Capacitor.Plugins.FlowDayGoogle = {
        async signIn({ nonce }) {
          window.picks.push(nonce);
          if (window.picks.length === 1) return { canceled: true };
          if (window.picks.length === 2) throw new Error('provider unavailable');
          return { idToken: 'invalid-test-token' };
        },
      };
    }, mode);
    await page.route('https://accounts.google.com/**', (route) => route.fulfill({ body: 'Google', contentType: 'text/html' }));
    await page.goto(new URL('#/signin', base).href);
    await page.waitForSelector('#signin');
    const button = page.locator('[data-oauth=google]');
    if (mode === 'old') {
      assert.equal(await button.count(), 0);
      assert.ok(await page.locator('#signin [name=pw]').isVisible());
    } else if (mode === 'web') {
      await button.click();
      await page.waitForURL('https://accounts.google.com/**');
      await page.goBack();
      await button.waitFor();
      assert.ok(await button.isEnabled());
    } else {
      for (let n = 1; n <= 3; ++n) {
        const finish = n === 3 && page.waitForResponse('**/api/auth/google/native');
        await button.click();
        if (finish) assert.equal((await (await finish).json()).auth, 'fail');
        await page.waitForFunction((i) => window.picks.length === i && !document.querySelector('[data-oauth=google]').disabled, n);
      }
      const nonces = await page.evaluate(() => window.picks);
      assert.ok(nonces.every(Boolean));
      assert.equal(new Set(nonces).size, 3);
      assert.equal(page.url(), new URL('#/signin', base).href);
    }
    console.log(mode, 'ok');
    await page.close();
  }
} finally {
  await browser.close();
}
