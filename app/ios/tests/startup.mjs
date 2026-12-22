// Check the WebView readiness condition against a local Flow Day US server.
// PLAYWRIGHT_MODULE and CHROME use the same paths as test/e2e/us.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const base = new URL(process.argv[2]);
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const controller = readFileSync(new URL('../shell/ios/App/App/CapacitorView.swift', import.meta.url), 'utf8');
const state = controller.match(/evaluateJavaScript\(\s*"([^"]+)"/)?.[1], ready = state && `(${state}) === 2`;
assert.ok(ready, 'Keep this test in sync with waitForFirstRender.');
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  for (const lang of ['en', 'es', 'zh', 'zh-Hant']) {
    const p = await browser.newPage({ viewport: { width: 430, height: 932 } });
    p.setDefaultTimeout(6000);
    await p.route('**/us.js*', route => route.abort());
    await p.goto(new URL('?lang=' + lang, base).href, { waitUntil: 'domcontentloaded' });
    assert.equal(await p.evaluate(ready), false, 'Static HTML must not dismiss the splash screen');
    await p.unroute('**/us.js*');
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(ready);
    assert.ok(await p.isVisible('#birthForm'));
    assert.equal(await p.evaluate(() => localStorage.getItem('fd.lang')), lang);
    await p.goto(new URL('#/signin', base).href);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(ready);
    assert.ok(await p.isVisible('#signin'));
    await p.close();
    console.log(lang, 'first render, failed module, retry and sign-in ready');
  }
} finally {
  await browser.close();
}
