// 小伙伴的每日故事：只给金鱼、一天一集五句；用户编的朋友和穿戴会留下来；说到不想活马上给求助方式；画有上限；注销连画一起删
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../server/db.js';
import { createServer, bjDay } from '../server/app.js';

let server, base, db, dir, sent = [], script = {}, n = 0;
const reply = () => ({ scene: 'market', mood: 'sad', narration: '它游过市场。', line: '等等我', choices: ['跟上', '看灯'], invite: false, nudge: '你会说什么？', mood_of_user: 'fine', with: [], newcomer: { kind: 'none', name: '', look: '' }, title: '迷路的灯', hook: '灯后面有影子', remember: ['它怕黑'], picture: 'A goldfish.', ...script });
const fetch0 = async (url, o) => { const b = JSON.parse(o.body); sent.push({ url: String(url), b }); if (script.fail && String(url).endsWith('/images/edits')) return new Response('no', { status: 500 });
  return Response.json(String(url).endsWith('/images/edits') ? { data: [{ b64_json: Buffer.alloc(3000, 7).toString('base64') }] } : { output: [{ content: [{ type: 'output_text', text: JSON.stringify(reply()) }] }] }); };
before(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'story-')); db = openDb(':memory:'); server = createServer({ db, fetch: fetch0, env: { BASE_PATH: '', COOKIE_SECURE: '0', US_EDITION: '1', CHAT_AI: 'openai', OPENAI_API_KEY: 'x', DB_PATH: path.join(dir, 'app.db'), STORY_IMAGE_DAILY: '6' }, log: { info() {}, error() {} } }); await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
async function join(date = '1989-07-04', ok = true) {
  let cookie = ''; const ip = `10.8.0.${++n}`, name = `story${n}@example.com`;
  const c = async (method, p, body) => { const r = await fetch(base + '/api/' + p, { method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, 'X-Lang': 'zh', cookie }, body: body && JSON.stringify(body) }); const k = r.headers.get('set-cookie'); if (k) cookie = k.split(';')[0]; return { status: r.status, data: await r.json() }; };
  assert.equal((await c('POST', 'auth/register', { username: name, password: '12345678', agree: true, birth: { date, time: '08:00', gender: '女' } })).status, 200);
  const uid = db.get('SELECT id FROM users WHERE username = ?', name).id; if (ok) db.run("INSERT INTO ai_permissions(user_id, feature, granted_at) VALUES(?, 'story', ?)", uid, new Date().toISOString());
  return { c, uid, turn: (text, took) => c('POST', 'story/turn', { text, took }) };
}
const until = async (f) => { for (let i = 0; i < 100; i++) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } assert.fail('等不到'); };
const files = () => (fs.existsSync(path.join(dir, 'story')) ? fs.readdirSync(path.join(dir, 'story')) : []);

test('每种宠物都有，开场照着当天的由头；没同意发给 AI 就不发', async () => {
  const o = await join('1988-06-15'); assert.equal((await o.c('GET', 'story')).data.on, true); assert.equal((await o.c('POST', 'story/start', { play: 'boat' })).data.now.beats.length, 1); assert.match(sent.at(-1).b.input, /boat out of a leaf/); assert.match(sent.at(-1).b.instructions, /small round bunny/); sent.length = 0; for (const t of ['pet_story_use', 'pet_story']) db.run(`DELETE FROM ${t}`);
  const u = await join(undefined, false); assert.equal((await u.c('GET', 'story')).data.on, true); assert.equal((await u.c('POST', 'story/start')).data.error, 'ai_permission'); assert.equal(sent.length, 0);
});
test('一天一集：五句讲完，朋友和穿戴留下来，画各画一次；今天只有一集，明天接着讲；注销全删', async () => {
  const u = await join(); let r = (await u.c('POST', 'story/start')).data.now; assert.equal(r.beats.length, 1); assert.equal(r.beats[0].invite, null);
  assert.equal((await u.c('POST', 'story/start')).data.now.beats.length, 1, '再点一次还是同一集');
  script = { newcomer: { kind: 'friend', name: '阿嚏', look: 'a tiny dragon' } }; r = (await u.turn('我带了一只小恐龙')).data.now; assert.equal(r.beats[1].pals[0].name, '阿嚏'); const pal = r.beats[1].pals[0].id;
  script = { newcomer: { kind: 'wear', name: '圆眼镜', look: 'round glasses' } }; r = (await u.turn('给你戴眼镜')).data.now; assert.equal(r.beats[2].wear.face, true);
  assert.match((await until(async () => (await u.c('GET', 'story/art/' + pal)).data.img)), /^data:image\/webp/);
  script = {}; r = (await u.turn('走吧')).data.now; assert.equal(r.beats[3].invite.kind, 'wear', '一天邀一次'); assert.equal((await u.turn('x', '看了穿搭')).data.now.done, true);
  assert.ok(await until(async () => (await u.c('GET', 'story/pic/1')).data.img)); assert.equal((await u.turn('还有吗')).status, 400);
  const k = sent.length; assert.equal((await u.c('POST', 'story/start')).data.now.n, 1); assert.equal(sent.length, k, '今天讲完了，不再问 AI');
  const g = (await u.c('GET', 'story')).data; assert.deepEqual([g.now.done, g.now.today, g.past.length], [true, true, 1]);
  db.run("UPDATE pet_story SET day = '2020-01-01' WHERE user_id = ?", u.uid); assert.equal((await u.c('GET', 'story')).data.now.today, false);
  assert.equal((await u.c('POST', 'story/start')).data.now.n, 2); assert.match(sent.at(-1).b.input, /灯后面有影子[^]*|它怕黑/); assert.match(sent.at(-1).b.input, /阿嚏/);
  const v = await join(); assert.equal((await v.c('GET', 'story/art/' + pal)).data.img, null, '别人的看不到'); await v.c('POST', 'me/delete', { password: '12345678' });
  assert.ok(files().length >= 3); assert.equal((await u.c('POST', 'me/delete', { password: '12345678' })).status, 200);
  assert.equal(files().length, 0); for (const t of ['pet_story', 'pet_story_cast']) assert.equal(db.get(`SELECT count(*) n FROM ${t}`).n, 0);
});
test('说到不想活：不写故事、不存那句话；难过的日子不邀请', async () => {
  const u = await join(); await u.c('POST', 'story/start'); const k = sent.length; let r = await u.turn('我不想活了'); assert.equal(r.data.now.care, true); assert.equal(sent.length, k, '不等 AI');
  script = { mood_of_user: 'crisis' }; r = await u.turn('如果我不在了大家会轻松点'); assert.equal(r.data.now.care, true); script = {};
  const row = db.get('SELECT * FROM pet_story WHERE user_id = ?', u.uid); assert.ok(!JSON.stringify(row).includes('不想活') && !JSON.stringify(row).includes('不在了'));
  for (let i = 0; i < 3; i++) r = await u.turn('嗯'); assert.ok(r.data.now.beats.every((b) => !b.invite));
});
test('画不出来最多试三次，全站一天有上限；页面不会一直等', async () => {
  const u = await join(); script = { fail: true }; await u.c('POST', 'story/start'); for (let i = 0; i < 4; i++) await u.turn('走');
  assert.ok(await until(async () => (await u.c('GET', 'story/pic/1')).data.gone)); assert.ok(sent.filter((x) => x.url.endsWith('/images/edits')).length <= 6); script = {};
  db.run("UPDATE pet_story_use SET n = 9999 WHERE kind = 'text'"); db.run("UPDATE pet_story SET day = '2020-01-01' WHERE user_id = ?", u.uid); assert.equal((await u.c('POST', 'story/start')).status, 429);
});
test('乌龟和蓝猫也有：各在自己的地方，画各用各的标准图；换了宠物，穿戴不跟过去，讲到一半的不要了', async () => {
  db.run('DELETE FROM pet_story_use'); const asked = (w) => sent.filter((x) => x.url.endsWith('/responses')).at(-1).b.instructions.includes(w), ref = (k) => 'data:image/webp;base64,' + fs.readFileSync(new URL(`../public/us/art/story/${k}-base.webp`, import.meta.url), 'base64');
  const t = await join('1990-02-12'); await t.c('POST', 'story/start'); assert.ok(asked('pond turtle') && asked('willow roots') && !asked('goldfish')); assert.match(sent.at(-1).b.input, /bring along/, '第一次先问想带谁来');
  script = { newcomer: { kind: 'wear', name: '头盔', look: 'a helmet' } }; let r = (await t.turn('戴头盔')).data.now; assert.deepEqual([r.beats[1].made.kind, r.beats[1].made.name], ['wear', '头盔']); script = {};
  await until(async () => (await t.c('GET', 'story/art/' + r.beats[1].made.id)).data.img); assert.equal(sent.filter((x) => x.url.endsWith('/images/edits')).at(-1).b.images[0].image_url, ref('turtle'));
  const c = await join('1990-01-03'); await c.c('POST', 'story/start'); assert.ok(asked('Russian Blue') && !asked('turtle'));
  db.run("UPDATE pet_story SET pet = 'goldfish' WHERE user_id = ?", t.uid); db.run("UPDATE pet_story_cast SET pet = 'goldfish' WHERE user_id = ?", t.uid); assert.equal((await t.c('GET', 'story')).data.now ?? null, null);
  r = (await t.c('POST', 'story/start')).data.now; assert.deepEqual([r.n, r.beats.length, r.beats[0].wear], [1, 1, null]); assert.equal(db.get('SELECT count(*) n FROM pet_story WHERE user_id = ?', t.uid).n, 1);
});
test('图都在，两边的名单一样', () => {
  const f = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'), pet = f('public/us/js/pet.js'), srv = f('server/story.js'), has = (x) => assert.ok(fs.existsSync(new URL(`../public/us/art/${x}.webp`, import.meta.url)), x);
  const kinds = [...pet.match(/const SPECIES = \{(.*?)\}/)[1].matchAll(/(\w+):/g)].map((x) => x[1]), full = pet.match(/STORY_FACES = \[(.*?)\]/)[1].match(/\w+/g), at = (n) => pet.match(new RegExp(n + " = '(.*?)'"))[1].split(' '), sea = at('SEA'), roof = at('ROOF');
  assert.deepEqual([...srv.matchAll(/^  (\w+): \{ word:/gm)].map((x) => x[1]), full); const more = Object.fromEntries([...srv.matchAll(/(\w+): \['[^']+', '(sea|pond|roof)'/g)].map((x) => [x[1], x[2]])); assert.deepEqual([...full, ...Object.keys(more)].sort(), [...kinds].sort());
  for (const [k, w] of Object.entries(more)) assert.equal(w, sea.includes(k) ? 'sea' : roof.includes(k) ? 'roof' : 'pond', k);
  for (const w of ['', 'pond-', 'roof-']) for (const x of 'home door market wreck storm deep garden'.split(' ')) has(`story/bg-${w}${x}`); for (const k of full) for (const x of 'base sad sleepy scared proud'.split(' ')) has(`story/${k}-${x}`); for (const k of kinds) has(`pets/${k}`);
});
