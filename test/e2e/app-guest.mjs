// What a guest can open, on the web and in the iPhone app: node test/e2e/app-guest.mjs [en|zh|es]   SHOTS=<dir> keeps pictures
// Both keep the other days, the month and the full chart for a free account; the app leaves all of today open.
import assert from 'node:assert/strict';
import { openDb } from '../../server/db.js';
import { createServer } from '../../server/app.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const lang = process.argv[2] || 'en';
const server = createServer({ db: openDb(':memory:'), log: { info() {}, error: console.error }, fetch: async () => ({ json: async () => ({ results: [] }) }),
  env: { US_EDITION: '1', BASE_PATH: '/', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', MEMBER_FOR_ALL: '1', APPLE_IAP_ENABLED: '1' } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, browser = await chromium.launch({ executablePath: process.env.CHROME });
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
async function run(who, ua) {
  const app = !!ua, tag = `${lang} ${who}`, ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce', userAgent: ua });
  if (app) await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {} }; });
  await ctx.addInitScript(() => { if (!localStorage.getItem('sixty.guest')) localStorage.setItem('sixty.guest', JSON.stringify({ gz: '己丑', birth: { date: '1992-03-14', cal: 'solar' } })); });
  const p = await ctx.newPage(), errors = []; p.setDefaultTimeout(9000); p.on('pageerror', (e) => errors.push(e.message));
  const n = (s) => p.locator(s).count(), shot = async (k) => { if (process.env.SHOTS) { await p.waitForTimeout(500); await p.screenshot({ path: `${process.env.SHOTS}/${lang}-${who}-${k}.png`, fullPage: true }); } };
  const go = async (h, ready) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForSelector(ready); };
  const asked = async (sel, what) => { await p.locator(sel).first().click(); await p.waitForSelector('#signup'); assert.ok(await p.isVisible('#signup'), `${tag}: ${what} asks for an account`); await p.click('#sheet .x'); await p.waitForSelector('#signup', { state: 'detached' }); };
  await p.goto(`${base}/?lang=${lang}#/today`); await p.waitForSelector('#daycard .scoreline'); await p.waitForSelector('#joinSlot .join'); await shot('today');
  for (const s of ['.glance', '.dodont', '.band', '.why-btn', '.checkin']) assert.equal(await n(s) > 0, app, `${tag}: ${s} on today`);
  assert.equal(await n('#week .shut'), 6, `${tag}: the other days are closed`); assert.equal(await n('#tmr'), 0, `${tag}: nor is tomorrow told below`); assert.equal(await n('[data-tip=save]'), 0, `${tag}: one invitation, not two`);
  if (app) { await p.click('.glance .best'); await p.waitForSelector('#dial'); await p.click('#sheet .x'); await p.waitForSelector('#dial', { state: 'detached' }); }
  await asked('#week .shut', 'another day'); await asked('#joinSlot .jn-go', 'the card');
  await go('#/calendar', '#agenda .join'); assert.equal(await n('#cal button[class*=lv]'), 1, `${tag}: the month colors today only`); await asked('#cal .shut', 'a day in the month'); await shot('calendar');
  await go('#/you', '#yearsSec .join'); assert.equal(await n('#elemsCard .t2-shut'), 3, `${tag}: three elements are closed`); await asked('#fullBtn', 'the full chart'); await asked('.me-tabs [data-tab=life]', 'the living guide'); await shot('me');
  assert.deepEqual(errors, [], tag); await ctx.close(); console.log(tag, 'ok');
}
await Promise.all([run('web'), run('app', IOS + ' FlowDayCamera'), run('app107', IOS + ' FlowDayCamera FlowDay/1.0.7'), run('app105', IOS)]);
await browser.close(); server.close();
