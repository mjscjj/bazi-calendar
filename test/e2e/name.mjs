// 中文名走查：node test/e2e/name.mjs <页面地址，如 http://127.0.0.1:3299/> <截图目录> <数据库路径> [wide]
// 服务端要 US_EDITION=1 CHAT_AI=fake，再配一个假的 Gumroad 名字商品（GUMROAD_NAME_PRODUCT_ID/URL）才看得到价格。
// 落地页（访客）→ 注册 → 名字需要什么、填名字和感觉 → 起名中 → 预告（选姓：三选一、自己输入、不要姓；五行）→ 改成真付费会员
// → 三个名字（逐字寓意）→ 选一个要确认 → 揭晓 → 我的名字（留 30 天，期内换不了）→ 名帖（分享）→ 过了 30 天可以再选 → 西语 → 中文里看不到入口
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
check(await p.locator('.nm-steps li').count() === 3 && await p.locator('.nm-need').count() === 0, 'a guest sees how it works; what the name needs comes with a birthday');

step('sign up and make the name');
await p.evaluate(async (email) => { await fetch('../api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: email, password: 'walkthrough1', agree: true, birth: { date: '1993-04-18', cal: 'solar' } }) }); }, email);
await p.goto(base + '#/name'); await p.reload(); await p.waitForSelector('#nmForm'); await p.waitForSelector('.nm-need');
check(await p.locator('.nm-bar').count() === 5 && await p.locator('.nm-bar.on').count() >= 1 && await p.locator('.nm-samples li').count() >= 4, 'what the name needs: five elements, the one or two to bring, and characters of that kind');
const carry = await p.locator('.nm-need .h2').innerText();
await p.fill('#nmForm [name=given]', 'Emily'); await p.fill('#nmForm [name=family]', 'Smith');
await p.click('.nm-vibe:has(input[value=poetic])');
await p.click('#nmForm button[type=submit]');
await p.waitForSelector('.ai-choice, .nm-making, .nm-tease'); if (await p.$('.ai-choice')) await p.click('.ai-choice button[value=yes]'); // the fake namer answers at once, so the waiting page may already be gone
await p.waitForSelector('.nm-tease', { timeout: 20000 }); await p.waitForTimeout(2600); await shot('n3-teaser', true);
const teaserText = await p.evaluate(() => document.body.innerText);
check(!/Shī Y|Yìcǎi/.test(teaserText) && (await p.locator('[data-way=gumroad]').count()) === 1, 'teaser hides the given names and offers the one-time purchase');
check(/US\$9\.99/.test(teaserText), 'the price comes from the server');
check(await p.locator('.nm-need .h2').innerText() === carry, 'the same need is shown beside the surname');

step('the surname is theirs to choose');
check(await p.locator('.nm-sur').count() === 4 && await p.locator('.nm-sur.on').count() === 1, 'three surnames by sound and "no surname", one in use');
const first = await p.locator('.nm-sur.on b').innerText();
await p.fill('#nmOwn', 'chen'); await p.waitForSelector('[data-own="陈"]'); await shot('n3b-own-surname');
await p.click('[data-own="陈"]'); await p.waitForFunction(() => document.querySelector('.nm-sur.on b')?.textContent === 'Chén');
check(await p.locator('.nm-sur').count() === 5, 'their own surname joins the list');
await p.fill('#nmOwn', 'zzz'); await p.waitForTimeout(300); check(/not in our list/.test(await p.locator('#nmOwnRes').innerText()), 'a surname we do not have is said so');
await p.click('.nm-sur[data-sur=""]'); await p.waitForFunction(() => !document.querySelector('#nmSur'));
check(await p.locator('.nm-tease .nm-lock').count() === 2 && await p.locator('.nm-tease .nm-cell').count() === 0, 'no surname: only the two hidden characters');
await p.locator('.nm-sur').first().click(); await p.waitForFunction((x) => document.querySelector('.nm-sur.on b')?.textContent === x, first);

step('real membership unlocks it');
const db = new DatabaseSync(dbPath); db.prepare('UPDATE users SET member_until = ? WHERE username = ?').run(new Date(Date.now() + 30 * 86400000).toISOString(), email); db.close();
await p.reload(); await p.waitForSelector('#nmOpen'); await shot('n4-teaser-member');
await p.click('#nmOpen'); await p.waitForSelector('.nm-cand'); await p.waitForTimeout(800); await shot('n5-choices', true);
check((await p.locator('.nm-cand').count()) === 3, 'three names to choose from');
check(await p.locator('.nm-cand').first().locator('.nm-chars em').count() >= 2, 'each character says what it wishes for them');

step('the reveal');
await p.click('[data-pick="0"]'); await p.waitForSelector('.nm-confirm'); await p.waitForTimeout(500); await shot('n5b-confirm');
check(/30 days/.test(await p.locator('.nm-confirm-say').innerText()), 'they are told it is kept for 30 days before it is theirs');
await p.click('#nmNo'); await p.waitForFunction(() => document.querySelector('#sheet').hidden); check(await p.locator('.nm-cand').count() === 3, 'going back keeps the three');
await p.click('[data-pick="0"]'); await p.waitForSelector('#nmYes'); await p.click('#nmYes');
await p.waitForSelector('.nm-theater'); await p.waitForTimeout(3200); await shot('n6-reveal-mid');
await p.waitForSelector('.nm-theater.after', { timeout: 30000 }); await p.waitForTimeout(800); await shot('n7-reveal-done');
await p.click('#nmDone'); await p.waitForSelector('.nm-showcase'); await p.waitForTimeout(800); await shot('n8-mine'); await shot('n8-mine-full', true);

check(/Kept until/.test(await p.locator('.nm-kept').innerText()) && await p.locator('[data-pick]').count() === 0 && await p.locator('#nmRedo').count() === 0, 'kept for 30 days: no way to swap it');
check(await p.locator('.nm-mine img[src*="/api/seal/"]').count() === 0, 'no seal on the page');

step('certificate');
await p.click('#nmCard'); await p.waitForSelector('#sheet img.shot', { timeout: 15000 }); await p.waitForTimeout(500); await shot('n10-certificate');
const card = await p.evaluate(async () => { const r = await fetch('../api/name/card.jpg', { credentials: 'same-origin' }); return r.ok; });
check(card, 'the certificate image is made');
await p.keyboard.press('Escape');

step('after 30 days they may choose again');
{ const db = new DatabaseSync(dbPath); db.prepare('UPDATE names SET chosen_at = ? WHERE user_id = (SELECT id FROM users WHERE username = ?)').run(new Date(Date.now() - 31 * 86400000).toISOString(), email); db.close(); }
await p.reload(); await p.waitForSelector('#nmAgain'); await shot('n10b-again', true);
await p.click('#nmAgain'); await p.waitForSelector('.nm-cand');
await p.click('[data-pick="1"]'); await p.waitForSelector('#nmYes'); await p.click('#nmYes'); await p.waitForSelector('.nm-theater'); await p.click('.nm-theater .skip'); await p.waitForTimeout(500);
check(await p.locator('.nm-theater.after').count() === 1, 'skip shows the finished name at once');
await p.click('#nmDone'); await p.waitForSelector('.nm-kept'); await p.waitForTimeout(500);
check(/Kept until/.test(await p.locator('.nm-kept').innerText()), 'the new choice is kept in its turn');

step('Spanish');
await p.evaluate(() => fetch('../api/me/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"lang":"es"}' }));
await p.goto(base + '?lang=es#/name'); await p.waitForSelector('.nm-showcase'); await p.waitForTimeout(900); await shot('n11-es', true);
check(/Tu nombre chino/i.test(await p.evaluate(() => document.body.innerText)), 'Spanish page');

step('Chinese: no entries, the page goes back to You');
await p.evaluate(() => fetch('../api/me/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"lang":"zh"}' }));
await p.goto(base + '?lang=zh#/me'); await p.waitForSelector('.me-top'); await p.waitForTimeout(600);
check(await p.locator('#sig a[href="#/name"]').count() === 0, 'no Chinese-name entry on You in Chinese');
await p.goto(base + '#/name'); await p.waitForTimeout(800);
check((await p.evaluate(() => location.hash)) === '#/me', 'the page itself goes back to You');
await p.evaluate(() => fetch('../api/me/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"lang":"en"}' }));
await p.goto(base + '?lang=en#/me'); await p.waitForSelector('#sig'); await p.waitForTimeout(1500); await shot('n12-me-entry');
check(await p.locator('#sig a[href="#/name"]').count() === 1 && await p.locator('#sig .si').count() >= 4, 'the members corner on You has the way in to the name');

console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
await b.close();
process.exit(errs.length ? 1 : 0);
