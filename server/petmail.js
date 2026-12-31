// 宠物信箱：小伙伴吃一棵四叶草（4 件善事长一棵，和每周福袋共用同一棵，见 app.js leavesHave）出一趟门，带一封信回来。
// 信有三种，出门时随机定好，回来之前不告诉页面：城市明信片（按八字最合的 30 座、最不合的 10 座）、遇见的朋友（60 个日柱各一位，各送一样礼物）、只写心情的信。
// 名单在 public/us/i18n/mail/base.json（前后端共用），信里的话在同目录各语言的文件里；这里只存「哪一封」。
import fs from 'node:fs';
import crypto from 'node:crypto';
import { wallToUtc } from './solar.js';

export const MAIL = JSON.parse(fs.readFileSync(new URL('../public/us/i18n/mail/base.json', import.meta.url), 'utf8'));
export const MOODS = 30, BEST = 30, WORST = 10;
// 穿戴：h 戴在头上，b 围在身上。前四样是朋友平常送的；后面几样只在节日前后几天有机会收到，生日帽在生日前后直接送到
export const WEAR = { straw: 'h', bow: 'h', silk: 'b', rain: 'b', santa: 'h', lion: 'h', fu: 'b', heart: 'h', night: 'b', moon: 'h', party: 'h' };
const FEST = { christmas: ['santa'], lunar: ['lion', 'fu'], valentine: ['heart'], halloween: ['night'], midautumn: ['moon'] };
const FEST_DAYS = 7, FEST_ODDS = 30, BDAY_DAYS = 3;
const GZ = Object.keys(MAIL.friends), CITIES = Object.keys(MAIL.cities);
const rnd = (n) => crypto.randomInt(n), any = (a) => a[rnd(a.length)];
const dayAdd = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const gap = (a, b) => Math.round((Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 86400000);

// 什么时候回来（当地时间）：下午 2 点前出门，当天 18 点；晚了就第二天早上 8 点；走得远的，几天后的 18 点
export function backAt(day, hour, days) {
  const late = !days && hour >= 14, d = dayAdd(day, days || (late ? 1 : 0)), [year, month, dd] = d.split('-').map(Number);
  return { year, month, day: dd, hour: late ? 8 : 18, minute: 0 };
}
// 这一天前后几天有没有节日，有的话是哪几样穿戴
export function festOn(day, dates) {
  const y = +day.slice(0, 4);
  for (const [k, items] of Object.entries(FEST)) {
    const d = dates[k] || [], all = Array.isArray(d) ? d : [y - 1, y, y + 1].map((v) => `${v}-${d}`);
    if (all.some((x) => Math.abs(gap(x, day)) <= FEST_DAYS)) return items;
  }
  return [];
}
// 下一封写什么。had：这个人收过的（新的在前）；rank：75 座城市按合不合排好的
export function nextLetter({ had, rank, fest = [], since = '' }) {
  const own = had.filter((r) => r.clover), last = (kind, n) => had.filter((r) => r.kind === kind).slice(0, n).map((r) => r.ref);
  // 没收过的先来；全收过一轮了，就从最近没出现的里再抽
  const left = (kind, all, got) => { const x = all.filter((k) => !got.has(k)); return x.length ? x : all.filter((k) => !last(kind, 10).includes(k)); };
  const pools = {
    city: left('city', [...rank.slice(0, BEST), ...rank.slice(-WORST)], new Set(had.filter((r) => r.kind === 'city').map((r) => r.ref))),
    friend: left('friend', GZ, new Set(had.filter((r) => r.kind === 'friend' && r.gift === MAIL.friends[r.ref]?.[1]).map((r) => r.ref))),
    mood: left('mood', Array.from({ length: MOODS }, (_, i) => String(i)), new Set(had.filter((r) => r.kind === 'mood').map((r) => r.ref))),
  };
  // 三种混着来，不连着三封都一样；第一次自己送它出门，当天（或第二天早上）就回来，不写心情信
  const odds = { city: 42, friend: 40, mood: own.length ? 18 : 0 };
  if (had.length >= 2 && had[0].kind === had[1].kind) odds[had[0].kind] = 0;
  let r = rnd(odds.city + odds.friend + odds.mood);
  const kind = Object.keys(odds).find((k) => (r -= odds[k]) < 0), ref = any(pools[kind]);
  const days = !own.length ? 0 : kind === 'mood' || rnd(100) < 20 ? 2 + rnd(2) : 0;
  let gift = kind === 'friend' ? MAIL.friends[ref][1] : null;
  if (kind === 'friend' && fest.length) {
    const want = fest.filter((g) => !had.some((x) => x.gift === g)), miss = had.filter((x) => x.kind === 'friend' && x.left_at >= since && !fest.includes(x.gift)).length;
    if (want.length && (miss >= 2 || rnd(100) < FEST_ODDS)) gift = any(want);
  }
  return { kind, ref, days, gift, low: kind === 'city' && rank.indexOf(ref) >= rank.length - WORST ? 1 : 0 };
}

export function registerPetMail({ route, db, requireUser, HttpError, bad, bjDay, tzNow, nowIso, leaves, rankFor, holidays, petFor, limit }) {
  const user = (req) => { const u = requireUser(req); if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' }); return u; };
  const rows = (u) => db.all('SELECT * FROM pet_mail WHERE user_id = ? ORDER BY back_at DESC, id DESC', u.id);
  const wearOf = (u) => ({ h: u.pet_head || null, b: u.pet_body || null });
  const add = (u, x) => db.run('INSERT INTO pet_mail(user_id, kind, ref, low, gift, clover, first, wear_h, wear_b, left_at, back_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    u.id, x.kind, x.ref, x.low || 0, x.gift || null, x.clover || 0, x.first || 0, u.pet_head || null, u.pet_body || null, nowIso(), x.back || nowIso());
  const open = (r) => ({ id: r.id, kind: r.kind, ref: r.kind === 'mood' ? Number(r.ref) : r.ref, low: !!r.low, gift: r.gift, at: r.back_at, read: true, reply: r.reply ?? null, w: { h: r.wear_h, b: r.wear_b } });
  // 生日前后几天，朋友们直接寄来一顶生日帽（只寄一次；拆过第一张明信片以后才有）
  function birthday(u, had) {
    if (!had.some((r) => r.read_at) || had.some((r) => r.gift === 'party')) return false;
    const day = bjDay(), md = u.birth_date.slice(5), y = +day.slice(0, 4);
    if (![y - 1, y, y + 1].some((v) => Math.abs(gap(`${v}-${md === '02-29' ? '02-28' : md}`, day)) <= BDAY_DAYS)) return false;
    add(u, { kind: 'friend', ref: any(GZ), gift: 'party' });
    return true;
  }
  function state(u, req) {
    let had = rows(u);
    if (!had.length) { add(u, { kind: 'city', ref: any(rankFor(u, req).slice(0, 10)), first: 1 }); had = rows(u); } // 第一次来：先送一张明信片，再讲四叶草
    else if (birthday(u, had)) had = rows(u);
    const now = nowIso(), trip = had.find((r) => r.back_at > now), v = leaves(u);
    return {
      trip: trip ? { back: trip.back_at } : null, per: v.per, leaves: v.n, clovers: v.trips, wear: wearOf(u),
      letters: had.filter((r) => r.back_at <= now).map((r) => (r.read_at ? open(r) : { id: r.id, at: r.back_at, read: false, first: !!r.first })), // 没拆的不说是什么
    };
  }
  route('GET', '/api/petmail', async ({ req }) => state(user(req), req));
  // 送它出门：吃掉一棵四叶草
  route('POST', '/api/petmail/go', async ({ req }) => {
    const u = user(req), had = rows(u), now = nowIso(), day = bjDay();
    if (had.some((r) => r.back_at > now)) throw new HttpError(409, '它还在外面', { error: 'away' });
    if (leaves(u).trips < 1) throw new HttpError(409, '四叶草还没长齐', { error: 'need_clover' });
    const x = nextLetter({ had, rank: rankFor(u, req), fest: festOn(day, holidays), since: new Date(Date.now() - 2 * FEST_DAYS * 86400000).toISOString() });
    const tz = tzNow(), hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
    add(u, { ...x, clover: 1, back: new Date(wallToUtc(backAt(day, hour, x.days), tz)).toISOString() });
    return { ...state(u, req), far: x.days > 0 };
  });
  route('POST', '/api/petmail/:id/read', async ({ req, params }) => {
    const u = user(req), r = db.get('SELECT * FROM pet_mail WHERE id = ? AND user_id = ? AND back_at <= ?', Number(params.id), u.id, nowIso());
    if (!r) throw new HttpError(404, '没有这封信');
    db.run('UPDATE pet_mail SET read_at = ? WHERE id = ? AND read_at IS NULL', nowIso(), r.id);
    return { letter: open(r) };
  });
  // 回信：三句里挑一句，每封只回一次。城市明信片没有谁可回
  route('POST', '/api/petmail/:id/reply', async ({ req, params, body }) => {
    const u = user(req), r = db.get("SELECT * FROM pet_mail WHERE id = ? AND user_id = ? AND read_at IS NOT NULL AND kind != 'city'", Number(params.id), u.id);
    if (!r) throw new HttpError(404, '没有这封信');
    if (![0, 1, 2].includes(body.n)) throw bad('没有这一句');
    db.run('UPDATE pet_mail SET reply = ? WHERE id = ? AND reply IS NULL', body.n, r.id);
    return { letter: open(db.get('SELECT * FROM pet_mail WHERE id = ?', r.id)) };
  });
  // 穿戴：只能用收到过的。letter：从哪封信里直接戴上的，那封信的照片也跟着戴上
  route('POST', '/api/petmail/wear', async ({ req, body }) => {
    const u = user(req), k = String(body.k || ''), col = Object.hasOwn(WEAR, k) && (WEAR[k] === 'h' ? 'pet_head' : 'pet_body');
    if (!col) throw bad('没有这件');
    if (!limit('wear:' + u.id, 300, 86400000)) throw new HttpError(429, '今天换得够多了，明天再来吧');
    if (!db.get('SELECT 1 x FROM pet_mail WHERE user_id = ? AND gift = ? AND read_at IS NOT NULL', u.id, k)) throw bad('还没收到这件');
    db.run(`UPDATE users SET ${col} = ? WHERE id = ?`, body.on ? k : null, u.id);
    if (body.letter) db.run(`UPDATE pet_mail SET ${WEAR[k] === 'h' ? 'wear_h' : 'wear_b'} = ? WHERE id = ? AND user_id = ? AND gift = ?`, body.on ? k : null, Number(body.letter), u.id, k);
    const v = db.get('SELECT * FROM users WHERE id = ?', u.id);
    return { ...state(v, req), pet: petFor(v) };
  });
}
