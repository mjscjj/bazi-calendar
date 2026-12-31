// 宠物信箱：第一张明信片是送的；4 件善事长一棵四叶草，出一趟门带一封信；信、礼物、穿戴都存在账号里
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDb } from '../server/db.js';
import { createServer, bjDay } from '../server/app.js';
import { MAIL, WEAR, MOODS, backAt, festOn, nextLetter } from '../server/petmail.js';
import { PET } from '../server/pet.js';

let server, base, db, n = 0;
before(async () => { db = openDb(':memory:'); server = createServer({ db, env: { BASE_PATH: '', COOKIE_SECURE: '0', LEAF_FROM: '2000-01-01' }, log: { info() {}, error() {} } }); await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());
async function join(date = '1988-06-15') {
  let cookie = ''; const ip = `10.9.0.${++n}`;
  const c = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, cookie }, body: body && JSON.stringify(body) }); const k = r.headers.get('set-cookie'); if (k) cookie = k.split(';')[0]; return { status: r.status, data: await r.json() }; };
  assert.equal((await c('POST', '/api/auth/register', { username: 'mail' + n, password: '12345678', agree: true, birth: { date, time: '08:00', gender: '女' } })).status, 200);
  return { c, uid: db.get('SELECT id FROM users WHERE username = ?', 'mail' + n).id, mail: async () => (await c('GET', '/api/petmail')).data };
}
const home = (uid) => db.run('UPDATE pet_mail SET back_at = ? WHERE user_id = ? AND back_at > ?', new Date().toISOString(), uid, new Date().toISOString());
const deeds = async (c, k) => { let r; for (let i = 0; i < k; i++) r = await c('POST', '/api/deeds', { text: '帮了个忙 ' + i }); return r; };
const other = (() => { const d = new Date(Date.now() + 100 * 86400000); return `1988-${String(d.getUTCMonth() + 1).padStart(2, '0')}-10`; })(); // 生日离今天远，不会收到生日帽

test('名单：75 座城市、60 位朋友各送一样礼物、30 封心情信；每种语言都写全，图都在', () => {
  const dir = new URL('../public/us/', import.meta.url), art = (f) => assert.ok(fs.existsSync(new URL('art/' + f, dir)), f);
  assert.deepEqual([Object.keys(MAIL.cities).length, Object.keys(MAIL.friends).length], [75, 60]);
  const gifts = Object.values(MAIL.friends).map((f) => f[1]); assert.equal(new Set(gifts).size, 60, '不重复');
  for (const [kind, g, bg] of Object.values(MAIL.friends)) { assert.ok(PET[kind], kind); assert.ok(g in MAIL.gifts || g in WEAR, g); art(`mail/${bg}.webp`); art(`mail/${g in WEAR ? 'wear' : 'gift'}-${g}.webp`); }
  const homes = fs.readFileSync(new URL('js/petmail.js', dir), 'utf8').match(/const HOMES = \{(.+?)\};/)[1], at = [...homes.matchAll(/(\w+): '([^']+)'/g)].flatMap(([, h, ks]) => { art(`mail/road-${h}.webp`); return ks.split(' '); });
  assert.deepEqual([...at, 'rabbit'].sort(), Object.keys(PET).sort(), '每只宠物都有自己的家');
  for (const k of Object.keys(MAIL.cities)) art(`mail/${k}.webp`);
  for (const [k, part] of Object.entries(WEAR)) { art(`mail/wear-${k}.webp`); if (part === 'b') for (const p of Object.keys(PET)) art(`pets/wear/${p}-${k}.webp`); }
  for (const l of ['en', 'zh', 'zh-Hant', 'es']) {
    const x = JSON.parse(fs.readFileSync(new URL(`i18n/mail/${l}.json`, dir)));
    assert.deepEqual(Object.keys(x.cities).sort(), Object.keys(MAIL.cities).sort()); assert.ok(Object.values(x.cities).every((v) => v.length === 4 && v.every(Boolean)));
    for (const k of [...Object.keys(MAIL.friends), 'santa', 'lion', 'fu', 'heart', 'night', 'moon', 'party']) assert.ok(x.friends[k], l + k);
    assert.deepEqual(Object.keys(x.gifts).sort(), Object.keys(MAIL.gifts).sort()); assert.equal(x.moods.length, MOODS); assert.ok(x.moods.every((m) => m[0] && (!m[1] || m[2])));
    for (const g of ['fish', 'bird', 'scale']) for (const [k, v] of Object.entries(x.alt[g])) { const [c, i] = k.split('.'); assert.ok(v && (x.cities[c]?.[i] || x.friends[k] || x.moods[k.slice(1)]), `${l} ${g} ${k}`); }
    for (const k of ['london.3', 'taipei.3', 'moscow.3', 'mumbai.3']) assert.ok(x.alt.fish[k] && x.alt.bird[k] && x.alt.scale[k], '鱼、鸟、龟没有毛和耳朵');
  }
});

test('什么时候回来、节日前后七天、怎么抽信', () => {
  assert.deepEqual([backAt('2026-12-31', 9, 0), backAt('2026-12-31', 14, 0), backAt('2026-12-31', 20, 3)].map((x) => [x.month, x.day, x.hour]), [[12, 31, 18], [1, 1, 8], [1, 3, 18]]);
  const H = { christmas: '12-25', lunar: ['2027-02-06'], halloween: '10-31' };
  assert.deepEqual([festOn('2027-01-01', H), festOn('2027-01-02', H), festOn('2027-01-31', H), festOn('2026-10-24', H)], [['santa'], [], ['lion', 'fu'], ['night']]);
  const rank = Object.keys(MAIL.cities), had = []; let fest = 0;
  for (let i = 0; i < 130; i++) {
    const x = nextLetter({ had, rank, fest: i > 9 && i < 40 ? ['santa'] : [], since: '' });
    if (!i) assert.ok(x.days === 0 && x.kind !== 'mood', '第一趟不走远');
    if (x.kind === 'mood') assert.ok(x.days >= 2);
    if (x.kind === 'city') { const at = rank.indexOf(x.ref); assert.ok(at < 30 || at >= 65); assert.equal(x.low, at >= 65 ? 1 : 0); }
    if (x.gift === 'santa') fest++; else if (had.length < 60) assert.ok(!had.some((r) => r.kind === x.kind && r.ref === x.ref && r.gift === x.gift), '没收过的先来');
    had.unshift({ ...x, clover: 1, left_at: '2026-12-20T00:00:00Z' });
    assert.ok(!(had.length > 2 && had[0].kind === had[1].kind && had[1].kind === had[2].kind), '不连着三封一样');
  }
  assert.equal(fest, 1, '节日的那件一定收得到，只收一次');
});

test('走一遍：送的明信片 → 四叶草 → 出门 → 收信 → 戴上 → 注销', async () => {
  const { c, uid, mail } = await join(other);
  let m = await mail();
  assert.deepEqual([m.letters.length, m.letters[0].read, m.letters[0].first, m.clovers, m.trip], [1, false, true, 0, null]);
  assert.ok(!('ref' in m.letters[0]), '没拆的不说是什么'); assert.equal((await mail()).letters.length, 1, '只送一次');
  const first = (await c('POST', `/api/petmail/${m.letters[0].id}/read`)).data.letter; assert.deepEqual([first.kind, first.low], ['city', false]);
  assert.equal((await c('POST', '/api/petmail/go')).data.error, 'need_clover');
  assert.equal((await deeds(c, 4)).data.pouch.ready, 'deed', '同一棵四叶草也换福袋');
  assert.equal((await mail()).clovers, 1);
  const go = (await c('POST', '/api/petmail/go')).data; assert.ok(go.trip.back > new Date().toISOString() && !go.far); assert.deepEqual([go.clovers, Object.keys(go.trip)], [0, ['back']]);
  assert.equal((await c('POST', '/api/petmail/go')).data.error, 'away');
  const id = db.get('SELECT MAX(id) id FROM pet_mail WHERE user_id = ?', uid).id; assert.equal((await c('POST', `/api/petmail/${id}/read`)).status, 404, '还没回来不能拆');
  const deed = (await c('GET', '/api/deeds')).data.list[0].id; assert.equal((await c('DELETE', '/api/deeds/' + deed)).status, 400, '用掉的叶子不能删');
  home(uid); m = await mail(); assert.equal(m.letters.filter((x) => !x.read).length, 1);
  // 穿戴：收到并拆开的才能戴；头上、身上各一件；旧信里还是当天的样子
  assert.equal((await c('POST', '/api/petmail/wear', { k: 'straw', on: true })).status, 400);
  db.run("UPDATE pet_mail SET kind = 'friend', ref = '乙卯', gift = 'straw' WHERE id = ?", id); await c('POST', `/api/petmail/${id}/read`);
  // writing back: one of three lines, once; a postcard from a city has nobody to answer
  assert.equal((await c('POST', `/api/petmail/${id}/reply`, { n: 3 })).status, 400); assert.equal((await c('POST', `/api/petmail/${first.id}/reply`, { n: 0 })).status, 404);
  assert.equal((await c('POST', `/api/petmail/${id}/reply`, { n: 1 })).data.letter.reply, 1); assert.equal((await c('POST', `/api/petmail/${id}/reply`, { n: 2 })).data.letter.reply, 1);
  const w = (await c('POST', '/api/petmail/wear', { k: 'straw', on: true, letter: id })).data;
  assert.deepEqual([w.wear, w.pet.wear, w.letters.find((x) => x.id === id).w, w.letters.find((x) => x.id === first.id).w], [{ h: 'straw', b: null }, { h: 'straw', b: null }, { h: 'straw', b: null }, { h: null, b: null }]);
  assert.equal((await c('GET', '/api/me')).data.pet.wear.h, 'straw');
  assert.equal((await c('POST', '/api/petmail/wear', { k: 'constructor', on: true })).status, 400);
  assert.equal((await c('POST', '/api/petmail/wear', { k: 'straw', on: false })).data.wear.h, null);
  // 别人的信拆不了
  const b = await join(other); assert.equal((await b.c('POST', `/api/petmail/${id}/read`)).status, 404);
  assert.equal((await c('POST', '/api/me/delete', { password: '12345678' })).status, 200); assert.equal(db.get('SELECT COUNT(*) n FROM pet_mail WHERE user_id = ?', uid).n, 0);
});

test('一次记 8 件是两棵：福袋这周一个、下周一个，出门能走两趟', async () => {
  const { c, uid, mail } = await join(other); await mail(); await deeds(c, 8);
  assert.equal((await mail()).clovers, 2);
  assert.equal((await c('POST', '/api/pouches/open')).status, 200); assert.equal((await c('POST', '/api/pouches/open')).status, 409, '每周最多一个');
  db.run("UPDATE pouch_grants SET week = date(week, '-7 days'), created_at = '2020-01-01' WHERE user_id = ?", uid); db.run("UPDATE amulets SET created_at = '2020-01-01' WHERE user_id = ?", uid);
  assert.equal((await c('GET', '/api/luck')).data.pouch.ready, 'deed', '多出来的一棵算到下一周');
  for (let i = 0; i < 2; i++) { assert.equal((await c('POST', '/api/petmail/go')).status, 200); home(uid); }
  assert.equal((await c('POST', '/api/petmail/go')).data.error, 'need_clover');
});

test('生日前后直接收到生日帽，只收一次；第一张明信片拆开以后才有', async () => {
  const { c, mail } = await join('1990-' + bjDay().slice(5)); let m = await mail(); assert.equal(m.letters.length, 1);
  await c('POST', `/api/petmail/${m.letters[0].id}/read`); m = await mail(); assert.equal(m.letters.length, 2);
  const hat = m.letters.find((x) => !x.read); assert.equal((await c('POST', `/api/petmail/${hat.id}/read`)).data.letter.gift, 'party'); assert.equal((await mail()).letters.length, 2);
});
