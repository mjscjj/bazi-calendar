// The App Store link: only the US copy of the site (the one the iPhone app loads) points to the app,
// with Safari's Smart App Banner on its pages and the link in /api/me; the Singapore copy has neither.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

async function site(env) {
  const db = openDb(':memory:');
  const server = createServer({ db, alipay: null, env: { BASE_PATH: '/', US_EDITION: '1', COOKIE_SECURE: '0', ...env } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = (p) => fetch(base + p).then((r) => r.text());
  return { get, close: () => new Promise((r) => server.close(r)).then(() => db.close()) };
}

test('the US site points to the iPhone app', async () => {
  const s = await site({ PUBLIC_URL: 'https://flowday.mindflow.zone' });
  try {
    const home = await s.get('/');
    assert.match(home, /<meta name="apple-itunes-app" content="app-id=6848499195">/);
    assert.match(home, /id="ldApp" href="https:\/\/apps\.apple\.com\/app\/id6848499195"/);
    assert.equal(JSON.parse(await s.get('/api/me')).appStore, 'https://apps.apple.com/app/id6848499195');
  } finally { await s.close(); }
});

test('the Singapore site does not', async () => {
  const s = await site({ PUBLIC_URL: 'https://flowday-sg.mindflow.zone', DEFAULT_LANG: 'zh' });
  try {
    const home = await s.get('/');
    assert.doesNotMatch(home, /apple-itunes-app|ldApp/);
    assert.equal(JSON.parse(await s.get('/api/me')).appStore, null);
  } finally { await s.close(); }
});

test('APP_STORE_ID turns it off or overrides it', async () => {
  const s = await site({ PUBLIC_URL: 'https://flowday.mindflow.zone', APP_STORE_ID: '' });
  try { assert.doesNotMatch(await s.get('/'), /apple-itunes-app/); } finally { await s.close(); }
});
