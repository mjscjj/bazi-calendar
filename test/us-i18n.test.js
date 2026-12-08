// Flow Day 中文：账号上的语言、中文日历订阅（含会员到期）、中文分享预览
import assert from 'node:assert/strict';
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
  assert.match(await r.text(), /Flow Day 会员已到期/);
});

test('a shared sign link with ?lang=zh previews and opens in Chinese; without it, English', async () => {
  const zh = await (await fetch(base + '/s/jiazi?lang=zh')).text();
  assert.match(zh, /<html lang="zh-CN">/);
  assert.match(zh, /\/\?lang=zh#\/sign\/jiazi/);
  const en = await (await fetch(base + '/s/jiazi')).text();
  assert.match(en, /<html lang="en">/);
  assert.doesNotMatch(en, /lang=zh/);
});
