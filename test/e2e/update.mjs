// "There is a new version", on the web and in the iPhone app: node test/e2e/update.mjs [en|zh|es]   SHOTS=<dir> keeps pictures
import assert from 'node:assert/strict';
import { openDb } from '../../server/db.js';
import { createServer } from '../../server/app.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const lang = process.argv[2] || 'en', db = openDb(':memory:');
const server = createServer({ db, log: { info() {}, error: console.error }, fetch: async () => ({ json: async () => ({ results: [{ version: '1.0.6' }] }) }),
  env: { US_EDITION: '1', BASE_PATH: '/', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', MEMBER_FOR_ALL: '1', APPLE_IAP_ENABLED: '1' } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, browser = await chromium.launch({ executablePath: process.env.CHROME });
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
async function visit(name, { app, ua, size = { width: 390, height: 844 } } = {}) {
  const ctx = await browser.newContext({ viewport: size, userAgent: ua, reducedMotion: 'reduce', deviceScaleFactor: 2 });
  if (app) await ctx.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {} }; });
  const p = await ctx.newPage(), errors = []; p.setDefaultTimeout(12000); p.on('pageerror', (e) => errors.push(e.message));
  const v = { p, build: null, loads: 0, errors, shot: (n) => (process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${name}-${n}-${lang}.png` }) : null) };
  await p.route('**/api/**', async (r) => { if (!v.build) return r.continue(); const res = await r.fetch(); await r.fulfill({ response: res, headers: { ...res.headers(), 'x-fd-build': v.build } }); });
  p.on('load', () => { v.loads++; });
  const res = await ctx.request.post(base + '/api/auth/register', { data: { username: `${name}@example.com`, password: 'Passw0rd!x', agree: true, lang, nickname: 'Maya', birth: { date: '1992-03-14', cal: 'solar' } } }); assert.ok(res.ok());
  await p.goto(`${base}/?lang=${lang}#/today`); await p.waitForSelector('#view .page'); await p.waitForTimeout(700);
  v.go = async (h) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(900); };
  // away for some minutes and back; the clock is moved, not waited for
  v.away = async (min) => { await p.evaluate((m) => { const now = Date.now, set = (h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); };
    set(true); const shift = m * 60000; Date.now = () => now() + shift; set(false); }, min); await p.waitForTimeout(1600); };
  return v;
}
const card = '#update';
async function web(name, size) {
  const v = await visit(name, { size }), { p } = v;
  await p.waitForTimeout(4300); assert.equal(await p.locator(card).count(), 0, 'nothing new, nothing said');
  await v.go('#/settings'); await p.click('#updCheck'); await p.waitForSelector('#toast.on'); await v.shot('settings-latest');
  await v.go('#/today'); v.build = 'next00000001';
  await v.away(5); assert.equal(await p.locator(card).count(), 0, 'a short time away asks nothing');
  await p.evaluate(() => fetch('api/version')); await v.go('#/calendar'); await v.go('#/friends'); await p.waitForSelector(card + '[data-kind=site]'); await v.shot('card');
  await v.go('#/me'); assert.equal(await p.locator(card).count(), 0); await p.waitForSelector('#updLine .upd-line'); await v.shot('me');
  await v.go('#/settings'); await p.waitForSelector('[data-update=site]'); await p.locator('[data-update=site]').scrollIntoViewIfNeeded(); await v.shot('settings');
  await v.go('#/calendar'); await p.waitForSelector(card); await p.click(card + ' .upd-x'); await v.go('#/friends'); assert.equal(await p.locator(card).count(), 0, 'put away stays away');
  await v.go('#/me'); const before = v.loads; await p.click('#updLine [data-update=site]'); await p.waitForFunction(() => document.querySelector('#toast.on')); assert.equal(v.loads, before + 1);
  assert.equal(await p.locator('#updLine .upd-line').count(), 0, 'after the refresh it is the new one');
  assert.deepEqual(v.errors, []); await p.context().close(); console.log(name, 'ok');
}
async function back() {
  const v = await visit('back'), { p } = v; await p.waitForTimeout(4200);
  v.build = 'next00000002'; let n = v.loads; await v.away(40); await p.waitForTimeout(600); assert.equal(v.loads, n + 1, 'back after 40 minutes: refreshed by itself');
  await p.waitForSelector('#view .page'); await p.waitForTimeout(4600); v.build = 'next00000003'; n = v.loads;
  await p.evaluate(() => { const x = document.createElement('textarea'); x.value = 'half a plan'; document.querySelector('#view').append(x); });
  await v.away(40); assert.equal(v.loads, n, 'never over something being written'); await p.waitForSelector(card);
  assert.deepEqual(v.errors, []); await p.context().close(); console.log('back ok');
}
async function oldApp() {
  const v = await visit('old', { app: true, ua: IOS }), { p } = v;
  await p.waitForSelector(card + '[data-kind=app]'); await v.shot('card');
  assert.equal(await p.getAttribute(card + ' a', 'href'), 'https://apps.apple.com/app/id6848499195');
  await p.click(card + ' .upd-x'); await v.go('#/calendar'); assert.equal(await p.locator(card).count(), 0);
  await v.go('#/me'); await p.waitForSelector('#updLine a[data-update=app]'); await v.shot('me');
  await p.evaluate(() => { document.querySelector('#updLine a').dataset.same = '1'; }); await p.waitForTimeout(5600); assert.equal(await p.locator('#updLine a[data-same]').count(), 1, 'the line is left alone while nothing changes'); await v.go('#/settings'); await p.waitForSelector('a[data-update=app]'); await p.locator('a[data-update=app]').scrollIntoViewIfNeeded(); await v.shot('settings');
  await p.reload(); await p.waitForTimeout(5000); await v.go('#/today'); assert.equal(await p.locator(card).count(), 0, 'not again the next time');
  assert.deepEqual(v.errors, []); await p.context().close(); console.log('old app ok');
}
async function both() { // a site release and an app release at once: one card, then the other on a later page
  const v = await visit('both', { app: true, ua: IOS }), { p } = v; await p.waitForSelector(card + '[data-kind=app]');
  v.build = 'next00000004'; await p.click('.tabs a[data-tab=calendar]'); await p.waitForTimeout(900); await p.click('.tabs a[data-tab=friends]'); await p.waitForSelector(card + '[data-kind=site]');
  await p.click(card + ' .upd-x'); await p.waitForTimeout(600); assert.equal(await p.locator(card).count(), 0, 'closing one does not bring the other');
  await v.go('#/calendar'); await p.waitForSelector(card + '[data-kind=app]'); assert.deepEqual(v.errors, []); await p.context().close(); console.log('both ok');
}
async function newApp() {
  for (const ua of [IOS + ' FlowDayCamera', IOS + ' FlowDayCamera FlowDay/1.0.10']) {
    const v = await visit('new' + ua.length, { app: true, ua }), { p } = v; await p.waitForTimeout(4600);
    assert.equal(await p.locator(card).count(), 0, 'the newest app hears nothing'); await v.go('#/settings'); await p.waitForSelector('#updCheck');
    if (ua.includes('1.0.10')) assert.match(await p.innerText('#updCheck'), /1\.0\.10/);
    assert.deepEqual(v.errors, []); await p.context().close();
  }
  console.log('new app ok');
}
try { await Promise.all([web('phone'), web('desk', { width: 1280, height: 820 }), back(), oldApp(), both(), newApp()]); } finally { await browser.close(); server.close(); }
process.exit(0);
