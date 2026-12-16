// Local Flow Day only. Use CHAT_AI=fake, ALIPAY_FAKE=1 (SG) and mock Gumroad (both).
// node test/e2e/guest-flow.mjs http://127.0.0.1:4121/ http://127.0.0.1:4122/
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const [sg, us] = process.argv.slice(2);
for (const site of [sg, us]) assert(['127.0.0.1', 'localhost'].includes(new URL(site).hostname));
const browser = await chromium.launch({ executablePath: process.env.CHROME });
const errors = [];
async function page(site, path = '') {
  const p = await browser.newPage({ viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  p.setDefaultTimeout(8000);
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(site + path);
  return p;
}
const password = 'Guest-flow-123';
const username = 'test' + Date.now() + '@example.com';
async function sign(p, form, email) {
  await p.fill(form + ' [name=email]', email);
  await p.fill(form + ' [name=pw]', password);
  if (form === '#signup') await p.check('#signup [name=agree]');
  await p.click(form + ' button[type=submit]');
}
async function preview(site, path) {
  const p = await page(site);
  await p.waitForSelector('#birthForm');
  await p.evaluate(async () => (await import('./js/onboard.js')).startReveal({ date: '1992-03-14' }, { quick: true }));
  await p.waitForSelector('#toToday');
  await p.goto(site + '#/' + path);
  return p;
}
try {
  const cal = await preview(sg, 'calendar');
  await cal.waitForSelector('#cal button');
  for (let i = 0; i < 7; i++) {
    assert(await cal.evaluate(() => {
      const date = document.querySelector('#cal button').dataset.d;
      return document.querySelectorAll('#cal .blank').length === (new Date(date + 'T12:00').getDay() + 6) % 7;
    }));
    await cal.click('[data-mv="1"]');
  }
  const day = cal.locator('#cal button').last();
  await cal.waitForSelector('#cal button:last-of-type[aria-label]');
  await day.click();
  const selectedDay = await day.getAttribute('data-d');
  await cal.click('#agPlan');
  const heading = await cal.innerText('.plansheet h2');
  const saveLabel = await cal.textContent('#ownGo');
  await cal.click('#planOwn');
  const todo = 'Read & review <chapter 3>';
  await cal.fill('#ownName', todo);
  await cal.click('[data-like="面试"]');
  for (const action of ['cancel', 'signup']) {
    await cal.click('#ownTodo');
    await cal.waitForSelector('#signup');
    if (action === 'cancel') await cal.keyboard.press('Escape');
    else await sign(cal, '#signup', username);
    await cal.waitForSelector('#ownName');
    assert.equal(await cal.inputValue('#ownName'), todo);
    assert.equal(await cal.innerText('.plansheet h2'), heading);
    assert.equal(await cal.innerText('#ownGo'), saveLabel);
    assert.equal(await cal.getAttribute('#cal button.sel', 'data-d'), selectedDay);
    assert.equal(await cal.getAttribute('[data-like="面试"]', 'aria-pressed'), 'true');
  }
  assert.equal(await cal.locator('#plans .sticker').count(), 0);
  const saved = cal.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/api/plans'));
  await cal.click('#ownTodo');
  assert.equal((await saved).postDataJSON().date, null, 'restoring the date must not schedule a to-do');
  await cal.waitForSelector('#todos');
  await cal.close();
  console.log('Calendar week alignment, custom to-do and category survive cancel and sign-up');
  for (const [path, input, submit] of [['oracle', '#q', '#begin'], ['today', '.askbox input', '.askbox-go']]) {
    const p = await preview(sg, path);
    const question = 'How about tomorrow?';
    await p.fill(input, question);
    await p.click(submit);
    await p.click('#sheet .x');
    assert.equal(await p.inputValue(input), question);
    if (path === 'today') {
      await p.click('.checkin .moodrow button');
      assert.equal(await p.inputValue(input), question);
      await p.click('#week button:not(.today)');
      assert(await p.isHidden(input));
      await p.click('#week button.today');
      assert.equal(await p.inputValue(input), question);
    }
    await p.click(submit);
    await p.click('#suIn');
    await sign(p, '#signin', username);
    await p.waitForSelector(input);
    assert.equal(await p.inputValue(input), question);
    assert.equal(await p.locator('#chatLog, #ritual').count(), 0);
    console.log(path, 'question survives cancel and sign-in, no auto-submit');
    await p.close();
  }
  for (const site of [sg, us]) {
    const p = await page(site, '#/plus');
    const year = '[data-plan=yearly]', month = '[data-plan=monthly]';
    assert.match(await p.innerText(year), /US\$29\.99/);
    assert.equal((await p.innerText(year)).includes('¥68'), site === sg);
    await p.click(year);
    await p.waitForSelector('#signin');
    assert.match(p.url(), /next=plus/);
    await p.goBack();
    await p.waitForSelector(month);
    if (site === us) {
      const r = await p.request.post(us + 'api/auth/register', { data: { username, password, agree: true, birth: { date: '1992-03-14' } } });
      assert(r.ok());
      await p.context().clearCookies();
    }
    await p.click(month);
    await sign(p, '#signin', username);
    await p.waitForSelector(year);
    assert(p.url().endsWith('#/plus'));
    assert.equal(await p.getAttribute(month, 'aria-current'), 'true');
    await p.click('#plusFeedback');
    await p.waitForSelector('#fbForm');
    await p.click('#sheet .x');
    assert.equal(await p.locator('#sheet [data-way]').count(), 0);
    if (site === sg) {
      let release;
      const delayed = new Promise(resolve => { release = resolve; });
      await p.route('**/api/pay/orders', async route => {
        const yearly = route.request().postDataJSON().plan === 'yearly';
        if (yearly) await delayed;
        await route.fulfill({ json: { order: { amountCents: yearly ? 6800 : 1200, days: yearly ? 365 : 30, outTradeNo: 'mock', qr: 'mock' } } });
      });
      await p.click(year);
      await p.click('#sheet summary');
      assert(await p.isVisible('#sheet details p'));
      await p.click('[data-way=alipay]');
      await p.click('#sheet .x');
      await p.click(month);
      await p.click('[data-way=alipay]');
      await p.waitForSelector('#plusCheck');
      const late = p.waitForResponse('**/api/pay/orders');
      release();
      await (await late).finished();
      await p.waitForTimeout(200);
      assert.equal(await p.innerText('.plus-amt'), '¥12');
      console.log('Late annual response cannot replace monthly checkout');
      await p.click('#sheet .x');
      // Keep both gestures in one task so the second channel selection always lands
      // within the double-tap interval, even on a slow test machine.
      const accepted = await p.evaluate(() => {
        const click = (selector, clientY) => document.querySelector(selector).dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: 160, clientY }));
        click('[data-plan=yearly]', 200);
        click('[data-way=alipay]', 400);
        click('#sheet .x', 300);
        click('[data-plan=monthly]', 500);
        click('[data-way=alipay]', 400);
        return document.querySelector('.preparing .plus-amt')?.textContent;
      });
      assert.equal(accepted, '¥12', 'closing annual checkout allows an immediate tap on the same channel');
      await p.waitForSelector('#plusCheck');
      assert.equal(await p.innerText('.plus-amt'), '¥12');
    } else {
      let count = 0;
      await p.route('**/api/pay/gumroad', async route => {
        count++;
        await p.waitForTimeout(300);
        await route.fulfill({ json: { order: { outTradeNo: 'mock' }, url: 'https://example.com/' } });
      });
      await p.dblclick(year, { delay: 40 });
      await p.waitForSelector('#plusCheck');
      assert.equal(count, 1);
      console.log('Double tap creates only one Gumroad order and keeps checkout visible');
    }
    await p.close();
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
