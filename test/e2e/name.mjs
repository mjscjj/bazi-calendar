// 中文名走查：node test/e2e/name.mjs <页面地址，如 http://127.0.0.1:3299/> <截图目录> <数据库路径> [wide]
// 服务端要 US_EDITION=1 CHAT_AI=fake，再配一个假的 Gumroad 名字商品（GUMROAD_NAME_PRODUCT_ID/URL）才看得到价格。
// 落地页（访客）→ 注册 → 填名字和感觉 → 起名中 → 预告（只有姓和五行）→ 改成真付费会员 → 三个名字 → 选一个 → 揭晓（写字中、盖章后）
// → 我的名字 → 名章 → 名帖（分享）→ 西语 → 中文里看不到入口
import { DatabaseSync } from 'node:sqlite';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const [base, out, dbPath, wide] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME });
const VP = wide === 'wide' ? { viewport: { width: 1280, height: 860 } } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const pre = wide === 'wide' ? 'd-' : 'm-';
const errs = [];
const ctx = await b.newContext(VP);
const p = await ctx.newPage();
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push('console ' + m.text()));
const shot = (n, full) => p.screenshot({ path: `${out}/${pre}${n}.png`, fullPage: !!full });
const step = (s) => console.log('—', s);
const check = (ok, what) => { console.log(ok ? '  ✓' : '  ✗', what); if (!ok) errs.push('check failed: ' + what); };
const email = `name${Date.now()}@example.com`;

step('landing (guest)');
await p.goto(base + '?lang=en#/name'); await p.waitForSelector('#nmForm'); await p.waitForTimeout(3500); await shot('n1-landing', true);
check(await p.locator('.nm-hero-seal').isVisible(), 'a sample seal on the landing');

step('sign up and make the name');
await p.evaluate(async (email) => { await fetch('../api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: email, password: 'walkthrough1', agree: true, birth: { date: '1993-04-18', cal: 'solar' } }) }); }, email);
await p.goto(base + '#/name'); await p.reload(); await p.waitForSelector('#nmForm');
await p.fill('#nmForm [name=given]', 'Emily'); await p.fill('#nmForm [name=family]', 'Smith');
await p.click('.nm-vibe:has(input[value=poetic])');
await p.click('#nmForm button[type=submit]');
await p.waitForSelector('.nm-making'); await p.waitForTimeout(400); await shot('n2-making');
await p.waitForSelector('.nm-tease', { timeout: 20000 }); await p.waitForTimeout(2600); await shot('n3-teaser', true);
const teaserText = await p.evaluate(() => document.body.innerText);
check(!/Shī Y|Yìcǎi/.test(teaserText) && (await p.locator('[data-way=gumroad]').count()) === 1, 'teaser hides the given names and offers the one-time purchase');
check(/US\$9\.99/.test(teaserText), 'the price comes from the server');

step('real membership unlocks it');
const db = new DatabaseSync(dbPath); db.prepare('UPDATE users SET member_until = ? WHERE username = ?').run(new Date(Date.now() + 30 * 86400000).toISOString(), email); db.close();
await p.reload(); await p.waitForSelector('#nmOpen'); await shot('n4-teaser-member');
await p.click('#nmOpen'); await p.waitForSelector('.nm-cand'); await p.waitForTimeout(800); await shot('n5-choices', true);
check((await p.locator('.nm-cand').count()) === 3, 'three names to choose from');

step('the reveal');
await p.click('[data-pick="0"]'); await p.waitForSelector('.nm-theater'); await p.waitForTimeout(3200); await shot('n6-reveal-mid');
await p.waitForSelector('.nm-theater.after', { timeout: 30000 }); await p.waitForTimeout(800); await shot('n7-reveal-done');
check(await p.locator('.nm-theater .nm-stamp').evaluate((el) => getComputedStyle(el).opacity > 0.9), 'the seal is stamped');
await p.click('#nmDone'); await p.waitForSelector('.nm-showcase'); await p.waitForTimeout(800); await shot('n8-mine'); await shot('n8-mine-full', true);

step('seal and certificate');
await p.locator('.nm-sealcard').scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await shot('n9-seal');
await p.evaluate(() => scrollTo(0, 0));
await p.click('#nmCard'); await p.waitForSelector('#sheet img.shot', { timeout: 15000 }); await p.waitForTimeout(500); await shot('n10-certificate');
const card = await p.evaluate(async () => { const r = await fetch('../api/name/card.jpg', { credentials: 'same-origin' }); return r.ok; });
check(card, 'the certificate image is made');
await p.keyboard.press('Escape');

step('another name, and the replay');
await p.click('[data-pick="1"]'); await p.waitForSelector('.nm-theater'); await p.click('.nm-theater .skip'); await p.waitForTimeout(500);
check(await p.locator('.nm-theater.after').count() === 1, 'skip shows the finished name at once');
await p.click('#nmDone'); await p.waitForTimeout(500);

step('Spanish');
await p.evaluate(() => fetch('../api/me/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"lang":"es"}' }));
await p.goto(base + '?lang=es#/name'); await p.waitForSelector('.nm-showcase'); await p.waitForTimeout(900); await shot('n11-es', true);
check(/Tu nombre chino/i.test(await p.evaluate(() => document.body.innerText)), 'Spanish page');

step('Chinese: no entries, the page goes back to You');
await p.evaluate(() => fetch('../api/me/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"lang":"zh"}' }));
await p.goto(base + '?lang=zh#/me'); await p.waitForSelector('.me-top'); await p.waitForTimeout(600);
check(await p.locator('.me-name').count() === 0, 'no Chinese-name entry on You in Chinese');
await p.goto(base + '#/name'); await p.waitForTimeout(800);
check((await p.evaluate(() => location.hash)) === '#/me', 'the page itself goes back to You');
await p.evaluate(() => fetch('../api/me/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"lang":"en"}' }));
await p.goto(base + '?lang=en#/me'); await p.waitForSelector('.me-name'); await shot('n12-me-entry');
await p.goto(base + '#/plus'); await p.waitForSelector('.plus-perks'); await p.waitForTimeout(400); await shot('n13-plus', true);

console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
await b.close();
process.exit(errs.length ? 1 : 0);
