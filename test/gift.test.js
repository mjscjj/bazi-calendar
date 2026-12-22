// The gift guide on Friends and its birthday reminders are for paying members: a friend's gift (the elements that help them,
// the one to go easy on) comes with the friends list, a Match Profile's also says how far off the birthday is, and Today
// carries the nearest birthday within two weeks. Someone who isn't paying gets none of it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const ELS = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
let s, db, base;
before(async () => {
  db = openDb(':memory:');
  s = createServer({ db, log: { info() {}, error() {} }, env: { BASE_PATH: '/', US_EDITION: '1', MEMBER_FOR_ALL: '1', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1' } });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${s.address().port}`;
});
after(() => { s.closeAllConnections?.(); s.close(); });

let seq = 0;
async function person(email, birth) {
  let cookie = ''; const ip = '10.8.1.' + (++seq);
  const c = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Lang': 'en', 'X-Forwarded-For': ip }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.getSetCookie();
    if (sc.length) cookie = sc.map((x) => x.split(';')[0]).filter((x) => !x.endsWith('=')).join('; ') || cookie;
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  assert.equal((await c('POST', '/api/auth/register', { username: email, password: 'gift-pass1', agree: true, nickname: email.split('@')[0], birth: { date: birth, cal: 'solar' } })).status, 200);
  c.id = db.get('SELECT id FROM users WHERE username = ?', email).id;
  return c;
}
const member = (c, days = 30) => db.run('UPDATE users SET member_until = ? WHERE id = ?', new Date(Date.now() + days * 86400000).toISOString(), c.id);
// the server counts days in Beijing time
const bj = (n = 0) => new Date(Date.now() + 8 * 3600e3 + n * 86400000).toISOString().slice(0, 10);
const born = (n, year = 1993) => `${year}-${bj(n).slice(5)}`;
const today = async (c) => (await c('GET', `/api/today?date=${bj()}`)).data;

test('a member gets a gift guide for each Match Profile, with the days to the birthday', async () => {
  const c = await person('mia@example.com', '1990-03-12'); member(c);
  assert.equal((await c('POST', '/api/kin', { name: 'Ryan', date: born(40, 1988) })).status, 200);
  const made = await c('POST', '/api/kin', { name: 'Adam', date: born(9) });
  assert.equal(made.status, 200);
  assert.equal(made.data.gift.bday.in, 9, 'the profile just added already carries its guide');
  const { kin } = (await c('GET', '/api/friends')).data;
  const adam = kin.find((k) => k.name === 'Adam'), ryan = kin.find((k) => k.name === 'Ryan');
  for (const g of [adam.gift, ryan.gift]) {
    assert.ok(g.want.length >= 1 && g.want.length <= 2 && g.want.every((e) => ELS.includes(e)));
    assert.ok(g.skip === null || (ELS.includes(g.skip) && !g.want.includes(g.skip)));
  }
  assert.deepEqual([adam.gift.bday.in, adam.gift.bday.m, adam.gift.bday.d], [9, +bj(9).slice(5, 7), +bj(9).slice(8)]);
  assert.equal(ryan.gift.bday.in, 40);
  assert.equal(JSON.stringify(adam.gift).includes('1993'), false, 'no birth year in the guide');
});

test('Today reminds a member of the nearest birthday within two weeks, with the element to give', async () => {
  const c = await person('remind@example.com', '1990-03-12'); member(c);
  assert.equal((await today(c)).bday, null, 'nobody added yet');
  await c('POST', '/api/kin', { name: 'Far', date: born(15) });
  assert.equal((await today(c)).bday, null, '15 days is not yet');
  await c('POST', '/api/kin', { name: 'Soon', date: born(14) });
  let b = (await today(c)).bday;
  assert.deepEqual([b.name, b.in], ['Soon', 14]); assert.ok(ELS.includes(b.want));
  const { kin } = (await c('GET', '/api/friends')).data;
  assert.equal(b.kin, kin.find((k) => k.name === 'Soon').kin); assert.equal(b.want, kin.find((k) => k.name === 'Soon').gift.want[0], 'the same first idea as the guide');
  await c('POST', '/api/kin', { name: 'Sooner', date: born(5) });
  await c('POST', '/api/kin', { name: 'Now', date: born(0) });
  b = (await today(c)).bday;
  assert.deepEqual([b.name, b.in], ['Now', 0], 'the nearest one, and the day itself counts');
  await c('DELETE', `/api/kin/${b.kin}`);
  assert.deepEqual([(await today(c)).bday.name, (await today(c)).bday.in], ['Sooner', 5]);
});

test('without paid membership there is no gift guide and no reminder', async () => {
  const a = await person('paying@example.com', '1990-03-12'), f = await person('free@example.com', '1995-08-24'); member(a);
  const code = (await a('GET', '/api/me/invite')).data.code;
  assert.equal((await f('POST', '/api/friends/link', { code })).status, 200);
  // the member sees a guide for the friend who joined (no birthday in it: that stays private); the friend sees none for the member
  const mine = (await a('GET', '/api/friends')).data.list[0];
  assert.ok(mine.gift.want.length); assert.equal(mine.gift.bday, undefined);
  const theirs = (await f('GET', '/api/friends')).data;
  assert.equal(theirs.list.length, 1); assert.equal(theirs.list[0].gift, undefined);
  assert.equal((await today(f)).bday, null);
  assert.equal((await f('GET', '/api/friends?brief=1')).data.list[0].gift, undefined);
  // membership ran out: the profiles stay, the guide and the reminder go
  await a('POST', '/api/kin', { name: 'Adam', date: born(3) });
  assert.equal((await today(a)).bday.name, 'Adam');
  db.run('UPDATE users SET member_until = ? WHERE id = ?', new Date(Date.now() - 1000).toISOString(), a.id);
  const after = (await a('GET', '/api/friends')).data;
  assert.equal(after.kin.length, 1); assert.equal(after.kin[0].gift, undefined); assert.equal(after.list[0].gift, undefined);
  assert.equal((await today(a)).bday, null);
});

test('Match Profiles: one person for free, more for members; the ones already added stay', async () => {
  const c = await person('one@example.com', '1990-03-12');
  assert.equal((await c('GET', '/api/friends')).data.canKin, true);
  const first = await c('POST', '/api/kin', { name: 'Ryan', date: '1988-05-02' });
  assert.equal(first.status, 200); assert.ok(first.data.pair.best); assert.equal(first.data.gift, undefined);
  assert.equal((await c('GET', '/api/friends')).data.canKin, false);
  const more = await c('POST', '/api/kin', { name: 'Adam', date: '1991-05-02' });
  assert.equal(more.status, 402); assert.equal(more.data.error, 'need_plus');
  member(c); assert.equal((await c('POST', '/api/kin', { name: 'Adam', date: '1991-05-02' })).status, 200);
  db.run('UPDATE users SET member_until = NULL WHERE id = ?', c.id);
  const g = (await c('GET', '/api/friends')).data; assert.equal(g.kin.length, 2); assert.equal(g.canKin, false);
});
