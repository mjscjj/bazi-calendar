// Ask about another matter (再求一签): one lot answers one matter. Free users (and the beta's everyone-is-a-member) get one matter a
// day as before; real paid members up to three, each a full draw of its own with its own lot number, never the same question twice.
// The lot master's reading is for real paid members, written once per lot and language, and Ask Flow Day reads it. Burning works lot
// by lot; the weekly pouch rule is unchanged. A chosen, unlocked Chinese name puts its seal on the lot card. Old databases migrate.
// The model is a fake fetch here.
process.env.JIAO_FAKE = 'sheng'; // every toss is a yes (the toss odds are covered in api.test.js)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const quiet = { info() {}, error() {} };
const LOTS = JSON.parse(fs.readFileSync(new URL('../content/lots.json', import.meta.url))).lots;
const VERSE = JSON.parse(fs.readFileSync(new URL('../public/us/content.json', import.meta.url))).oracle.lots;
const lowerNos = LOTS.filter((l) => l.grade === '下签').map((l) => l.no), upperNo = LOTS.find((l) => l.grade === '上签').no;

// the fake model: the lot reading (json_schema) and the chat (a stream); every request is kept
const calls = [];
const reading = { opening: 'Steady first, then move.', heart: { line: 2, why: 'This is your line.' }, lines: ['One.', 'Two.', 'Three.', 'Four.'], advice: { headline: 'Steady first, then one small step.', now: 'Finish what is in your hands.', timing: 'Not yet; move once you have heard back.', who: 'Someone older whom you trust.', avoid: 'Deciding in a hurry.' } };
let readingAnswers = [];
const fakeFetch = async (url, opts) => {
  const body = JSON.parse(opts.body);
  calls.push(body);
  if (body.stream) {
    const sse = ['data: ' + JSON.stringify({ type: 'response.output_text.delta', delta: 'Here is what I see.\n%% A | B | C' }), 'data: ' + JSON.stringify({ type: 'response.completed', response: { id: 'r1', usage: { input_tokens: 1, output_tokens: 1 } } }), ''].join('\n\n');
    return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  }
  assert.equal(body.text.format.type, 'json_schema');
  const a = readingAnswers.length ? readingAnswers.shift() : reading;
  return new Response(JSON.stringify({ output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(a) }] }] }), { status: 200 });
};

let beta, free, betaDb, freeDb;
async function start(env) {
  const db = openDb(':memory:');
  const s = createServer({ db, log: quiet, fetch: fakeFetch, env: { BASE_PATH: '/', US_EDITION: '1', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', CHAT_AI: 'openai', OPENAI_API_KEY: 'sk-test', ...env } });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  s.base = `http://127.0.0.1:${s.address().port}`;
  return { s, db };
}
before(async () => {
  ({ s: beta, db: betaDb } = await start({ MEMBER_FOR_ALL: '1' }));
  ({ s: free, db: freeDb } = await start({}));
});
after(() => { for (const s of [beta, free]) { s.closeAllConnections?.(); s.close(); } });

let ipSeq = 0;
function client(base, lang = 'en') {
  let cookie = ''; const ip = '10.7.3.' + (++ipSeq % 250);
  return async (method, p, body, headers = {}) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Lang': lang, 'X-Forwarded-For': ip, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.getSetCookie();
    if (sc.length) cookie = sc.map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ') || cookie;
    const type = res.headers.get('content-type') || '';
    return { status: res.status, data: type.includes('json') ? await res.json() : await res.text() };
  };
}
async function person(server, email) {
  const c = client(server.base);
  assert.equal((await c('POST', '/api/auth/register', { username: email, password: 'lots-pass1', agree: true, birth: { date: '1991-08-21', cal: 'solar' } })).status, 200);
  await c('PUT', '/api/me/ai', { feature: 'lot', allow: true, userId: (await c('GET', '/api/me')).data.user.id });
  const day = (await c('GET', '/api/today')).data.date;
  return { c, day };
}
const uid = (db, email) => db.get('SELECT id FROM users WHERE username = ?', email).id;
const makeMember = (db, email) => db.run('UPDATE users SET member_until = ? WHERE id = ?', new Date(Date.now() + 30 * 86400000).toISOString(), uid(db, email));
// one full draw: shake, then toss (always a yes here)
async function drawOne(c, day, question, matter) {
  const d = await c('POST', '/api/draws/today', { date: day, question, ...(matter ? { matter } : {}) });
  assert.equal(d.status, 200, JSON.stringify(d.data));
  assert.equal(d.data.draw.status, 'pending');
  const t = await c('POST', '/api/draws/today/toss', { date: day, ...(matter ? { matter } : {}) });
  assert.equal(t.data.draw.status, 'done');
  return t.data.draw;
}

test('free users get one matter a day, as before; asking about another matter needs real paid membership', async () => {
  const { c, day } = await person(free, 'free@example.com');
  const first = await drawOne(c, day, 'Should I change jobs?');
  assert.equal(first.matter, 1);
  // the old way (no matter): the same lot comes back, nothing new is drawn
  const again = await c('POST', '/api/draws/today', { date: day, question: 'Something else' });
  assert.equal(again.data.draw.no, first.no); assert.equal(again.data.draw.matter, 1);
  const more = await c('POST', '/api/draws/today', { date: day, question: 'Will my move go well?', matter: 2 });
  assert.equal(more.status, 402); assert.equal(more.data.error, 'need_plus'); assert.equal(more.data.max, 1);
  const t = (await c('GET', '/api/today')).data;
  assert.deepEqual(t.oracle, { max: 1, plus: false, seal: null });
  assert.equal(t.draws.length, 1); assert.equal(t.draw.no, first.no);
  assert.equal(freeDb.get('SELECT COUNT(*) n FROM draws WHERE user_id = ?', uid(freeDb, 'free@example.com')).n, 1);
  // the deeper reading is for paid members too
  assert.equal((await c('POST', '/api/draws/reading', { day, matter: 1 })).status, 402);
});

test('the beta (MEMBER_FOR_ALL) does not count as paid: still one matter and no lot master’s reading', async () => {
  const { c, day } = await person(beta, 'beta@example.com');
  await drawOne(c, day, 'Is this the week to rest?');
  const t = (await c('GET', '/api/today')).data;
  assert.equal(t.access.mode, 'member', 'the beta opens everything else');
  assert.deepEqual(t.oracle, { max: 1, plus: false, seal: null });
  assert.equal((await c('POST', '/api/draws/today', { date: day, question: 'Another thing', matter: 2 })).status, 402);
  const before = calls.length;
  const r = await c('POST', '/api/draws/reading', { day, matter: 1 });
  assert.equal(r.status, 402); assert.equal(r.data.error, 'need_plus'); assert.equal(calls.length, before, 'no model call');
});

test('a paid member asks about three different matters, each its own draw with its own lot; the same matter is refused', async () => {
  const { c, day } = await person(beta, 'member@example.com');
  makeMember(betaDb, 'member@example.com');
  assert.deepEqual((await c('GET', '/api/today')).data.oracle, { max: 3, plus: true, seal: null });
  // one matter at a time, in order
  assert.equal((await c('POST', '/api/draws/today', { date: day, question: 'Later', matter: 2 })).status, 400, 'matter 1 comes first');
  const p1 = await c('POST', '/api/draws/today', { date: day, question: 'Should I take the new job?' });
  assert.equal(p1.data.draw.matter, 1);
  const open = await c('POST', '/api/draws/today', { date: day, question: 'Will the move go well?', matter: 2 });
  assert.equal(open.status, 409); assert.equal(open.data.error, 'matter_open', 'finish the lot in hand first');
  const m1 = (await c('POST', '/api/draws/today/toss', { date: day })).data.draw;
  assert.equal(m1.status, 'done');
  // the same question again (case, spaces and punctuation aside) is not a new matter; an empty one is no matter at all
  const same = await c('POST', '/api/draws/today', { date: day, question: '  should I take the NEW job ', matter: 2 });
  assert.equal(same.status, 400); assert.equal(same.data.error, 'same_matter');
  assert.equal((await c('POST', '/api/draws/today', { date: day, question: '', matter: 2 })).status, 400);
  assert.equal((await c('POST', '/api/draws/today', { date: day, question: 'Skip ahead', matter: 3 })).status, 400, 'no skipping');
  const m2 = await drawOne(c, day, 'Will the move go well?', 2);
  const m3 = await drawOne(c, day, 'How do I talk to my sister?', 3);
  assert.equal(m2.matter, 2); assert.equal(m3.matter, 3);
  assert.equal(new Set([m1.no, m2.no, m3.no]).size, 3, 'three different lots');
  // a lot stays put once drawn
  assert.equal((await c('POST', '/api/draws/today', { date: day, question: 'Will the move go well?', matter: 2 })).data.draw.no, m2.no);
  // three a day at most
  const fourth = await c('POST', '/api/draws/today', { date: day, question: 'One more', matter: 4 });
  assert.equal(fourth.status, 400);
  const t = (await c('GET', '/api/today')).data;
  assert.deepEqual(t.draws.map((x) => [x.matter, x.no, x.question]), [[1, m1.no, 'Should I take the new job?'], [2, m2.no, 'Will the move go well?'], [3, m3.no, 'How do I talk to my sister?']]);
  assert.equal(t.draw.matter, 3, 'the oracle page opens on the latest matter');
  // My lots keeps all three, newest first; the month counts each lot
  const list = (await c('GET', '/api/draws')).data;
  assert.deepEqual(list.list.filter((x) => x.day === day).map((x) => x.matter), [3, 2, 1]);
  assert.equal(list.oracle.max, 3);
  assert.equal((await c('GET', '/api/recap?month=' + day.slice(0, 7))).data.lots, 3);
  assert.equal((await c('GET', '/api/me/footprint')).data.lots, 3);
  // lot numbers are fixed by person, day and matter: the same on another try (the row is removed and drawn again)
  const id = uid(betaDb, 'member@example.com');
  betaDb.run('DELETE FROM draws WHERE user_id = ? AND matter = 3', id);
  assert.equal((await c('POST', '/api/draws/today', { date: day, question: 'How do I talk to my sister?', matter: 3 })).data.draw.no, m3.no);
});

test('changing the question while tossing follows the same rule: not a matter already asked today', async () => {
  const { c, day } = await person(beta, 'tossq@example.com');
  makeMember(betaDb, 'tossq@example.com');
  await drawOne(c, day, 'Should I sign the lease?');
  await c('POST', '/api/draws/today', { date: day, question: 'Should I call him?', matter: 2 });
  const same = await c('POST', '/api/draws/today/toss', { date: day, matter: 2, question: 'should I sign the lease' });
  assert.equal(same.status, 400); assert.equal(same.data.error, 'same_matter');
  assert.equal(betaDb.get('SELECT question FROM draws WHERE user_id = ? AND matter = 2', uid(betaDb, 'tossq@example.com')).question, 'Should I call him?');
  const ok = await c('POST', '/api/draws/today/toss', { date: day, matter: 2, question: 'Is it time to call him?' });
  assert.equal(ok.status, 200); assert.equal(ok.data.draw.question, 'Is it time to call him?');
});

test('a second matter has its own moon blocks: three "not yet" means rephrase that matter, not repeat another', async () => {
  const { c, day } = await person(beta, 'rephrase@example.com');
  makeMember(betaDb, 'rephrase@example.com');
  const id = uid(betaDb, 'rephrase@example.com');
  await drawOne(c, day, 'Should I sign the lease?');
  await c('POST', '/api/draws/today', { date: day, question: 'Should I call him?', matter: 2 });
  betaDb.run("UPDATE draws SET status = 'reask', tosses = '[\"yin\",\"yin\",\"yin\"]' WHERE user_id = ? AND matter = 2", id);
  const r = await c('POST', '/api/draws/today', { date: day, question: 'Should I sign the lease?', matter: 2 });
  assert.equal(r.status, 400); assert.equal(r.data.error, 'same_matter', 'rephrasing into matter 1 is not allowed');
  const ok = await c('POST', '/api/draws/today', { date: day, question: 'Is it the right time to call him?', matter: 2 });
  assert.equal(ok.data.draw.status, 'pending'); assert.equal(ok.data.draw.round, 2); assert.equal(ok.data.draw.matter, 2);
  assert.equal(betaDb.get('SELECT status FROM draws WHERE user_id = ? AND matter = 1', id).status, 'done', 'matter 1 untouched');
  // a matter the blocks closed counts as asked: the next one may begin
  betaDb.run("UPDATE draws SET status = 'closed' WHERE user_id = ? AND matter = 2", id);
  assert.equal((await c('POST', '/api/draws/today', { date: day, question: 'Should I travel?', matter: 3 })).status, 200);
});

test('the lot master’s reading: members only, written once per lot and language, and Ask Flow Day builds on it', async () => {
  const { c, day } = await person(beta, 'deep@example.com');
  makeMember(betaDb, 'deep@example.com');
  const m1 = await drawOne(c, day, 'Should I take the new job?');
  const m2 = await drawOne(c, day, 'Will the move go well?', 2);
  assert.equal((await c('POST', '/api/draws/reading', { day, matter: 3 })).status, 404, 'no such lot');
  const n0 = calls.length;
  const r = await c('POST', '/api/draws/reading', { day, matter: 2 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(calls.length, n0 + 1);
  const prompt = calls.at(-1).input;
  assert.match(prompt, /Will the move go well\?/, 'their question');
  assert.match(prompt, new RegExp(`Lot ${m2.no},`), 'their lot');
  assert.match(prompt, /yourSign/, 'their chart and day');
  assert.equal(r.data.reading.opening, reading.opening);
  assert.deepEqual(r.data.reading.lines.map((x) => x.verse), VERSE[String(m2.no)].verse, 'the verse line by line, as they see it');
  assert.deepEqual(r.data.reading.lines.map((x) => x.meaning), reading.lines);
  assert.deepEqual(r.data.reading.heart, reading.heart, 'the line that is theirs');
  { const { lean, at, ...written } = r.data.reading.advice; assert.deepEqual(written, reading.advice, 'the advice for them'); } assert.equal(r.data.reading.today, undefined, 'nothing about the day');
  assert.match(prompt, /"verdict"/, 'what the moment says goes to the model'); assert.match(prompt, /"whoToTurnTo"/);
  assert.equal(r.data.reading.cast, undefined, 'how it was cast stays on the server');
  const kept = JSON.parse(betaDb.get('SELECT reading FROM draws WHERE user_id = ? AND matter = 2', uid(betaDb, 'deep@example.com')).reading).en.cast;
  assert.ok(kept.meihua.ben && kept.liuyao.palace && kept.liuren && kept.qimen.door, 'cast four ways, kept with the reading');
  assert.deepEqual([r.data.reading.advice.lean, r.data.reading.advice.at], [kept.lean, kept.at], 'the page gets where the moment leans and the minute, nothing else of the cast');
  // cached: the second time is the same reading with no model call
  const again = await c('POST', '/api/draws/reading', { day, matter: 2 });
  assert.deepEqual(again.data.reading, r.data.reading); assert.equal(calls.length, n0 + 1);
  assert.equal((await c('GET', '/api/draws')).data.list.find((x) => x.matter === 2).deep, true);
  assert.equal((await c('GET', '/api/today')).data.draws[1].deep, true);
  const account = (await c('GET', '/api/me')).data.user.id;
  await c('PUT', '/api/me/ai', { userId: account, feature: 'lot', allow: false });
  assert.equal((await c('POST', '/api/draws/reading', { day, matter: 2 })).status, 200);
  assert.equal((await c('POST', '/api/draws/reading', { day, matter: 2 }, { 'X-Lang': 'es' })).status, 403);
  assert.equal(calls.length, n0 + 1);
  await c('PUT', '/api/me/ai', { userId: account, feature: 'lot', allow: true });
  // another language is written once too, cast for the same moment as the first
  const es = await c('POST', '/api/draws/reading', { day, matter: 2 }, { 'X-Lang': 'es' });
  assert.equal(es.status, 200); assert.equal(calls.length, n0 + 2); assert.match(calls.at(-1).input, /Spanish/);
  assert.deepEqual(JSON.parse(betaDb.get('SELECT reading FROM draws WHERE user_id = ? AND matter = 2', uid(betaDb, 'deep@example.com')).reading).es.cast.at, kept.at);
  await c('POST', '/api/draws/reading', { day, matter: 2 }, { 'X-Lang': 'es' }); assert.equal(calls.length, n0 + 2);
  // a bad answer (three lines) is sent back once with the reason, then kept
  readingAnswers = [{ ...reading, lines: ['a', 'b', 'c'] }];
  const fixed = await c('POST', '/api/draws/reading', { day, matter: 1 });
  assert.equal(fixed.status, 200); assert.equal(calls.length, n0 + 4); assert.match(calls.at(-1).input, /previous answer was rejected/);
  assert.equal(fixed.data.reading.lines.length, 4);
  // the chat opened from lot 2 starts from that lot and carries its reading; the other lot of today comes along
  const userId = (await c('GET', '/api/me')).data.user.id;
  assert.equal((await c('POST', '/api/chat', { text: 'Private' })).status, 403);
  await c('PUT', '/api/me/ai', { userId, feature: 'chat', allow: true });
  const chat = await c('POST', '/api/chat', { text: 'What should I do first?', from: 'lot', matter: 2 });
  assert.equal(chat.status, 200);
  const ctx = JSON.parse(calls.at(-1).instructions.split('Facts (JSON):\n')[1]);
  assert.equal(ctx.todaysLot.no, m2.no); assert.equal(ctx.todaysLot.lotMastersReading.opening, reading.opening); assert.equal(ctx.todaysLot.lotMastersReading.theirLine.line, 2); assert.equal(ctx.todaysLot.lotMastersReading.adviceGiven.now, reading.advice.now);
  assert.equal(ctx.otherLotsToday[0].no, m1.no);
  // a lapsed membership: readings already written stay readable, new ones need Plus
  await drawOne(c, day, 'A third matter', 3);
  betaDb.run('UPDATE users SET member_until = ? WHERE id = ?', new Date(Date.now() - 1000).toISOString(), uid(betaDb, 'deep@example.com'));
  assert.equal((await c('POST', '/api/draws/reading', { day, matter: 2 })).status, 200);
  assert.equal((await c('POST', '/api/draws/reading', { day, matter: 3 })).status, 402);
});

test('writing new readings is capped per person a day (failed ones count); readings already written are unaffected', async () => {
  const { c, day } = await person(beta, 'cap@example.com');
  makeMember(betaDb, 'cap@example.com');
  await drawOne(c, day, 'First matter');
  await drawOne(c, day, 'Second matter', 2);
  assert.equal((await c('POST', '/api/draws/reading', { day, matter: 1 })).status, 200);
  const bad = { ...reading, lines: ['a'] };
  for (let k = 0; k < 19; k++) {
    readingAnswers = [bad, bad];
    assert.equal((await c('POST', '/api/draws/reading', { day, matter: 2 })).status, 502);
  }
  const n0 = calls.length;
  const capped = await c('POST', '/api/draws/reading', { day, matter: 2 });
  assert.equal(capped.status, 429); assert.equal(capped.data.error, 'reading_limit'); assert.equal(calls.length, n0, 'no model call');
  assert.equal((await c('POST', '/api/draws/reading', { day, matter: 1 })).status, 200, 'the written one still opens');
  readingAnswers = [];
});

test('burning works lot by lot; each burned lot brings a pouch of its own, apart from the weekly one', async () => {
  const { c, day } = await person(beta, 'burn@example.com');
  makeMember(betaDb, 'burn@example.com');
  const id = uid(betaDb, 'burn@example.com');
  await drawOne(c, day, 'First matter');
  await drawOne(c, day, 'Second matter', 2);
  await drawOne(c, day, 'Third matter', 3);
  const setLot = (m, no) => betaDb.run('UPDATE draws SET lot_no = ? WHERE user_id = ? AND matter = ?', no, id, m);
  setLot(1, lowerNos[0]); setLot(2, lowerNos[1]); setLot(3, upperNo);
  assert.equal((await c('POST', '/api/draws/burn', { day, matter: 3 })).status, 400, 'an Upper lot stays');
  assert.equal((await c('POST', '/api/draws/burn', { day, matter: 5 })).status, 400);
  const b2 = await c('POST', '/api/draws/burn', { day, matter: 2 });
  assert.equal(b2.status, 200); assert.equal(b2.data.matter, 2);
  assert.deepEqual(betaDb.all('SELECT matter, burned_at IS NOT NULL b FROM draws WHERE user_id = ? ORDER BY matter', id).map((r) => [r.matter, r.b]), [[1, 0], [2, 1], [3, 0]]);
  assert.deepEqual((await c('GET', '/api/draws')).data.list.map((x) => x.matter), [3, 1], 'only the burned lot leaves My lots');
  const t = (await c('GET', '/api/today')).data;
  assert.equal(t.draws[1].burned, true); assert.equal(t.draws[0].burned, false);
  // without a matter it is the day's latest lot, as for drawing and tossing (here the Upper one, which stays)
  assert.equal((await c('POST', '/api/draws/burn', { day })).status, 400);
  setLot(3, lowerNos[2]);
  const b3 = await c('POST', '/api/draws/burn', { day });
  assert.equal(b3.status, 200); assert.equal(b3.data.matter, 3);
  assert.equal(betaDb.get('SELECT burned_at FROM draws WHERE user_id = ? AND matter = 1', id).burned_at, null);
  assert.equal(betaDb.get("SELECT COUNT(*) n FROM pouch_grants WHERE user_id = ? AND way = 'burn'", id).n, 2, 'two burned lots, two pouches');
  assert.equal(b3.data.pouch.ready, 'burn'); assert.equal(b3.data.pouch.earned, false, 'the weekly pouch is still to be earned');
  assert.equal((await c('POST', '/api/draws/burn', { day, matter: 2 })).status, 200);
  assert.equal(betaDb.get("SELECT COUNT(*) n FROM pouch_grants WHERE user_id = ? AND way = 'burn'", id).n, 2, 'burning the same lot again brings nothing more');
  assert.equal((await c('GET', '/api/recap?month=' + day.slice(0, 7))).data.lots, 1, 'burned lots leave the recap');
});

test('a chosen, unlocked Chinese name puts its seal on the lot card', async () => {
  const { c, day } = await person(beta, 'seal@example.com');
  const id = uid(betaDb, 'seal@example.com'), now = new Date().toISOString();
  const result = { surname: { c: '史', sound: '' }, elementNote: '', candidates: [{ given: '雅琳' }, { given: '静' }, { given: '诗涵' }], xi: [0] };
  betaDb.run('INSERT INTO names(user_id, given, family, vibe, lang, result, chosen, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?)', id, 'Emily', 'Smith', 'gentle', 'en', JSON.stringify(result), 2, now, now);
  assert.equal((await c('GET', '/api/today')).data.oracle.seal, null, 'not unlocked yet');
  betaDb.run("INSERT INTO unlocks(user_id, kind, source, created_at) VALUES(?, 'name', 'order', ?)", id, now);
  await drawOne(c, day, 'Will it rain on the trip?');
  assert.equal((await c('GET', '/api/today')).data.oracle.seal, '史诗涵');
  assert.equal((await c('GET', '/api/draws')).data.oracle.seal, '史诗涵');
  const svg = await c('GET', '/api/seal/' + encodeURIComponent('史诗涵') + '.svg?size=160');
  assert.equal(svg.status, 200); assert.match(svg.data, /^<svg/);
  betaDb.run('UPDATE names SET chosen = NULL WHERE user_id = ?', id);
  assert.equal((await c('GET', '/api/today')).data.oracle.seal, null, 'no chosen name, no seal');
});

test('an old database (one lot a day per row) migrates: every old lot becomes the day’s first matter', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oracle-mig-')), file = path.join(dir, 'app.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE draws (user_id INTEGER NOT NULL, day TEXT NOT NULL, lot_no INTEGER NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (user_id, day));
    ALTER TABLE draws ADD COLUMN question TEXT NOT NULL DEFAULT '';
    ALTER TABLE draws ADD COLUMN status TEXT NOT NULL DEFAULT 'done';
    ALTER TABLE draws ADD COLUMN tosses TEXT NOT NULL DEFAULT '[]';
    ALTER TABLE draws ADD COLUMN rounds INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE draws ADD COLUMN burned_at TEXT;
    INSERT INTO draws VALUES (7, '2026-11-02', 12, '2026-11-02T01:00:00Z', 'job?', 'done', '["sheng"]', 1, NULL), (7, '2026-11-03', 40, '2026-11-03T01:00:00Z', '', 'pending', '[]', 2, NULL);`);
  old.close();
  let db = openDb(file);
  assert.deepEqual(db.all('SELECT user_id, day, matter, lot_no, question, status, rounds, reading FROM draws ORDER BY day'),
    [{ user_id: 7, day: '2026-11-02', matter: 1, lot_no: 12, question: 'job?', status: 'done', rounds: 1, reading: null }, { user_id: 7, day: '2026-11-03', matter: 1, lot_no: 40, question: '', status: 'pending', rounds: 2, reading: null }]);
  assert.deepEqual(db.raw.prepare('PRAGMA table_info(draws)').all().filter((x) => x.pk).map((x) => x.name), ['user_id', 'day', 'matter']);
  db.run("INSERT INTO draws(user_id, day, matter, lot_no, created_at) VALUES (7, '2026-11-02', 2, 5, '')");
  db.close();
  db = openDb(file); // a second start changes nothing
  assert.equal(db.get('SELECT COUNT(*) n FROM draws').n, 3);
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
