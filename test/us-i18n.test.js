// Flow Day 中文：账号上的语言、中文日历订阅（含会员到期）、中文分享预览
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, test } from 'node:test';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const db = openDb(':memory:');
const server = createServer({ db, alipay: null, env: { BASE_PATH: '/', US_EDITION: '1', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1' } });
let base, cookie = '';
before(async () => { await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(async () => { await new Promise((r) => server.close(r)); db.close(); });
const c = async (method, path, body) => {
  const r = await fetch(base + path, { method, headers: { cookie, 'X-Lang': 'zh', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: r.status, data: await r.json().catch(() => null) };
};

test('the account keeps its language, and the Chinese calendar feed works, also after the membership ends', async () => {
  assert.equal((await c('POST', '/api/auth/register', { username: 'zh@example.com', password: 'password123', agree: true, birth: { date: '1992-03-14', cal: 'solar' }, lang: 'zh' })).status, 200);
  assert.equal((await c('GET', '/api/me')).data.user.lang, 'zh');
  assert.equal((await c('PUT', '/api/me/settings', { lang: 'fr' })).status, 400);
  assert.equal((await c('PUT', '/api/me/settings', { lang: 'en' })).data.user.lang, 'en');
  assert.equal((await c('PUT', '/api/me/settings', { lang: 'zh' })).data.user.lang, 'zh');

  const path = new URL((await c('GET', '/api/me/calendar-feed')).data.url).pathname;
  const ics = await (await fetch(base + path)).text();
  assert.match(ics, /^BEGIN:VCALENDAR/);
  assert.match(ics, /好时段/);

  // free days used up and no membership: the feed says so (in Chinese) instead of failing
  const u = db.get("SELECT id FROM users WHERE username = 'zh@example.com'");
  for (let i = 1; i <= 30; i++) db.run('INSERT OR IGNORE INTO usage_days(user_id, day, created_at) VALUES(?,?,?)', u.id, `2025-01-${String(i).padStart(2, '0')}`, new Date().toISOString());
  const r = await fetch(base + path);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Flow Day 专属会员已到期/);
});

test('a shared sign link with ?lang=zh previews and opens in Chinese; without it, English', async () => {
  const zh = await (await fetch(base + '/s/jiazi?lang=zh')).text();
  assert.match(zh, /<html lang="zh-CN">/);
  assert.match(zh, /\/\?lang=zh#\/sign\/jiazi/);
  const en = await (await fetch(base + '/s/jiazi')).text();
  assert.match(en, /<html lang="en">/);
  assert.doesNotMatch(en, /lang=zh/);
});

test('visits are logged with IP and browser, and the admin view separates real visitors from tests', async () => {
  const send = (anonId, ua, ip, props = { page: 'home' }) => fetch(base + '/api/events', { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': ua, 'X-Forwarded-For': ip }, body: JSON.stringify({ anonId, events: [{ name: 'us_visit', props }, { name: 'us_reveal', props: {} }] }) });
  await send('real1', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0', '203.0.113.7', { page: 'home', src: 'pinterest', content: 'wushen', ref: 'pinterest.com' });
  await send('bot1', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0 Safari/537.36', '198.51.100.9');
  await send('ours', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', '150.109.21.115');
  const row = db.get("SELECT ip, ua FROM events WHERE anon_id = 'real1' LIMIT 1");
  assert.equal(row.ip, '203.0.113.7');
  assert.match(row.ua, /Instagram/);
  const { visitorStats } = await import('../server/visitors.js');
  const { makeSettings } = await import('../server/settings.js');
  const v = visitorStats(db, makeSettings(db), 30);
  const kind = Object.fromEntries(v.list.map((x) => [x.id, [x.kind, x.why, x.device]]));
  assert.deepEqual(kind.real1, ['real', '', 'iPhone · Instagram 内置浏览器']);
  assert.deepEqual(kind.bot1.slice(0, 2), ['test', 'bot']);
  assert.deepEqual(kind.ours.slice(0, 2), ['test', 'ip']);
  assert.ok(v.summary.real >= 1 && v.summary.reveal >= 1);
  const pin = v.channels.find((x) => x.channel === 'pinterest');
  assert.ok(pin && pin.real === 1 && pin.reveal === 1 && pin.contents.wushen === 1, 'counted under its utm_source with its utm_content');
});

test('share links: preview images are JPGs, and the link opens the app with its source kept', async () => {
  const r = await fetch(base + '/api/us/og/s/jiazi.jpg');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.equal((await fetch(base + '/api/us/og/pin/jiazi.jpg?lang=zh')).status, 200);
  assert.equal((await fetch(base + '/api/us/og/s/nope.jpg')).status, 404);
  const html = await (await fetch(base + '/s/jiazi?utm_source=share&utm_content=sign&lang=zh&x=1')).text();
  assert.match(html, /og:image" content="[^"]*\/api\/us\/og\/s\/jiazi\.jpg\?lang=zh"/);
  assert.match(html, /og:image:width" content="1200"/);
  assert.match(html, /\/\?utm_source=share&amp;utm_content=sign&amp;lang=zh#\/sign\/jiazi"/, 'language and source go along; other params do not');
  assert.match(html, /og:url" content="https:\/\/flowday\.mindflow\.zone\/s\/jiazi\?utm_source=share&amp;utm_content=sign&amp;lang=zh"/, 'og:url is the share page itself, so Facebook scrapes its preview');
});

test('DEFAULT_LANG=zh: the page tells the app to start in Chinese; without it, it does not', async () => {
  const { createServer: mk } = await import('../server/app.js');
  const db2 = openDb(':memory:');
  const s2 = mk({ db: db2, alipay: null, env: { BASE_PATH: '/', US_EDITION: '1', PUBLIC_URL: 'https://flowday-sg.mindflow.zone', DEFAULT_LANG: 'zh', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1' } });
  await new Promise((r) => s2.listen(0, '127.0.0.1', r));
  const b2 = `http://127.0.0.1:${s2.address().port}`;
  try {
    assert.match(await (await fetch(b2 + '/')).text(), /<html lang="en" data-default-lang="zh">/);
    // signed in (any session cookie): the landing page stays hidden while the app goes to Today
    const reg = await fetch(b2 + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'sg@example.com', password: 'password123', agree: true, birth: { date: '1992-03-14', cal: 'solar' }, gender: '女' }) });
    const ck = (reg.headers.get('set-cookie') || '').split(';')[0];
    assert.match(await (await fetch(b2 + '/', { headers: { cookie: ck } })).text(), /<html lang="en" class="boot" data-default-lang="zh">/);
    // an account that never picked a language gets the site's default in its calendar feed
    const feed = await (await fetch(b2 + '/api/me/calendar-feed', { headers: { cookie: ck } })).json();
    assert.match(await (await fetch(b2 + new URL(feed.url).pathname)).text(), /好时段/);
    assert.match(await (await fetch(base + '/')).text(), /<html lang="en">/);
  } finally { await new Promise((r) => s2.close(r)); db2.close(); }
});

// Español and 繁體中文: every translated file has the same shape as the English one, every UI line the Chinese
// edition has is there too, and placeholders survive translation
const readUs = (f) => JSON.parse(fs.readFileSync(new URL('../public/us/' + f, import.meta.url), 'utf8'));
const shape = (x) => (typeof x === 'string' ? 's' : Array.isArray(x) ? x.map(shape) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, shape(v)])) : x);
test('Español and 繁體中文 content and UI files are complete', () => {
  const en = readUs('content.json'), zhUi = readUs('i18n/zh.json');
  for (const l of ['zh', 'zh-Hant', 'es']) assert.deepEqual(shape(readUs(`content.${l}.json`)), shape(en), `content.${l}.json`);
  for (const l of ['zh-Hant', 'es']) {
    const ui = readUs(`i18n/${l}.json`);
    for (const k of Object.keys(zhUi)) {
      assert.ok(ui[k], `${l}: ${k}`);
      assert.deepEqual((ui[k].match(/\{\w+\}/g) || []).sort(), (k.match(/\{\w+\}/g) || []).sort(), `${l} placeholders: ${k}`);
    }
  }
  assert.equal(readUs('i18n/zh-Hant.json')['Continue with Google'], '用 Google 繼續');
  assert.equal(readUs('content.es.json').levels['5'].word !== en.levels['5'].word, true);
});

test('the account takes any of the four languages, and the calendar feed follows it', async () => {
  for (const l of ['es', 'zh-Hant']) {
    assert.equal((await c('PUT', '/api/me/settings', { lang: l })).data.user.lang, l);
    const path = new URL((await c('GET', '/api/me/calendar-feed')).data.url).pathname;
    const ics = await (await fetch(base + path)).text();
    assert.match(ics, l === 'es' ? /Flow Day Signature terminó|Mejores horas/ : /會員已到期|好時段/); // this account's free days are used up (first test)
  }
  assert.equal((await c('PUT', '/api/me/settings', { lang: 'fr' })).status, 400);
});
