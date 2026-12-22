// Your Chinese name: the teaser keeps the given names on the server; they unlock with a yearly membership (not the beta's
// everyone-is-a-member), a one-time Gumroad purchase (its own product, forwarded between the two copies like membership)
// or an Alipay order of the new kind. The model may only use characters from the library: anything
// else is sent back with the reason. The model and the speech model are a fake fetch here.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';
import { makeGumroad } from '../server/gumroad.js';
import { loadNameLibrary, checkName, namePinyin } from '../server/names.js';

const SECRET = 'test-secret', MEMBER = 'MEMBER==', NAME = 'NAME==';
const errors = []; // what the server logged as errors
const quiet = { info() {}, error(m) { errors.push(m); } };
const lib = loadNameLibrary();
const AUDIO = fs.mkdtempSync(path.join(os.tmpdir(), 'name-audio-'));

// what the fake model answers: a queue of answers per test; every prompt it got is kept
const answers = [], prompts = [], speech = [];
const good = { surnames: [{ char: '史', sound: 'Shǐ sounds like the start of Smith.' }, { char: '施', sound: 'Shī is softer.' }, { char: '石', sound: 'Shí means stone.' }], element_note: 'Your chart asks for Water and Metal.',
  names: [
    { given: '雅琳', characters: ['Grace that needs no show.', 'Fine jade ringing.'], meaning: 'Graceful jade.', sound: 'Ya-lin echoes Emily.', chart: 'Carries Wood.', tattoo: 'Safe.' },
    { given: '静', characters: ['Stillness after rain.'], meaning: 'Calm.', sound: 'Loose echo.', chart: 'Carries Metal.', tattoo: 'Safe.' },
    { given: '诗涵', characters: ['A line of verse.', 'Deep water that holds much.'], meaning: 'Poetry and depth.', sound: 'Echoes the -ly.', chart: 'Carries Metal and Water.', tattoo: 'Safe.' }] };
const fakeFetch = async (url, opts) => {
  const u = String(url);
  if (u === 'https://api.openai.com/v1/responses') {
    const body = JSON.parse(opts.body); prompts.push(body.input);
    assert.equal(body.text.format.type, 'json_schema');
    const a = answers.length ? answers.shift() : good;
    return new Response(JSON.stringify({ output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(a) }] }] }), { status: 200 });
  }
  if (u === 'https://api.openai.com/v1/audio/speech') { const b = JSON.parse(opts.body); speech.push(b); return new Response(Buffer.from('ID3fake-mp3-' + b.input), { status: 200 }); }
  return globalThis.fetch(url, opts);
};
const gumroadOf = (env = {}) => { const g = makeGumroad({ GUMROAD_PRODUCT_ID: MEMBER, GUMROAD_PRODUCT_URL: 'https://seller.gumroad.com/l/plus', GUMROAD_PING_SECRET: SECRET, GUMROAD_NAME_PRODUCT_ID: NAME, GUMROAD_NAME_PRODUCT_URL: 'https://seller.gumroad.com/l/chinese-name', ...env }); g.sale = async () => null; return g; };
const fakeAlipay = { appId: 'app', async precreate({ outTradeNo }) { return `https://qr.alipay.com/fake-${outTradeNo}`; }, async query() { return { exists: false }; }, async cancel() { return true; }, verifyNotify() { return true; } };
const forwarded = [];
let other, us, sg, plain, usDb, sgDb;

async function start(env, { alipay = null, gumroad = gumroadOf() } = {}) {
  const db = openDb(':memory:');
  const s = createServer({ db, alipay, gumroad, log: quiet, fetch: fakeFetch,
    env: { BASE_PATH: '/', US_EDITION: '1', MEMBER_FOR_ALL: '1', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', CHAT_AI: 'openai', OPENAI_API_KEY: 'sk-test', NAME_AUDIO_DIR: AUDIO, ...env } });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { s, db, base: `http://127.0.0.1:${s.address().port}` };
}
before(async () => {
  other = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { forwarded.push(new URLSearchParams(b)); res.end('ok'); }); });
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  ({ s: us, db: usDb } = await start({ GUMROAD_FORWARD_URL: `http://127.0.0.1:${other.address().port}/api/pay/gumroad/ping` }));
  us.base = `http://127.0.0.1:${us.address().port}`;
  ({ s: sg, db: sgDb } = await start({ GUMROAD_ORDER_PREFIX: 'SXS' }, { alipay: fakeAlipay }));
  sg.base = `http://127.0.0.1:${sg.address().port}`;
  // a copy whose Gumroad has no name product: unlocking offers membership only
  ({ s: plain } = await start({}, { gumroad: makeGumroad({ GUMROAD_PRODUCT_ID: MEMBER, GUMROAD_PRODUCT_URL: 'https://seller.gumroad.com/l/plus', GUMROAD_PING_SECRET: SECRET }) }));
  plain.base = `http://127.0.0.1:${plain.address().port}`;
});
after(() => { for (const s of [us, sg, plain, other]) { s.closeAllConnections?.(); s.close(); } fs.rmSync(AUDIO, { recursive: true, force: true }); });

let ipSeq = 0;
function client(base, lang = 'en') {
  let cookie = ''; const ip = '10.9.1.' + (++ipSeq % 250);
  const req = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Lang': lang, 'X-Forwarded-For': ip }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.getSetCookie();
    if (sc.length) cookie = sc.map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ') || cookie;
    const type = res.headers.get('content-type') || '';
    return { status: res.status, type, data: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  return req;
}
async function person(base, email, lang) {
  const c = client(base, lang);
  assert.equal((await c('POST', '/api/auth/register', { username: email, password: 'name-pass1', agree: true, birth: { date: '1991-08-21', cal: 'solar' } })).status, 200);
  await c('PUT', '/api/me/ai', { feature: 'name', allow: true, userId: (await c('GET', '/api/me')).data.user.id });
  return c;
}
async function ping(base, fields, headers = {}) {
  const body = new URLSearchParams({ resource_name: 'sale', ...fields }).toString(), t = String(Math.floor(Date.now() / 1000));
  const v1 = crypto.createHmac('sha256', SECRET).update(t + '.' + body).digest('hex');
  const r = await fetch(base + '/api/pay/gumroad/ping', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Gumroad-Signature': `t=${t},v1=${v1}`, ...headers }, body });
  await new Promise((res) => setTimeout(res, 100));
  return r.status;
}
const uid = (db, email) => db.get('SELECT id FROM users WHERE username = ?', email).id;

test('the library loads, every character has strokes, and pinyin is written the usual way', () => {
  assert.ok(lib.chars.size >= 500 && lib.surnames.size >= 150, `${lib.chars.size} / ${lib.surnames.size}`);
  for (const c of '雅琳静诗涵') assert.ok(lib.chars.has(c), c);
  assert.equal(namePinyin('shǐ', ['yǎ', 'lín']), 'Shǐ Yǎlín');
  assert.equal(namePinyin('lǐ', ['xī', 'ān']), "Lǐ Xī'ān");
  assert.throws(() => checkName({ ...good, surnames: [{ char: '米勒', sound: 'x' }, good.surnames[1], good.surnames[2]] }, lib), /surname/);
  assert.throws(() => checkName({ ...good, surnames: [good.surnames[0], good.surnames[0], good.surnames[2]] }, lib), /repeats another surname/);
  assert.throws(() => checkName({ ...good, names: [{ ...good.names[0], characters: ['only one'] }, good.names[1], good.names[2]] }, lib), /one entry in "characters"/);
  assert.throws(() => checkName({ ...good, names: [good.names[0], good.names[0], good.names[2]] }, lib), /repeats/);
});

test('the teaser shows the surname and the elements, never the given names; the beta does not unlock it', async () => {
  const c = await person(us.base, 'tease@example.com');
  let r = await c('GET', '/api/name');
  assert.equal(r.data.name, null); assert.equal(r.data.on, true);
  assert.deepEqual(r.data.offer, { member: false, gumroad: 999, alipay: null, membership: true });
  assert.equal((await c('POST', '/api/name', { given: 'Emily', family: '' })).status, 400);
  assert.equal((await c('POST', '/api/name', { given: 'Emily3', family: 'Smith' })).status, 400);
  r = await c('POST', '/api/name', { given: 'Emily', family: 'Smith', vibe: 'gentle' });
  assert.equal(r.status, 200);
  assert.match(prompts.at(-1), /given name "Emily", family name "Smith"/);
  assert.match(prompts.at(-1), /Favorable elements/);
  const n = r.data.name;
  assert.equal(n.surname.c, '史'); assert.equal(n.surname.py, 'Shǐ'); assert.equal(n.unlocked, false); assert.equal(n.candidates, undefined); assert.equal(n.count, 3);
  assert.ok(n.elements.length >= 1 && n.elementNote);
  // the hidden names appear nowhere in what the page gets
  const raw = JSON.stringify((await c('GET', '/api/name')).data);
  for (const g of ['雅', '琳', '静', '诗', '涵', 'Graceful', 'Yǎlín']) assert.ok(!raw.includes(g), g);
  // MEMBER_FOR_ALL=1 makes everyone a member for the old features, not for this one
  assert.equal((await c('GET', '/api/membership')).data.access.mode, 'member');
  const u = await c('POST', '/api/name/unlock');
  assert.equal(u.status, 402); assert.equal(u.data.error, 'need_pay');
  assert.equal((await c('POST', '/api/name/choose', { i: 0 })).status, 402);
  assert.equal((await c('GET', '/api/name/card.jpg?i=0')).status, 402);
  assert.equal((await c('GET', '/api/name/audio?i=0')).status, 402);
});

test('a character outside the library is sent back with the reason, and the retry is used', async () => {
  const c = await person(us.base, 'retry@example.com', 'es');
  prompts.length = 0;
  answers.push({ ...good, names: [{ ...good.names[0], given: '鑫龘' }, good.names[1], good.names[2]] }, good);
  const r = await c('POST', '/api/name', { given: 'Carlos', family: 'Ramírez', vibe: 'steady' });
  assert.equal(r.status, 200);
  assert.equal(prompts.length, 2);
  assert.match(prompts[0], /Latin American Spanish/);
  assert.match(prompts[1], /previous answer was rejected/); assert.match(prompts[1], /"龘", which is not in the given-name list/);
  // three bad answers in a row: the person is asked to try again and the earlier name is kept
  answers.push({ ...good, surnames: [{ char: '米勒', sound: 'x' }, good.surnames[1], good.surnames[2]] }, { ...good, surnames: [{ char: '米勒', sound: 'x' }, good.surnames[1], good.surnames[2]] }, { ...good, surnames: [{ char: '米勒', sound: 'x' }, good.surnames[1], good.surnames[2]] });
  const bad = await c('POST', '/api/name', { given: 'Carlos', family: 'Ramírez', vibe: 'poetic' });
  assert.equal(bad.status, 502); assert.equal(bad.data.error, 'name_failed');
  assert.equal((await c('GET', '/api/name')).data.name.input.vibe, 'steady', 'the earlier name is kept');
});

test('every try counts against the daily limit, failed ones too, so the model is called a bounded number of times', async () => {
  const c = await person(us.base, 'fails@example.com');
  const no = { ...good, surnames: [{ char: '米勒', sound: 'x' }, good.surnames[1], good.surnames[2]] };
  prompts.length = 0;
  for (let k = 0; k < 3; k++) {
    answers.push(no, no, no);
    const r = await c('POST', '/api/name', { given: 'Ana', family: 'Ruiz' });
    assert.equal(r.status, 502); assert.equal(r.data.error, 'name_failed');
  }
  assert.equal(prompts.length, 9);
  assert.equal((await c('GET', '/api/name')).data.gensLeft, 0);
  const limit = await c('POST', '/api/name', { given: 'Ana', family: 'Ruiz' });
  assert.equal(limit.status, 429); assert.equal(limit.data.error, 'name_limit'); assert.equal(prompts.length, 9, 'no model call');
  // with a name already made, a failed try is counted on it too
  const d = await person(us.base, 'fails2@example.com');
  assert.equal((await d('POST', '/api/name', { given: 'Ana', family: 'Ruiz' })).status, 200);
  answers.push(no, no, no);
  assert.equal((await d('POST', '/api/name', { given: 'Anita', family: 'Ruiz' })).status, 502);
  const st = (await d('GET', '/api/name')).data;
  assert.equal(st.gensLeft, 1); assert.equal(st.name.input.given, 'Ana', 'the made name is kept');
});

// a paid yearly membership (or, with days 30, a monthly one)
const yearly = (db, id, days = 365) => { const now = new Date().toISOString(), end = new Date(Date.now() + days * 86400000).toISOString();
  db.run('UPDATE users SET member_until = ? WHERE id = ?', end, id);
  db.run("INSERT INTO orders(out_trade_no, user_id, amount_cents, days, subject, status, created_at, expires_at, paid_at, product) VALUES(?,?,?,?,?,'paid',?,?,?,'member')", `T${db === usDb ? 'u' : 's'}${id}-${days}`, id, 2999, days, 'member', now, end, now); };

test('a monthly membership or free member days do not include the name; a yearly one does', async () => {
  const c = await person(us.base, 'monthly@example.com'), id = uid(usDb, 'monthly@example.com');
  await c('POST', '/api/name', { given: 'Emily', family: 'Smith' });
  usDb.run('UPDATE users SET member_until = ? WHERE id = ?', new Date(Date.now() + 7 * 86400000).toISOString(), id); // days from an invite
  assert.equal((await c('POST', '/api/name/unlock')).status, 402);
  yearly(usDb, id, 30);
  assert.equal((await c('GET', '/api/name')).data.offer.member, false); assert.equal((await c('POST', '/api/name/unlock')).status, 402);
  assert.equal((await c('GET', '/api/membership')).data.name.member, false);
  yearly(usDb, id);
  assert.equal((await c('GET', '/api/membership')).data.name.member, true); assert.equal((await c('POST', '/api/name/unlock')).status, 200);
});

test('a yearly membership includes the name: three names, pick one, hear it once, seal and certificate', async () => {
  const c = await person(us.base, 'member@example.com');
  await c('POST', '/api/name', { given: 'Emily', family: 'Smith', vibe: 'poetic' });
  yearly(usDb, uid(usDb, 'member@example.com'));
  assert.equal((await c('GET', '/api/name')).data.offer.member, true);
  const r = await c('POST', '/api/name/unlock');
  assert.equal(r.status, 200);
  const n = r.data.name;
  assert.equal(n.unlocked, true); assert.equal(n.candidates.length, 3); assert.equal(n.chosen, null);
  const first = n.candidates[0];
  assert.equal(first.full, '史雅琳'); assert.equal(first.pinyin, 'Shǐ Yǎlín');
  assert.deepEqual(first.chars.map((x) => x.c), ['雅', '琳']);
  assert.ok(first.chars.every((x) => x.py && x.el && x.meaning));
  assert.equal(usDb.get("SELECT source FROM unlocks WHERE kind = 'name' AND user_id = ?", uid(usDb, 'member@example.com')).source, 'member');
  assert.equal((await c('POST', '/api/name/choose', { i: 5 })).status, 400);
  assert.equal((await c('POST', '/api/name/choose', { i: 2 })).data.name.chosen, 2);
  // the recording is made once per name and kept
  speech.length = 0;
  assert.equal((await c('GET', '/api/name/audio?i=2')).status, 403);
  assert.equal(speech.length, 0);
  await c('PUT', '/api/me/ai', { feature: 'audio', allow: true, userId: (await c('GET', '/api/me')).data.user.id });
  const a1 = await c('GET', '/api/name/audio?i=2');
  assert.equal(a1.status, 200); assert.equal(a1.type, 'audio/mpeg');
  assert.equal(speech.length, 1); assert.equal(speech[0].input, '史诗涵'); assert.match(speech[0].instructions, /Shǐ Shīhán/);
  assert.equal((await c('GET', '/api/name/audio?i=2')).status, 200);
  assert.equal(speech.length, 1, 'the second play is served from the saved file');
  // the page asks with the name in the address (it changes with the name, so a cached recording is never the wrong name)
  assert.equal((await c('GET', '/api/name/audio?i=2&n=' + encodeURIComponent('史诗涵'))).status, 200);
  const stale = await c('GET', '/api/name/audio?i=2&n=' + encodeURIComponent('史雅琳'));
  assert.equal(stale.status, 404); assert.equal(stale.data.error, 'no_audio');
  assert.ok(JSON.parse(usDb.get('SELECT audio FROM names WHERE user_id = ?', uid(usDb, 'member@example.com')).audio)['史诗涵']);
  const card = await c('GET', '/api/name/card.jpg');
  assert.equal(card.status, 200); assert.equal(card.type, 'image/jpeg'); assert.ok(card.data.length > 50000);
  // each character comes with what it wishes for them
  assert.deepEqual(first.chars.map((x) => x.note), ['Grace that needs no show.', 'Fine jade ringing.']);
  // chosen: the name, its surname and the three it came from are kept for 30 days
  const mine = (await c('GET', '/api/name')).data;
  assert.equal(mine.keepDays, 30);
  assert.ok(Math.abs(Date.parse(mine.name.keptUntil) - Date.now() - 30 * 86400000) < 60000);
  for (const [path, body] of [['/api/name', { given: 'Emilia', family: 'Smith', vibe: 'gentle' }], ['/api/name/choose', { i: 0 }], ['/api/name/surname', { c: '施' }], ['/api/name/surname', { c: '' }]]) {
    const no = await c('POST', path, body);
    assert.equal(no.status, 409, path); assert.equal(no.data.error, 'name_kept'); assert.equal(no.data.until, mine.name.keptUntil);
  }
  assert.equal((await c('POST', '/api/name/choose', { i: 2 })).data.name.keptUntil, mine.name.keptUntil, 'choosing the same one again does not restart the clock');
  // after 30 days they may choose again: another of the three, another surname, or new names altogether
  const id = uid(usDb, 'member@example.com');
  usDb.run('UPDATE names SET chosen_at = ? WHERE user_id = ?', new Date(Date.now() - 31 * 86400000).toISOString(), id);
  assert.equal((await c('GET', '/api/name')).data.name.keptUntil, null);
  const other = await c('POST', '/api/name/choose', { i: 0 });
  assert.equal(other.data.name.chosen, 0); assert.ok(other.data.name.keptUntil);
  usDb.run('UPDATE names SET chosen_at = ? WHERE user_id = ?', new Date(Date.now() - 31 * 86400000).toISOString(), id);
  // a new spelling keeps the unlock (the membership's one name stays theirs) and asks to choose again
  const again = await c('POST', '/api/name', { given: 'Emilia', family: 'Smith', vibe: 'gentle' });
  assert.equal(again.data.name.unlocked, true); assert.equal(again.data.name.chosen, null); assert.equal(again.data.name.keptUntil, null);
  assert.equal(usDb.get("SELECT COUNT(*) n FROM unlocks WHERE kind = 'name' AND user_id = ?", id).n, 1);
  // a few tries a day
  assert.equal((await c('POST', '/api/name', { given: 'Emmy', family: 'Smith' })).status, 200);
  const limit = await c('POST', '/api/name', { given: 'Em', family: 'Smith' });
  assert.equal(limit.status, 429); assert.equal(limit.data.error, 'name_limit');
  // a name chosen before the keeping rule has no time of choosing: its last change counts
  usDb.run('UPDATE names SET chosen = 1, chosen_at = NULL, updated_at = ? WHERE user_id = ?', new Date(Date.now() - 10 * 86400000).toISOString(), id);
  assert.ok(Math.abs(Date.parse((await c('GET', '/api/name')).data.name.keptUntil) - Date.now() - 20 * 86400000) < 60000);
});

test('what the name needs is explained first, and they choose the surname themselves: one of three, their own, or none', async () => {
  const c = await person(us.base, 'choose@example.com');
  // before anything is made: how the five elements stand, which one the name should bring, and a few characters of that kind
  const g = (await c('GET', '/api/name')).data, need = g.needs;
  assert.equal(need.share.length, 5); assert.ok(Math.abs(need.share.reduce((a, x) => a + x.n, 0) - 100) <= 3);
  const ELS = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'], shareOf = (el) => need.share.find((x) => x.el === el).n;
  // the name brings the two weakest of the elements that help them; only one when they have less than half an even share of it
  const helping = need.want.slice().sort((a, b) => shareOf(a) - shareOf(b));
  assert.equal(need.main, need.mains[0]); assert.equal(need.mains[0], helping[0]);
  assert.deepEqual(need.mains, shareOf(helping[0]) < 10 ? [helping[0]] : helping.slice(0, 2));
  assert.ok(need.samples.length >= 4 && need.samples.every((x) => need.mains.includes(x.el) && lib.chars.get(x.c).el === ELS.indexOf(x.el) && x.py && x.meaning));
  for (const m of need.mains) assert.ok(need.samples.some((x) => x.el === m), 'examples of each');
  assert.ok(g.surnameList.length >= 150 && g.surnameList.some(([ch, py]) => ch === '陈' && py === 'Chén'));
  // three surnames by sound, the first one in use
  let n = (await c('POST', '/api/name', { given: 'Emily', family: 'Smith' })).data.name;
  assert.match(prompts.at(-1), /as a full name with a surname/);
  assert.match(prompts.at(-1), need.mains.length > 1 ? new RegExp(`name will bring: ${need.mains.join(' and ')}\\.[^]*every given name must carry both`) : new RegExp(`name will bring: ${need.mains[0]}\\.[^]*at least one ${need.mains[0]} character`));
  assert.deepEqual(n.surnames.map((x) => [x.c, x.py]), [['史', 'Shǐ'], ['施', 'Shī'], ['石', 'Shí']]);
  assert.ok(n.surnames.every((x) => x.sound));
  assert.deepEqual([n.surname.c, n.surname.own], ['史', false]);
  // the examples never come from the three names still locked
  assert.ok((await c('GET', '/api/name')).data.needs.samples.every((x) => !'雅琳静诗涵'.includes(x.c)));
  // another of the three, one of their own from the list, or none at all; no payment needed for this
  n = (await c('POST', '/api/name/surname', { c: '施' })).data.name;
  assert.deepEqual([n.surname.c, n.surname.sound, n.surname.own], ['施', 'Shī is softer.', false]);
  n = (await c('POST', '/api/name/surname', { c: '陈' })).data.name;
  assert.deepEqual([n.surname.c, n.surname.py, n.surname.sound, n.surname.own], ['陈', 'Chén', null, true]);
  assert.equal((await c('POST', '/api/name/surname', { c: '龘' })).status, 400);
  assert.equal((await c('POST', '/api/name/surname', { c: '雅' })).status, 400, 'a given-name character is not a surname');
  n = (await c('POST', '/api/name/surname', { c: '' })).data.name;
  assert.equal(n.surname, null); assert.equal(n.candidates, undefined, 'still locked');
  // the names follow the surname: with none, the two characters stand alone, on the certificate and the recording too
  const id = uid(usDb, 'choose@example.com');
  yearly(usDb, id);
  n = (await c('POST', '/api/name/unlock')).data.name;
  assert.deepEqual([n.candidates[0].full, n.candidates[0].pinyin, n.candidates[0].surname], ['雅琳', 'Yǎlín', null]);
  await c('POST', '/api/name/choose', { i: 0 });
  await c('PUT', '/api/me/ai', { feature: 'audio', allow: true, userId: id });
  speech.length = 0;
  assert.equal((await c('GET', '/api/name/audio?n=' + encodeURIComponent('雅琳'))).status, 200);
  assert.equal(speech[0].input, '雅琳'); assert.match(speech[0].instructions, /tones: Yǎlín\./);
  assert.equal((await c('GET', '/api/name/card.jpg')).status, 200);
  // asked for without a surname from the start: a pen name
  const d = await person(us.base, 'pen@example.com');
  n = (await d('POST', '/api/name', { given: 'Emily', family: 'Smith', use: 'pen' })).data.name;
  assert.match(prompts.at(-1), /without a surname, as a pen name/);
  assert.equal(n.surname, null); assert.equal(n.surnames.length, 3, 'a surname can still be added');
  assert.equal((await d('POST', '/api/name/surname', { c: '史' })).data.name.surname.c, '史');
});

test('a name made before there were three surnames still opens', async () => {
  const c = await person(us.base, 'old@example.com'), id = uid(usDb, 'old@example.com');
  await c('POST', '/api/name', { given: 'Emily', family: 'Smith' });
  const r = JSON.parse(usDb.get('SELECT result FROM names WHERE user_id = ?', id).result);
  usDb.run('UPDATE names SET result = ? WHERE user_id = ?', JSON.stringify({ surname: r.surnames[0], elementNote: r.elementNote, xi: r.xi, candidates: r.candidates.map(({ notes, ...x }) => x) }), id);
  yearly(usDb, id);
  const n = (await c('POST', '/api/name/unlock')).data.name;
  assert.deepEqual(n.surnames.map((x) => x.c), ['史']); assert.equal(n.candidates[0].full, '史雅琳'); assert.equal(n.candidates[0].chars[0].note, null);
});

test('the seal and the strokes are served for library characters only', async () => {
  const c = client(us.base);
  const s = await c('GET', '/api/seal/' + encodeURIComponent('史雅琳') + '.svg?size=120');
  assert.equal(s.status, 200); assert.equal(s.type, 'image/svg+xml');
  assert.match(s.data.toString(), /<svg[^>]+width="120"/); assert.match(s.data.toString(), /<mask/);
  assert.equal((await c('GET', '/api/seal/' + encodeURIComponent('龘') + '.svg')).status, 404);
  const k = await c('GET', '/api/name/strokes/' + encodeURIComponent('琳'));
  assert.equal(k.status, 200); assert.ok(k.data.strokes.length > 5);
  assert.equal((await c('GET', '/api/name/strokes/' + encodeURIComponent('龘'))).status, 404);
});

test('Gumroad: the one-time name product unlocks without adding member days, and stays unlocked', async () => {
  const c = await person(us.base, 'buyer@example.com');
  assert.equal((await c('POST', '/api/pay/gumroad', { product: 'name' })).status, 200, 'can pay before making the name');
  await c('POST', '/api/name', { given: 'Jordan', family: 'Lee', vibe: 'steady' });
  const g = (await c('POST', '/api/pay/gumroad', { product: 'name' })).data;
  assert.match(g.order.outTradeNo, /^SXT/); assert.equal(g.order.product, 'name'); assert.equal(g.order.amountCents, 999); assert.equal(g.order.days, 0);
  const url = new URL(g.url);
  assert.equal(url.pathname, '/l/chinese-name'); assert.equal(url.searchParams.get('ref'), g.order.outTradeNo); assert.equal(url.searchParams.get('recurrence'), null);
  assert.equal(await ping(us.base, { product_id: NAME, sale_id: 'N1', 'url_params[ref]': g.order.outTradeNo, price: '999', email: 'buyer@example.com' }), 200);
  assert.equal((await c('GET', `/api/pay/orders/${g.order.outTradeNo}`)).data.order.status, 'paid');
  assert.equal(usDb.get('SELECT member_until FROM users WHERE id = ?', uid(usDb, 'buyer@example.com')).member_until, null, 'no member days');
  const n = (await c('POST', '/api/name/unlock')).data.name;
  assert.equal(n.unlocked, true); assert.equal(n.candidates.length, 3);
  assert.equal((await c('GET', '/api/name')).data.offer.member, false);
  assert.equal((await c('POST', '/api/pay/gumroad', { product: 'name' })).status, 400, 'no second purchase');
  // the same Ping again changes nothing
  assert.equal(await ping(us.base, { product_id: NAME, sale_id: 'N1', 'url_params[ref]': g.order.outTradeNo, price: '999' }), 200);
  assert.equal(usDb.get("SELECT COUNT(*) n FROM unlocks WHERE user_id = ?", uid(usDb, 'buyer@example.com')).n, 1);
});

test('Gumroad: a membership payment is never booked onto a name order, even with its ref', async () => {
  const c = await person(us.base, 'mixref@example.com');
  const g = (await c('POST', '/api/pay/gumroad', { product: 'name' })).data;
  assert.equal(await ping(us.base, { product_id: MEMBER, sale_id: 'M9', 'url_params[ref]': g.order.outTradeNo, recurrence: 'monthly', price: '499' }), 200);
  assert.equal((await c('GET', `/api/pay/orders/${g.order.outTradeNo}`)).data.order.status, 'pending', 'the name order is untouched');
  assert.equal(usDb.get('SELECT member_until FROM users WHERE id = ?', uid(usDb, 'mixref@example.com')).member_until, null);
  assert.equal(usDb.get("SELECT COUNT(*) n FROM orders WHERE trade_no = 'M9'").n, 0);
  assert.equal(usDb.get('SELECT COUNT(*) n FROM unlocks WHERE user_id = ?', uid(usDb, 'mixref@example.com')).n, 0);
});

test('a one-time purchase paid after the name was already unlocked is logged for a manual refund', async () => {
  const c = await person(us.base, 'twice@example.com');
  await c('POST', '/api/name', { given: 'Kim', family: 'Park' });
  const g = (await c('POST', '/api/pay/gumroad', { product: 'name' })).data; // checkout opened, then unlocked through membership
  yearly(usDb, uid(usDb, 'twice@example.com'));
  assert.equal((await c('POST', '/api/name/unlock')).status, 200);
  errors.length = 0;
  assert.equal(await ping(us.base, { product_id: NAME, sale_id: 'N7', 'url_params[ref]': g.order.outTradeNo, price: '999' }), 200);
  assert.equal((await c('GET', `/api/pay/orders/${g.order.outTradeNo}`)).data.order.status, 'paid');
  assert.ok(errors.some((m) => m.includes('[pay] 重复购买') && m.includes(g.order.outTradeNo) && m.includes('需人工退款')), errors.join('\n'));
});

test('Gumroad: a name bought on the Singapore copy is forwarded by the US copy', async () => {
  const c = await person(sg.base, 'sgname@example.com');
  await c('POST', '/api/name', { given: 'Mei', family: 'Tan', vibe: 'gentle' });
  const g = (await c('POST', '/api/pay/gumroad', { product: 'name' })).data;
  assert.match(g.order.outTradeNo, /^SXS/);
  forwarded.length = 0;
  assert.equal(await ping(us.base, { product_id: NAME, sale_id: 'N2', 'url_params[ref]': g.order.outTradeNo, price: '999' }), 200);
  assert.deepEqual(forwarded.map((p) => p.get('sale_id')), ['N2']);
  assert.equal(usDb.get("SELECT COUNT(*) n FROM orders WHERE trade_no = 'N2'").n, 0);
  assert.equal(await ping(sg.base, Object.fromEntries(forwarded[0])), 200);
  assert.equal((await c('POST', '/api/name/unlock')).data.name.unlocked, true);
  // a Ping for some other product is neither forwarded nor booked
  forwarded.length = 0;
  assert.equal(await ping(us.base, { product_id: 'OTHER', sale_id: 'N3', 'url_params[ref]': 'SXS-nobody', price: '100' }), 200);
  assert.equal(forwarded.length, 0);
});

test('Alipay: an order of the name kind costs ¥48, adds no days and unlocks when paid', async () => {
  const c = await person(sg.base, 'alipay@example.com');
  await c('POST', '/api/name', { given: 'Li', family: 'Wong' });
  assert.deepEqual((await c('GET', '/api/name')).data.offer, { member: false, gumroad: 999, alipay: 4800, membership: true });
  const o = (await c('POST', '/api/pay/orders', { product: 'name' })).data;
  assert.equal(o.order.product, 'name'); assert.equal(o.order.amountCents, 4800); assert.equal(o.order.days, 0); assert.match(o.order.qr, /^https:\/\/qr\.alipay\.com\//);
  assert.deepEqual(o.intl, { name: 999 });
  const notify = new URLSearchParams({ app_id: 'app', trade_status: 'TRADE_SUCCESS', out_trade_no: o.order.outTradeNo, trade_no: 'A1', total_amount: '48.00', buyer_logon_id: 'b***' }).toString();
  assert.equal(await (await fetch(sg.base + '/api/pay/notify', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: notify })).text(), 'success');
  assert.equal(sgDb.get('SELECT member_until FROM users WHERE id = ?', uid(sgDb, 'alipay@example.com')).member_until, null);
  assert.equal((await c('POST', '/api/name/unlock')).data.name.unlocked, true);
  assert.equal((await c('POST', '/api/pay/orders', { product: 'name' })).status, 400, 'already unlocked');
  // an order paid after the name was unlocked another way (here membership, after the QR code was opened): logged for a manual refund
  const d = await person(sg.base, 'alipay2@example.com');
  await d('POST', '/api/name', { given: 'Li', family: 'Wong' });
  const o2 = (await d('POST', '/api/pay/orders', { product: 'name' })).data;
  yearly(sgDb, uid(sgDb, 'alipay2@example.com'));
  assert.equal((await d('POST', '/api/name/unlock')).status, 200);
  errors.length = 0;
  const body = new URLSearchParams({ app_id: 'app', trade_status: 'TRADE_SUCCESS', out_trade_no: o2.order.outTradeNo, trade_no: 'A2', total_amount: '48.00', buyer_logon_id: 'b***' }).toString();
  assert.equal(await (await fetch(sg.base + '/api/pay/notify', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body })).text(), 'success');
  assert.ok(errors.some((m) => m.includes('[pay] 重复购买') && m.includes(o2.order.outTradeNo) && m.includes('需人工退款')), errors.join('\n'));
});

test('without a Gumroad name product the page offers membership only; with payments off nothing can be bought', async () => {
  const c = await person(plain.base, 'plain@example.com');
  assert.deepEqual((await c('GET', '/api/name')).data.offer, { member: false, gumroad: null, alipay: null, membership: true });
  assert.equal((await c('POST', '/api/pay/gumroad', { product: 'name' })).status, 503);
  const off = await start({ PAY_OFF: '1' });
  try {
    const d = await person(`http://127.0.0.1:${off.s.address().port}`, 'off@example.com');
    assert.deepEqual((await d('GET', '/api/name')).data.offer, { member: false, gumroad: null, alipay: null, membership: false });
  } finally { off.s.close(); }
});

test('deleting the account removes the name and its unlocks', async () => {
  const c = await person(us.base, 'gone@example.com');
  await c('POST', '/api/name', { given: 'Ana', family: 'Lopez' });
  const id = uid(usDb, 'gone@example.com');
  yearly(usDb, id);
  await c('POST', '/api/name/unlock');
  assert.equal((await c('POST', '/api/me/delete', { password: 'name-pass1' })).status, 200);
  assert.equal(usDb.get('SELECT COUNT(*) n FROM ai_permissions WHERE user_id = ?', id).n, 0);
  assert.equal(usDb.get('SELECT COUNT(*) n FROM names WHERE user_id = ?', id).n, 0);
  assert.equal(usDb.get('SELECT COUNT(*) n FROM unlocks WHERE user_id = ?', id).n, 0);
});

test('they choose the characters themselves: families by element with the plain ones first, and names joined only from their picks', async () => {
  const c = await person(us.base, 'picks@example.com');
  const need = (await c('GET', '/api/name')).data.needs, ELS = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
  assert.deepEqual(need.families.map((f) => f.el), need.mains);
  for (const f of need.families) {
    assert.deepEqual([f.min, f.max], need.mains.length > 1 ? [2, 3] : [3, 4]);
    assert.ok(f.chars.length >= 12 && f.chars.every((x) => lib.chars.get(x.c).el === ELS.indexOf(f.el) && x.py && x.meaning));
    assert.ok(f.chars.slice(0, 6).every((x) => lib.plain.has(x.c)), 'the characters that visibly belong come first');
  }
  const picks = need.families.flatMap((f) => f.chars.slice(0, f.min).map((x) => x.c));
  // too few, a character of another family, or one outside the library: nothing is made
  assert.equal((await c('POST', '/api/name', { picks: picks.slice(1) })).status, 400);
  const stranger = [...lib.chars.values()].find((x) => !need.mains.includes(ELS[x.el])).c;
  assert.equal((await c('POST', '/api/name', { picks: [...picks.slice(1), stranger] })).status, 400);
  assert.equal((await c('GET', '/api/name')).data.name, null);
  // the model may only use what they chose: anything else is sent back with the reason
  const made = (givens) => ({ ...good, names: givens.map((g) => ({ ...good.names[0], given: g, characters: [...g].map(() => 'A wish.') })) });
  const fine = made([picks[0] + picks[1], picks[1] + picks[2], picks[2] + picks[0]]);
  answers.push(made([picks[0] + stranger, picks[1] + picks[2], picks[2] + picks[0]]), fine);
  const before = prompts.length, r = await c('POST', '/api/name', { picks });
  assert.equal(r.status, 200); assert.equal(prompts.length, before + 2);
  assert.match(prompts[before], /has already chosen the characters[^]*Build every given name ONLY from these/); assert.match(prompts[before], /given name "\(not given\)"/);
  assert.match(prompts[before + 1], new RegExp(`"${stranger}", which the person did not choose`));
  // no name of their own was asked for, so no surname: two characters on their own
  const n = r.data.name;
  assert.deepEqual(n.picks.map((x) => x.c), picks); assert.equal(n.surname, null); assert.deepEqual(n.input, { given: '', family: '', vibe: 'gentle' });
  yearly(usDb, uid(usDb, 'picks@example.com'));
  const open = (await c('POST', '/api/name/unlock')).data.name;
  assert.deepEqual(open.candidates.map((x) => x.full), fine.names.map((x) => x.given));
});
