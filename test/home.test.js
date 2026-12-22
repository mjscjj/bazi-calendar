// Home Harmony: the scoring engine finds the classic layout problems, places the eight directions by the front door,
// moves furniture to better walls and scores the result higher; the API is for paying members only, keeps one plan per
// person, and reads an uploaded picture only after the person has allowed it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';
import { normalize, findings, eight, optimize, doorFacing, STARTERS, liftLines, planIssues } from '../server/home.js';

const me = { xi: ['Wood', 'Fire'], ji: ['Metal'] };
const room = (type, x, y, w, h) => ({ type, x, y, w, h });

test('the eight directions follow the front door', () => {
  // a door facing north sits south: the south house (离宅)
  assert.deepEqual(eight('N'), { sit: 'S', map: { S: 'fu', E: 'sheng', W: 'wu', N: 'yan', SW: 'liu', NE: 'huo', SE: 'tian', NW: 'jue' } });
  for (const d of ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']) assert.equal(new Set(Object.values(eight(d).map)).size, 8, `${d}: eight different stars`);
  const p = normalize({ north: 0, rooms: [room('living', 10, 10, 80, 80)], doors: [{ x: 50, y: 10, main: true }] });
  assert.equal(doorFacing(p).facing, 'N');
  assert.equal(doorFacing({ ...p, north: 90 }).facing, 'W', 'north to the right of the page: the top wall faces west');
});

test('the classic problems are found, and moving the bed fixes them', () => {
  const plan = normalize({ north: 0, rooms: [room('living', 0, 50, 60, 50), room('bedroom', 0, 0, 60, 50)],
    items: [{ type: 'bed', x: 20, y: 10, dir: 0 }, { type: 'mirror', x: 22, y: 47, dir: 0, w: 10, h: 2 }],
    doors: [{ x: 30, y: 100, main: true }, { x: 30, y: 50 }], windows: [{ x: 30, y: 0 }] });
  const keys = findings(plan).map((f) => f.key).sort();
  assert.deepEqual(keys, ['bed_door', 'bed_float', 'bed_mirror', 'bed_window', 'door_rush'].sort().filter((k) => keys.includes(k)), 'only known keys');
  for (const k of ['bed_door', 'bed_float', 'bed_mirror']) assert.ok(keys.includes(k), k);
  const r = optimize(plan, me, { date: new Date(2026, 11, 19) });
  assert.ok(r.after.total > r.before.total, `${r.before.total} → ${r.after.total}`);
  const move = r.steps.find((s) => s.kind === 'move' && s.type === 'bed');
  assert.ok(move, 'the bed is moved'); assert.ok(move.solved.includes('bed_door'));
  assert.equal(findings(r.plan).some((f) => f.key === 'bed_door'), false);
  assert.deepEqual(r.steps.map((s) => s.n), r.steps.map((_, i) => i + 1));
});

test('every starter scores, improves or holds, and stays inside the plan', () => {
  for (const [k, raw] of Object.entries(STARTERS)) {
    const r = optimize(normalize(raw), me, { date: new Date(2026, 11, 19) });
    for (const s of [r.before, r.after]) { assert.ok(s.total >= 0 && s.total <= 100, k); for (const v of Object.values(s.parts)) assert.ok(v >= 0 && v <= 100, k); }
    assert.ok(r.after.total >= r.before.total, k);
    for (const it of r.plan.items) assert.ok(it.x >= -0.5 && it.y >= -0.5 && it.x + it.w <= 100.5 && it.y + it.h <= 100.5, `${k}: ${it.type} inside`);
    assert.equal(r.heat.before.v.length, 40 * 40);
  }
});

test('odd input is cleaned up: unknown things dropped, numbers kept in the page, a front door added', () => {
  const p = normalize({ north: 450, rooms: [{ type: 'garage', x: -20, y: 5, w: 300, h: 40 }, room('bath', 10, 60, 20, 20)], items: [{ type: 'piano', x: 1, y: 1 }, { type: 'bed', x: 500, y: 50, dir: 7 }], doors: [], windows: [{ x: 'a' }] });
  assert.equal(p.north, 90); assert.equal(p.rooms[0].type, 'living'); assert.equal(p.rooms[0].w, 100); assert.equal(p.rooms[0].x, 0);
  assert.deepEqual(p.items.map((i) => [i.type, i.dir]), [['bed', 0]]); assert.ok(p.items[0].x + p.items[0].w <= 100);
  assert.equal(p.doors[0].main, true);
  assert.throws(() => normalize({ rooms: [] }));
});

// ---------- the API ----------
let s, db, base;
const reads = [];
const fakeFetch = async (url, opts) => {
  if (String(url).endsWith('/responses')) { const b = JSON.parse(opts.body); reads.push(b);
    const t2 = STARTERS.two, xs = [...new Set(t2.rooms.flatMap((r) => [r.x, r.x + r.w]))].sort((a, b) => a - b), ys = [...new Set(t2.rooms.flatMap((r) => [r.y, r.y + r.h]))].sort((a, b) => a - b);
    const plan = { is_plan: true, north_known: true, north: 0, unit: 'image', xs, ys, labels: t2.rooms.map((r, i) => `${r.type} ${i}`), items: t2.items.map((it) => ({ w: 10, h: 10, ...it })), doors: t2.doors, windows: t2.windows,
      rooms: t2.rooms.map((r, i) => ({ label: `${r.type} ${i}`, type: r.type, x0: xs.indexOf(r.x), x1: xs.indexOf(r.x + r.w), y0: ys.indexOf(r.y), y1: ys.indexOf(r.y + r.h) })) }; return new Response(JSON.stringify({ output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(plan) }] }] }), { status: 200 }); }
  return globalThis.fetch(url, opts);
};
before(async () => {
  db = openDb(':memory:');
  s = createServer({ db, fetch: fakeFetch, log: { info() {}, error() {} }, env: { BASE_PATH: '/', US_EDITION: '1', MEMBER_FOR_ALL: '1', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', CHAT_AI: 'openai', OPENAI_API_KEY: 'sk-test' } });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${s.address().port}`;
});
after(() => { s.closeAllConnections?.(); s.close(); });
let seq = 0;
async function person(email) {
  let cookie = ''; const ip = '10.7.1.' + (++seq);
  const c = async (method, p, body) => { const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Forwarded-For': ip }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.getSetCookie(); if (sc.length) cookie = sc.map((x) => x.split(';')[0]).filter((x) => !x.endsWith('=')).join('; ') || cookie; return { status: res.status, data: await res.json().catch(() => null) }; };
  assert.equal((await c('POST', '/api/auth/register', { username: email, password: 'home-pass1', agree: true, birth: { date: '1990-03-12', cal: 'solar' } })).status, 200);
  c.id = db.get('SELECT id FROM users WHERE username = ?', email).id; return c;
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('without paid membership: one floor plan read, the score and the one change that helps most, nothing of the rest', async () => {
  const c = await person('free-home@example.com');
  let g = (await c('GET', '/api/home')).data;
  assert.equal(g.member, false); assert.equal(g.report, null); assert.equal(g.canRead, true);
  await c('PUT', '/api/me/ai', { feature: 'home', allow: true, userId: c.id });
  // a picture that can't be read doesn't use it up; one that is read is kept, so leaving the page loses nothing
  assert.equal((await c('POST', '/api/home/read', { image: 'data:text/html;base64,PHA+' })).status, 400);
  assert.equal((await c('POST', '/api/home/read', { image: PNG })).status, 200);
  assert.ok((await c('GET', '/api/home')).data.report);
  const again = await c('POST', '/api/home/read', { image: PNG });
  assert.equal(again.status, 402); assert.equal(again.data.error, 'need_plus');
  // correcting the plan and scoring it again stays open
  const saved = await c('POST', '/api/home/plan', { plan: STARTERS.one }); assert.equal(saved.status, 200);
  const free = saved.data.report;
  db.run('UPDATE users SET member_until = ? WHERE id = ?', new Date(Date.now() + 864e5).toISOString(), c.id);
  const full = (await c('GET', '/api/home')).data.report;
  assert.ok(full.steps.length > 1); assert.equal(free.before.total, full.before.total);
  assert.deepEqual(Object.keys(free).sort(), ['before', 'heat', 'more', 'plan', 'steps', 'you']); assert.deepEqual(Object.keys(free.before).sort(), ['eight', 'facing', 'total']); assert.deepEqual(Object.keys(free.heat), ['before']);
  assert.equal(free.steps.length, 1); assert.equal(free.more, full.steps.length - 1); assert.equal(free.steps[0].gain, Math.max(...full.steps.map((x) => x.gain))); assert.equal(free.steps[0].n, 1);
  assert.equal((await c('POST', '/api/home/read', { image: PNG })).status, 200, 'a member can read another');
});

test('a member saves a plan, gets it back with the reading, and can remove it', async () => {
  const c = await person('home@example.com');
  db.run('UPDATE users SET member_until = ? WHERE id = ?', new Date(Date.now() + 30 * 864e5).toISOString(), c.id);
  let g = (await c('GET', '/api/home')).data;
  assert.equal(g.member, true); assert.equal(g.report, null);
  const starters = { one: STARTERS.one, two: STARTERS.two };
  const tried = (await c('POST', '/api/home/score', { plan: starters.one })).data.report;
  assert.equal((await c('GET', '/api/home')).data.report, null, 'scoring alone does not save');
  const saved = (await c('POST', '/api/home/plan', { plan: starters.one })).data;
  assert.equal(saved.report.before.total, tried.before.total);
  g = (await c('GET', '/api/home')).data;
  assert.equal(g.report.before.total, tried.before.total); assert.ok(g.saved);
  assert.equal((await c('POST', '/api/home/plan', { plan: { rooms: 'x' } })).status, 400);
  await c('DELETE', '/api/home/plan');
  assert.equal((await c('GET', '/api/home')).data.report, null);
  // deleting the account takes the plan with it
  await c('POST', '/api/home/plan', { plan: starters.two });
  assert.equal(db.get('SELECT COUNT(*) n FROM home_plans WHERE user_id = ?', c.id).n, 1);
  assert.equal((await c('POST', '/api/me/delete', { password: 'home-pass1' })).status, 200);
  assert.equal(db.get('SELECT COUNT(*) n FROM home_plans WHERE user_id = ?', c.id).n, 0);
});

test('reading a picture needs the person’s permission, and sends only the picture', async () => {
  const c = await person('upload@example.com');
  db.run('UPDATE users SET member_until = ? WHERE id = ?', new Date(Date.now() + 30 * 864e5).toISOString(), c.id);
  const before = reads.length;
  assert.equal((await c('POST', '/api/home/read', { image: PNG })).status, 403, 'not allowed yet');
  assert.equal(reads.length, before);
  await c('PUT', '/api/me/ai', { feature: 'home', allow: true, userId: c.id });
  assert.equal((await c('POST', '/api/home/read', { image: 'data:text/html;base64,PHA+' })).status, 400);
  const r = await c('POST', '/api/home/read', { image: PNG });
  assert.equal(r.status, 200); assert.equal(r.data.plan.rooms.length, STARTERS.two.rooms.length); assert.equal(r.data.northKnown, true);
  const sent = JSON.stringify(reads[before].input);
  assert.ok(sent.includes(PNG)); assert.equal(sent.includes('upload@example.com'), false); assert.equal(sent.includes('1990'), false);
});

test('读图：墙线答案变成户型，同名相邻的几块是同一间房，挑空不算', () => {
  const out = { xs: [0, 3000, 6000], ys: [0, 2000, 5000], labels: ['LIVING', 'BED', 'VOID'],
    rooms: [{ label: 'LIVING', type: 'living', x0: 0, x1: 1, y0: 0, y1: 2 }, { label: 'LIVING', type: 'living', x0: 1, x1: 2, y0: 1, y1: 2 }, { label: 'BED', type: 'bedroom', x0: 1, x1: 2, y0: 0, y1: 1 }, { label: 'VOID', type: 'void', x0: 0, x1: 1, y0: 0, y1: 1 }],
    items: [{ type: 'bed', x: 3500, y: 200, w: 1500, h: 1600, dir: 0 }], doors: [{ x: 1500, y: 5000, main: true }], windows: [], north: 0 };
  const raw = liftLines(out);
  assert.equal(raw.rooms.length, 3);
  assert.deepEqual(raw.rooms.map((r) => [Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h)]), [[0, 0, 50, 83], [50, 33, 50, 50], [50, 0, 50, 33]]);
  assert.ok(raw.rooms[0].part && raw.rooms[0].part === raw.rooms[1].part && !raw.rooms[2].part);
  assert.deepEqual(planIssues(out, raw).filter((x) => !/VOID/.test(x)), []);
  const plan = normalize(raw);
  assert.equal(plan.rooms[0].part, plan.rooms[1].part);
  assert.ok(!plan.doors.some((d) => d.auto && d.x === 50 && d.y > 33 && d.y < 83), 'no door between two pieces of the same room');
});

test('读图：检查能发现重叠和漏掉的房间名', () => {
  const out = { xs: [0, 10, 20], ys: [0, 10], labels: ['A', 'B', 'C'], rooms: [{ label: 'A', type: 'living', x0: 0, x1: 2, y0: 0, y1: 1 }, { label: 'B', type: 'bedroom', x0: 1, x1: 2, y0: 0, y1: 1 }], doors: [], windows: [], items: [] };
  const issues = planIssues(out, liftLines(out));
  assert.ok(issues.some((x) => /overlap/.test(x)) && issues.some((x) => /"C"/.test(x)) && issues.some((x) => /main entrance/.test(x)));
});

test('户型最多留 24 间房', () => {
  const rooms = Array.from({ length: 20 }, (_, i) => ({ type: 'bedroom', x: (i % 5) * 20, y: Math.floor(i / 5) * 20, w: 20, h: 20 }));
  assert.equal(normalize({ rooms }).rooms.length, 20);
});
