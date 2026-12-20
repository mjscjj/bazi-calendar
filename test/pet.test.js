// The companion: picked from the element a birthday has least of; everyone can name it, only paying members switch
// between the three and dress it up; /api/me carries it and the chat speaks as it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';
import { chart } from '../server/engine.js';
import { weakest, petOf, PETS } from '../server/pet.js';

test('the weakest element picks the three animals; free gets the first', () => {
  const c = chart({ date: '1988-08-08' });
  assert.equal(weakest(c), 1, 'least Fire');
  const free = petOf({ pet_kind: 'pomeranian', pet_outfit: 'scarf', pet_name: 'Ember' }, c, false);
  assert.deepEqual([free.kind, free.outfit, free.name, free.canChange, free.el], ['orangecat', null, 'Ember', false, 'Fire']);
  const paid = petOf({ pet_kind: 'pomeranian', pet_outfit: 'scarf' }, c, true);
  assert.deepEqual([paid.kind, paid.outfit, paid.canChange], ['pomeranian', 'scarf', true]);
  assert.equal(petOf({ pet_kind: 'goldfish' }, c, true).kind, 'orangecat', 'an animal from another element is not kept');
  assert.equal(weakest({ force: [1, 1, 2, 2, 2], xi: [1] }), 1, 'a tie goes to the favourable element');
  for (const k of Object.values(PETS)) assert.equal(k.length, 3);
  const sum = Object.values(free.mix).reduce((x, y) => x + y, 0); assert.ok(sum >= 98 && sum <= 102, 'the mix adds up to about 100%'); assert.equal(Math.min(...Object.values(free.mix)), free.mix.Fire);
});

let s, db, base, sent = [];
before(async () => {
  db = openDb(':memory:');
  const fakeFetch = async (url, opts) => { if (String(url).endsWith('/responses')) { sent.push(JSON.parse(opts.body)); return new Response('data: {"type":"response.completed","response":{"id":"r1","output":[]}}\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } }); } return globalThis.fetch(url, opts); };
  s = createServer({ db, fetch: fakeFetch, log: { info() {}, error() {} }, env: { BASE_PATH: '/', US_EDITION: '1', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', CHAT_AI: 'openai', OPENAI_API_KEY: 'k' } });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${s.address().port}`;
});
after(() => { s.closeAllConnections?.(); s.close(); });
let seq = 0;
async function person(email, date) {
  let cookie = ''; const ip = '10.9.1.' + (++seq);
  const c = async (method, p, body) => { const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Forwarded-For': ip }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.getSetCookie(); if (sc.length) cookie = sc.map((x) => x.split(';')[0]).filter((x) => !x.endsWith('=')).join('; ') || cookie; return { status: res.status, data: await res.json().catch(() => null) }; };
  assert.equal((await c('POST', '/api/auth/register', { username: email, password: 'pet-pass12', agree: true, birth: { date, cal: 'solar' } })).status, 200);
  c.id = db.get('SELECT id FROM users WHERE username = ?', email).id; return c;
}

test('free: a fixed companion that can be named; switching and outfits need a paid membership', async () => {
  const c = await person('free-pet@example.com', '1993-04-18');
  assert.equal((await c('GET', '/api/me')).data.pet.kind, 'rabbit');
  const r = await c('PUT', '/api/pet', { name: '  Maple  ' }); assert.equal(r.status, 200); assert.equal(r.data.pet.name, 'Maple');
  assert.equal((await c('PUT', '/api/pet', { name: 'x'.repeat(13) })).status, 400);
  assert.equal((await c('PUT', '/api/pet', { kind: 'budgie' })).status, 402);
  assert.equal((await c('PUT', '/api/pet', { outfit: 'scarf' })).status, 402);
  assert.equal((await c('GET', '/api/pet')).data.pet.kind, 'rabbit');
});

test('members switch among their three and dress up; the chat speaks as the companion', async () => {
  const c = await person('paid-pet@example.com', '1988-08-08');
  db.run('UPDATE users SET member_until = ? WHERE id = ?', new Date(Date.now() + 30 * 864e5).toISOString(), c.id);
  assert.equal((await c('PUT', '/api/pet', { kind: 'goldfish' })).status, 400, 'not one of theirs');
  const r = await c('PUT', '/api/pet', { kind: 'pomeranian', outfit: 'cape', name: 'Ember' });
  assert.deepEqual([r.data.pet.kind, r.data.pet.outfit, r.data.pet.name], ['pomeranian', 'cape', 'Ember']);
  assert.equal((await c('PUT', '/api/pet', { outfit: 'tuxedo' })).status, 400);
  assert.equal((await c('PUT', '/api/pet', { outfit: null })).data.pet.outfit, null);
  await c('PUT', '/api/me/ai', { feature: 'chat', allow: true, userId: c.id });
  const ch = await c('POST', '/api/chat', { text: 'hello' }); assert.equal(ch.status, 200);
  const sys = JSON.stringify(sent.at(-1) || {});
  assert.ok(sys.includes('pomeranian puppy') && sys.includes('Ember'), 'the companion is in the chat context');
  db.run('UPDATE users SET member_until = NULL WHERE id = ?', c.id);
  assert.equal((await c('GET', '/api/me')).data.pet.kind, 'orangecat', 'membership over: back to the fixed one, the name stays');
  assert.equal((await c('GET', '/api/me')).data.pet.name, 'Ember');
});
