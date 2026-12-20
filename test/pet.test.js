// The companion: picked from the element a birthday has least of; everyone can name it, only paying members switch
// between the three and dress it up; /api/me carries it and the chat speaks as it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';
import { chart } from '../server/engine.js';
import { weakest, petOf, pick3, PET, KIND_OF } from '../server/pet.js';

test('three pets fit the day sign; the first carries the weakest element; free gets the first', () => {
  const c = chart({ date: '1988-08-08' });
  assert.equal(weakest(c), 1, 'least Fire');
  const o = pick3(c);
  assert.equal(o.length, 3); assert.equal(new Set(o).size, 3);
  assert.equal(PET[o[0]][0], 1, 'the first one carries Fire');
  assert.deepEqual(o.map(KIND_OF).sort(), ['cat', 'dog', 'other'], 'a cat, a dog and one more kind');
  assert.ok(o.every((k) => PET[k][0] === 1), 'Fire is short, and every kind has a Fire one, so all three carry Fire');
  assert.equal(KIND_OF(o[0]), 'other', 'all three carry Fire, so the one that is not a cat or a dog comes first');
  const free = petOf({ pet_kind: o[2], pet_outfit: 'scarf', pet_name: 'Ember' }, c, false);
  assert.deepEqual([free.kind, free.outfit, free.name, free.canChange, free.el, free.gz], [o[0], null, 'Ember', false, 'Fire', c.pillars[2]]);
  const paid = petOf({ pet_kind: o[2], pet_outfit: 'scarf' }, c, true);
  assert.deepEqual([paid.kind, paid.outfit, paid.canChange], [o[2], 'scarf', true]);
  const other = Object.keys(PET).find((k) => !o.includes(k));
  assert.equal(petOf({ pet_kind: other }, c, true).kind, o[0], 'a pet outside the three is not kept');
  assert.equal(weakest({ force: [1, 1, 2, 2, 2], xi: [1] }), 1, 'a tie goes to the favourable element');
  const sum = Object.values(free.mix).reduce((x, y) => x + y, 0); assert.ok(sum >= 98 && sum <= 102, 'the mix adds up to about 100%'); assert.equal(Math.min(...Object.values(free.mix)), free.mix.Fire);
  // across many birthdays no pet is left out, and none takes over
  const kinds = new Set(); const seen = {}; let firsts = 0; for (let y = 1960; y < 2010; y++) for (let m = 1; m <= 12; m++) { const o3 = pick3(chart({ date: `${y}-${String(m).padStart(2, '0')}-15` })); kinds.add(o3.map(KIND_OF).sort().join()); if (KIND_OF(o3[0]) === 'other') firsts++; for (const k of o3) seen[k] = (seen[k] || 0) + 1; }
  assert.deepEqual([...kinds], ['cat,dog,other'], 'always three kinds'); assert.ok(firsts > 600 * 0.7, 'fish, birds and small pets lead most often'); assert.equal(Object.keys(seen).length, Object.keys(PET).length); assert.ok(Math.max(...Object.values(seen)) < 600 * 3 * 0.12);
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
  const first = pick3(chart({ date: '1993-04-18' }))[0]; assert.equal((await c('GET', '/api/me')).data.pet.kind, first);
  const r = await c('PUT', '/api/pet', { name: '  Maple  ' }); assert.equal(r.status, 200); assert.equal(r.data.pet.name, 'Maple');
  assert.equal((await c('PUT', '/api/pet', { name: 'x'.repeat(13) })).status, 400);
  assert.equal((await c('PUT', '/api/pet', { kind: pick3(chart({ date: '1993-04-18' }))[1] })).status, 402);
  assert.equal((await c('PUT', '/api/pet', { outfit: 'scarf' })).status, 402);
  assert.equal((await c('GET', '/api/pet')).data.pet.kind, first);
});

test('members switch among their three and dress up; the chat speaks as the companion', async () => {
  const c = await person('paid-pet@example.com', '1988-08-08');
  db.run('UPDATE users SET member_until = ? WHERE id = ?', new Date(Date.now() + 30 * 864e5).toISOString(), c.id);
  const o = pick3(chart({ date: '1988-08-08' })), other = Object.keys(PET).find((k) => !o.includes(k));
  assert.equal((await c('PUT', '/api/pet', { kind: other })).status, 400, 'not one of theirs');
  const r = await c('PUT', '/api/pet', { kind: o[2], outfit: 'cape', name: 'Ember' });
  assert.deepEqual([r.data.pet.kind, r.data.pet.outfit, r.data.pet.name], [o[2], 'cape', 'Ember']);
  assert.equal((await c('PUT', '/api/pet', { outfit: 'tuxedo' })).status, 400);
  assert.equal((await c('PUT', '/api/pet', { outfit: null })).data.pet.outfit, null);
  await c('PUT', '/api/me/ai', { feature: 'chat', allow: true, userId: c.id });
  const ch = await c('POST', '/api/chat', { text: 'hello' }); assert.equal(ch.status, 200);
  const sys = JSON.stringify(sent.at(-1) || {});
  assert.ok(sys.includes('you_are') && sys.includes('species') && sys.includes('Ember'), 'the companion is in the chat context');
  db.run('UPDATE users SET member_until = NULL WHERE id = ?', c.id);
  assert.equal((await c('GET', '/api/me')).data.pet.kind, o[0], 'membership over: back to the fixed one, the name stays');
  assert.equal((await c('GET', '/api/me')).data.pet.name, 'Ember');
});
