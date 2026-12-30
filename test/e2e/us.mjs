// 美国版 Flow Day 走查：node test/e2e/us.mjs <美国版页面地址，如 http://127.0.0.1:3210/sixty/us/> <截图目录> [数据库路径] [wide]
// 服务端要开 US_EDITION=1 DAY_TZ=America/Chicago MEMBER_FOR_ALL=1 GENDER_OPTIONAL=1。给了数据库路径时，会把测试账号改成三天前注册，验证第二天打开有「撕掉昨天」。
// （每日一签要 JIAO_FAKE=xiao,sheng，先笑杯再圣杯；第 5 个参数写 wide 用电脑尺寸）
// 访客：落地页 → 滚轮选生日 → 排盘动画 → 揭晓（今天对你、补出生时间和地点）→ Today（Why、表盘、要保存时提示注册）→ 月历（点一天、挑日子）→ 签 → 朋友 → You → 设置
// 注册后：心情 → 撕掉昨天 → 存计划 → 求签 → 锁屏 → 月度回顾 → 收藏 → 邀请 → 朋友打开链接 → 两人的画 → 朋友注册 → 你的朋友今天 → 深色 → 条款 → 注销
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const [base, out, dbPath, wide] = process.argv.slice(2);
// pass a base with ?lang=zh to walk the Chinese edition: text checks then look for the Chinese wording
const ZH = /lang=zh/.test(base);
const ZHRX = { 'Share': '分享', 'Born at': '出生', 'Luck': '好运', 'Tired, Grateful': '疲惫、感恩', 'Work': '工作', 'No\\. \\d+': '第 \\d+ 签', 'Today': '今天',
  'Bad luck, sent away!': '坏运气，送走啦！', 'Draw a Lower lot and burn it': '抽到下签把它烧掉', 'Bad luck, sent away': '坏运气，送走啦', 'pouch': '福袋', 'NEW': '新', 'Open your lucky pouch': '打开你的福袋', '24h left': '还剩 24 小时', 'is with you': '陪着你', 'ready to hang': '个可用', 'You got this week\'s pouch': '本周福袋已到手', '2 pouches': '2 个福袋', 'Terms of Use': '用户协议', '5–7 PM': '17–19点', 'kind acts': '件善事', 'tomorrow': '明天' };
const tx = (s) => (ZH ? (ZHRX[s] ?? s) : s);
const rx = (s) => new RegExp(tx(s));
const AMY = `t${Date.now()}a@example.com`, ALEX = `t${Date.now()}b@example.com`;
const shakePouch = async () => { await p.waitForSelector('#pzM', { timeout: 6000 }); for (let i = 0; i < 3; i++) { await p.click('#pzM'); await p.waitForTimeout(450); } await p.waitForSelector('.pz-reveal', { timeout: 8000 }); await p.waitForTimeout(900); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const errs = [];
const VP = wide === 'wide' ? { viewport: { width: 1280, height: 860 } } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const mk = async () => { const c = await b.newContext(VP); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push('console ' + m.text())); return p; };
const p = await mk();
const shot = (pg, n, full) => pg.screenshot({ path: `${out}/${n}.png`, fullPage: !!full });
const step = (s) => console.log('—', s);
const check = (ok, what) => { console.log(ok ? '  ✓' : '  ✗', what); if (!ok) errs.push('check failed: ' + what); };
// turn the wheels of the open date picker to a date
const wheelTo = async (pg, y, m, d) => {
  await pg.waitForSelector('.wheels'); await pg.waitForTimeout(350);
  // English wheels are Month / Day / Year; Chinese are 年 / 月 / 日
  const [iy, im, id] = ZH ? [0, 1, 2] : [2, 0, 1];
  await pg.evaluate(([y2, m2, iy2, im2]) => { const c = document.querySelectorAll('.wcol'); c[im2].scrollTop = (m2 - 1) * 40; c[iy2].scrollTop = (y2 - 1902) * 40; c.forEach((x) => x.dispatchEvent(new Event('scroll'))); }, [y, m, iy, im]);
  await pg.waitForTimeout(250);
  await pg.evaluate(([d2, id2]) => { const c = document.querySelectorAll('.wcol')[id2]; c.scrollTop = (d2 - 1) * 40; c.dispatchEvent(new Event('scroll')); }, [d, id]);
  await pg.waitForTimeout(250); await pg.click('#pdOk');
};

step('landing'); await p.goto(base + '#/'); await p.waitForSelector('#birthForm'); await p.waitForTimeout(500); await shot(p, 'a1-landing');
await p.click('#bday'); await shot(p, 'a2-wheel'); await wheelTo(p, 1992, 3, 14);
step('theater'); await p.waitForSelector('.theater'); await p.waitForTimeout(1000); await shot(p, 'b1-wheel'); await p.waitForTimeout(1200); await shot(p, 'b2-sky'); await p.waitForTimeout(1300); await shot(p, 'b3-five');
step('reveal'); await p.waitForSelector('.revealpage'); await p.waitForSelector('#forYou .word'); await p.waitForTimeout(1200); await shot(p, 'c1-reveal', true);
await p.click('#addTime'); await p.waitForSelector('#ptOk'); await shot(p, 'c2-time'); await p.click('#ptOk');
await p.waitForSelector('#pcList [data-cc]'); check(await p.locator('#pcList [data-cc]').count() > 200, 'birth place: every country is listed'); await shot(p, 'c3-country');
await p.fill('#pcQ', 'united st'); await p.waitForTimeout(200); await p.click('#pcList [data-cc="US"]');
await p.waitForSelector('#pcList [data-c]'); await p.fill('#pcQ', 'new y'); await p.waitForTimeout(200); await shot(p, 'c3-city'); await p.click('#pcList [data-c="New York, NY"]');
await p.waitForFunction((re) => new RegExp(re).test(document.querySelector('#addTime')?.textContent || ''), tx('Born at')); console.log('birth time added:', (await p.textContent('#addTime')).trim().replace(/\s+/g, ' '));
step('guest today'); check(!!(await p.$('.revealpage .join .jn-go')), 'the portrait offers a free account'); await p.click('#toToday'); await p.waitForSelector('#daycard .scoreline'); await p.waitForSelector('.join'); await p.waitForTimeout(900); await shot(p, 'd1-guest-today', true);
check(!(await p.$('.glance, .dodont, .band, .checkin, .why-btn')), 'a guest sees the score and focus, not the hours or what to do'); check((await p.$$('#week .shut')).length === 6, 'other days are closed for a guest');
await p.click('#week .shut'); check(!!(await p.waitForSelector('#signup', { timeout: 5000 }).catch(() => null)), 'a closed day asks for an account'); await shot(p, 'd5-gate'); await p.click('#sheet .x');
step('guest calendar'); await p.click('.tabs a[data-tab=calendar]'); await p.waitForSelector('#agenda .join'); check((await p.$$('#cal button[class*=lv]')).length === 1 && !(await p.$('.duo')), 'a guest’s month colors today only'); await shot(p, 'e0-guest-cal', true);
await p.click('[data-q="面试"]'); check(!!(await p.waitForSelector('#signup', { timeout: 5000 }).catch(() => null)), 'a guest picking a day is asked for an account'); await p.click('#sheet .x');
step('guest oracle'); await p.click('.tabs a[data-tab=oracle]'); await p.waitForSelector('#begin'); await p.click('.ideas button'); await shot(p, 'o0-guest', true);
await p.click('#begin'); check(!!(await p.waitForSelector('#signup', { timeout: 5000 }).catch(() => null)), 'guest drawing a lot asks for an account'); await p.click('#sheet .x');
check((await p.textContent('.tabs a[data-tab=oracle]')).trim() === tx('Luck'), 'the tab is called Luck');
step('guest grow'); await p.click('#tabGrow'); await p.waitForSelector('#growSec:not([hidden]) #logKind'); check(await p.isHidden('#kindAll') && await p.isHidden('#calmAll'), 'a guest has no history yet'); check(await p.locator('#clover .lk-leaf').count() === 4, 'the clover has four leaf slots'); check(!(await p.$('#luckStrip')), 'no summary strip: the counts live in each card'); await shot(p, 'l0-guest-grow', true);
await p.click('#logKind'); await p.click('.lk-ideas button'); await p.click('#kSave'); check(!!(await p.waitForSelector('#signup', { timeout: 5000 }).catch(() => null)), 'guest saving a kind act asks for an account'); await p.click('#sheet .x');
await p.click('#tabAsk'); check(!(await p.isHidden('#askSec')), 'back on Ask the Oracle');
step('guest friends'); await p.click('.tabs a[data-tab=friends]'); await p.waitForSelector('.sample'); await shot(p, 'g0-guest');
step('guest you'); await p.click('.tabs a[data-tab=you]'); await p.waitForSelector('.pillars'); await p.waitForTimeout(800); await shot(p, 'f0-guest', true); check((await p.$$('.t2-shut')).length === 3 && !/\d%/.test(await p.innerText('#meBody')), 'a guest sees two of their elements and no amounts'); await p.click('.me-tabs [data-tab=life]'); check(!!(await p.waitForSelector('#signup', { timeout: 5000 }).catch(() => null)), 'the living guide asks for an account'); await p.click('#sheet .x');
await p.goto(base + '#/settings'); await p.waitForSelector('[data-e=date]'); await shot(p, 'f0-settings', true);

step('signup'); await p.goto(base + '#/today'); await p.click('.join .jn-go');
await p.fill('#signup [name=email]', AMY); await p.fill('#signup [name=pw]', 'password123'); await p.check('#signup [name=agree]'); await shot(p, 'h0-signup'); await p.click('#signup button[type=submit]');
await p.waitForFunction(() => !document.querySelector('#signup')); await p.waitForSelector('#daycard .scoreline'); await p.waitForTimeout(900);
check(!(await p.$('#leaf')), 'nothing to tear on the day you sign up');
step('today'); await shot(p, 'd1-today', true);
await p.click('.why-btn'); await p.waitForTimeout(300); console.log('why rows:', (await p.$$('.why .wrow')).length); await shot(p, 'd2-why', true); await p.click('#sheet .x');
await p.click('.band'); await p.waitForSelector('#dial'); await p.waitForTimeout(800);
{ const dl = await (await p.$('#dial svg')).boundingBox(); await p.mouse.move(dl.x + dl.width * 0.85, dl.y + dl.height * 0.5); await p.mouse.down(); await p.mouse.move(dl.x + dl.width * 0.5, dl.y + dl.height * 0.92, { steps: 6 }); await p.mouse.up(); }
await shot(p, 'd3-dial'); await p.click('#sheet .x');
await p.click('#week button:not(.today)'); await p.waitForTimeout(600); await shot(p, 'd4-otherday');
await p.goto(base + '#/today'); await p.waitForSelector('#backToday, #tmr');
step('calendar'); await p.click('.tabs a[data-tab=calendar]'); await p.waitForSelector('#cal button.lv1, #cal button.lv2, #cal button.lv3, #cal button.lv4, #cal button.lv5'); await p.waitForTimeout(1000); await shot(p, 'e1-cal', true);
check(!(await p.$('.dayp')) && !(await p.$('#calSel')), 'the month does not repeat the Today card');
await p.click('#cal button[data-d$="-20"]'); await p.waitForSelector('#agenda .ag-go'); check((await p.getAttribute('#agenda .ag-go', 'href')).endsWith('-20'), 'tapping a day shows its agenda');
await p.click('#agenda .ag-go'); await p.waitForFunction(() => location.hash.startsWith('#/today?d=') && location.hash.endsWith('-20')); check(true, 'the agenda opens the day on Today'); await p.goto(base + '#/calendar'); await p.waitForSelector('.duo');
check((await p.$$('.duo [data-shine], .duo [data-cozy]')).length > 0, 'shine and cozy days listed');
await p.click('[data-q="面试"]'); await p.waitForSelector('#planOpts .planopt'); await p.waitForTimeout(600); await shot(p, 'e2-pick'); await p.click('#sheet .x');
const picksOf = async () => { await p.click('[data-q="面试"]'); await p.waitForSelector('#planOpts .planopt'); const v = await p.$$eval('#planOpts .planopt b', (xs) => xs.map((x) => x.textContent).join('|')); await p.click('#sheet .x'); return v; };
const before = await picksOf();
await p.goto(base + '#/settings'); await p.click('[data-e=date]'); await wheelTo(p, 1985, 8, 2); await p.waitForTimeout(1500);
await p.goto(base + '#/calendar'); await p.waitForSelector('.duo'); await p.waitForTimeout(800);
const server = await p.evaluate(async () => { const r = await (await fetch('../api/us/guest/pick', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ birth: { date: '1985-08-02' }, type: '面试', range: '1m', today: new Date().toLocaleDateString('en-CA') }) })).json(); return r.picks.map((x) => `${x.y}-${x.m}-${x.d}`).join(','); });
const after = await picksOf();
check(!!server && after !== before, 'best days recalculated after the birthday changed');
await p.goto(base + '#/settings'); await p.click('[data-e=date]'); await wheelTo(p, 1992, 3, 14); await p.waitForTimeout(1500);
await p.goto(base + '#/today'); await p.waitForSelector('.moodrow');
await p.click('.checkin .moodrow button[data-m=tired]'); await p.click('.checkin .moodrow button[data-m=grateful]'); await p.click('.ci-tagrow button[data-t=work]'); await p.fill('#ciNote', 'Long day, but finished the launch'); await shot(p, 'e0-checkin-pick');
await p.click('#ciSave'); await p.waitForSelector('.ci-entry'); check(rx('Tired, Grateful').test(await p.textContent('.ci-entry b')) && rx('Work').test(await p.textContent('.ci-entry')), 'a check-in keeps two moods and a reason'); check(!!(await p.$('#ciAdd')) && !(await p.$('.checkin .moodrow')), 'the picker folds away after a check-in');
await p.click('#ciAdd'); await p.click('.checkin .moodrow button[data-m=calm]'); await p.click('#ciSave'); await p.waitForFunction(() => document.querySelectorAll('.ci-entry').length === 2); await shot(p, 'e1-checkin-done'); console.log('mood logged');
if (dbPath) {
  const { DatabaseSync } = await import('node:sqlite'); const db = new DatabaseSync(dbPath); const u = db.prepare('SELECT id FROM users WHERE username = ?').get(AMY);
  db.prepare('UPDATE users SET created_at = ? WHERE id = ?').run(new Date(Date.now() - 3 * 864e5).toISOString(), u.id); db.prepare('DELETE FROM open_days WHERE user_id = ?').run(u.id); db.close();
  await p.evaluate(() => localStorage.removeItem('sixty.torn')); await p.reload(); await p.waitForSelector('#daycard .scoreline'); await p.waitForTimeout(700);
  check(!!(await p.$('#leaf')), "yesterday's page waits to be torn off"); await shot(p, 'h1-leaf');
  if (await p.$('#leaf')) { const bx = await (await p.$('#leaf')).boundingBox(); await p.mouse.move(bx.x + bx.width / 2, bx.y + 20); await p.mouse.down(); for (let i = 1; i <= 6; i++) { await p.mouse.move(bx.x + bx.width / 2, bx.y + 20 + i * 18); await p.waitForTimeout(16); } await p.mouse.up(); await p.waitForTimeout(1400); check(!(await p.$('#leaf')), 'torn off'); }
}
await shot(p, 'h2-today-signed', true);
step('plan'); await p.goto(base + '#/calendar?t=' + encodeURIComponent('面试')); await p.waitForSelector('#planOpts [data-save]'); await p.click('#planOpts [data-save="0"]');
check(!!(await p.waitForSelector('#plans .sticker', { timeout: 8000 }).catch(() => null)), 'plan saved'); await shot(p, 'e3-plans', true);
{ const was = await p.textContent('#plans .sticker small'); await p.click('#plans .sticker .replan'); await p.waitForSelector('#moveOpts .planopt, #moveOpts p');
  const t = new Date(Date.now() + 20 * 864e5).toLocaleDateString('en-CA'); await p.fill('#mvDate', t); await p.selectOption('#mvHour', '9'); await p.waitForTimeout(700); await shot(p, 'e3b-move'); await p.click('#mvSave');
  await p.waitForFunction((w) => document.querySelector('#plans .sticker small')?.textContent !== w, was).catch(() => {});
  await p.goto(base + '#/calendar'); await p.reload(); await p.waitForSelector('.duo'); await p.waitForTimeout(800);
  const now = (await p.$$eval('#plans .sticker small', (xs) => xs.map((x) => x.textContent))).join('|'); console.log('plans now:', now); check(now.includes(tx('5–7 PM')) && now !== was, 'plan moved and kept after reload'); }
{ const n = (await p.$$('#plans .sticker')).length; await p.click('#plans .sticker .unplan'); await p.click('#plans .sticker.asking .no'); check((await p.$$('#plans .sticker .unplan')).length === n, 'keep leaves the plan');
  await p.click('#plans .sticker .unplan'); await shot(p, 'e4-remove-ask'); await p.click('#plans .sticker.asking .yes'); await p.waitForFunction((k) => document.querySelectorAll('#plans .sticker').length === k - 1, n); await p.goto(base + '#/calendar'); await p.reload(); await p.waitForSelector('.duo'); await p.waitForTimeout(800); check((await p.$$('#plans .sticker')).length === n - 1, 'plan removed and stays removed after reload');
  if (await p.isVisible('#sheet .x')) await p.click('#sheet .x'); }
step('oracle'); await p.click('.tabs a[data-tab=oracle]'); await p.waitForSelector('#begin'); check(await p.$eval('#begin', (x) => x.disabled), 'Begin waits for a question'); check(!(await p.$('.topics')), 'no topic chips: the server reads the topic from the question'); await p.fill('#q', 'Should I take the new job?'); await shot(p, 'o1-ask');
await p.click('#begin'); await p.waitForSelector('#ritual #hold'); await shot(p, 'o1b-ritual');
{ const h = await (await p.$('#hold')).boundingBox(); await p.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await p.mouse.down(); await p.waitForTimeout(1500); await p.mouse.up(); }
await p.waitForSelector('#ritual #toss', { timeout: 15000 }); check(rx('No\\. \\d+').test(await p.textContent('#rtHint')), 'a lot jumped out'); await shot(p, 'o2-lot');
check((await p.getAttribute('#rtBlocks', 'src')).includes('jiao-held'), 'blocks are held together before the toss'); await p.click('#toss'); await p.waitForTimeout(500); await shot(p, 'o3-flying');
// 本地 JIAO_FAKE=xiao,sheng 时先笑杯再圣杯；线上随机，一直掷到出结果（解签 / 换个问题 / 今天不再求）
for (let i = 0; i < 4; i++) {
  await p.waitForFunction(() => !document.querySelector('#ritual') || (document.querySelector('#toss') && !document.querySelector('#toss').disabled), null, { timeout: 15000 });
  await p.waitForTimeout(300);
  if (!(await p.$('#ritual'))) break;
  if (i === 0 && process.env.JIAO_FAKE_CHECK !== '0') { const src = await p.getAttribute('#rtBlocks', 'src'); console.log('  blocks landed as:', src); if (dbPath) check(src.includes('jiao-both-flat'), 'a laughing toss shows both flat sides up'); await shot(p, 'o3b-landed'); }
  await p.click('#toss');
}
await p.waitForFunction(() => !document.querySelector('#ritual'), null, { timeout: 15000 }); await p.waitForTimeout(1500); await shot(p, 'o4-result', true);
if (await p.$('.reading')) {
  const say = (await p.textContent('#orc .bless .say')).trim(); console.log('oracle line:', say); check(say.length > 5, 'the result is one kind line');
  // the question is on the result but covered: it shows only after a tap on the eye, and sits above the painting; the lot's own text comes before the lot master's reading
  check(!(await p.isVisible('#orc .asked-q')) && (await p.isVisible('#orc .asked-dots')), 'the question is covered on the result until asked for');
  await p.click('#orc .asked-eye'); check((await p.isVisible('#orc .asked-q')) && (await p.textContent('#orc .asked-q')).includes('Should I take the new job?'), 'a tap on the eye shows the question');
  await p.click('#orc .asked-eye'); check(!(await p.isVisible('#orc .asked-q')), 'another tap covers the question again');
  check(await p.evaluate(() => { const a = document.querySelector('#orc .aboutlot'), d = document.querySelector('#orc .deep'); return !d || !!(a.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING); }), "the lot master's reading comes after the lot's own text");
  check(await p.$eval('#orc .aboutlot', (x) => x.open), 'the verse and reading show without a tap');
  check(await p.$eval('#orc .tgrid button', (x) => x.getAttribute('aria-expanded') === 'true') && !!(await p.$('#orc .tdetail')), 'the first topic is open by default');
  await shot(p, 'o4b-about', true);
  { const bs = await p.$$('#orc .tgrid button'); if (bs[1]) { await bs[1].click(); check(await bs[1].getAttribute('aria-expanded') === 'true' && await bs[0].getAttribute('aria-expanded') === 'false' && (await p.$$('#orc .tdetail')).length === 1, 'tapping another topic switches to it'); } }
  await shot(p, 'o4b2-about-switched', true);
  check((await p.textContent('#orc .share-lot')).trim() === tx('Share'), 'the button says Share'); await p.click('#orc .share-lot'); await p.waitForSelector('#sheet .shot', { timeout: 15000 }); await p.waitForTimeout(400); await shot(p, 'o4c-share'); await p.click('#sheet .x'); await p.waitForTimeout(300);
  await p.waitForSelector('#lotRow .slip'); check(rx('Today').test(await p.textContent('#lotRow .slip .sd')), 'today\'s lot is first in My lots'); await shot(p, 'o5-mylots', true); await p.click('#lotRow .slip'); await p.waitForSelector('#sheet .lotpanel .say'); await p.waitForTimeout(500); check((await p.textContent('#sheet .lotpanel .say')).trim() === say, 'a lot in My lots opens to read again'); await shot(p, 'o5b-lot'); await p.click('#sheet .x');
  // 烧签：本地给了数据库时，把今天这支签换成下签，走一遍签文卡上的 Burn it
  if (dbPath) {
    const fs = await import('node:fs'); const lower = JSON.parse(fs.readFileSync(new URL('../../content/lots.json', import.meta.url))).lots.find((l) => l.grade === '下签').no;
    const { DatabaseSync } = await import('node:sqlite'); const db = new DatabaseSync(dbPath); const u = db.prepare('SELECT id FROM users WHERE username = ?').get(AMY);
    db.prepare("UPDATE draws SET lot_no = ? WHERE user_id = ? AND status = 'done'").run(lower, u.id); db.close();
    await p.reload(); await p.waitForSelector('#burnToday'); await shot(p, 'o6-lower', true);
    await p.click('#burnToday'); await p.waitForSelector('#bw.burning'); await p.waitForTimeout(1200); await shot(p, 'o7-burning');
    await p.waitForSelector('#bw.done', { timeout: 8000 }); await p.waitForTimeout(1400); await shot(p, 'o8-sent-away');
    check(rx('Bad luck, sent away!').test((await p.textContent('.burned .sent')).replace(/\s+/g, ' ')), 'burning shows "Bad luck, sent away!"');
    check(rx('Open your lucky pouch').test(await p.textContent('#bDone')), 'letting a Lower lot go brings a pouch');
    await p.click('#bDone'); await shakePouch(); await shot(p, 'o8b-pouch'); await p.click('#pzKeep'); await p.waitForTimeout(300);
    check(rx('Bad luck, sent away').test(await p.textContent('#orc .rd-title')), 'today\'s card turns into the burned card');
    check(!(await p.$$eval('#lotRow .slip .sd', (x, re) => x.some((e) => new RegExp(re).test(e.textContent)), tx('Today'))), 'the burned lot leaves My lots');
    { const db2 = new DatabaseSync(dbPath), n = db2.prepare("SELECT COUNT(*) n FROM pouch_grants WHERE user_id = ? AND week NOT LIKE 'burn:%'").get(u.id).n; db2.close(); check(n === 0, 'the pouch for a burned lot is extra: the weekly one is still to be earned'); } // 下面再走一遍四叶草，拿每周那一个
    await p.reload(); await p.waitForSelector('#orc .rd-title'); check(rx('Bad luck, sent away').test(await p.textContent('#orc .rd-title')), 'still burned after a reload'); await shot(p, 'o9-burned', true);
  } }
else console.log('oracle ended in:', (await p.$('#begin')) ? 'rephrase' : 'closed for today');
step('mailbox'); await p.goto(base + '#/today'); await p.waitForSelector('#pmBox.pm-is-mail'); await p.$eval('#pmBox', (x) => x.click()); await p.waitForSelector('.pm-letter .pm-photo'); check((await p.textContent('.pm-letter .pm-t p')).length > 20, 'the first postcard opens'); await p.waitForTimeout(1500);
await p.$eval('.pm-letter .x', (x) => x.click()); await p.waitForSelector('.pm-road #pmOut'); check(await p.locator('.pm-grid button').count() === 1, 'then the mailbox shows the clover it needs and keeps the letter'); await p.$eval('.pm-panel .x', (x) => x.click());
step('grow your luck'); await p.goto(base + '#/oracle?tab=grow'); await p.waitForSelector('#growSec:not([hidden]) #logKind'); await p.waitForFunction(() => document.querySelector('#kindSub')?.textContent);
const kind = async (t) => { await p.click('#logKind'); await p.fill('#kt', t); await p.click('#kSave'); await p.waitForFunction(() => document.querySelector('#sheet').hidden); await p.waitForTimeout(400); };
for (const t of ['Called my mom', 'Brought a coworker coffee', 'Thanked the bus driver']) await kind(t);
await p.waitForSelector('#kindAll:not([hidden])'); check((await p.$$('#leafDots i.on')).length === 3, '3 kind acts counted in the card');
await p.click('#kindAll'); await p.waitForSelector('#khList .lk-hrow'); check(await p.locator('#khList .lk-hrow').count() === 3 && await p.locator('#khList .lk-hdate:not(.none)').count() === 1 && await p.locator('#khList .lk-htime').count() === 3, 'history: one date leaf for the day, three acts, each with a time');
await p.click('#khList button.lk-hrow'); await p.fill('#ke', 'Edited kind act'); await p.click('#kOk'); await p.waitForFunction(() => /Edited kind act/.test(document.querySelector('#khList').textContent)); check(true, 'a kind act can be edited'); await shot(p, 'l1b-kind-history'); await p.click('#sheet .x'); await p.waitForTimeout(300);
 check(await p.locator('#clover .lk-leaf.on').count() === 3, 'three clover leaves have grown'); check(!(await p.$eval('#logKind', (x) => x.disabled)), 'no daily limit on kind acts'); await shot(p, 'l1-kind3', true);
if (dbPath) {
  // 把今天记的 3 件挪到昨天，再记 1 件，四叶草长满，换福袋
  const { DatabaseSync } = await import('node:sqlite'); const db = new DatabaseSync(dbPath); const u = db.prepare('SELECT id FROM users WHERE username = ?').get(AMY);
  const mon = await p.evaluate(() => new Date().getDay() === 1); // the clover counts one week: on a Monday, yesterday is last week
  db.prepare(`UPDATE deeds SET day = date(day, '${mon ? '+1' : '-1'} day') WHERE user_id = ?`).run(u.id); db.close();
  await p.reload(); await p.waitForSelector('#growSec:not([hidden]) #logKind'); await p.waitForTimeout(600);
  await p.click('#logKind'); await p.fill('#kt', 'Left a kind review'); await p.click('#kSave');
  await p.waitForSelector('#clover.full'); check(await p.locator('#clover .lk-leaf.on').count() === 4, 'the fourth leaf completes the clover'); await shot(p, 'l1b-clover-full', true);
  await shakePouch(); await shot(p, 'l3-pouch');
  const design = (await p.textContent('.pz-name')).replace(tx('NEW'), '').trim(); console.log('  pouch opened:', design, '·', (await p.textContent('.pz-panel .pz-tag')).trim()); check(rx('pouch').test(design), 'the mystery pouch opens');
  await p.click('#pzHangNow'); await p.waitForSelector('#daycard .pz-hang', { timeout: 10000 }); check(rx('24h left').test(await p.textContent('.pz-hang')), 'it hangs on Today for 24 hours'); check(rx('is with you').test(await p.textContent('.pz-today')), 'and one small thing to do with it'); await p.waitForTimeout(800); await shot(p, 'l7-today-hang', true);
  await p.goto(base + '#/oracle?tab=grow'); await p.waitForSelector('#growSec:not([hidden]) #pouches [data-k]');
  check(rx("You got this week's pouch").test(await p.textContent('#pzHow')) && !(await p.isVisible('#ready')), 'one pouch a week'); await p.click('#pouchHelp'); check(rx('ready to hang').test(await p.textContent('#pzFound')) && (await p.locator('#sheet .pz-how li').count()) === 2 && rx('Draw a Lower lot and burn it').test(await p.textContent('#sheet .pz-how')), 'two ways to earn the weekly one, and a burned Lower lot brings an extra'); await p.click('#sheet .x');
  await p.click('#openShelf'); await p.waitForSelector('.pz-shelf .rk'); check(await p.locator('.pz-shelf .rl > div').count() >= 43, 'the shelf shows every design'); await p.waitForTimeout(500); await shot(p, 'l8-shelf'); await p.click('.pz-shelf .rk button'); await p.waitForSelector('.pz-big'); await shot(p, 'l9-pouch-sheet'); await p.click('#pzBack'); await p.waitForSelector('.pz-shelf'); await p.click('#sheet .x');
}
// Let it go: think of it → rate → three steps → rate again → +3 calm minutes
await p.click('#goRelease'); await p.fill('#rt', 'Nervous about tomorrow'); await p.click('#n1'); await p.fill('#rr', '7'); await p.click('#n2');
for (let i = 0; i < 3; i++) await p.click('#n3');
await p.fill('#rr', '4'); await p.click('#n2'); check(/7 → 4/.test(await p.textContent('.lk-big')), 'Let it go shows 7 → 4'); await shot(p, 'l4-release'); await p.click('#n4');
await p.waitForFunction(() => /(^|\D)3(\D|$)/.test(document.querySelector('#ringIn').textContent)); check(true, 'Let it go adds 3 calm minutes');
// Breathe: 3 minutes on a fast-forwarded clock
await p.clock.install(); await p.click('#goBreathe'); await p.click('#bStart'); await p.clock.runFor(2000); await shot(p, 'l5-breathe');
await p.clock.runFor(3 * 60000); await p.waitForFunction(() => /(^|\D)6(\D|$)/.test(document.querySelector('#ringIn').textContent), null, { timeout: 8000 }); check(true, 'Breathe adds 3 calm minutes');
await p.clock.resume(); await p.waitForTimeout(300); await shot(p, 'l6-grow', true);
step('lockscreen'); await p.goto(base + '#/lockscreen'); await p.waitForFunction(() => document.querySelector('.phone img')?.naturalWidth > 0, null, { timeout: 20000 }); await shot(p, 'f5-lockscreen', true); console.log('lock screen preview loaded');
step('recap'); await p.goto(base + '#/recap'); await p.waitForSelector('.recap h1'); await p.waitForTimeout(900); await shot(p, 'f3-recap', true);
await p.waitForSelector('#lines3 #l3Open, #lines3 .l3-letter', { timeout: 15000 });
if (await p.$('#l3Open')) { await p.click('#l3Open'); await p.waitForTimeout(5500); }
check(!!(await p.$('.l3-keep .l3-gold')) && !(await p.$('.miniwall')), 'recap opens the month as a letter with a keepsake line');
await shot(p, 'f3-recap-letter', true);
await p.goto(base + '#/collection'); await p.waitForFunction(() => location.hash === '#/recap'); await p.waitForSelector('.recap h1'); check(true, 'the old collection link lands on the month recap');
await p.goto(base + '#/me?tab=chart'); await p.waitForSelector('.me-tabs'); await p.click('.me-tabs [data-tab=chart]'); await p.waitForSelector('#meBody .ychip'); await p.waitForTimeout(1000); await shot(p, 'f1-me', true);
await p.click('.me-tabs [data-tab=life]'); await p.waitForSelector('#meBody [class^=lvb]'); check(!(await p.$('#meBody a.hs-link')), 'the living guide has no home card'); await shot(p, 'f1-me-life', true);
await p.goto(base + '#/me'); await p.waitForSelector('#footBox .ttile'); await shot(p, 'f1-me-trail', true); check(true, 'For You shows the chart and living guide, the avatar the footprints');
step('invite'); const code = await p.evaluate(async () => (await (await fetch('../api/me/invite')).json()).code);
const q = await mk(); await q.goto(base + `#/i/${code}`); await q.waitForSelector('#pairForm'); await q.waitForTimeout(400); await shot(q, 'g1-invite');
await q.click('#pday'); await wheelTo(q, 1990, 7, 4); await q.waitForSelector('.mergebox'); await q.waitForTimeout(400); await shot(q, 'g2-merge'); await q.waitForTimeout(1600); await shot(q, 'g3-pair');
await q.click('#view a[href="#/today"]'); await q.waitForSelector('#daycard .scoreline'); console.log('friend sees their own day as a guest');
await q.goto(base + `#/pair/${code}`); await q.waitForSelector('#pairSignup'); await q.click('#pairSignup'); await q.fill('#signup [name=email]', ALEX); await q.fill('#signup [name=pw]', 'password123'); await q.check('#signup [name=agree]'); await q.click('#signup button[type=submit]');
await q.waitForFunction(() => !document.querySelector('#signup'));
await q.goto(base + '#/friends'); await q.waitForSelector('.friend'); await shot(q, 'g4-friends', true);
await q.click('.friend'); await q.waitForSelector('#fShare'); await shot(q, 'g5-friend');
await q.goto(base + '#/today'); await q.waitForSelector('.people .face'); await shot(q, 'g6-people', true); console.log('people today:', (await q.textContent('.people .small')).trim());
step('sign out'); await q.goto(base + '#/settings'); await q.click('[data-a=out]'); await q.waitForTimeout(1500);
check(await q.evaluate(async () => (await fetch('../api/me')).status === 401 || !(await (await fetch('../api/me')).json()).user), 'signed out on the server'); check(!!(await q.$('#birthForm')), 'back on the landing page');
await q.goto(base + '#/signin'); if (await q.isVisible('#signin summary')) await q.click('#signin summary'); await q.fill('#signin [name=email]', ALEX); await q.fill('#signin [name=pw]', 'password123'); await q.click('#signin button[type=submit]'); await q.waitForSelector('#daycard .scoreline');
step('dark'); await p.evaluate(() => localStorage.setItem('sixty.theme', '"dark"')); await p.goto(base + '#/today'); await p.reload(); await p.waitForSelector('#daycard .scoreline'); await p.waitForTimeout(900); await shot(p, 'h3-dark');
for (const pg of [p, q]) console.log('delete:', await pg.evaluate(async () => (await fetch('../api/me/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'password123' }) })).status));
step('terms'); await p.goto(base + '#/terms'); await p.waitForSelector('.legal h3'); check((await p.textContent('.legal h1')) === tx('Terms of Use'), 'terms page');
console.log(errs.length ? 'ERRORS: ' + JSON.stringify(errs) : 'ERRORS: none');
await b.close();
