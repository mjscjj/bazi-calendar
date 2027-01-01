// Local only. Stub the native StoreKit surface and signature decoder, use real
// account, order, access and page logic. No Apple credentials or transactions.
import assert from 'node:assert/strict';
import { openDb } from '../../server/db.js';
import { createServer } from '../../server/app.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
process.env.JIAO_FAKE = 'sheng';
const db = openDb(':memory:');
const server = createServer({
  db,
  env: {
    US_EDITION: '1',
    BASE_PATH: '/',
    PUBLIC_URL: 'https://flowday.mindflow.zone',
    COOKIE_SECURE: '0',
    GENDER_OPTIONAL: '1',
    MEMBER_FOR_ALL: '1',
    APPLE_IAP_ENABLED: '1',
    CHAT_AI: 'fake',
  },
  verifyApple: async (_, value) => JSON.parse(value),
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROME });
// the app versions that sell (1.0.6 build 13 on) say so in the user agent
const userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 FlowDayCamera';
try {
  for (const [page, trigger, result] of [
    ['name', '#nmBuy', '.nm-cand'],
    ['oracle', '#moreOffer', '#moreBack'],
    ['oracle', '.deep-row', '.deep-card'],
    ['plus', '#iapOffer', '#iapManage'],
    ['report', '#rpYear', '#rp-months'], // already a member, not on the yearly plan: the yearly plan is sold right there
  ]) {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, timezoneId: 'UTC', userAgent });
    const errors = [];
    p.on('pageerror', e => {
      errors.push(e.message);
      console.error(e.message);
    });
    p.on('request', r => {
      if (/gumroad|pay\/orders/.test(r.url())) errors.push(r.url());
    });
    p.setDefaultTimeout(8000);
    await p.addInitScript(() => {
      window.counts = { finish: 0, restore: 0, purchase: 0, manage: 0 };
      window.Capacitor = {
        isNativePlatform: () => true,
        getPlatform: () => 'ios',
        Plugins: {
          FlowDayPurchase: {
            addListener: (_, cb) => {
              window.notify = cb;
            },
            products: async () => ({
              products: ['plus.monthly', 'plus.yearly', 'name'].map((k, i) => ({
                id: 'zone.mindflow.flowday.' + k,
                displayPrice: ['$4.99', '$29.99', '$9.99'][i],
              })),
            }),
            async purchase({ productId, appAccountToken }) {
              if (!counts.purchase++) return { status: 'canceled' };
              const id = appAccountToken.slice(0, 16);
              const sub = productId.includes('.plus.');
              window.tx = {
                transactionId: id,
                jws: JSON.stringify({
                  productId,
                  appAccountToken,
                  transactionId: id,
                  originalTransactionId: id,
                  type: sub ? 'Auto-Renewable Subscription' : 'Non-Consumable',
                  environment: 'Sandbox',
                  bundleId: 'zone.mindflow.flowday',
                  purchaseDate: Date.now(),
                  expiresDate: sub ? Date.now() + 86400000 : null,
                  signedDate: Date.now(),
                  price: 4990,
                  currency: 'USD',
                }),
              };
              if (location.hash === '#/friends') {
                setTimeout(() => notify(tx), 200);
                return { status: 'pending' };
              }
              return { status: 'success', ...tx };
            },
            async finish() {
              counts.finish++;
            },
            async transactions({ restore }) {
              if (restore) counts.restore++;
              return { transactions: window.tx ? [tx] : [] };
            },
            async manage() {
              counts.manage++;
              window.stale = true;
            },
            async renewal() {
              const autoRenewStatus = counts.manage && !window.stale ? 0 : 1;
              window.stale = false;
              return window.tx && tx.jws.includes('.plus.')
                ? {
                    jws: JSON.stringify({
                      environment: 'Sandbox',
                      originalTransactionId: tx.transactionId,
                      autoRenewStatus,
                      signedDate: Date.now(),
                    }),
                  }
                : {};
            },
          },
        },
      };
    });
    async function post(path, data) {
      const r = await p.request.post(base + '/api/' + path, { data, headers: { 'X-TZ': 'UTC' } });
      if (!r.ok()) throw Error(await r.text());
    }
    await post('auth/register', {
      username: page + db.get('SELECT COUNT(*) n FROM users').n + '@example.com',
      password: 'test-pass',
      agree: true,
      birth: { date: '1992-03-14' },
    });
    if (page === 'name') await post('name', { given: 'Alice', family: 'Brown', vibe: 'steady' });
    if (page === 'oracle') {
      const date = new Date().toISOString().slice(0, 10);
      await post('draws/today', { date, question: 'Should I take the new job?' });
      await post('draws/today/toss', { date });
    }
    if (page === 'report') {
      const id = db.get('SELECT MAX(id) n FROM users').n; db.run("UPDATE users SET member_until = '2099-01-01T00:00:00.000Z' WHERE id = ?", id);
      await post('report', {}); for (let i = 0; i < 50 && db.get('SELECT status FROM reports').status !== 'ready'; i++) await new Promise(r => setTimeout(r, 200));
    }
    await p.goto(base + '/?lang=' + (process.env.UI_LANG && page === 'report' ? process.env.UI_LANG : 'en') + '#/' + page);
    if (page === 'report') { await p.waitForSelector(trigger); assert.equal(await p.locator('#rpWays button, #rpWays a').count(), 1); await p.waitForFunction(() => /29\.99/.test(document.querySelector('#rpCost').innerText)); if (process.env.SHOTS) { await p.$eval('#rpGate', e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(4000); await p.screenshot({ path: process.env.SHOTS + '/report-gate.png' }); } }
    await p.click(trigger);
    await p.waitForSelector('#iapBuy');
    assert.equal(await p.locator('.iap-panel input').count(), page === 'report' ? 1 : 2);
    if (page === 'plus') await p.check('input[value=monthly]');
    if (process.env.SHOTS) await p.waitForTimeout(400);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + page + '.png' });
    await p.click('#iapBuy');
    await p.waitForSelector('#iapBuy:enabled');
    await p.click('#iapBuy');
    await p.waitForSelector(result);
    assert.equal(new URL(p.url()).hash, '#/' + page);
    assert.ok((await p.evaluate(() => counts.finish)) >= 1);
    if (page === 'plus') {
      await p.click('#iapManage');
      await p.getByText(/Renewal off/).waitFor();
      await p.click('#iapCardRestore');
      await p.waitForFunction(() => counts.restore === 1);
      assert.equal(await p.locator('#iapOffer').count(), 0);
      if (process.env.SHOTS) await p.waitForTimeout(3600);
      if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/manage.png' });
    }
    if (page === 'plus') { // the terms inside the app cover Apple's payments, not the website's
      await p.goto(base + '/?lang=en#/terms'); await p.waitForSelector('.legal');
      const terms = await p.innerText('.legal');
      assert.match(terms, /App Store purchases/); assert.doesNotMatch(terms, /Gumroad|Alipay|PayPal/);
    }
    assert.deepEqual(errors, []);
    console.log(page, await p.evaluate(() => counts));
    await p.close();
  }
} finally {
  await browser.close();
  server.close();
  db.close();
}
