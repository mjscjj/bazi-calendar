// Lucky pouches as gifts: paying members get one extra pouch a week that can only be given; a friend gets it directly,
// or anyone by link (first to take it); opening it draws a pouch like any other, and it remembers who sent it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

let s, db, base, seq = 0;
before(async () => {
  db = openDb(':memory:');
  s = createServer({ db, log: { info() {}, error() {} }, env: { BASE_PATH: '/', US_EDITION: '1', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1' } });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${s.address().port}`;
});
after(() => { s.closeAllConnections?.(); s.close(); });
async function person(email, member = false) {
  let cookie = ''; const ip = '10.8.2.' + (++seq);
  const c = async (method, p, body) => { const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Forwarded-For': ip }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.getSetCookie(); if (sc.length) cookie = sc.map((x) => x.split(';')[0]).filter((x) => !x.endsWith('=')).join('; ') || cookie; return { status: res.status, data: await res.json().catch(() => null) }; };
  assert.equal((await c('POST', '/api/auth/register', { username: email, password: 'gift-pass12', agree: true, birth: { date: '1990-05-0' + (seq % 9 + 1), cal: 'solar' } })).status, 200);
  c.id = db.get('SELECT id FROM users WHERE username = ?', email).id;
  if (member) db.run('UPDATE users SET member_until = ? WHERE id = ?', new Date(Date.now() + 30 * 864e5).toISOString(), c.id);
  return c;
}

test('only paying members have a pouch to give; a friend receives it, opens it, and the shelf says who sent it', async () => {
  const free = await person('gift-free@example.com'), m = await person('gift-member@example.com', true), f = await person('gift-friend@example.com');
  assert.equal((await free('GET', '/api/gifts')).data.mine, null, 'no pouch to give without membership');
  assert.equal((await free('POST', '/api/gifts/send', { from: 'Ann' })).status, 402);
  db.run('INSERT INTO friend_links(a, b, created_at) VALUES(?,?,?)', m.id, f.id, new Date().toISOString());
  const g = (await m('GET', '/api/gifts')).data;
  assert.equal(g.mine.sent, false); assert.deepEqual(g.friends.map((x) => x.id), [f.id]);
  assert.equal((await m('POST', '/api/gifts/send', { to: free.id, from: 'Mia' })).status, 400, 'not a friend');
  assert.equal((await m('POST', '/api/gifts/send', { to: f.id, from: '' })).status, 400, 'needs a name');
  const sent = (await m('POST', '/api/gifts/send', { to: f.id, from: 'Mia', note: 'Good luck tomorrow' })).data;
  assert.equal(sent.mine.sent, true); assert.ok(sent.mine.to);
  assert.equal((await m('POST', '/api/gifts/send', { from: 'Mia' })).status, 409, 'one a week');
  const w = (await f('GET', '/api/gifts')).data.waiting;
  assert.equal(w.length, 1); assert.deepEqual([w[0].from, w[0].note], ['Mia', 'Good luck tomorrow']);
  assert.equal((await free('POST', `/api/gifts/${w[0].id}/open`)).status, 404, 'only the one it was sent to opens it');
  // the note can change until the friend opens it, and they see the new one
  assert.equal(sent.mine.note, 'Good luck tomorrow'); assert.equal((await m('POST', '/api/gifts/edit', { from: ' ', note: 'x' })).status, 400, 'still needs a name');
  assert.equal((await free('POST', '/api/gifts/edit', { from: 'Ann', note: 'x' })).status, 404, 'nothing of theirs to change');
  const ed = (await m('POST', '/api/gifts/edit', { from: 'Mia R', note: '  Sleep   well ' + 'z'.repeat(99) })).data;
  assert.equal(ed.mine.from, 'Mia R'); assert.ok(ed.mine.note.startsWith('Sleep well z')); assert.equal(ed.mine.note.length, 80);
  await m('POST', '/api/gifts/edit', { from: 'Mia', note: 'Sleep well' });
  assert.equal((await f('GET', '/api/gifts')).data.waiting[0].note, 'Sleep well');
  const o = (await f('POST', `/api/gifts/${w[0].id}/open`)).data;
  const late = await m('POST', '/api/gifts/edit', { from: 'Mia', note: 'too late' });
  assert.equal(late.status, 409); assert.equal(late.data.error, 'opened'); assert.equal(late.data.gifts.mine.opened, true); assert.equal(o.amulet.note, 'Sleep well');
  assert.equal(o.amulet.way, 'gift'); assert.equal(o.amulet.from, 'Mia'); assert.equal(o.gifts.waiting.length, 0);
  const shelf = (await f('GET', '/api/amulets')).data.list.find((a) => a.way === 'gift');
  assert.equal(shelf.from, 'Mia'); assert.equal(shelf.status, 'ready', 'it can be hung like any pouch');
  assert.equal((await f('POST', `/api/amulets/${shelf.id}/hang`)).status, 200);
  // your own words on a pouch: yours only, changed or cleared any time
  const say = (c, words) => c('POST', `/api/amulets/${shelf.id}/words`, { words }), now = async () => (await f('GET', '/api/amulets')).data.hanging;
  assert.equal((await say(m, 'not mine')).status, 404); assert.equal((await now()).words, '');
  assert.equal((await say(f, ' A calm  year ')).data.words, 'A calm year'); assert.equal((await now()).words, 'A calm year');
  await say(f, 'A brave year'); assert.equal((await now()).words, 'A brave year'); await say(f, ''); assert.equal((await now()).words, '');
});

test('by link: the first one to take it gets it, never the sender; deleting the sender keeps opened gifts but drops the name', async () => {
  const m = await person('gift-link@example.com', true), a = await person('gift-a@example.com'), b = await person('gift-b@example.com');
  const r = (await m('POST', '/api/gifts/send', { from: 'Leo' })).data; const tok = r.mine.token;
  assert.ok(tok);
  const pub = await fetch(`${base}/api/gifts/link/${tok}`).then((x) => x.json()); assert.deepEqual([pub.from, pub.taken], ['Leo', false]);
  // the link's preview says who it's from (never the note), then opens the app with the gift
  await m('POST', '/api/gifts/edit', { from: 'Leo <b>', note: 'just for you' });
  for (const [lang, title] of [['', 'Leo &lt;b&gt; sent you a lucky pouch'], ['zh', 'Leo &lt;b&gt;送你一个好运福袋'], ['es', 'Leo &lt;b&gt; te envió una bolsita de la suerte']]) {
    const res = await fetch(`${base}/s/gift-${tok}?utm_source=share${lang && '&lang=' + lang}`), h = await res.text();
    assert.equal(res.status, 200); assert.ok(h.includes(`og:title" content="${title}"`), h.slice(0, 900)); assert.match(h, /og-gift\.jpg/); assert.ok(h.includes('gift=' + tok)); assert.ok(h.includes('utm_source=share')); assert.ok(!h.includes('just for you'));
    // chat apps that follow the jump (WeChat) read the title of the page it lands on: the same words there
    const to = h.match(/location\.replace\("([^"]+)"\)/)[1]; assert.ok(to.includes('pv=' + encodeURIComponent('/s/gift-' + tok)), to);
    const page = await fetch(to).then((x) => x.text()); assert.ok(page.includes(`<title>${title}</title>`), page.match(/<title>.*/)?.[0]); assert.ok(page.includes(`og:title" content="${title}"`)); assert.match(page, /og:image" content="[^"]*og-gift\.jpg/); assert.ok(page.includes('id="view"'));
  }
  assert.equal((await m('POST', `/api/gifts/link/${tok}/claim`)).status, 409, 'not your own');
  assert.equal((await a('POST', `/api/gifts/link/${tok}/claim`)).status, 200);
  assert.equal((await b('POST', `/api/gifts/link/${tok}/claim`)).status, 409, 'already taken');
  assert.deepEqual((await m('GET', '/api/gifts')).data.friends, [], 'this week’s is gone, so no friend list to pick from');
  assert.ok(db.get('SELECT 1 x FROM friend_links WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)', m.id, a.id, a.id, m.id), 'taking a gift makes the two friends');
  assert.equal((await m('GET', '/api/gifts')).data.mine.claimed, true);
  const w = (await a('GET', '/api/gifts')).data.waiting[0]; await a('POST', `/api/gifts/${w.id}/open`);
  assert.equal((await m('POST', '/api/me/delete', { password: 'gift-pass12' })).status, 200);
  const kept = (await a('GET', '/api/amulets')).data.list.find((x) => x.way === 'gift');
  assert.ok(kept, 'the opened pouch stays'); assert.equal(kept.from, '', 'without the deleted sender’s name');
  assert.equal((await fetch(`${base}/api/gifts/link/${tok}`)).status, 200);
});

test('two people who gave a pouch in the same week can both delete their accounts', async () => {
  const a = await person('leaving-a@example.com', true), b = await person('leaving-b@example.com', true), f = await person('staying@example.com');
  for (const giver of [a, b]) {
    const sent = await giver('POST', '/api/gifts/send', { from: 'Lee' });
    const got = await f('POST', `/api/gifts/link/${sent.data.mine.token}/claim`, {});
    assert.equal((await f('POST', `/api/gifts/${got.data.waiting[0].id}/open`, {})).status, 200);
  }
  for (const giver of [a, b]) assert.equal((await giver('POST', '/api/me/delete', { password: 'gift-pass12' })).status, 200);
  const list = (await f('GET', '/api/amulets')).data.list.filter((x) => x.way === 'gift');
  assert.deepEqual(list.map((x) => x.from), ['', '']); // the pouches stay, without a name
});

test('every share link gives the page it jumps to its own title, on the site with its own home page too; anything else leaves the page alone', async () => {
  const db2 = openDb(':memory:'), s2 = createServer({ db: db2, log: { info() {}, error() {} }, env: { BASE_PATH: '/', US_EDITION: '1', COOKIE_SECURE: '0', PUBLIC_URL: 'https://x.example' } });
  await new Promise((r) => s2.listen(0, '127.0.0.1', r)); const b2 = `http://127.0.0.1:${s2.address().port}`, get = (u) => fetch(u).then((x) => x.text()), titleOf = (h) => h.match(/<title>([^<]*)/)[1];
  try {
    for (const root of [base, b2]) {
      for (const p of ['/s/jiazi?lang=zh', '/s/2027-captain', '/i/NOPE99?lang=es']) {
        const h = await get(root + p), to = h.match(/location\.replace\("([^"]+)"\)/)[1]; assert.match(to, /[?&]pv=[^#]*(#|$)/);
        assert.equal(titleOf(await get(to.replace('https://x.example', root).split('#')[0])), titleOf(h), p);
      }
      const plain = await get(root + '/');
      for (const q of ['?pv=', '?pv=/s/nope', '?pv=/admin', '?pv=%3Cb%3E', '?pv=//evil.example/s/x']) assert.equal(titleOf(await get(root + '/' + q)), titleOf(plain), q);
    }
  } finally { s2.closeAllConnections?.(); s2.close(); }
});

test('the sender can see who took each pouch, and what they got once it is open', async () => {
  const m = await person('gift-news@example.com', true), a = await person('gift-news-a@example.com');
  const tok = (await m('POST', '/api/gifts/send', { from: 'Leo' })).data.mine.token;
  const state = async (c = m) => { const g = (await c('GET', '/api/gifts')).data; return [g.given.map((x) => [x.to, x.opened, x.design]), g.mine?.design]; };
  assert.deepEqual(await state(), [[[null, false, null]], null], 'nobody took it yet');
  await a('POST', `/api/gifts/link/${tok}/claim`);
  const [[[to, opened]]] = await state(); assert.ok(to); assert.equal(opened, false); assert.deepEqual((await state(a))[0], [], 'only what you sent yourself');
  const id = (await a('GET', '/api/gifts')).data.waiting[0].id, o = (await a('POST', `/api/gifts/${id}/open`)).data.amulet;
  assert.deepEqual(await state(), [[[to, true, o.design]], o.design]);
});

test('a friend can be given a private name: only I see it, everywhere a friend is named; empty goes back; strangers refused; gone with the account', async () => {
  const a = await person('nm-a@example.com', true), b = await person('nm-b@example.com'), x = await person('nm-x@example.com');
  db.run('INSERT INTO friend_links(a, b, created_at) VALUES(?,?,?)', a.id, b.id, new Date().toISOString());
  const row = async (c, q = '') => (await c('GET', '/api/friends' + q)).data.list[0];
  assert.deepEqual([(await row(a)).name, (await row(a)).uid, (await row(a)).noted], ['n**', b.id, undefined]);
  assert.equal((await a('PUT', '/api/friends/name', { id: x.id, name: 'X' })).status, 404); assert.equal((await a('PUT', '/api/friends/name', { id: a.id, name: 'me' })).status, 404);
  assert.equal((await a('PUT', '/api/friends/name', { id: b.id, name: '  小美  ' })).status, 200);
  assert.deepEqual([(await row(a)).name, (await row(a)).noted, (await row(a, '?brief=1')).name], ['小美', true, '小美']);
  assert.equal((await a('GET', '/api/gifts')).data.friends[0].name, '小美'); assert.equal((await row(b)).name, 'n**', 'the friend sees nothing of it');
  await a('PUT', '/api/friends/name', { id: b.id, name: 'Mei' }); assert.equal((await row(a)).name, 'Mei');
  await a('PUT', '/api/friends/name', { id: b.id, name: '' }); assert.equal((await row(a)).name, 'n**');
  await a('PUT', '/api/friends/name', { id: b.id, name: 'Mei' });
  assert.equal((await b('POST', '/api/me/delete', { password: 'gift-pass12' })).status, 200);
  assert.equal(db.get('SELECT COUNT(*) n FROM friend_names').n, 0);
});
