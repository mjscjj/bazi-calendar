// Read-only guest checks: suppress analytics before navigation; no accounts or messages created.
// PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs CHROME=/path/to/chrome node test/e2e/nature.mjs BASE OUT
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const [base, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'] });
try {
 for (const [label, width, height] of [['desktop', 1280, 960], ['mobile', 390, 844]]) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  await context.route('**/api/events', r => r.fulfill({ json: { ok: true } }));
  const page = await context.newPage(), errors = [], broken = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.url().includes('/art/nature/') && !r.ok()) broken.push(r.url()); });
  await page.goto(base);
  await page.waitForSelector('#birthForm');
  const c = await page.evaluate(() => fetch('content.json').then(r => r.json()));
  assert.equal(c.pillars.length, 60);
  // Exercise the real birthday-to-portrait path using the existing preview endpoint.
  await page.evaluate(async () => { const { startReveal } = await import('./js/onboard.js'); await startReveal({ date: '1992-03-14' }, { quick: true }); });
  await page.waitForSelector('.revealpage .nature-explorer');
  await page.waitForSelector('#forYou .word');
  const own = await page.evaluate(() => JSON.parse(localStorage.getItem('sixty.guest')).gz);
  assert.equal(await page.locator('.nature-option').count(), 6);
  // the comparison is hidden until you tap another portrait; tapping it again, or your own, closes it
  assert(await page.locator('.nature-comparison').isHidden(), 'comparison hidden by default');
  const other = page.locator(`.nature-option[data-portrait="${await page.locator('.nature-option[aria-pressed=false]').first().getAttribute('data-portrait')}"]`);
  await other.click(); assert(await page.locator('.nature-comparison').isVisible(), 'comparison shows after tapping another portrait');
  assert.equal(await page.locator('.nature-comparison .nc-card').count(), 2);
  assert((await page.locator('.nc-open').getAttribute('href')).startsWith('#/sign/'), 'the comparison links to the other portrait');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${out}/${label}-compare.png`, fullPage: true });
  await other.click(); assert(await page.locator('.nature-comparison').isHidden(), 'tapping it again closes the comparison');
  await other.click(); await page.click('.nc-x'); assert(await page.locator('.nature-comparison').isHidden(), 'the × closes it');
  await other.click(); await page.locator('.nature-option:has(.nature-yours)').click(); assert(await page.locator('.nature-comparison').isHidden(), 'tapping this portrait closes it');
  await page.locator('.nature-option').last().click();
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sixty.guest')).gz), own);
  await page.waitForFunction(() => [...document.querySelectorAll('.revealpage img')].every(i => i.complete && i.naturalWidth > 0));
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: `${out}/${label}-reveal.png`, fullPage: true });
  await page.click('#shareMine');
  await page.waitForSelector('.shot');
  assert(await page.locator('.shot').evaluate(i => i.complete && i.naturalWidth === 1080));
  await page.click('#sheet .x');
  await page.click('#toToday');
  await page.waitForSelector('#daycard .scoreline');
  await page.waitForFunction(() => [...document.querySelectorAll('#daycard img')].every(i => i.complete && i.naturalWidth > 0));
  assert((await page.locator('.top .me-chip').innerText()).includes(c.pillars.find(p => p.cn === own).name));
  await page.click('.why-btn'); assert(await page.locator('.why').isVisible()); await page.click('#sheet .x');
  await page.screenshot({ path: `${out}/${label}-today.png`, fullPage: true });
  await page.locator('#week button').last().click();
  await page.waitForFunction(() => [...document.querySelectorAll('#daycard img')].every(i => i.complete && i.naturalWidth > 0));
  await page.click('.band'); await page.waitForSelector('#dial'); await page.click('#sheet .x');
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'today overflow');
  for (const p of c.pillars) {
   await page.goto(base + '#/sign/' + p.slug);
   await page.waitForFunction(slug => document.querySelector('.sign .art img')?.getAttribute('src')?.includes(slug), p.slug);
   assert.equal(await page.locator('.sign h1').innerText(), p.name);
   assert.equal(await page.locator('.nature-option').count(), 6);
   await page.waitForFunction(() => [...document.querySelectorAll('.sign img')].every(i => i.complete && i.naturalWidth >= 1024));
   assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${p.slug}`);
  }
  await page.goto(base + '#/sixty'); await page.waitForSelector('.nature-atlas-family');
  assert.equal(await page.locator('.nature-atlas .grid a').count(), 60);
  for (const el of ['Wood', 'Fire', 'Earth', 'Metal', 'Water']) { await page.click(`[data-element="${el}"]`); assert.equal(await page.locator('.nature-atlas .grid a').count(), 12); assert.equal(await page.locator('.nature-atlas-family').count(), 2); }
  const thumb = page.locator('#natureFamilies .grid a').nth(9);
  await thumb.evaluate(a => a.scrollIntoView({ block: 'center' }));
  const y = await page.evaluate(() => scrollY);
  assert(y > 0);
  await thumb.click();
  await page.waitForSelector('.sign .art img');
  await page.goBack();
  await page.waitForSelector('[data-element="Water"][aria-pressed=true]');
  await page.waitForFunction(pos => Math.abs(scrollY - pos) < 3, y);
  await page.click('[data-element="all"]');
  // Dark mode remains legible and uses the same image assets.
  await page.evaluate(() => localStorage.setItem('sixty.theme', '"dark"'));
  await page.goto(base + '#/today'); await page.reload(); await page.waitForSelector('#daycard .scoreline');
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await page.screenshot({ path: `${out}/${label}-today-dark.png`, fullPage: true });
  assert.deepEqual(broken, []); assert.deepEqual(errors, []);
  console.log(`${label}: birthday reveal, comparison, share preview, today, date switch, hours, all 60 portraits, ten families, filters and dark mode passed`);
  await context.close();
 }
} finally { await browser.close(); }
