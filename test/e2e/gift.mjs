// Local only. Giving a lucky pouch when things go wrong: a failed send can be tried again, a link opened with no connection
// is kept for next time, your own link says so, a friend's link is taken, and a pouch on the shelf opens its sheet once.
//   PLAYWRIGHT_MODULE=… CHROME=… node test/e2e/gift.mjs
import assert from 'node:assert/strict';
import { openDb } from '../../server/db.js';
import { createServer } from '../../server/app.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const db = openDb(':memory:');
const server = createServer({ db, log: { info() {}, error: console.error }, env: { US_EDITION: '1', BASE_PATH: '/', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', MEMBER_FOR_ALL: '1', CHAT_AI: 'fake' } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, browser = await chromium.launch({ executablePath: process.env.CHROME }), errors = [];
async function person(name, member) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }), p = await ctx.newPage(), email = `${name}@example.com`;
  p.setDefaultTimeout(10000); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  assert.equal((await ctx.request.post(base + '/api/auth/register', { data: { username: email, password: 'Passw0rd!x', agree: true, lang: 'en', nickname: name, birth: { date: '1992-03-14', cal: 'solar' } } })).status(), 200);
  if (member) db.run('UPDATE users SET member_until = ? WHERE username = ?', new Date(Date.now() + 30 * 864e5).toISOString(), email);
  return p;
}
const toastSays = (p, text) => p.waitForFunction((x) => document.body.innerText.includes(x), text);
try {
  const a = await person('Ann', true), b = await person('Ben');
  await a.addInitScript(() => { navigator.share = undefined; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.copied = x; } } }); });
  await a.goto(`${base}/?lang=en#/oracle?tab=grow`); await a.click('#giftSend');
  await a.route('**/api/gifts/send', (r) => r.abort());
  await a.click('#giftGo'); await a.waitForFunction(() => document.querySelector('#giftGo') && !document.querySelector('#giftGo').disabled && document.body.innerText.match(/Failed to fetch|Try again/));
  await a.unroute('**/api/gifts/send'); await a.click('#giftGo'); await a.waitForFunction(() => window.copied);
  const token = db.get('SELECT token FROM pouch_gifts WHERE sent_at IS NOT NULL').token, link = `${base}/?gift=${token}#/today`;
  await a.goto(link); await toastSays(a, 'This is the pouch you sent.');
  const kept = () => b.evaluate(() => Object.keys(localStorage).filter((k) => /giftToken/.test(k)).length);
  await b.route('**/api/gifts/link/**', (r) => r.abort()); await b.goto(link); await b.waitForSelector('#daycard'); await b.waitForTimeout(600);
  assert.equal(await kept(), 1, 'no connection: the link is kept');
  await b.unroute('**/api/gifts/link/**'); await b.reload(); await b.waitForSelector('#openGift'); assert.equal(await kept(), 0);
  await b.click('#openGift'); for (let i = 0; i < 3; i++) { await b.click('#pzM'); await b.waitForTimeout(80); }
  await b.click('#pzKeep'); await b.waitForFunction(() => document.querySelector('#sheet').hidden);
  await b.evaluate(() => { window.opened = 0; new MutationObserver(() => { if (document.querySelector('#sheet .pz-big')) window.opened++; }).observe(document.querySelector('#sheet'), { childList: true }); });
  await b.click('#openShelf');
  await b.click('.pz-shelf [data-gid]'); await b.waitForTimeout(200); assert.equal(await b.evaluate(() => window.opened), 1, 'the pouch opens once');
  assert.deepEqual(errors, []); console.log('gift ok');
} finally { await browser.close(); server.closeAllConnections?.(); server.close(); }
