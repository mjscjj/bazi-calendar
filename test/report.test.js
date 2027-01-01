// The year report: a small opening is free; the rest is not written, and not sent, before it is paid for (once, or with
// the yearly membership). Days that don't fit are caught; proofreading can't slip words in.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';
import { makeGumroad } from '../server/gumroad.js';
import { factsOf } from '../server/report-facts.js';
import { checkDays } from '../server/report-write.js';
import { PROMPTS } from '../server/report-prompts.js';
import { KIND, YEAR, makeReportAI } from '../server/report.js';

const SECRET = 'test-secret', quiet = { info() {}, error() {} }, birth = { date: '1990-10-19', cal: 'solar' };
const g = makeGumroad({ GUMROAD_PRODUCT_ID: 'PROD==', GUMROAD_PRODUCT_URL: 'https://seller.gumroad.com/l/mindflow', GUMROAD_PING_SECRET: SECRET, GUMROAD_REPORT_PRODUCT_ID: 'REP==', GUMROAD_REPORT_PRODUCT_URL: 'https://seller.gumroad.com/l/report' }); g.sale = async () => null;
let s, db, base;
before(async () => { db = openDb(':memory:'); s = createServer({ db, gumroad: g, log: quiet, env: { BASE_PATH: '/', US_EDITION: '1', MEMBER_FOR_ALL: '1', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', CHAT_AI: 'fake' } }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${s.address().port}`; });
after(() => { s.closeAllConnections?.(); s.close(); });
function client(lang = 'en') {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', 'X-Lang': lang, Cookie: cookie, 'X-Forwarded-For': '10.8.0.' + Math.floor(Math.random() * 200) }, body: body && JSON.stringify(body) });
    const sc = res.headers.getSetCookie(); if (sc.length) cookie = sc.map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ') || cookie;
    return { status: res.status, data: await res.json().catch(() => null) };
  };
}
async function ping(fields) {
  const body = new URLSearchParams({ product_id: 'REP==', resource_name: 'sale', ...fields }).toString(), t = String(Math.floor(Date.now() / 1000)), v1 = crypto.createHmac('sha256', SECRET).update(t + '.' + body).digest('hex');
  return (await fetch(base + '/api/pay/gumroad/ping', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Gumroad-Signature': `t=${t},v1=${v1}` }, body })).status;
}
const join = async (name, lang) => { const c = client(lang); assert.equal((await c('POST', '/api/auth/register', { username: name, password: 'report-pass1', agree: true, birth })).status, 200); return c; };
const until = async (c, status) => { for (let i = 0; i < 100; i++) { const d = (await c('GET', '/api/report')).data; if (d.report?.status === status) return d; await new Promise((r) => setTimeout(r, 60)); } assert.fail('never ' + status); };

test('a small opening is free; the rest is written, and sent, only once it is paid for', async () => {
  const c = await join('rep@example.com');
  const none = (await c('GET', '/api/report')).data;
  assert.equal(none.report, null); assert.equal(none.offer.gumroad, 1999); assert.equal(none.unlocked, false);
  assert.ok(none.hours >= 1 && none.hours <= 12, 'no birth time: says how many hours agree');
  assert.equal((await c('GET', '/api/me')).data.report, false);
  await c('POST', '/api/report', {});
  const free = (await until(c, 'ready')).report, kept = JSON.parse(db.get('SELECT open FROM reports').open);
  assert.equal(free.full, undefined); assert.equal(free.open.past.length, 1); assert.equal(free.open.overview.length, 1); assert.equal(free.open.who.points.length, 1); assert.equal(free.open.months, undefined); assert.equal(free.open.strength, undefined);
  assert.deepEqual(free.open.more, { past: kept.past.length - 1, points: kept.who.points.length - 1 }); assert.equal(free.page.days.length, 365);
  assert.deepEqual(Object.keys(JSON.parse(db.get('SELECT steps FROM reports').steps)).sort(), ['front', 'plan', 'proof', 'who'], 'nothing paid is written for free');

  const o = (await c('POST', '/api/pay/gumroad', { product: KIND })).data;
  assert.match(o.url, /\/l\/report\?/); assert.equal(o.order.amountCents, 1999);
  assert.equal(await ping({ sale_id: 'R1', 'url_params[ref]': o.order.outTradeNo, ref: o.order.outTradeNo, price: '1999' }), 200);
  for (let i = 0; i < 100 && db.get('SELECT status FROM reports')?.status !== 'done'; i++) await new Promise((r) => setTimeout(r, 60));
  assert.equal(db.get('SELECT status FROM reports')?.status, 'done', 'written without anyone coming back to the page');
  const done = (await c('GET', '/api/report')).data;
  assert.equal(done.unlocked, true); assert.deepEqual(done.report.full.months.map((m) => m.n), Array.from({ length: 12 }, (_, i) => i + 1));
  assert.deepEqual(done.report.full.past, kept.past, 'what they read for free stays the same'); assert.equal((await c('GET', '/api/me')).data.report, true); assert.equal(done.report.full.topics.length, 4);
  assert.equal((await c('POST', '/api/pay/gumroad', { product: KIND })).status, 400, 'not sold twice');

  await c('POST', '/api/report', {}); assert.equal(db.get('SELECT gen FROM reports').gen, 1, 'asking again does not start over');

  // a new birthday: it says so, and is written again for free
  await c('PUT', '/api/me/profile', { nickname: '', bio: '', birth: { ...birth, time: '10:15' } });
  assert.equal((await c('GET', '/api/report')).data.report.stale, true);
  await c('POST', '/api/report', { again: true });
  const again = await until(c, 'done'); assert.equal(again.report.stale, false); assert.equal(again.report.gensLeft, 1); assert.equal(again.report.page.hour, true);
});

test('the yearly membership includes it, the monthly one does not', async () => {
  const c = await join('year@example.com', 'zh'), uid = db.get("SELECT id FROM users WHERE username = 'year@example.com'").id, far = '2999-01-01T00:00:00.000Z', now = new Date().toISOString();
  db.run('UPDATE users SET member_until = ? WHERE id = ?', far, uid);
  const sql = "INSERT INTO orders(out_trade_no, user_id, amount_cents, days, subject, status, created_at, expires_at, paid_at, product, provider, currency) VALUES(?,?,?,?,'m','paid',?,?,?,'member','gumroad','USD')";
  db.run(sql, 'M1', uid, 499, 31, now, now, now); assert.equal((await c('GET', '/api/report')).data.unlocked, false);
  db.run(sql, 'Y1', uid, 2999, 366, now, now, now); assert.equal((await c('GET', '/api/report')).data.unlocked, true);
  await c('POST', '/api/report', {}); const d = await until(c, 'done'); assert.equal(d.report.lang, 'zh');
});

test('the daily cap holds back free openings, never one that is paid for', async () => {
  const d2 = openDb(':memory:'), s2 = createServer({ db: d2, gumroad: g, log: quiet, env: { BASE_PATH: '/', US_EDITION: '1', MEMBER_FOR_ALL: '1', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', CHAT_AI: 'fake', REPORT_DAILY: '0' } }), b1 = base;
  await new Promise((r) => s2.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${s2.address().port}`;
  try {
    const c = await join('cap@example.com'); assert.equal((await c('POST', '/api/report', {})).status, 429);
    d2.run("INSERT INTO unlocks(user_id, kind, source, created_at) VALUES(?,?,'order',?)", d2.get('SELECT id FROM users').id, KIND, new Date().toISOString());
    assert.equal((await c('POST', '/api/report', {})).status, 200); await until(c, 'done');
  } finally { base = b1; s2.closeAllConnections?.(); s2.close(); }
});

test('closing the account takes the report with it', async () => {
  const c = await join('gone@example.com'), uid = db.get("SELECT id FROM users WHERE username = 'gone@example.com'").id;
  db.run("INSERT INTO unlocks(user_id, kind, source, created_at) VALUES(?,?,'order',?)", uid, KIND, new Date().toISOString());
  await c('POST', '/api/report', {}); await until(c, 'done');
  db.run('DELETE FROM unlocks WHERE user_id = ?', uid); const off = (await c('GET', '/api/report')).data; assert.equal(off.report.full, undefined, 'refunded: closed again'); assert.equal(off.report.open.past.length, 1); assert.equal(off.unlocked, false);
  const src = (await import('node:fs')).readFileSync(new URL('../server/app.js', import.meta.url), 'utf8'); assert.match(src, /'names', 'reports'/);
  assert.ok(db.get('SELECT 1 x FROM reports WHERE user_id = ?', uid));
});

test('the calendar check catches wrong days in every language', () => {
  const sheet = factsOf({ date: '1990-10-19', time: '10:15', gender: '女' }, YEAR, 'en'), f = sheet.page.months, day = (i) => Object.keys(sheet.uses).find((d) => d >= f[i].from && d <= f[i].to && sheet.uses[d].length);
  const months = f.map((m, i) => ({ n: i + 1, body: 'x', days: [{ date: day(i), uses: [sheet.uses[day(i)][0]], text: 'x' }] })), ok = { months };
  assert.deepEqual(checkDays(ok, sheet, 'en', PROMPTS.en.bad), []);
  assert.equal(f.length, 12);
  assert.equal(checkDays({ months: months.map((m, i) => (i ? m : { ...m, days: [{ ...m.days[0], date: '2027-12-25' }] })) }, sheet, 'en', PROMPTS.en.bad).length, 1);
  const free = Object.keys(sheet.uses).find((d) => d.startsWith('2027-05-2') && !months.some((m) => m.days[0].date === d)), n = +free.slice(8);
  assert.equal(checkDays({ ...ok, a: `On May ${n}, go.` }, sheet, 'en', PROMPTS.en.bad).length, 1);
  assert.equal(checkDays({ ...ok, a: `El ${n} de mayo, ve.` }, sheet, 'es', PROMPTS.en.bad).length, 1);
  assert.equal(checkDays({ ...ok, a: `5 月 ${n} 日去。` }, sheet, 'zh', PROMPTS.zh.bad).length, 1);
});

test('the model call: the best model, structured, nothing kept, and a cut-off answer is an error', async () => {
  let sent; const ai = (d) => makeReportAI({ CHAT_AI: 'openai', OPENAI_API_KEY: 'k' }, async (u, o) => { sent = JSON.parse(o.body); return new Response(JSON.stringify(d)); });
  const out = [{ content: [{ type: 'output_text', text: '{"a":1}' }] }];
  assert.deepEqual(await ai({ status: 'completed', output: out }).write('p', { type: 'object' }), { a: 1 });
  assert.equal(sent.model, 'gpt-6.3-astra'); assert.equal(sent.store, false); assert.equal(sent.text.format.strict, true);
  await assert.rejects(ai({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: out }).write('p', { type: 'object' }));
  assert.equal(makeReportAI({ CHAT_AI: 'openai', OPENAI_API_KEY: 'k', REPORT_OFF: '1' }), null);
});
