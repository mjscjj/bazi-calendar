// Local only. The start of the app: the loading picture (index.html, fdBoot), slow and broken connections, and pages whose
// code arrives when they are first opened. ENGINE=webkit runs it in WebKit, the engine of the iPhone app. SHOTS=<dir> keeps pictures.
import assert from 'node:assert/strict';
import { openDb } from '../../server/db.js';
import { createServer } from '../../server/app.js';
const pw = await import(process.env.PLAYWRIGHT_MODULE), webkit = process.env.ENGINE === 'webkit';
const server = createServer({ db: openDb(':memory:'), env: { US_EDITION: '1', BASE_PATH: '/', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', MEMBER_FOR_ALL: '1' } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await (webkit ? pw.webkit.launch() : pw.chromium.launch({ executablePath: process.env.CHROME }));
const APP = () => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {} }; };
const NATIVE_READY = "!!document.querySelector('#topRight #langBtn') && !!document.querySelector('#view > *')"; // what the iPhone app waits for (CapacitorView.swift)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function open({ app = true, signedIn = false, locale = 'en-US', guest = false, first = false } = {}) {
  const c = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, locale });
  if (signedIn) assert.equal((await c.request.post(base + '/api/auth/register', { data: { username: `boot-${Date.now()}-${Math.random()}@example.com`, password: 'Passw0rd!x', agree: true, lang: 'en', nickname: 'Ana', birth: { date: '1990-02-03', cal: 'solar' } } })).status(), 200);
  const p = await c.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message));
  if (app) await p.addInitScript(APP);
  if (!first) await p.addInitScript(() => localStorage.setItem('fd.hello', '1')); // not the very first opening, which stays a little to be read
  if (guest) await p.addInitScript(() => localStorage.setItem('sixty.guest', JSON.stringify({ gz: '甲子', birth: { date: '1990-02-03', cal: 'solar' } })));
  return p;
}
const up = (p) => p.evaluate(() => document.documentElement.classList.contains('loading'));
const gone = (p) => p.waitForFunction(() => !document.getElementById('boot') || !document.documentElement.classList.contains('loading'));
const shot = (p, name) => (process.env.SHOTS && !webkit ? p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null); // WebKit won't take one while a file is held back
const step = (s) => console.log('ok', s);
try {
  { // a slow start in the app: the picture shows before the styles and the code, says so at 3 s, offers a retry at 10 s, then gives way
    const p = await open(); let release; const held = new Promise((r) => { release = r; });
    await p.route('**/us.js', async (r) => { await held; await r.continue(); });
    let css; const cssHeld = new Promise((r) => { css = r; }); await p.route('**/*.css', async (r) => { await cssHeld; await r.continue(); });
    p.goto(base + '/?lang=en').catch(() => {});
    await p.waitForFunction(NATIVE_READY); assert.ok(await up(p)); await wait(400); await shot(p, '1-start');
    assert.ok(await p.locator('#bootImg').isVisible()); assert.equal(await p.locator('header.top').isVisible(), false, 'nothing unstyled shows behind it');
    css(); await p.waitForFunction(() => /Opening your calendar/.test(document.getElementById('bootMsg').textContent)); await shot(p, '2-three-seconds');
    assert.equal(await p.locator('#bootRetry').isVisible(), false);
    await p.waitForSelector('#bootRetry:visible', { timeout: 12000 }); assert.match(await p.textContent('#bootMsg'), /network is slow/); await shot(p, '3-ten-seconds');
    release(); await gone(p); assert.ok(await p.locator('#birthForm').isVisible()); assert.ok(await p.locator('.hero img').getAttribute('src'), 'the landing painting is back');
    await shot(p, '4-landing'); assert.deepEqual(p.errors, []); await p.context().close(); step('slow start');
  }
  { // the very first opening says what Flow Day is and stays about 3 s; later ones go at once, with your own portrait on the calendar
    const p = await open({ first: true, guest: true }); await p.goto(base + '/?lang=en', { waitUntil: 'commit' }); await p.waitForSelector('#bootHi h1'); const t0 = Date.now();
    assert.match(await p.textContent('#bootHi h1'), /guide\s*to Chinese luck/); assert.equal(await p.locator('#bootHi .bh-pic img').count(), 5); await gone(p); const ms = Date.now() - t0; assert.ok(ms > 2300 && ms < 6000, `${ms} ms`);
    await p.reload({ waitUntil: 'commit' }); const t1 = Date.now(); assert.match(await (await p.waitForFunction(() => document.querySelector('#bootHi .bh-pic img.bh-own')?.getAttribute('src'))).jsonValue(), /jiazi/); /* read in one go: this screen is gone in a moment */ await gone(p); assert.ok(Date.now() - t1 < 2500);
    assert.deepEqual(p.errors, []); await p.context().close(); step('first opening');
  }
  { // a fast start: the page is not drawn before the loading picture has had its frame (the splash would lift on an empty view)
    const p = await open(); await p.addInitScript(() => { window.seen = []; new MutationObserver(() => { const x = document.querySelector('#topRight #langBtn')?.tagName; if (x && seen.at(-1) !== x) seen.push(x); }).observe(document, { childList: true, subtree: true }); });
    await p.goto(base + '/?lang=en'); await gone(p); assert.deepEqual(await p.evaluate(() => seen), ['I', 'BUTTON']); await p.context().close(); step('fast start');
  }
  for (const file of ['us.js', 'js/core.js', 'content.json', 'us.css', 'api/me']) { // one file never arrives: two tries by itself, then the button
    const p = await open(); let tries = 0; await p.route((u) => u.pathname === '/' + file, (r) => { tries++; return r.abort(); });
    await p.goto(base + '/?lang=en'); await p.waitForFunction(() => /couldn’t load/.test(document.getElementById('bootMsg')?.textContent || ''), null, { timeout: 25000 });
    assert.ok(tries >= 3, `${file}: ${tries} tries`); assert.ok(await p.locator('#bootRetry').isVisible()); if (file === 'us.js') await shot(p, '5-failed');
    await p.unroute(() => true).catch(() => {}); await p.unrouteAll(); await p.click('#bootRetry'); await gone(p); await p.locator('#birthForm').waitFor(); await p.context().close(); step('failed then retried: ' + file);
  }
  { // it heals by itself when the file comes back before the tries run out
    const p = await open({ signedIn: true }); let n = 0; await p.route('**/js/today.js', (r) => (n++ < 1 ? r.abort() : r.continue()));
    await p.goto(base + '/'); await p.waitForSelector('#daycard .scoreline', { timeout: 15000 }); await gone(p); await p.context().close(); step('heals by itself');
  }
  { // the whole connection drops while loading: it stays on this page, and starts by itself once the site answers again
    const p = await open(); await p.route((u) => u.pathname !== '/', (r) => r.abort());
    await p.goto(base + '/?lang=en'); await p.waitForFunction(() => /couldn’t load/.test(document.getElementById('bootMsg')?.textContent || '')); assert.ok(await p.locator('#bootImg').isVisible());
    await p.unrouteAll(); await gone(p); await p.locator('#birthForm').waitFor(); await p.context().close(); step('connection lost and found');
  }
  { // the phone says it is back online: no need to wait for the next try
    const p = await open(); await p.route('**/content.json', (r) => r.abort()); await p.addInitScript(() => sessionStorage.setItem('fd.boot', '2'));
    await p.goto(base + '/?lang=en'); await p.waitForFunction(() => /couldn’t load/.test(document.getElementById('bootMsg')?.textContent || '')); await p.unrouteAll();
    await p.evaluate(() => dispatchEvent(new Event('online'))); await gone(p); await p.locator('#birthForm').waitFor(); await p.context().close(); step('back online');
  }
  for (const [locale, re] of [['es-MX', /Abriendo/], ['zh-CN', /正在打开/], ['zh-TW', /正在開啟/]]) {
    const p = await open({ locale }); await p.route('**/us.js', async (r) => { await wait(4000); await r.continue(); }); p.goto(base + '/').catch(() => {});
    await p.waitForFunction((s) => new RegExp(s).test(document.getElementById('bootMsg')?.textContent || ''), re.source); if (locale === 'zh-CN') await shot(p, '6-zh');
    await gone(p); assert.equal(await p.evaluate(() => Object.keys(fdPre).every((u) => performance.getEntriesByType('resource').filter((e) => e.name.endsWith('/' + u)).length <= 1)), true, 'the early download is the one used'); await p.context().close(); step(locale);
  }
  { // browsers: a new visitor gets the landing page itself; someone signed in never sees the landing
    const p = await open({ app: false }); await p.route('**/us.js', async (r) => { await wait(1500); await r.continue(); }); p.goto(base + '/?lang=en').catch(() => {});
    await p.locator('#birthForm').waitFor(); assert.equal(await up(p), false); assert.equal(await p.locator('#boot').isVisible(), false); await p.context().close();
    const q = await open({ app: false, signedIn: true }); await q.route('**/js/today.js', async (r) => { await wait(1500); await r.continue(); }); q.goto(base + '/').catch(() => {});
    await q.waitForFunction(() => document.documentElement.classList.contains('loading')); await wait(900); assert.equal(await q.locator('#birthForm').isVisible(), false); assert.equal(await q.locator('#view .skeleton').count(), 0, 'one loading picture, not two'); await shot(q, '7-browser-signed-in');
    await q.waitForSelector('#daycard .scoreline'); await gone(q); assert.deepEqual(q.errors, []); await q.context().close(); step('browsers');
  }
  { // a birthday kept on the phone goes straight to Today; pages open on demand; the last tap wins; everything is there offline later
    const p = await open({ guest: true }); await p.goto(base + '/?lang=en'); await p.waitForSelector('#daycard'); await gone(p);
    await p.waitForFunction(() => ['calendar', 'oracle', 'friends', 'me', 'settings', 'plus', 'name'].every((k) => performance.getEntriesByType('resource').some((e) => e.name.endsWith(`/js/${k}.js`)))); await wait(300);
    await p.route('**/*.js', (r) => r.abort()); for (const [h, sel] of [['calendar', '#view .page'], ['you', '.me-sign'], ['settings', '[data-a=lang]'], ['terms', '#view h1']]) { await p.evaluate((x) => { location.hash = '#/' + x; }, h); await p.waitForSelector(sel); }
    assert.deepEqual(p.errors, []); await p.context().close(); step('pages fetched ahead');
    const q = await open({ guest: true }); await q.route('**/js/calendar.js', async (r) => { await wait(1500); await r.continue(); }); await q.goto(base + '/?lang=en'); await q.waitForSelector('#daycard'); await gone(q);
    await q.evaluate(() => { location.hash = '#/calendar'; }); await wait(400); assert.equal(await q.locator('#view .skeleton').count() > 0, true, 'a page on its way shows a placeholder');
    await q.evaluate(() => { location.hash = '#/settings'; }); await q.waitForSelector('[data-a=lang]'); await wait(1800); assert.ok(await q.locator('[data-a=lang]').isVisible(), 'the late page does not replace the one opened after it');
    await q.context().close(); step('last tap wins');
    const r = await open({ guest: true }); await r.route("**/js/calendar.js", (x) => x.abort()); await r.goto(base + '/?lang=en'); await r.waitForSelector('#daycard'); await gone(r);
    await r.evaluate(() => { location.hash = '#/calendar'; }); await r.waitForSelector('#reload'); await r.context().close(); step('a page that cannot arrive');
  }
  { const p = await open({ signedIn: true }); await p.goto(base + '/#/friends'); await p.waitForSelector('#invite'); await gone(p); await p.goto(base + '/#/terms'); await p.reload(); await p.waitForSelector('#view h1'); await gone(p); assert.deepEqual(p.errors, []); await p.context().close(); step('opened on another page'); }
} finally { await browser.close(); server.close(); }
