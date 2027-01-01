// Local only. The membership rules as people meet them, in three guises: the website without membership (every feature
// opens to its free part, with one way in to membership), a paying member (all of it), and the iPhone app with in-app
// purchase off (the same free parts, and not a word about membership or a lock).
//   PLAYWRIGHT_MODULE=… CHROME=… [SHOTS=dir] [LANGS=en,zh] node test/e2e/membership.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDb } from '../../server/db.js';
import { createServer } from '../../server/app.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
process.env.JIAO_FAKE = 'sheng';
const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PAID = /Flow Day Signature|Flow Day Plus|For members|Members see|Become a member|Membership|Unlock|Gumroad|专属会员|会员|解锁/;
const browser = await chromium.launch({ executablePath: process.env.CHROME });

async function run(lang, who) {
  const db = openDb(':memory:');
  const server = createServer({ db, gumroad: { plans: { monthly: { cents: 499 }, yearly: { cents: 2999 } }, once: { name: { cents: 999 }, report2027: { cents: 1999 } } }, log: { info() {}, error: console.error },
    env: { US_EDITION: '1', BASE_PATH: '/', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', DAY_TZ: 'America/New_York', MEMBER_FOR_ALL: '1', CHAT_AI: 'fake' } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port, tag = `${lang}-${who}`;
  const ctx = await browser.newContext({ viewport: { width: +(process.env.WIDTH || 390), height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce', ...(who === 'app' ? { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 FlowDayCamera' } : {}), timezoneId: 'America/New_York' });
  if (process.env.DARK) await ctx.addInitScript(() => localStorage.setItem('sixty.theme', '"dark"'));
  const p = await ctx.newPage(), errors = [];
  p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.message));
  if (who === 'app') await p.addInitScript(() => { window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {} }; });
  const call = async (method, path, data) => { const r = await ctx.request.fetch(base + '/api/' + path, { method, data, headers: { 'x-lang': lang, 'x-tz': 'America/New_York' } }); return { status: r.status(), data: await r.json() }; };
  const shot = async (name) => { if (SHOTS) { await p.waitForTimeout(500); await p.screenshot({ path: `${SHOTS}/${tag}-${name}.png`, fullPage: true }); } };
  // the whole page, in the app: nothing about paying, and no way to the membership page
  const clean = async (at) => {
    const n = await p.locator('#view a[href="#/plus"]').count(), up = await p.locator('.up-card').count();
    if (who === 'web') return;
    assert.equal(n, 0, `${tag} ${at}: no link to membership`); assert.equal(up, 0, `${tag} ${at}: no way in`);
    if (who === 'app') { const hit = (await p.locator('#view').innerText()).split('\n').filter((x) => PAID.test(x)); assert.deepEqual(hit, [], `${tag} ${at}: no words about membership`); }
  };
  const wayIn = async (at) => { if (who === 'web') assert.equal(await p.locator('.up-card').count(), 1, `${tag} ${at}: one way in`); };
  const open = async (hash, wait) => { await p.goto(`${base}/#/${hash}`); await p.waitForSelector(wait); await p.waitForTimeout(250); };
  try {
    assert.equal((await call('POST', 'auth/register', { username: `m-${Date.now()}@example.com`, password: 'Passw0rd!x', agree: true, lang, nickname: 'Emily', birth: { date: '1992-03-14', cal: 'solar' } })).status, 200);
    const me = (await call('GET', 'me')).data.user, day = (await call('GET', 'today')).data.date;
    for (const feature of ['home', 'lot']) await call('PUT', 'me/ai', { feature, allow: true, userId: me.id });
    db.run('UPDATE users SET created_at = ? WHERE id = ?', new Date(Date.now() - 70 * 864e5).toISOString(), me.id);
    if (who === 'member') { const now = new Date().toISOString(), end = new Date(Date.now() + 365 * 864e5).toISOString(); db.run('UPDATE users SET member_until = ? WHERE id = ?', end, me.id);
      db.run("INSERT INTO orders(out_trade_no, user_id, amount_cents, days, subject, status, created_at, expires_at, paid_at, product, provider, currency) VALUES('T1',?,2999,365,'member','paid',?,?,?,'member','gumroad','USD')", me.id, now, end, now); }
    await p.goto(`${base}/?lang=${lang}`); await p.waitForSelector('#daycard');

    // For You: every feature in sight, no locks for anyone
    await open('you', '#sig .si-row'); await p.waitForTimeout(700);
    assert.equal(await p.locator('#sig .si-song, #sig .sg-l-song').count(), 1); assert.equal(await p.locator('#sig .si-lock, #sig .si-try, #sig .sl-lock').count(), 0);
    assert.equal(await p.locator('#sig a[href="#/plus"]').count(), who === 'app' ? 0 : 1);
    // one reason to come today, for anyone, and it leads somewhere
    assert.equal(await p.locator('#sigLead').count(), 1); assert.ok((await p.innerText('#sigLead b')).length > 1); { const at = p.url(); await p.click('#sigLead .pl-say, button#sigLead'); await p.waitForFunction((u) => location.href !== u || !document.querySelector('#sheet').hidden || document.querySelector('dialog[open]'), at); await p.reload(); } await open('you', '#sig .si-row');
    if (who === 'app') await clean('me'); await shot('me');

    // Soul Music: the first song plays for everyone; the wall is for members
    await open('music', '#sgPlay'); assert.equal(await p.locator('.sg-wall').count(), who === 'member' ? 1 : 0); await wayIn('music'); await clean('music'); await shot('music');
    await p.click('#sgPlay'); await p.waitForFunction(() => document.querySelector('.page.music')?.classList.contains('on'), null, { timeout: 60000 });

    // Lucky Cities: the best city opens with its score
    await open('map', '.gd-list button'); await p.waitForSelector('.mp-dot'); await wayIn('map'); await clean('map'); await shot('map');
    assert.equal(await p.locator('.mp-whenlock, .gd-list .veil').count(), 0); assert.equal(await p.locator('.mp-when').count(), who === 'member' ? 1 : 0);
    if (who !== 'member') assert.equal(await p.locator('.gd-list li').count(), 1);
    await p.click('.gd-list button'); await p.waitForSelector('#sheet #mcScore'); assert.equal(await p.locator('#sheet #mcUnlock').count(), 0);
    await p.click('#sheet .x'); await p.click('#mpStrip button.mp-tile'); await p.waitForSelector('#sheet #mcScore'); await p.click('#sheet .x');
    assert.equal(await p.locator('#mcFind').count(), who === 'app' ? 0 : 1); assert.equal(await p.isVisible('.mp-bands'), who !== 'app');

    // Career Compass
    await open('career', '.cr-hero'); { const n = await p.locator('.cr-field').count(); assert.ok(who === 'member' ? n > 1 : n === (who === 'app' ? 1 : 0), `${n} fields`); assert.equal(await p.locator('.cr-tease').count(), who === 'member' || who === 'app' ? 0 : 1); } if (who === 'web') assert.equal(await p.locator('.cr-tease .cr-t-go').count(), 1); await clean('career'); await shot('career');

    // Home Harmony: upload, correct, score; then the one change that matters most
    await open('house', '#hsUp'); await clean('house start'); await shot('house-start');
    await p.setInputFiles('#hsFile', { name: 'plan.png', mimeType: 'image/png', buffer: Buffer.from(PNG.split(',')[1], 'base64') });
    await p.waitForSelector('#hsGo');
    if (who !== 'member') { await p.click('#hsBack'); await p.waitForSelector('.hs-rep'); await p.click('#hsEdit'); } // leaving the editor doesn't lose the one reading
    await p.click('#hsGo'); await p.waitForSelector('.hs-rep');
    const steps = await p.locator('.hs-step').count(); assert.ok(who === 'member' ? steps > 1 : steps === 1, `${steps} steps`);
    assert.equal(await p.locator('.hs-parts, .hs-year, #hsNew, .hs-toggle').count() > 0, who === 'member'); await wayIn('house'); await clean('house'); await shot('house');
    await open('you', '.me-sign'); await open('house', '.hs-rep'); // it is kept

    // Match Profiles: one for free
    await open('friends', '#addKin'); await clean('friends'); await shot('friends-start');
    assert.equal((await call('POST', 'kin', { name: 'Ryan', date: '1988-05-02' })).status, 200);
    await open('you', '.me-sign'); await open('friends', '[data-f]'); assert.equal(await p.locator('#addKin').count(), who === 'member' ? 1 : 0); await wayIn('friends'); await clean('friends'); await shot('friends');

    // Soul Guide: the lot is read for everyone; the master's reading shows its way in on the website, and nothing in the app
    await call('POST', 'draws/today', { date: day, question: 'Should I take the new job?' }); assert.equal((await call('POST', 'draws/today/toss', { date: day })).data.draw.status, 'done');
    await p.goto(base + '/#/oracle'); await p.reload(); await p.waitForSelector('.reading3'); await clean('oracle'); await shot('oracle');
    assert.equal(await p.locator('.deep-row').count(), who === 'app' ? 0 : 1); assert.equal(await p.locator('.deep-tag').count(), who === 'web' ? 1 : 0);
    if (who === 'web') { await p.click('.deep-row'); await p.waitForFunction(() => location.hash === '#/plus'); }
    if (who === 'member') { await p.click('.deep-row'); await p.waitForSelector('.deep-card'); }

    // the year report: the website opens a small part and shows one price for the rest, a yearly member reads it all, the app has no way in
    await call('PUT', 'me/ai', { feature: 'report', allow: true, userId: me.id });
    if (who === 'app') { await p.goto(`${base}/#/report`); await p.waitForFunction(() => location.hash === '#/you'); await open('year', '#yrCard'); assert.equal(await p.locator('.yr-rep').count(), 0); }
    else {
      await open('report', '#rpGo'); await shot('report-start');
      await p.click('#rpGo'); await p.waitForSelector(who === 'member' ? '#rp-months' : '.rp-gate [data-way]', { timeout: 30000 }); await p.waitForTimeout(300); await shot('report');
      assert.equal(await p.locator('.rp-gate [data-way]').count(), who === 'web' ? 1 : 0);
      if (who === 'web') { assert.equal(await p.locator('.rp-past').count(), 1); assert.equal(await p.locator('#rp-who .rp-pt').count(), 1); assert.equal(await p.locator('.rp-mon').count(), 0); }
      await open('year', '#yrCard');
    }

    // the membership page: three lines and two plans; the name comes with the year
    if (who === 'app') { for (const x of ['plus', 'name']) { await p.goto(`${base}/#/${x}`); await p.waitForFunction(() => location.hash === '#/you'); } }
    else { await open('plus', '.nat-perks'); assert.equal(await p.locator('.nat-perks li').count(), 3); assert.equal(await p.locator('[data-plan]').count(), 2); await shot('plus');
      assert.equal(await p.locator('#view a[href="#/name"]').count(), who === 'web' && lang !== 'zh' ? 1 : 0); }
    await open('terms', '#view h1'); await clean('terms');
    assert.deepEqual(errors, []); console.log(tag, 'ok');
  } catch (e) { console.error(tag, 'page errors:', errors); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${tag}-FAIL.png` }); throw new Error(`${tag}: ${e.message}`, { cause: e }); } finally { await ctx.close(); server.closeAllConnections?.(); server.close(); }
}
try {
  const jobs = (process.env.LANGS || 'en').split(',').flatMap((l) => ['web', 'member', 'app'].map((w) => run(l, w)));
  const bad = (await Promise.allSettled(jobs)).filter((x) => x.status === 'rejected'); for (const x of bad) console.error(x.reason.cause?.stack || x.reason, '\n', x.reason.message);
  process.exitCode = bad.length ? 1 : 0;
} finally { await browser.close(); }
