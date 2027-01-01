// Local only. Stub the iOS plugin FlowDayNative and check the website uses it:
// Settings → Daily reminder (pick a time, turn off, permission denied) and the share sheet / invite going through the native sheet.
// Without the plugin (a browser) the reminder row must not show.
// In the app with in-app purchase off, someone who isn't a member sees the free part of every feature and nothing for sale: no locks, no membership page; a member still does (membership.mjs walks the features).
import assert from 'node:assert/strict';
import { openDb } from '../../server/db.js';
import { createServer } from '../../server/app.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const db = openDb(':memory:');
const server = createServer({ db, env: { US_EDITION: '1', BASE_PATH: '/', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', MEMBER_FOR_ALL: '1' } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROME });
const VP = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const signUp = (p, tag) => p.evaluate(async (tag) => (await fetch('/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: `native-${tag}-${Date.now()}@example.com`, password: 'Passw0rd!x', agree: true, lang: 'en', nickname: 'Ana', birth: { date: '1990-02-03', cal: 'solar' } }) })).status, tag);
try {
  // in a browser: no reminder row
  {
    const p = await browser.newPage(VP);
    await p.goto(base + '/?lang=en'); assert.equal(await signUp(p, 'web'), 200);
    await p.goto(base + '/#/settings'); await p.reload(); await p.waitForSelector('[data-a=lang]');
    assert.equal(await p.locator('[data-a=remind]').count(), 0, 'no reminder without the app');
    assert.equal(await p.locator('#getApp').count(), 1, 'the browser offers the iPhone app');
    await p.close();
  }
  for (const deny of [false, true]) {
    const p = await browser.newPage(VP);
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript((deny) => {
      window.calls = [];
      let on = null;
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { FlowDayNative: {
        reminderStatus: async () => (calls.push(['status']), on ? { permission: 'granted', on: true, ...on } : { permission: 'prompt', on: false }),
        setReminder: async (o) => { calls.push(['set', o]); if (deny) return { on: false, permission: 'denied' }; on = { hour: o.hour, minute: o.minute }; return { on: true, permission: 'granted', ...on }; },
        cancelReminder: async () => { calls.push(['cancel']); on = null; return { on: false }; },
        setWidgetData: async (o) => { calls.push(['widget', { token: o.token, data: o.data && JSON.parse(o.data), tz: o.tz }]); return { ok: true }; },
        share: async (o) => { calls.push(['share', { ...o, image: o.image ? o.image.slice(0, 22) : undefined }]); return { completed: true, activity: 'x' }; },
      } } };
    }, deny);
    await p.goto(base + '/?lang=en'); assert.equal(await signUp(p, 'app' + deny), 200);
    // Today hands the widget 8 days and, signed in, the read-only token
    await p.goto(base + '/#/today'); await p.reload(); await p.waitForSelector('#daycard .scoreline');
    await p.waitForFunction(() => calls.some((c) => c[0] === 'widget'));
    const wd = await p.evaluate(() => calls.find((c) => c[0] === 'widget')[1]);
    assert.equal(wd.data.days.length, 8); assert.ok(wd.token && wd.token.length > 20); assert.ok(wd.tz);
    await p.reload(); await p.waitForSelector('#daycard .scoreline'); await p.waitForTimeout(800);
    assert.equal(await p.evaluate(() => calls.filter((c) => c[0] === 'widget').length), 0, 'not sent again the same day');
    await p.goto(base + '/#/settings'); await p.reload(); await p.waitForSelector('[data-a=remind]');
    await p.waitForFunction(() => /Off/.test(document.querySelector('#remindVal')?.textContent || ''));
    await p.click('[data-a=remind]'); await p.waitForSelector('#sheet [data-h="8"]');
    assert.equal(await p.locator('#remindOff').count(), 0);
    await p.click('#sheet [data-h="8"]');
    if (deny) {
      await p.getByText(/Turn them on in iPhone Settings/).waitFor();
    } else {
      await p.waitForFunction(() => /8:00/.test(document.querySelector('#remindVal')?.textContent || ''));
      const set = await p.evaluate(() => calls.find((c) => c[0] === 'set')[1]);
      assert.deepEqual([set.hour, set.minute], [8, 0]);
      assert.ok(set.title && set.body);
      await p.click('[data-a=remind]'); await p.waitForSelector('#remindOff');
      assert.equal(await p.getAttribute('#sheet [data-h="8"]', 'aria-pressed'), 'true');
      await p.click('#remindOff');
      await p.waitForFunction(() => /Off/.test(document.querySelector('#remindVal')?.textContent || ''));
      assert.ok(await p.evaluate(() => calls.some((c) => c[0] === 'cancel')));
      // share from You: the image goes to the native sheet
      await p.goto(base + '/#/you'); await p.waitForTimeout(1200);
      const shareBtn = p.locator('button', { hasText: /^Share$/ }).first();
      await shareBtn.scrollIntoViewIfNeeded(); await shareBtn.click();
      await p.waitForSelector('#doShare'); await p.click('#doShare');
      await p.waitForFunction(() => calls.some((c) => c[0] === 'share'));
      const sh = await p.evaluate(() => calls.find((c) => c[0] === 'share')[1]);
      assert.ok(sh.image.startsWith('data:image/jpeg'), 'image shared natively');
      assert.equal(await p.locator('a#doSave').count(), 0, 'no download link in the app');
      // saving: through the system menu, or straight into Photos when the app can
      await p.evaluate(() => { calls.length = 0; }); await p.click('#doSave'); await p.waitForFunction(() => calls.some((c) => c[0] === 'share' && c[1].image && !c[1].text));
      // invite a friend: text and link go to the native sheet
      await p.goto(base + '/#/friends'); await p.waitForSelector('#view');
      await p.evaluate(() => { calls.length = 0; });
      await p.locator('button', { hasText: /^Invite a friend$/ }).first().click();
      await p.waitForFunction(() => calls.some((c) => c[0] === 'share'));
      const inv = await p.evaluate(() => calls.find((c) => c[0] === 'share')[1]);
      assert.ok(inv.url.includes('/i/') && !inv.text, 'invite shared natively, as one message: the link alone');
    }
    if (!deny) {
      // nothing for sale in the app while in-app purchase is off: no way to membership, no locked buttons
      await p.goto(base + '/#/you'); await p.waitForSelector('#sig');
      assert.equal(await p.locator('#sig a[href="#/plus"], #sig a[href="#/name"], #sig a[href="#/house"]').count(), 0, 'the features, without the way to membership');
      await p.goto(base + '/#/me'); await p.waitForSelector('.ttile');
      assert.equal(await p.locator('a[href="#/plus"]').count(), 0, 'no membership link by the footprints');
      await p.goto(base + '/#/settings'); await p.waitForSelector('[data-a=out]');
      assert.equal(await p.locator('a[href="#/plus"]').count(), 0, 'no membership row in Settings');
      assert.equal(await p.locator('#getApp').count(), 0, 'no App Store link inside the app');
      await p.goto(base + '/#/friends'); await p.waitForSelector('#invite');
      assert.equal(await p.locator('#addKin').count(), 1, 'one person by birthday is free');
      for (const pg of ['plus', 'name', 'house']) { // this shell never declared the camera: picking a picture could end the app, so no floor plans
        await p.goto(base + '/#/' + pg); await p.waitForFunction(() => location.hash === '#/you');
      }
      await p.goto(base + '/#/terms'); await p.waitForSelector('#view h1');
      assert.ok(!/Gumroad|App Store purchases/.test(await p.locator('#view').innerText()), 'terms do not describe paying');
      assert.equal(await p.locator('#view').getByText(/For members|Become a member|Unlock Flow Day/).count(), 0);
      // a membership bought on the website still opens everything in the app
      db.run("UPDATE users SET member_until = ? WHERE username LIKE 'native-appfalse-%'", new Date(Date.now() + 30 * 864e5).toISOString());
      await p.goto(base + '/#/you'); await p.reload(); await p.waitForSelector('#sig');
      await p.goto(base + '/#/plus'); await p.getByText(/You're a .* member/).waitFor();
      db.run("UPDATE users SET member_until = NULL WHERE username LIKE 'native-appfalse-%'");
      await p.goto(base + '/#/settings'); await p.reload();
      // signing out wipes the widget right away
      await p.goto(base + '/#/settings'); await p.waitForSelector('[data-a=out]');
      await p.evaluate(() => { calls.length = 0; });
      await p.click('[data-a=out]');
      await p.waitForFunction(() => calls.some((c) => c[0] === 'widget'));
      const cleared = await p.evaluate(() => calls.find((c) => c[0] === 'widget')[1]);
      assert.ok(!cleared.data && !cleared.token, 'widget cleared on sign-out');
    }
    assert.deepEqual(errors, []);
    console.log(deny ? 'denied permission handled' : 'reminder, share and invite go native');
    await p.close();
  }
} finally {
  await browser.close();
  server.close();
}
