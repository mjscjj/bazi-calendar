// Isolated US server, no outside requests or provider credentials.
// Same PLAYWRIGHT_MODULE / CHROME as us.mjs. Optional first argument: screenshot directory.
import { openDb } from '../../server/db.js';
import { createServer } from '../../server/app.js';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const db = openDb(':memory:'), calls = [], errors = [];
const mock = async (url, init) => {
  assert.equal(url, 'https://api.openai.com/v1/responses');
  const body = JSON.parse(init.body);
  calls.push(body.stream ? 'chat' : 'recap');
  if (body.stream) {
    const events = [{ type: 'response.output_text.delta', delta: 'A quiet morning.' }, { type: 'response.completed', response: { id: 'test', usage: {} } }];
    return new Response(events.map(e => 'data: ' + JSON.stringify(e) + '\n\n').join(''));
  }
  return new Response(JSON.stringify({ output: [{ content: [{ type: 'output_text', text: JSON.stringify({ lines: ['First.', 'Second.', 'Third.'] }) }] }] }));
};
const server = createServer({ db, fetch: mock, env: { BASE_PATH: '/', US_EDITION: '1', GENDER_OPTIONAL: '1', MEMBER_FOR_ALL: '1', COOKIE_SECURE: '0', CHAT_AI: 'openai', OPENAI_API_KEY: 'test' } });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port + '/';
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  for (const lang of ['en', 'zh', 'zh-Hant', 'es']) {
    calls.length = 0;
    const p = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
    p.setDefaultTimeout(6500);
    p.on('pageerror', e => errors.push(e.message));
    await p.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
    const register = async id => {
      const res = await p.request.post(base + 'api/auth/register', { data: { username: id + '@example.com', password: 'test-pass1', agree: true, birth: { date: '1992-03-14' } } });
      assert.equal(res.status(), 200);
    };
    await register('first-' + lang);
    const me = async () => (await (await p.request.get(base + 'api/me')).json()).user;
    const userId = (await me()).id;
    const day = (await (await p.request.get(base + 'api/today')).json()).date;
    for (let n = 0; n < 3; n++) db.run('INSERT INTO deeds(user_id,day,text,created_at) VALUES (?,?,?,?)', userId, day, 'A kind act', new Date().toISOString());
    await p.goto(base + '?lang=' + lang + '#/today');
    await p.fill('.askbox input', 'My question');
    await p.click('.askbox-go');
    await p.waitForSelector('.ai-choice[open]');
    assert.ok(await p.isVisible('.ai-choice [value=yes]'));
    assert.ok(await p.evaluate(() => { const d = document.querySelector('dialog'); return d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().bottom <= innerHeight; }));
    if (process.argv[2]) await p.waitForTimeout(450);
    if (process.argv[2]) await p.screenshot({ path: process.argv[2] + '/' + lang + '-chat.png' });
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.querySelector('#chatQ')?.value === 'My question');
    assert.deepEqual(calls, []);
    await p.click('#chatSend');
    await p.click('.ai-choice [value=yes]');
    await p.waitForSelector('.msg.bot:not(.live)');
    assert.deepEqual(calls, ['chat']);
    assert.equal((await me()).aiPermissions.chat, true);
    await p.click('.chatpanel .x');
    await p.goto(base + '#/settings');
    await p.route('**/api/me/ai', route => route.abort('internetdisconnected'));
    await p.click('[data-ai=chat][aria-checked=true]');
    await p.waitForSelector('#toast.on');
    assert.equal((await me()).aiPermissions.chat, true);
    await p.unroute('**/api/me/ai');
    await p.click('[data-ai=chat][aria-checked=true]');
    await p.waitForSelector('[data-ai=chat][aria-checked=false]');
    assert.equal((await me()).aiPermissions.chat, false);
    await p.goto(base + '#/recap');
    await p.click('#askForLetter');
    await p.click('.ai-choice [value=no]');
    await p.click('#l3Open');
    await p.waitForSelector('.l3-letter');
    assert.deepEqual(calls, ['chat']);
    await p.click('#askForLetter');
    await p.click('.ai-choice [value=yes]');
    await p.waitForSelector('#l3Open', { timeout: 10000 });
    assert.deepEqual(calls, ['chat', 'recap']);
    if (lang === 'en' || lang === 'es') {
      await p.goto(base + '#/name');
      await p.waitForSelector('.nc-fam');
      for (const fam of await p.locator('.nc-fam').all()) while (!(await fam.locator('em.ok').count())) await fam.locator('.nc-ch[aria-pressed=false]').first().click();
      const inHand = await p.locator('.nc-slot[data-drop]').count();
      await p.click('#ncNext');
      await p.click('.ai-choice [value=no]');
      assert.equal(await p.locator('.nc-slot[data-drop]').count(), inHand);
      assert.deepEqual(calls, ['chat','recap']);
    }
    await p.goto(base + '#/settings');
    await p.click('[data-ai=lot]');
    await p.waitForSelector('.ai-choice');
    await p.request.post(base + 'api/auth/logout', { data: {} });
    await register('next-' + lang);
    await p.click('.ai-choice [value=yes]');
    await p.waitForSelector('[data-ai=lot]:enabled');
    assert.ok(Object.values((await me()).aiPermissions).every(v => !v));
    const stale = await p.request.post(base + 'api/chat', { data: { text: 'Old draft' }, headers: { 'X-FlowDay-User': String(userId) } });
    assert.equal(stale.status(), 409);
    assert.deepEqual(errors, []);
    await p.close();
    console.log(lang, 'chat, revoke, basic/AI recap and account switch passed');
  }
} finally {
  await browser.close(); server.closeAllConnections(); server.close(); db.close();
}
