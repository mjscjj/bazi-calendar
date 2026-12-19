// 再求一签走查：node test/e2e/oracle-more.mjs <页面地址，如 http://127.0.0.1:3311/> <截图目录> <数据库路径> [wide]
// 服务端要 US_EDITION=1 CHAT_AI=fake JIAO_FAKE=xiao,sheng，再配一个假的 Gumroad 会员商品（GUMROAD_PRODUCT_ID/URL/PING_SECRET）才看得到价格。
// 非会员求一签 → 「再问一件事」→ 会员介绍（价格来自服务端）→ 改成真付费会员 → 解签卡 → 再问一件事（同一个问题被拦）→ 第二件事的仪式
// → 第二支签和今天的几件事 → 选定中文名后签卡和分享图上的名章（中文里没有）→ 会员页
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const [base, out, dbPath, wide] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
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
const email = `oracle${Date.now()}@example.com`;
const sql = (q, ...a) => { const db = new DatabaseSync(dbPath); try { return db.prepare(q).run(...a); } finally { db.close(); } };

// the ritual: write the question, hold (Enter on the hold button), toss until the lot is confirmed
async function ritual(question, mid) {
  await p.fill('#q', question); await p.click('#begin');
  await p.waitForSelector('#ritual #hold'); await p.focus('#hold'); await p.keyboard.press('Enter');
  await p.waitForSelector('#rtStick.out', { timeout: 10000 }); await p.waitForTimeout(500);
  if (mid) await shot(mid);
  await p.waitForSelector('#toss', { timeout: 10000 });
  for (let i = 0; i < 3 && !(await p.$('.reading3')); i++) {
    await p.click('#toss');
    await p.waitForFunction(() => document.querySelector('.reading3') || (document.querySelector('#toss') && !document.querySelector('#toss').disabled), null, { timeout: 10000 });
  }
  await p.waitForSelector('.reading3', { timeout: 10000 }); await p.waitForTimeout(900);
}

step('sign up (not a member) and draw today’s lot');
await p.goto(base + '?lang=en#/today'); await p.waitForTimeout(500);
await p.evaluate(async (email) => { await fetch('../api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: email, password: 'walkthrough1', agree: true, birth: { date: '1993-04-18', cal: 'solar' } }) }); }, email);
await p.goto(base + '#/oracle'); await p.reload(); await p.waitForSelector('#q');
await ritual('Should I take the new job?');
await shot('o1-reading-free', true);
check(await p.locator('#moreOffer').isVisible(), 'a quiet “Ask about another matter” for non-members');
check(await p.locator('.deep').count() === 0 && await p.locator('.orc-more').count() === 0, 'no member rows for non-members');

step('the Plus offer: the custom first, prices from the server');
await p.click('#moreOffer'); await p.waitForSelector('.moreoffer'); await p.waitForFunction(() => document.querySelector('#moPrice')?.textContent.trim().length > 1); await p.waitForTimeout(300);
await shot('o2-offer');
const offer = await p.evaluate(() => document.querySelector('.moreoffer').innerText);
check(/one lot answers one matter/i.test(offer) && /US\$4\.99/.test(offer), 'explains the custom and shows the monthly price');
check(!/redraw|draw again for the same|pouch/i.test(offer.replace(/never draw again for the same question/i, '')), 'never sells a redraw or pouches');
await p.click('#moPlus'); await p.waitForSelector('.plus-perks'); await p.waitForTimeout(400);
check(/Extra questions for the Oracle/.test(await p.locator('.plus-perks').innerText()) && !(await p.locator('.plus-perks li.soon:has-text("Oracle")').count()), 'Plus lists the Oracle perk as available');
await shot('o3-plus', true);

step('real paid membership: the lot master’s reading');
sql('UPDATE users SET member_until = ? WHERE username = ?', new Date(Date.now() + 30 * 86400000).toISOString(), email);
await p.goto(base + '#/oracle'); await p.reload(); await p.waitForSelector('.reading3'); await p.waitForTimeout(600);
check(await p.locator('.deep-row').isVisible() && await p.locator('.orc-more').isVisible(), 'members see the reading row and “Ask about another matter”');
await shot('o4-reading-member', true);
await p.click('.deep-row'); await p.waitForSelector('.deep-card', { timeout: 20000 }); await p.waitForTimeout(700);
await p.locator('.deep-card').scrollIntoViewIfNeeded(); await shot('o5-deep');
await p.locator('.deep-card').screenshot({ path: `${out}/${pre}o5-deep-card.png` });
check(await p.locator('.deep-lines li').count() === 4, 'the verse line by line');
check(await p.locator('.deep-heart blockquote').isVisible() && await p.locator('.deep-lines li.on').count() === 1, 'the line that is theirs, marked among the four');
check(await p.locator('.deep-adv .adv-top b').isVisible() && await p.locator('.deep-adv dl > div').count() === 4 && await p.locator('.adv-src').isVisible(), 'advice for what to do next: now, when, who, and what to avoid');
check(await p.locator('.deep-ask').count() === 0 && await p.locator('.reading3 .deep ~ .askbox').isVisible(), 'follow-ups go to the one ask box under the reading');

step('ask about another matter');
await p.click('#moreGo'); await p.waitForSelector('.orc-another'); await p.waitForTimeout(400); await shot('o7-another-ask');
await p.fill('#q', 'should I take the NEW job'); await p.click('#begin'); await p.waitForTimeout(500);
check(await p.locator('#ritual').count() === 0, 'the same matter again does not start a ritual');
await shot('o8-same-refused');
await ritual('Will the move to Denver go well?', 'o9-ritual-second');
await shot('o10-second-lot', true);
check(await p.locator('.orc-matters button').count() === 2, 'today’s two matters on top');
check(/2 of 3 matters today/.test(await p.locator('.orc-more').innerText()), 'counts the matters');
await p.click('.orc-matters button >> nth=0'); await p.waitForTimeout(500);
check(await p.locator('.deep-row small').innerText().then((s) => /Tap to open/.test(s)), 'the first lot keeps its reading');

step('the name seal on the lot card and the share image');
const uid = (() => { const db = new DatabaseSync(dbPath); try { return db.prepare('SELECT id FROM users WHERE username = ?').get(email).id; } finally { db.close(); } })();
const now = new Date().toISOString();
sql('INSERT OR REPLACE INTO names(user_id, given, family, vibe, lang, result, chosen, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?)', uid, 'Emily', 'Smith', 'gentle', 'en',
  JSON.stringify({ surname: { c: '史', sound: '' }, elementNote: '', candidates: [{ given: '雅琳' }, { given: '静' }, { given: '诗涵' }], xi: [0] }), 0, now, now);
sql("INSERT INTO unlocks(user_id, kind, source, created_at) VALUES(?, 'name', 'member', ?)", uid, now);
await p.reload(); await p.waitForSelector('.reading3 .bless-seal'); await p.waitForTimeout(800);
await p.locator('.bless').screenshot({ path: `${out}/${pre}o11-lot-seal.png` });
await p.click('.reading3 .share-lot'); await p.waitForSelector('#sheet img.shot', { timeout: 15000 }); await p.waitForTimeout(400); await shot('o12-share-sheet');
const img = await p.locator('#sheet img.shot').getAttribute('src');
fs.writeFileSync(`${out}/${pre}o13-share-image.jpg`, Buffer.from(img.split(',')[1], 'base64'));
check(img.length > 50000, 'share image made');
await p.keyboard.press('Escape');

step('Chinese: the name feature is not shown, so no seal on the lot card');
await p.evaluate(() => fetch('../api/me/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"lang":"zh"}' }));
await p.goto(base + '?lang=zh#/oracle'); await p.waitForSelector('.reading3 .bless'); await p.waitForTimeout(600);
check(await p.evaluate(() => localStorage.getItem('fd.lang')) === 'zh', 'the page is in Chinese');
check(await p.locator('.bless-seal').count() === 0, 'no seal in Chinese');

console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no page errors');
await b.close();
process.exit(errs.length ? 1 : 0);
