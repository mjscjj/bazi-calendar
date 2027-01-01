// 流日历服务端：账号、资料、日历（服务端排盘）、计划、免费次数、月度会员与支付宝、反馈、管理后台。
import http from 'node:http';
import { AsyncLocalStorage } from 'node:async_hooks';
import { registerUsSite, ageOf, LANG_CODES, makeMailer } from './us-site.js';
import { appStoreIdOf, appStoreUrl } from './us-seo.js';
import { siteBuild, makeStoreVersion } from './app-version.js';
import { registerOAuth } from './oauth.js';
import { legal, LEGAL_UPDATED } from '../public/us/js/legal.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import qrcode from 'qrcode-generator';
import { chart, shishen, calendar, dayOut, levelFor, almanac, lunarToSolar, solarToLunar, lunarMonths, termOf, termSpan, jieqiOn, ZHI, WX, dayGz } from './engine.js';
import { makeSettings } from './settings.js';
import { loadContent, makeContent } from './content.js';
import { searchCities, cityByName, resolveBirth } from './solar.js';
import { pickDays, fitsDay } from './pick.js';
import { makeMonth } from './month.js';
import { luckyPlaces, teaser, placeById, placeForZone, placeOut, searchPlaces, cityMatch, matchTeaser, dirsOf, advisable, IDEAS, cityGuide } from './lucky-map.js';
import { buildIcs, dayEvent } from './ics.js';
import { adminStats } from './stats.js';
import { visitorStats, testIps, ownIds, purgeVisitLogs } from './visitors.js';
import { adsReport, addSpend, importCsv, addCreators, saveVideo, removeVideo, saveUserSource, validTz } from './ads.js';
import { makeMeihua, momentOf } from './meihua.js';
import { castAdvice } from './casting.js';
import { makeAi, checkReading, checkFollow, checkLines, makeLinesWriter } from './ai.js';
import { makeChat, usContent, hourText } from './chat.js';
import { appleIAP } from './apple-iap.js';
import { registerNames } from './names.js';
import { registerReport, KIND as REPORT } from './report.js';
import { registerHome } from './home.js';
import { petOf } from './pet.js';
import { registerPet } from './pet.js';
import { registerPetMail, MAIL } from './petmail.js';
import { registerStory } from './story.js';
import { registerWear } from './wear.js';
import { makeLotReader } from './lot-reading.js';
import { parseIcs, fetchIcs, normalizeUrl, makeUrlBox } from './extcal.js';
import { THEME, bestHours, hhShort } from '../public/js/data.js';

const PUBLIC_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public');
const DEMO_BIRTH = { date: '1990-10-19', time: '10:00', gender: '女' };
const DEMO_NAME = '小满';
const FEEDBACK_TYPES = ['问题', '建议', '付款问题', '其他'];
const SESSION_DAYS = 30;
const ADMIN_SESSION_HOURS = 12;
const ORDER_MINUTES = 10;

// ---------- 小工具 ----------
const nowIso = () => new Date().toISOString();
const addMs = (iso, ms) => new Date(new Date(iso).getTime() + ms).toISOString();
const DAY_MS = 86400000;
// 北京时间的日期 YYYY-MM-DD
// 「今天」按北京时间切；美国版用 DAY_TZ（如 America/Chicago）按当地时间切
// 美国版再细一层：浏览器每次请求带 X-TZ（自己的时区），这一次请求里的「今天」按它算
const dayFmt = (tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
const DAY_FMT = process.env.DAY_TZ ? dayFmt(process.env.DAY_TZ) : null;
// 时区名交给 Intl 判断（Asia/Kolkata、UTC 这类别名也认）；只缓存合法的，乱填的头不缓存也不生效
const reqTz = new AsyncLocalStorage(), TZ_FMTS = new Map();
export function tzFmt(tz) {
  if (!tz || typeof tz !== 'string' || tz.length > 64) return null;
  if (TZ_FMTS.has(tz)) return TZ_FMTS.get(tz);
  let f; try { f = dayFmt(tz); } catch { return null; }
  if (TZ_FMTS.size < 1000) TZ_FMTS.set(tz, f);
  return f;
}
export const bjDay = (d = new Date()) => { const f = tzFmt(reqTz.getStore()) || DAY_FMT; return f ? f.format(d) : new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 10); };
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const randToken = () => crypto.randomBytes(32).toString('base64url');
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randCode = (n) => Array.from(crypto.randomBytes(n), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
// 计划日期统一存成不补零的「2026-12-9」（和月历格子的写法一致）
const planDate = (s) => { const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || '')); return m ? `${+m[1]}-${+m[2]}-${+m[3]}` : null; };
const planUtc = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };

class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
const bad = (msg) => new HttpError(400, msg);

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
export function checkPassword(pw, stored) {
  const [kind, salt, hash] = String(stored).split('$');
  if (kind !== 'scrypt') return false;
  const want = Buffer.from(hash, 'base64');
  const got = crypto.scryptSync(pw, Buffer.from(salt, 'base64'), want.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(want, got);
}

function rateLimiter() {
  const hits = new Map();
  return (key, limit, windowMs) => {
    const t = Date.now();
    const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
    if (arr.length >= limit) { hits.set(key, arr); return false; }
    arr.push(t); hits.set(key, arr);
    if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || t - v[v.length - 1] > windowMs) hits.delete(k);
    return true;
  };
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

async function readBody(req, limit = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new HttpError(413, '内容太长');
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const str = (v, max, name) => {
  const s = String(v ?? '').trim();
  if (s.length > max) throw bad(`${name}不能超过 ${max} 个字`);
  return s;
};

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

// ---------- 应用 ----------
export function createApp({ db, verifyApple, alipay, gumroad = null, env = process.env, log = console, content, ai, tiktokAds = null, fetch: fetchImpl = globalThis.fetch }) {
  const settings = makeSettings(db);
  const C = content || makeContent(loadContent());
  const M = makeMeihua(C.ask);
  const AI = ai || makeAi(env, log);
  const BASE = (env.BASE_PATH || '/bazi').replace(/\/$/, '');
  const US_ROOT = !BASE && env.US_EDITION === '1';
  // Only this site owns the App Store record. Never accept US receipts on the separate SG database.
  const apple = US_ROOT && env.PUBLIC_URL?.replace(/\/$/, '') === 'https://flowday.mindflow.zone'
    ? appleIAP({ db, HttpError, verifyApple }) : null;
  // In-app purchase is for the app versions submitted with it (1.0.6 build 13 on; they say FlowDayCamera in the user agent).
  // 1.0.5 went on sale as a free app without it, so it keeps showing nothing for sale.
  const applePurchases = (req) => !!apple && env.PAY_OFF !== '1' && env.APPLE_IAP_ENABLED === '1' && /FlowDayCamera/.test(req.headers['user-agent'] || '');
  const COOKIE_SECURE = env.COOKIE_SECURE !== '0';
  const limit = rateLimiter();
  const chatOn = env.CHAT_AI === 'fake' || (env.CHAT_AI === 'openai' && !!env.OPENAI_API_KEY);

  // ----- 会话 -----
  function setCookie(res, name, value, maxAgeSec, sameSite = 'Lax') {
    const none = sameSite === 'None' && COOKIE_SECURE; // SameSite=None 必须带 Secure，本地 http 退回 Lax
    const parts = [`${name}=${value}`, `Path=${BASE || '/'}`, 'HttpOnly', `SameSite=${none ? 'None' : 'Lax'}`, `Max-Age=${maxAgeSec}`];
    if (COOKIE_SECURE) parts.push('Secure');
    const prev = res.getHeader('Set-Cookie') || [];
    res.setHeader('Set-Cookie', [...prev, parts.join('; ')]);
  }
  function newSession(res, kind, userId) {
    const token = randToken();
    const hours = kind === 'admin' ? ADMIN_SESSION_HOURS : SESSION_DAYS * 24;
    db.run('INSERT INTO sessions(token_hash, kind, user_id, created_at, expires_at) VALUES(?,?,?,?,?)', sha256(token), kind, userId ?? null, nowIso(), addMs(nowIso(), hours * 3600000));
    setCookie(res, kind === 'admin' ? 'lrl_admin' : 'lrl_sid', token, hours * 3600);
  }
  function sessionOf(req, kind) {
    const token = parseCookies(req)[kind === 'admin' ? 'lrl_admin' : 'lrl_sid'];
    if (!token) return null;
    const s = db.get('SELECT * FROM sessions WHERE token_hash = ? AND kind = ?', sha256(token), kind);
    if (!s || s.expires_at < nowIso()) return null;
    return { ...s, token };
  }
  function currentUser(req) {
    const s = sessionOf(req, 'user');
    if (!s) return null;
    const u = db.get('SELECT * FROM users WHERE id = ?', s.user_id);
    if (!u || u.status !== 'active') return null;
    return apple ? apple.attach(u, s) : u;
  }
  function requireUser(req) {
    const u = currentUser(req);
    if (!u) throw new HttpError(401, '请先登录');
    // Another tab may have changed the session while this tab still has a draft.
    if (req.headers['x-flowday-user'] && req.headers['x-flowday-user'] !== String(u.id)) {
      throw new HttpError(409, 'Account changed. Please reload.', { error: 'account_changed' });
    }
    return u;
  }
  function requireAdmin(req) {
    if (!sessionOf(req, 'admin')) throw new HttpError(401, '请先登录后台');
  }

  // ----- 免费次数与会员 -----
  function access(u) {
    // 美国版测试期：MEMBER_FOR_ALL=1 时人人都是会员、功能全开；自己付费开的会员照样记着到期日，会员页显示
    if (env.MEMBER_FOR_ALL === '1') {
      const paid = u?.member_until && u.member_until > nowIso() ? u.member_until : null;
      return { mode: 'member', memberUntil: paid, daysLeft: paid ? Math.ceil((new Date(paid) - Date.now()) / DAY_MS) : null, beta: true };
    }
    const today = bjDay();
    const until = u.member_until;
    if (until && until > nowIso()) {
      return { mode: 'member', memberUntil: until, daysLeft: Math.ceil((new Date(until) - Date.now()) / DAY_MS) };
    }
    const freeLimit = settings.int('free_uses');
    const used = db.get('SELECT COUNT(*) n FROM usage_days WHERE user_id = ?', u.id).n;
    const todayCounted = !!db.get('SELECT 1 x FROM usage_days WHERE user_id = ? AND day = ?', u.id, today);
    const allowed = todayCounted || used < freeLimit;
    const usedAfter = todayCounted ? used : (allowed ? used + 1 : used);
    return {
      mode: allowed ? 'free' : 'blocked', freeLimit, freeUsed: usedAfter,
      remaining: Math.max(0, freeLimit - usedAfter), expired: !!until,
      memberUntil: until || null,
    };
  }
  // ----- 付费功能（中文名，以及以后的朋友深读、多问的签、节气画）-----
  // 这些功能需要实付会员或单买。currentUser 在请求内合并 Apple 权益，原有网页购买的到期日独立保留。
  const GAN_ORDER = '甲乙丙丁戊己庚辛壬癸';
  const paidPlus = (u) => !!(u?.member_until && u.member_until > nowIso());
  const unlocked = (u, kind) => (kind === 'name' && u.iap?.name) || !!db.get('SELECT 1 x FROM unlocks WHERE user_id = ? AND kind = ?', u.id, kind);
  // source：member（会员含的）/ order（单买，orderNo 是订单号）。单买的解锁不收回
  function grantUnlock(userId, kind, source, orderNo) {
    if (db.get('SELECT 1 x FROM unlocks WHERE user_id = ? AND kind = ?', userId, kind)) return false;
    db.run('INSERT INTO unlocks(user_id, kind, source, order_no, created_at) VALUES(?,?,?,?,?)', userId, kind, source, orderNo || null, nowIso());
    return true;
  }
  // 年付会员含一个中文名（按月付的、邀请送的天数不含）：一年内付过一整年的，或 Apple 年订阅生效中（见 apple-iap.js 的 claimAppleName）
  const yearlyPlus = (u) => paidPlus(u) && (!!u.claimAppleName || !!db.get("SELECT 1 x FROM orders WHERE user_id = ? AND product = 'member' AND status = 'paid' AND days >= 365 AND paid_at > ?", u.id, addMs(nowIso(), -366 * DAY_MS)));
  // 单买一次的价格（页面显示用）：Gumroad 美元、支付宝人民币，这份网站没有的、或付款关闭时是 null；member：年付会员含这一项、现在就能用
  const onceOffer = (u, kind) => {
    const off = env.PAY_OFF === '1';
    return {
      member: yearlyPlus(u),
      gumroad: !off && gumroad?.once?.[kind] ? gumroad.once[kind].cents : null,
      alipay: !off && alipay ? settings.int(kind === REPORT ? 'report_price_cents' : `${kind}_price_cents`) : null,
      membership: !off && !!(alipay || gumroad), // 能不能开会员（年付含一个中文名）
    };
  };
  // 记下今天用过（免费次数按天算）；返回是不是今天第一次
  function recordUse(u) {
    return db.run('INSERT OR IGNORE INTO usage_days(user_id, day, created_at) VALUES(?,?,?)', u.id, bjDay(), nowIso()).changes > 0;
  }
  // 记下今天打开过（陪伴天数、连续天数、撕日历用，和会员、免费次数无关）；返回是不是今天第一次
  function recordOpen(u) {
    return db.run('INSERT OR IGNORE INTO open_days(user_id, day, created_at) VALUES(?,?,?)', u.id, bjDay(), nowIso()).changes > 0;
  }
  // 会员顺延：没过期从到期日往后加，过期了从现在加
  function addMemberDays(userId, days) {
    const t = nowIso();
    const u = db.get('SELECT member_until FROM users WHERE id = ?', userId);
    const base = u.member_until && u.member_until > t ? u.member_until : t;
    const until = addMs(base, days * DAY_MS);
    db.run('UPDATE users SET member_until = ? WHERE id = ?', until, userId);
    return until;
  }

  // ----- 邀请 -----
  function newInviteCode() {
    for (;;) { const c = randCode(5); if (!db.get('SELECT 1 x FROM users WHERE invite_code = ?', c)) return c; }
  }
  function inviteCodeOf(u) {
    if (u.invite_code) return u.invite_code;
    const c = newInviteCode();
    db.run('UPDATE users SET invite_code = ? WHERE id = ?', c, u.id);
    return c;
  }
  // 注册时带了邀请码：记一条待生效的邀请。同一台设备注册的第二个被邀请账号、或邀请人自己的设备，不发奖励
  function linkInvite(uid, code, anonId) {
    const c = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{5}$/.test(c)) return;
    const inviter = db.get('SELECT id FROM users WHERE invite_code = ?', c);
    if (!inviter || inviter.id === uid) return;
    const anon = String(anonId || '').slice(0, 64);
    const sameDevice = anon && (db.get('SELECT 1 x FROM invites WHERE anon_id = ?', anon) || db.get('SELECT 1 x FROM events WHERE user_id = ? AND anon_id = ? LIMIT 1', inviter.id, anon));
    db.run('INSERT OR IGNORE INTO invites(inviter_id, invitee_id, anon_id, status, created_at) VALUES(?,?,?,?,?)', inviter.id, uid, anon, sameDevice ? 'blocked' : 'pending', nowIso());
    if (anon) db.run('DELETE FROM invite_views WHERE inviter_id = ? AND anon_id = ?', inviter.id, anon); // 注册了，就是真正的朋友
  }
  // 已有账号的人从朋友的邀请链接进来（登录着打开，或者打开后再登录）：两人连成朋友（不算邀请奖励），
  // 这台设备之前以访客身份打开留下的「有朋友打开了你的链接」也删掉。返回邀请人，链接无效或是自己的返回 null
  function connectFriend(uid, code, anonId) {
    const f = db.get("SELECT * FROM users WHERE invite_code = ? AND status = 'active'", String(code || '').trim().toUpperCase());
    if (!f || f.id === uid) return null;
    db.run('INSERT OR IGNORE INTO friend_links(a, b, created_at) VALUES(?,?,?)', Math.min(uid, f.id), Math.max(uid, f.id), nowIso());
    const anon = String(anonId || '').slice(0, 64);
    if (anon) db.run('DELETE FROM invite_views WHERE inviter_id = ? AND anon_id = ?', f.id, anon);
    return f;
  }
  // 被邀请人测完能量卡、并在第二天再次打开：双方各加天数；邀请人每月封顶，超过的只给被邀请人
  function activateInvite(u) {
    const inv = db.get("SELECT * FROM invites WHERE invitee_id = ? AND status = 'pending'", u.id);
    if (!inv || !u.birth_date) return;
    if (db.get('SELECT COUNT(*) n FROM usage_days WHERE user_id = ?', u.id).n < 2) return;
    const days = settings.int('invite_days'), cap = settings.int('invite_cap');
    db.tx(() => {
      const monthStart = new Date(Date.parse(bjDay().slice(0, 8) + '01T00:00:00+08:00')).toISOString();
      const used = db.get("SELECT COUNT(*) n FROM invites WHERE inviter_id = ? AND status = 'done' AND done_at >= ?", inv.inviter_id, monthStart).n;
      const status = used < cap ? 'done' : 'capped';
      addMemberDays(u.id, days);
      if (status === 'done') addMemberDays(inv.inviter_id, days);
      db.run('UPDATE invites SET status = ?, done_at = ?, inviter_seen = ?, invitee_seen = 0 WHERE id = ?', status, nowIso(), status === 'done' ? 0 : 1, inv.id);
    });
  }
  const shownName = (x) => x.nickname || (x.username ? x.username.slice(0, 1) + '**' : '朋友');
  // 我看到的朋友的名字：我起的备注名在前，没起就是 TA 自己填的
  const notedName = (uid, fid) => db.get('SELECT name FROM friend_names WHERE user_id = ? AND friend_id = ?', uid, fid)?.name || '';
  const areFriends = (x, y) => x !== y && !!db.get(`SELECT 1 x FROM friend_links WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)
    UNION SELECT 1 FROM invites WHERE (inviter_id = ? AND invitee_id = ?) OR (inviter_id = ? AND invitee_id = ?)`, x, y, y, x, x, y, y, x);
  // 今天页的一次性消息：邀请生效
  function newsFor(u) {
    const out = [];
    const days = settings.int('invite_days');
    for (const r of db.all("SELECT i.id, u.nickname, u.username FROM invites i JOIN users u ON u.id = i.invitee_id WHERE i.inviter_id = ? AND i.inviter_seen = 0", u.id)) {
      out.push({ kind: 'invite_done', text: `${shownName(r)}加入了，你们各得 ${days} 天会员` });
      db.run('UPDATE invites SET inviter_seen = 1 WHERE id = ?', r.id);
    }
    const mine = db.get("SELECT i.id, u.nickname, u.username FROM invites i JOIN users u ON u.id = i.inviter_id WHERE i.invitee_id = ? AND i.invitee_seen = 0", u.id);
    if (mine) {
      out.push({ kind: 'invited_done', text: `你和${shownName(mine)}各得 ${days} 天会员，已经加到你的会员里` });
      db.run('UPDATE invites SET invitee_seen = 1 WHERE id = ?', mine.id);
    }
    return out;
  }

  // ----- 计划 -----
  // 带上那天对你是什么日子（按当前的出生信息现算）
  function plansOf(u, c) {
    return db.all('SELECT id, name, type, date, hour, reason, custom, done_at, created_at FROM plans WHERE user_id = ? ORDER BY id', u.id).map((r) => {
      const p = { ...r, custom: !!r.custom, done: !!r.done_at };
      if (!p.date || !c) return p;
      const [y, m, d] = p.date.split('-').map(Number);
      const x = dayOut(c, y, m, d, false);
      return { ...p, ssG: x.ssG, level: x.level, score: x.score };
    });
  }

  // ----- 每晚自评 -----
  const band = (v) => (v <= 2 ? 0 : v === 3 ? 1 : 2);
  // 本月自评：吻合几天；系统说顺的日子和说要留神的日子，你各自平均打了几分
  function rateMonth(u, date) {
    const rows = db.all('SELECT day, score, sys_level FROM ratings WHERE user_id = ? AND day LIKE ? ORDER BY day', u.id, date.slice(0, 7) + '-%');
    const avg = (list) => (list.length ? Math.round((list.reduce((a, r) => a + r.score, 0) / list.length) * 10) / 10 : null);
    const good = rows.filter((r) => r.sys_level >= 4), low = rows.filter((r) => r.sys_level <= 2);
    return {
      month: +date.slice(5, 7), rated: rows.length, match: rows.filter((r) => band(r.score) === band(r.sys_level)).length,
      good: { n: good.length, avg: avg(good) }, low: { n: low.length, avg: avg(low) },
      days: rows.map((r) => ({ d: +r.day.slice(8), ok: band(r.score) === band(r.sys_level) })),
    };
  }
  function rateInfo(u, c, date) {
    const [y, m, d] = date.split('-').map(Number);
    const yd = new Date(Date.UTC(y, m - 1, d) - DAY_MS).toISOString().slice(0, 10);
    // 只认自己打的分；心情推算出来的分数照样算进吻合度，但不算「你打过分了」
    const get = (day) => { const r = db.get("SELECT score FROM ratings WHERE user_id = ? AND day = ? AND src != 'mood'", u.id, day); return r ? r.score : null; };
    const note = (db.get('SELECT note FROM ratings WHERE user_id = ? AND day = ?', u.id, date) || {}).note || '';
    const usedYesterday = !!db.get('SELECT 1 x FROM usage_days WHERE user_id = ? AND day = ?', u.id, yd);
    let yday = null;
    if (usedYesterday && get(yd) == null) {
      const [a, b, e] = yd.split('-').map(Number);
      const x = dayOut(c, a, b, e, false);
      yday = { date: yd, level: x.level, score: x.score };
    }
    return { today: get(date), note, yesterday: yday, summary: rateMonth(u, date) };
  }

  // ----- 心情便签 -----
  // 一天可以贴好几张；每张的心情对应一个分数，当天的平均分写进 ratings（src = 'mood'），和系统的判断对照、后台吻合度都照旧
  const MK = C.moods;
  const moodKit = () => ({ max: MK.max_per_day, noteMax: MK.note_max, eventColor: MK.event_color, picksMax: MK.picks_max || 1, tags: MK.tags || [], moods: MK.moods.map(({ key, word, char, color, score }) => ({ key, word, char, color, score })), colors: MK.colors.map(({ key, name, light, dark }) => ({ key, name, light, dark })) });
  const jsonList = (v) => { try { const x = JSON.parse(v || '[]'); return Array.isArray(x) ? x : []; } catch { return []; } };
  // mood 是这张便签的第一个心情（月历、回顾按它上色）；extra 是同一次一起选的其余心情，tags 是「为什么」
  const moodOut = (r) => ({ id: r.id, day: r.day, mood: r.mood, moods: [r.mood, ...jsonList(r.extra)].filter(Boolean), tags: jsonList(r.tags), color: r.color, note: r.note, createdAt: r.created_at });
  const moodsOn = (u, day) => db.all('SELECT * FROM moods WHERE user_id = ? AND day = ? ORDER BY id', u.id, day).map(moodOut);
  // 给一周的每一天带上那天贴的心情
  function withMoods(u, strip) {
    const rows = db.all('SELECT * FROM moods WHERE user_id = ? AND day >= ? AND day <= ? ORDER BY id', u.id, strip.days[0].date, strip.days[6].date).map(moodOut);
    for (const x of strip.days) x.moods = rows.filter((r) => r.day === x.date);
    return strip;
  }
  function syncMoodRating(u, day) {
    const list = db.all('SELECT mood, extra FROM moods WHERE user_id = ? AND day = ?', u.id, day);
    // 只记了事情、没选心情的不算分；一张便签选了几个心情就都算进平均
    const scores = list.flatMap((r) => [r.mood, ...jsonList(r.extra)]).map((k) => (MK.moods.find((m) => m.key === k) || {}).score).filter(Boolean);
    if (!scores.length) { db.run("DELETE FROM ratings WHERE user_id = ? AND day = ? AND src = 'mood'", u.id, day); return; }
    const score = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const [y, m, d] = day.split('-').map(Number);
    const x = dayOut(chartOf(u), y, m, d, false);
    db.run(`INSERT INTO ratings(user_id, day, score, sys_score, sys_level, note, src, created_at) VALUES(?,?,?,?,?,'','mood',?)
      ON CONFLICT(user_id, day) DO UPDATE SET score = excluded.score, src = 'mood', created_at = excluded.created_at WHERE ratings.src = 'mood'`, u.id, day, score, x.score, x.level.k, nowIso());
  }

  // Only the real provider transmits data. Grants belong to one account and one purpose.
  const externalAI = env.CHAT_AI === 'openai' && !!env.OPENAI_API_KEY;
  const aiFeatures = ['chat', 'lot', 'recap', 'name', 'home', 'photo', 'story', 'report', ...(env.NAME_TTS === '0' ? [] : ['audio'])];
  const aiPermissions = (u) => {
    if (!externalAI) return null;
    const granted = new Set(db.all('SELECT feature FROM ai_permissions WHERE user_id = ?', u.id).map(r => r.feature));
    return Object.fromEntries(aiFeatures.map(key => [key, granted.has(key)]));
  };
  function canShare(u, key) {
    return !externalAI || !!db.get('SELECT 1 FROM ai_permissions WHERE user_id = ? AND feature = ?', u.id, key);
  }
  function requireSharing(u, key) {
    if (!canShare(u, key)) throw new HttpError(403, 'Review your AI permissions in Settings.', { error: 'ai_permission', feature: key });
  }
  const publicUser = (u) => ({
    aiPermissions: aiPermissions(u),
    id: u.id, username: u.username, nickname: u.nickname, bio: u.bio,
    birth: u.birth_date ? {
      date: u.birth_date, time: u.birth_time || null, gender: u.gender,
      cal: u.birth_cal || 'solar', lunar: solarToLunar(u.birth_date), city: u.birth_city || null, zhi: u.birth_zhi || null,
    } : null,
    lang: u.lang || null, proMode: !!u.pro_mode, xiOverride: u.xi_override ? JSON.parse(u.xi_override) : null, inviteCode: u.invite_code || null,
    createdAt: u.created_at, hasPassword: !!u.pass_hash,
  });
  const unreadCount = (u) => db.get("SELECT COUNT(*) n FROM feedback WHERE user_id = ? AND user_seen = 0", u.id).n;
  const priceInfo = () => ({ priceCents: settings.int('price_cents'), memberDays: settings.int('member_days'), inviteDays: settings.int('invite_days') });

  // ----- 订单 -----
  // 两种商品：月度会员（加天数）、特别款御守 1 枚（加次数）。支付宝订单名里不出现命理字样
  // 问事已经包含在会员里，不再单卖；以前下的问事订单付了款照样加次数
  const PRODUCT_NAME = { member: '月度会员', ask: '问事 1 次', amulet: '特别款御守', name: '中文名', [REPORT]: '年运报告' };
  const ONCE = ['name', REPORT]; // 一次性解锁的商品：付款后在 unlocks 记一条，退款收回
  const CREDIT_COL = { ask: 'ask_credits', amulet: 'amulet_credits' };
  function product(kind, plan) {
    if (kind === 'amulet') return { kind, amountCents: settings.int('amulet_price_cents'), days: 0, subject: 'MindFlow 特别款御守' };
    if (kind === 'name') return { kind, amountCents: settings.int('name_price_cents'), days: 0, subject: 'Flow Day 中文名' };
    if (kind === REPORT) return { kind, amountCents: settings.int('report_price_cents'), days: 0, subject: 'Flow Day 年度报告' };
    // 支付宝会员两档：月度（30 天）、年度（365 天），都是一次付清、不自动续费
    if (plan === 'yearly') return { kind: 'member', amountCents: settings.int('year_price_cents'), days: 365, subject: settings.get('year_order_subject') };
    return { kind: 'member', amountCents: settings.int('price_cents'), days: settings.int('member_days'), subject: settings.get('order_subject') };
  }
  function grant(outTradeNo, { tradeNo, buyer, amount, raw }) {
    return db.tx(() => {
      const o = db.get('SELECT * FROM orders WHERE out_trade_no = ?', outTradeNo);
      if (!o) return null;
      if (o.status === 'paid' || o.status === 'refunded') return o;
      if (amount != null && Math.round(parseFloat(amount) * 100) !== o.amount_cents) {
        log.error(`[pay] 金额不符 ${outTradeNo} ${amount} != ${o.amount_cents}`);
        return o;
      }
      const t = nowIso();
      db.run("UPDATE orders SET status='paid', paid_at=?, trade_no=?, buyer=?, notify_raw=COALESCE(?, notify_raw) WHERE id=?", t, tradeNo || null, buyer || null, raw || null, o.id);
      if (!db.get('SELECT 1 x FROM users WHERE id = ?', o.user_id)) { log.error(`[pay] 账号已注销，订单 ${outTradeNo} 需人工处理`); return db.get('SELECT * FROM orders WHERE id = ?', o.id); }
      if (CREDIT_COL[o.product]) db.run(`UPDATE users SET ${CREDIT_COL[o.product]} = ${CREDIT_COL[o.product]} + ? WHERE id = ?`, o.qty, o.user_id);
      else if (ONCE.includes(o.product)) { if (!grantUnlock(o.user_id, o.product, 'order', o.out_trade_no)) log.error(`[pay] 重复购买 ${outTradeNo} user=${o.user_id} ${o.product} 已解锁过，需人工退款`); }
      else addMemberDays(o.user_id, o.days);
      log.info(`[pay] 已到账 ${outTradeNo} user=${o.user_id} ${o.product} ${CREDIT_COL[o.product] ? '+' + o.qty : ONCE.includes(o.product) ? '解锁' : '+' + o.days + 'd'}`);
      if (o.product === REPORT) setTimeout(() => report?.paid(o.user_id), 0); // 付了款就接着写全文，不用等人回到页面
      return db.get('SELECT * FROM orders WHERE id = ?', o.id);
    });
  }
  async function syncOrder(o, force) {
    if (!alipay || o.status !== 'pending' || o.provider !== 'alipay') return o;
    const t = nowIso();
    const expired = o.expires_at < t;
    if (!force && !expired && o.last_query_at && new Date(t) - new Date(o.last_query_at) < 3000) return o;
    db.run('UPDATE orders SET last_query_at = ? WHERE id = ?', t, o.id);
    try {
      const q = await alipay.query(o.out_trade_no);
      if (q.exists && (q.status === 'TRADE_SUCCESS' || q.status === 'TRADE_FINISHED')) {
        return grant(o.out_trade_no, { tradeNo: q.tradeNo, buyer: q.buyer, amount: q.amount });
      }
      if (expired) {
        await alipay.cancel(o.out_trade_no).catch(() => false);
        db.run("UPDATE orders SET status='closed', closed_at=? WHERE id=? AND status='pending'", t, o.id);
      }
    } catch (e) {
      log.error(`[pay] 查单失败 ${o.out_trade_no}: ${e.message}`);
      if (expired && new Date(t) - new Date(o.expires_at) > 30 * 60000) db.run("UPDATE orders SET status='closed', closed_at=? WHERE id=? AND status='pending'", t, o.id);
    }
    return db.get('SELECT * FROM orders WHERE id = ?', o.id);
  }
  // 退款：订单改成已退款，扣回会员天数或次数；单买的解锁不收回
  function refundOrder(o) {
    db.tx(() => {
      db.run("UPDATE orders SET status='refunded', refunded_at=? WHERE id=?", nowIso(), o.id);
      if (ONCE.includes(o.product)) return; // 单买的解锁不收回
      const u = db.get('SELECT member_until FROM users WHERE id = ?', o.user_id);
      if (!u) return;
      if (CREDIT_COL[o.product]) db.run(`UPDATE users SET ${CREDIT_COL[o.product]} = MAX(0, ${CREDIT_COL[o.product]} - ?) WHERE id = ?`, o.qty, o.user_id);
      else if (u.member_until) db.run('UPDATE users SET member_until = ? WHERE id = ?', addMs(u.member_until, -o.days * DAY_MS), o.user_id);
    });
  }

  // ----- Gumroad（海外外币卡 / PayPal，会员按月或按年自动续费）-----
  // 下单时先建一张待支付订单，订单号放进结账链接的 ref 参数；Gumroad 每扣一次款发一个 Ping，
  // 首单按 ref 找到订单，续费按 subscription_id 找到用户，每次扣款加一期天数。取消续费不用处理，到期自然停。
  const gumroadDays = (recurrence) => recurrence === 'yearly' ? 365 : settings.int('member_days');
  const paymentOptions = () => env.PAY_OFF === '1' ? { alipay: false, gumroad: null } : {
    alipay: alipay ? { monthly: { cents: settings.int('price_cents'), days: settings.int('member_days') }, yearly: { cents: settings.int('year_price_cents'), days: 365 } } : false,
    gumroad: gumroadInfo(),
  };
  const gumroadInfo = () => gumroad ? { monthly: gumroad.plans.monthly.cents, yearly: gumroad.plans.yearly.cents } : null;
  // 几份网站共用同一个 Gumroad 商品，而 Gumroad 只有一个 Ping 地址：每份网站的订单号前缀不同（GUMROAD_ORDER_PREFIX，
  // 美国 SXT、新加坡 SXS），收 Ping 的那份把不归自己的原样转给 GUMROAD_FORWARD_URL：
  // ref 不是自己的前缀；或没有 ref 时，续费的订阅、退款/争议的订单在这里查不到
  const gumroadForward = (env.GUMROAD_FORWARD_URL || '').trim();
  const gumroadPrefix = (env.GUMROAD_ORDER_PREFIX || (US_ROOT ? 'SXT' : 'LRG')).trim();
  function notOurs(p) {
    const ref = p.get('url_params[ref]') || '';
    if (ref) return !ref.startsWith(gumroadPrefix);
    const resource = p.get('resource_name') || 'sale';
    if (resource === 'refund' || resource === 'dispute') return !db.get("SELECT 1 x FROM orders WHERE provider = 'gumroad' AND trade_no = ?", p.get('sale_id'));
    const sub = p.get('subscription_id');
    return !(sub && db.get("SELECT 1 x FROM orders WHERE provider = 'gumroad' AND sub_id = ?", sub));
  }
  async function onGumroadPing(p, rawBody) {
    const saleId = p.get('sale_id'), kind = gumroad.kindOf(p.get('product_id'));
    if (!saleId || !kind) { log.info(`[gumroad] 忽略 ${saleId || '无 sale_id'} 商品 ${p.get('product_id')}`); return; }
    const sale = await gumroad.sale(saleId).catch((e) => { log.error(`[gumroad] ${e.message}`); return null; });
    if (sale && sale.missing) { log.error(`[gumroad] 回查不到订单 ${saleId}`); return; }
    const resource = p.get('resource_name') || 'sale';
    const found = db.get("SELECT * FROM orders WHERE provider = 'gumroad' AND trade_no = ?", saleId);
    if (resource === 'refund' || resource === 'dispute') {
      if (found && (found.status === 'paid' || found.status === 'test')) { refundOrder(found); log.info(`[gumroad] ${resource} ${saleId} 已扣回 ${ONCE.includes(found.product) ? found.product + ' 解锁' : found.days + ' 天'}`); }
      else log.error(`[gumroad] ${resource} ${saleId} 没有对应的已付订单`);
      return;
    }
    if (resource !== 'sale' || found) return;
    if (kind !== 'member') return onceSale(kind, p, saleId, rawBody);
    const recurrence = p.get('recurrence') || 'monthly';
    const days = gumroadDays(recurrence);
    const subId = p.get('subscription_id') || null;
    const cents = parseInt(p.get('price') || '0', 10) || 0;
    const test = p.get('test') === 'true';
    const ref = p.get('url_params[ref]') || '';
    db.tx(() => {
      let o = ref ? db.get("SELECT * FROM orders WHERE provider = 'gumroad' AND out_trade_no = ? AND product = 'member' AND status = 'pending'", ref) : null;
      if (!o) {
        const prev = subId && db.get("SELECT user_id FROM orders WHERE provider = 'gumroad' AND sub_id = ? ORDER BY id LIMIT 1", subId);
        if (!prev) { log.error(`[gumroad] 订单 ${saleId} 找不到用户（ref=${ref || '无'} 订阅 ${subId || '无'}），需人工处理`); return; }
        const t = nowIso();
        db.run("INSERT INTO orders(out_trade_no, user_id, amount_cents, days, subject, created_at, expires_at, product, qty, provider, currency) VALUES(?,?,?,?,?,?,?,'member',1,'gumroad','USD')",
          'LRG' + crypto.createHash('sha1').update(saleId).digest('hex').slice(0, 20), prev.user_id, cents, days, 'MindFlow 会员续费', t, t);
        o = db.get('SELECT * FROM orders WHERE id = last_insert_rowid()');
      }
      // 卖家自己的测试购买（test=true）：照样开通，方便测试；状态记 test 而不是 paid，后台的付费人数和收入都不算它
      db.run("UPDATE orders SET status=?, paid_at=?, trade_no=?, buyer=?, sub_id=?, amount_cents=?, days=?, subject=subject || ?, notify_raw=? WHERE id=?",
        test ? 'test' : 'paid', nowIso(), saleId, p.get('email') || null, subId, cents, days, test ? '（测试）' : '', rawBody.slice(0, 4000), o.id);
      if (!db.get('SELECT 1 x FROM users WHERE id = ?', o.user_id)) { log.error(`[gumroad] 账号已注销，订单 ${o.out_trade_no} 需人工处理`); return; }
      addMemberDays(o.user_id, days);
      log.info(`[gumroad] 已到账 ${o.out_trade_no} sale=${saleId} user=${o.user_id} ${recurrence} +${days}d${test ? ' 测试单' : ''}`);
    });
  }

  // 一次性商品（中文名）：只认带 ref 的首单，付款后解锁；卖家自己的测试购买同样解锁、记 test
  function onceSale(kind, p, saleId, rawBody) {
    const ref = p.get('url_params[ref]') || '', test = p.get('test') === 'true', cents = parseInt(p.get('price') || '0', 10) || 0;
    db.tx(() => {
      const o = ref && db.get("SELECT * FROM orders WHERE provider = 'gumroad' AND out_trade_no = ? AND product = ? AND status = 'pending'", ref, kind);
      if (!o) { log.error(`[gumroad] ${kind} 订单 ${saleId} 找不到（ref=${ref || '无'}），需人工处理`); return; }
      db.run("UPDATE orders SET status=?, paid_at=?, trade_no=?, buyer=?, amount_cents=?, subject=subject || ?, notify_raw=? WHERE id=?",
        test ? 'test' : 'paid', nowIso(), saleId, p.get('email') || null, cents, test ? '（测试）' : '', rawBody.slice(0, 4000), o.id);
      if (!db.get('SELECT 1 x FROM users WHERE id = ?', o.user_id)) { log.error(`[gumroad] 账号已注销，订单 ${o.out_trade_no} 需人工处理`); return; }
      if (!grantUnlock(o.user_id, kind, 'order', o.out_trade_no)) log.error(`[pay] 重复购买 ${o.out_trade_no} sale=${saleId} user=${o.user_id} ${kind} 已解锁过，需人工退款`);
      log.info(`[gumroad] 已到账 ${o.out_trade_no} sale=${saleId} user=${o.user_id} ${kind}${test ? ' 测试单' : ''}`);
      if (kind === REPORT) setTimeout(() => report?.paid(o.user_id), 0); // 同支付宝：付了款就接着写全文
    });
  }

  const qrSvg = (text) => {
    const qr = qrcode(0, 'M');
    qr.addData(text); qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  };
  const orderOut = (o, withQr) => ({
    outTradeNo: o.out_trade_no, amountCents: o.amount_cents, days: o.days, subject: o.subject, status: o.status,
    product: o.product, productName: PRODUCT_NAME[o.product] || o.product, qty: o.qty, provider: o.provider, currency: o.currency,
    createdAt: o.created_at, expiresAt: o.expires_at, paidAt: o.paid_at,
    ...(withQr && o.status === 'pending' ? { qr: o.qr_code, qrSvg: qrSvg(o.qr_code) } : {}),
  });

  // ----- 日历 -----
  function calendarFor(birth, xi, q) {
    const y = parseInt(q.get('y'), 10), m = parseInt(q.get('m'), 10);
    if (!(y >= 1901 && y <= 2099 && m >= 1 && m <= 12)) throw bad('月份不对');
    const today = /^\d{4}-\d{2}-\d{2}$/.test(q.get('today') || '') ? q.get('today') : bjDay();
    return calendar(chart(birth, xi, engineVer()), y, m, today);
  }

  const birthOf = (u) => ({ date: u.birth_date, time: u.birth_time, gender: u.gender, city: u.birth_city, lng: u.birth_lng, tz: u.birth_tz, zhi: u.birth_zhi });
  const xiOf = (u) => (u.xi_override ? JSON.parse(u.xi_override) : null);
  // 打分规则版本：后台「设置」里的 engine（v1 / v2），发起人审过对比后再切
  const engineVer = () => (settings.get('engine') === 'v2' ? 'v2' : 'v1');
  const chartOf = (u) => chart(birthOf(u), xiOf(u), engineVer());
  // 客户端按设备时区传「今天」，只接受前后两天内的日期
  function validDay(s) {
    const d = String(s || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return bjDay();
    const t = Date.parse(d + 'T12:00:00Z');
    if (isNaN(t) || Math.abs(t - Date.now()) > 2.5 * DAY_MS) throw bad('日期不对');
    return d;
  }
  // 今天页一次拿全：大家的今天、你的今天、今日一句、幸运色、签、今天的计划、未来 7 天
  // 今天页顶上的一周（周一到周日）：每天的完整数据、今日一句、通用黄历，用来滑动看前后几天
  const ymd = (dt) => dt.toISOString().slice(0, 10);
  function weekStrip(c, date) {
    const [y, m, d] = date.split('-').map(Number);
    const base = new Date(Date.UTC(y, m - 1, d)), dow = (base.getUTCDay() + 6) % 7;
    const days = [];
    for (let k = 0; k < 7; k++) {
      const dt = new Date(Date.UTC(y, m - 1, d - dow + k)), [a, b, e] = [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()];
      const x = dayOut(c, a, b, e, true);
      days.push({ date: ymd(dt), day: x, line: C.dailyLine(c, x), almanac: almanac(a, b, e), luck: C.outfit(c, x).colors });
    }
    return { start: days[0].date, days };
  }
  // 两个人一起做事最合适的一天：未来两周里，两人分数里较低的那个最高的一天（两人都不差）
  function pairBest(cA, cB) {
    const [y, m, d] = bjDay().split('-').map(Number);
    let best = null;
    for (let k = 1; k <= 14; k++) {
      const dt = new Date(Date.UTC(y, m - 1, d + k)), a = dt.getUTCFullYear(), b = dt.getUTCMonth() + 1, e = dt.getUTCDate();
      const x = dayOut(cA, a, b, e, false), z = dayOut(cB, a, b, e, false), sc = Math.min(x.score, z.score);
      if (!best || sc > best.sc) best = { sc, date: ymd(dt), m: b, d: e, week: dt.getUTCDay() };
    }
    return { date: best.date, m: best.m, d: best.d, week: best.week };
  }
  // 明天寄语：明天的主题、档位、最好的时段，和一句今晚能做的准备话
  function tomorrowOf(c, date) {
    const [y, m, d] = date.split('-').map(Number);
    const nx = new Date(Date.UTC(y, m - 1, d + 1)), tx = dayOut(c, nx.getUTCFullYear(), nx.getUTCMonth() + 1, nx.getUTCDate(), true);
    const hours = bestHours(tx).top.map((h) => h.i);
    return { y: tx.y, m: tx.m, d: tx.d, ssG: tx.ssG, level: tx.level, score: tx.score, head: C.dailyLine(c, tx).head, hours, prep: C.tomorrowPrep(tx, THEME[tx.ssG][0], hours[0] != null ? hhShort(hours[0]) : '') };
  }
  function todayFor(birth, xi, date, extra) {
    const [y, m, d] = date.split('-').map(Number);
    const c = chart(birth, xi, engineVer());
    const day = dayOut(c, y, m, d, true);
    const week = calendar(c, y, m, date).week;
    return {
      date, almanac: almanac(y, m, d), chart: c, card: C.energyCard(c), day, week, arts: C.arts,
      term: jieqiOn(date) ? C.termCard(jieqiOn(date), c) : null,
      line: C.dailyLine(c, day), outfit: C.outfit(c, day), strip: weekStrip(c, date), tomorrow: tomorrowOf(c, date), ...extra,
    };
  }
  // 往前往后能翻多远
  function stripDay(q) {
    const s = String(q.get('date') || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s)) || Math.abs(Date.parse(s + 'T12:00:00Z') - Date.now()) > 400 * DAY_MS) throw bad('日期不对');
    return s;
  }

  // ----- 校验 -----
  // 出生信息：公历或农历日期、时间、出生城市（换算真太阳时）、时辰交界时选的时辰。needGender=false 用于填写中的预览
  function validBirth(b, needGender = env.GENDER_OPTIONAL !== '1') {
    const cal = b?.cal === 'lunar' ? 'lunar' : 'solar';
    let date = String(b?.date || '');
    if (cal === 'lunar') {
      const l = b.lunar || {};
      const r = lunarToSolar(parseInt(l.y, 10), parseInt(l.m, 10), parseInt(l.d, 10), !!l.leap);
      if (r.error) throw bad(r.error);
      date = r.date;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date)) || date < '1901-02-20' || date > bjDay()) throw bad('请填写正确的出生日期');
    let time = b?.time ? String(b.time) : null;
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw bad('出生时间格式不对');
    const gender = b?.gender === '男' ? '男' : b?.gender === '女' ? '女' : null;
    if (!gender && needGender) throw bad('请选择性别');
    const c = b?.city ? cityByName(b.city) : null;
    if (b?.city && !c) throw bad('没找到这个城市，请从列表里选一个');
    const zhi = b?.zhi && ZHI.includes(b.zhi) ? b.zhi : null;
    return { date, time, gender, cal, city: c ? c.name : null, lng: c ? c.lng : null, tz: c ? c.tz : null, zhi };
  }
  const birthCols = (b) => [b.date, b.time, b.gender, b.cal, b.city, b.lng, b.tz, b.zhi];
  function validUsername(s) {
    const u = String(s || '').trim();
    // 也可以用邮箱当用户名（美国版用邮箱登录）
    if (u.length <= 64 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(u)) return u.toLowerCase();
    if (!/^[\p{Script=Han}A-Za-z0-9_]{3,20}$/u.test(u)) throw bad('用户名需 3–20 位，可用中文、字母、数字和下划线');
    return u;
  }
  function validPassword(s) {
    const p = String(s || '');
    if (p.length < 8) throw bad('密码至少 8 位');
    if (p.length > 72) throw bad('密码太长');
    return p;
  }

  // ---------- 路由 ----------
  const routes = [];
  const route = (method, pattern, handler) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, handler });
  };

  // 账号
  route('POST', '/api/auth/register', async ({ req, res, body, ip }) => {
    if (!limit('reg:' + ip, 10, 3600000)) throw new HttpError(429, '注册太频繁，请稍后再试');
    if (!body.agree) throw bad('请先阅读并同意用户协议和娱乐声明');
    const username = validUsername(body.username);
    const password = validPassword(body.password);
    if (db.get('SELECT 1 x FROM users WHERE username = ?', username)) throw bad('这个用户名已经被用了');
    // 访客先看过能量卡的，把当时填的出生信息一起带进来
    const b = body.birth ? validBirth(body.birth) : null;
    if (env.US_EDITION === '1' && b && ageOf(b.date) < 13) throw bad('Flow Day 账号仅限 13 岁及以上使用。');
    const nickname = str(body.nickname, 12, '称呼');
    const uid = createUser({ username, passHash: hashPassword(password), nickname, birth: b, lang: body.lang, invite: body.invite, anonId: body.anonId });
    newSession(res, 'user', uid);
    return { ok: true };
  });
  // 建账号：邮箱注册和 Google 登录共用。passHash 为空＝没设密码（用 Google 建的号）
  function createUser({ username, passHash, nickname = '', birth, lang, invite, anonId }) {
    const r = db.run('INSERT INTO users(username, pass_hash, nickname, birth_date, birth_time, gender, birth_cal, birth_city, birth_lng, birth_tz, birth_zhi, invite_code, created_at, last_seen_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      username, passHash, nickname, ...(birth ? birthCols(birth) : [null, null, null, 'solar', null, null, null, null]), newInviteCode(), nowIso(), nowIso());
    const uid = Number(r.lastInsertRowid);
    if (LANG_CODES.includes(lang)) db.run('UPDATE users SET lang = ? WHERE id = ?', lang, uid);
    linkInvite(uid, invite, anonId);
    saveUserSource(db, uid, anonId);
    return uid;
  }
  // 删掉一个账号和它的全部数据（订单只解除关联，留作账目）：注销，以及刚建的号补生日时发现不满 13 岁
  let report = null; // 年运报告（server/report.js，后面注册）
  let story = null; // 每日故事（server/story.js），注销时连画一起删
  function removeUser(uid) {
    const grants = db.all('SELECT * FROM apple_grants WHERE user_id = ?', uid);
    db.tx(() => {
      const email = db.get('SELECT username FROM users WHERE id = ?', uid)?.username;
      if (email) {
        db.run('DELETE FROM email_codes WHERE email = ?', email);
        db.run('DELETE FROM email_logins WHERE email = ?', email);
      }
      for (const t of ['sessions', 'apple_grants', 'oauth_links', 'usage_days', 'open_days', 'plans', 'draws', 'feedback', 'ratings', 'events', 'asks', 'ask_follows', 'amulets', 'pouch_grants', 'pet_mail', 'moods', 'deeds', 'practices', 'password_resets', 'wall_tokens', 'chat_msgs', 'ext_cals', 'ext_events', 'recap_lines', 'names', 'reports', 'unlocks', 'kin', 'home_plans']) db.run(`DELETE FROM ${t} WHERE user_id = ?`, uid);
      // 送出去还没被打开的锦囊收回；已经打开的留在对方收纳架上，署名清掉
      db.run('DELETE FROM pouch_gifts WHERE (from_id = ? AND amulet_id IS NULL) OR to_id = ?', uid, uid);
      // week 换成这一行自己的编号：(from_id, week) 不能重复，不换的话同一周送过的第二个人就注销不了
      db.run("UPDATE pouch_gifts SET from_id = 0, from_name = '', week = 'gone#' || id WHERE from_id = ?", uid);
      db.run('DELETE FROM friend_links WHERE a = ? OR b = ?', uid, uid);
      db.run('DELETE FROM friend_names WHERE user_id = ? OR friend_id = ?', uid, uid);
      db.run('DELETE FROM invites WHERE inviter_id = ? OR invitee_id = ?', uid, uid);
      db.run('DELETE FROM invite_views WHERE inviter_id = ?', uid);
      db.run("UPDATE orders SET status = 'closed', closed_at = ? WHERE user_id = ? AND status = 'pending'", nowIso(), uid);
      db.run('UPDATE orders SET user_id = 0, buyer = NULL, notify_raw = NULL, qr_code = NULL WHERE user_id = ?', uid);
      db.run('DELETE FROM iap_renewal WHERE (env,original) IN (SELECT env,original FROM iap_transactions WHERE user_id=?)',uid);
      story?.forget(uid);
      db.run('DELETE FROM users WHERE id = ?', uid);
    });
    for (const grant of grants) void oauth.revoke(grant);
  }
  route('POST', '/api/auth/login', async ({ res, body, ip }) => {
    if (!limit('login:' + ip, 50, 15 * 60000)) throw new HttpError(429, '尝试太频繁，请稍后再试');
    const u = db.get('SELECT * FROM users WHERE username = ?', String(body.username || '').trim());
    if (!u) throw bad('用户名或密码不对');
    if (!u.pass_hash) throw bad('这个账号没有设密码：请用注册时的按钮或邮箱登录链接登录，或者用「忘记密码」设一个密码');
    if (u.locked_until && u.locked_until > nowIso()) {
      const mins = Math.ceil((new Date(u.locked_until) - Date.now()) / 60000);
      throw bad(`密码错误次数太多，请 ${mins} 分钟后再试`);
    }
    if (!checkPassword(String(body.password || ''), u.pass_hash)) {
      const n = u.failed_logins + 1;
      if (n >= 5) {
        db.run('UPDATE users SET failed_logins = 0, locked_until = ? WHERE id = ?', addMs(nowIso(), 15 * 60000), u.id);
        throw bad('密码连续错误 5 次，账号锁定 15 分钟');
      }
      db.run('UPDATE users SET failed_logins = ? WHERE id = ?', n, u.id);
      throw bad(`用户名或密码不对，还可以再试 ${5 - n} 次`);
    }
    if (u.status !== 'active') throw bad('这个账号已被停用，如有疑问请联系我们');
    db.run('UPDATE users SET failed_logins = 0, locked_until = NULL, last_seen_at = ? WHERE id = ?', nowIso(), u.id);
    if (body.invite) connectFriend(u.id, body.invite, body.anonId); // 从朋友的邀请链接进来、登录已有账号：连上
    newSession(res, 'user', u.id);
    return { ok: true };
  });
  route('POST', '/api/auth/logout', async ({ req, res }) => {
    const s = sessionOf(req, 'user');
    if (s) db.run('DELETE FROM sessions WHERE token_hash = ?', s.token_hash);
    setCookie(res, 'lrl_sid', '', 0);
    return { ok: true };
  });
  route('POST', '/api/auth/password', async ({ req, body }) => {
    const u = requireUser(req);
    if (!checkPassword(String(body.old || ''), u.pass_hash)) throw bad('当前密码不对');
    const pw = validPassword(body.password);
    const s = sessionOf(req, 'user');
    db.run('UPDATE users SET pass_hash = ? WHERE id = ?', hashPassword(pw), u.id);
    db.run("DELETE FROM sessions WHERE kind='user' AND user_id = ? AND token_hash != ?", u.id, s.token_hash);
    return { ok: true };
  });
  route('POST', '/api/auth/forgot', async ({ body, ip, req }) => {
    if (!limit('forgot:' + ip, 5, 3600000)) throw new HttpError(429, '提交太频繁，请稍后再试');
    const username = str(body.username, 20, '用户名');
    const contact = str(body.contact, 50, '联系方式');
    if (!username) throw bad('请填写用户名');
    if (!contact) throw bad('请留下微信或手机号，方便我们联系你');
    const note = str(body.note, 300, '补充说明');
    const u = db.get('SELECT id FROM users WHERE username = ?', username);
    db.run('INSERT INTO feedback(user_id, username, type, content, contact, meta, created_at) VALUES(?,?,?,?,?,?,?)',
      u ? u.id : null, username, '找回密码', note || '申请重置密码', contact, JSON.stringify({ ua: req.headers['user-agent'] || '', found: !!u }), nowIso());
    return { ok: true };
  });

  // 填出生信息时的实时预览：农历换算、真太阳时、是否落在时辰交界
  route('POST', '/api/birth/preview', async ({ body, ip }) => {
    if (!limit('bprev:' + ip, 600, 3600000)) throw new HttpError(429, '操作太频繁，请稍后再试');
    const b = validBirth(body.birth, false);
    const r = resolveBirth(b);
    return { date: b.date, lunar: solarToLunar(b.date), city: b.city, lng: b.lng, tz: b.tz, solar: r.solar, edge: r.edge };
  });
  route('GET', '/api/lunar/months', async ({ q }) => {
    const y = parseInt(q.get('y'), 10);
    if (!(y >= 1901 && y <= 2099)) throw bad('年份不对');
    return { y, months: lunarMonths(y) };
  });
  route('GET', '/api/cities', async ({ q }) => ({ list: searchCities(q.get('q')).map((c) => ({ name: c.name, province: c.province, lng: c.lng })) }));

  route('GET', '/api/health', async () => {
    db.get('SELECT 1 x');
    return { ok: true, pay: !!alipay };
  });

  // Flow Day：网页有没有新版（每个接口的 X-FD-Build）、App Store 上能下载的 App 版本（只有 App 里才问）
  const build = env.US_EDITION === '1' ? siteBuild(path.join(PUBLIC_DIR, 'us')) : null;
  const storeVersion = makeStoreVersion(env.US_EDITION === '1' ? appStoreIdOf(env) : '', fetchImpl, log);
  route('GET', '/api/version', async ({ q }) => ({ build, app: q.get('app') === '1' ? await storeVersion() : null }));

  // 我
  route('GET', '/api/me', async ({ req }) => {
    const u = currentUser(req);
    const email = env.US_EDITION === '1' && mailer.live;
    const methods = { applePurchases: applePurchases(req), oauth: oauth.list, appleNative: oauth.appleNative, emailLink: email, emailCode: email, appStore: appStoreUrl(appStoreIdOf(env)) };
    if (!u) return { user: null, pay: paymentOptions(), ...methods, ...priceInfo(), planTypes: C.pick.types.map((t) => ({ name: t.name, char: t.char })) };
    db.run('UPDATE users SET last_seen_at = ? WHERE id = ?', nowIso(), u.id);
    inviteCodeOf(u);
    return { user: publicUser(db.get('SELECT * FROM users WHERE id = ?', u.id)), ...methods, linked: oauth.linked(u.id), appleSubscription: !!u.iap?.active, access: access(u), unread: unreadCount(u), ...priceInfo(), planTypes: C.pick.types.map((t) => ({ name: t.name, char: t.char })) , pet: u.birth_date ? petOf(u, chartOf(u), paidPlus(u)) : null, report: !!report?.has(u.id) };
  });
  route('PUT', '/api/me/profile', async ({ req, res, body }) => {
    const u = requireUser(req);
    const nickname = str(body.nickname, 12, '称呼');
    const bio = str(body.bio, 100, '简介');
    const b = validBirth(body.birth);
    if (env.US_EDITION === '1' && ageOf(b.date) < 13) {
      // 用 Google 或邮件链接直接建的号还没有生日，在这里补；补的是不满 13 岁，就不留这个账号（和注册时一样，不收 13 岁以下的资料）
      if (!u.birth_date) { removeUser(u.id); adminLog('未满 13 岁，删除刚建的账号', '#' + u.id, '', ''); setCookie(res, 'lrl_sid', '', 0); throw new HttpError(400, 'Flow Day 账号仅限 13 岁及以上使用。', { error: 'young' }); }
      throw bad('Flow Day 账号仅限 13 岁及以上使用。');
    }
    const birthChanged = b.date !== u.birth_date || (b.time || null) !== (u.birth_time || null) || b.city !== (u.birth_city || null) || b.zhi !== (u.birth_zhi || null);
    db.run(`UPDATE users SET nickname=?, bio=?, birth_date=?, birth_time=?, gender=?, birth_cal=?, birth_city=?, birth_lng=?, birth_tz=?, birth_zhi=?${birthChanged ? ', xi_override=NULL' : ''} WHERE id=?`, nickname, bio, ...birthCols(b), u.id);
    return { user: publicUser(db.get('SELECT * FROM users WHERE id = ?', u.id)) };
  });
  route('PUT', '/api/me/ai', async ({ req, body }) => {
    const u = requireUser(req);
    const { feature, allow, userId } = body;
    if (userId !== u.id) throw new HttpError(409, 'Account changed. Please reload.');
    if (!externalAI || !aiFeatures.includes(feature) || typeof allow !== 'boolean') throw bad('Invalid AI permission');
    if (allow) db.run('INSERT OR IGNORE INTO ai_permissions(user_id, feature, granted_at) VALUES(?,?,?)', u.id, feature, nowIso());
    else db.run('DELETE FROM ai_permissions WHERE user_id = ? AND feature = ?', u.id, feature);
    return { aiPermissions: aiPermissions(u) };
  });
  route('PUT', '/api/me/settings', async ({ req, body }) => {
    const u = requireUser(req);
    if ('proMode' in body) db.run('UPDATE users SET pro_mode = ? WHERE id = ?', body.proMode ? 1 : 0, u.id);
    if ('lang' in body) {
      if (!LANG_CODES.includes(body.lang)) throw bad('语言不对');
      db.run('UPDATE users SET lang = ? WHERE id = ?', body.lang, u.id);
    }
    if ('xiOverride' in body) {
      const x = body.xiOverride;
      if (x === null) db.run('UPDATE users SET xi_override = NULL WHERE id = ?', u.id);
      else {
        const ok = (a) => Array.isArray(a) && a.length <= 5 && a.every((i) => Number.isInteger(i) && i >= 0 && i < 5);
        if (!ok(x.xi) || !ok(x.ji)) throw bad('设置格式不对');
        db.run('UPDATE users SET xi_override = ? WHERE id = ?', JSON.stringify({ xi: [...new Set(x.xi)], ji: [...new Set(x.ji)] }), u.id);
      }
    }
    return { user: publicUser(db.get('SELECT * FROM users WHERE id = ?', u.id)) };
  });

  // 日历
  route('GET', '/api/calendar', async ({ req, q }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const a = access(u);
    if (a.mode === 'blocked') throw new HttpError(402, '免费体验已用完', { error: 'paywall', access: a, ...priceInfo() });
    recordUse(u);
    const cal = calendarFor(birthOf(u), xiOf(u), q);
    const ym = `${cal.y}-${String(cal.m).padStart(2, '0')}`, ymdOf = (x) => `${x.y}-${String(x.m).padStart(2, '0')}-${String(x.d).padStart(2, '0')}`;
    const pb = bonusDays(u, ym + '-01', ymdOf(cal.week.at(-1) || cal.days.at(-1)) > ymdOf(cal.days.at(-1)) ? ymdOf(cal.week.at(-1)) : ymdOf(cal.days.at(-1)));
    for (const x of [...cal.days, ...cal.week]) addBonus(cal.chart, x, pb[ymdOf(x)]);
    const ratings = db.all('SELECT day, score, note FROM ratings WHERE user_id = ? AND day LIKE ?', u.id, ym + '-%').map((r) => ({ d: +r.day.slice(8), score: r.score, note: r.note }));
    const moods = db.all('SELECT * FROM moods WHERE user_id = ? AND day LIKE ? ORDER BY id', u.id, ym + '-%').map((r) => ({ ...moodOut(r), d: +r.day.slice(8) }));
    return { ...cal, access: a, plans: plansOf(u, cal.chart), name: u.nickname, ratings, moods, moodKit: moodKit(), ext: extEventsOf(u, ym), extCals: db.all('SELECT id, name, color FROM ext_cals WHERE user_id = ? ORDER BY id', u.id) };
  });
  route('GET', '/api/demo/calendar', async ({ q }) => {
    return { ...calendarFor(DEMO_BIRTH, null, q), plans: [], name: DEMO_NAME, demo: true };
  });

  // 美国版访客：不注册也能看今天、本周、月历和挑日子。生日只用来当场计算，不保存；要保存的动作（收画、心情、计划、签）才需要账号
  if (env.US_EDITION === '1') {
    const guestChart = (body, ip) => {
      if (!limit('guest:' + ip, 600, 3600000)) throw new HttpError(429, '操作太频繁，请稍后再试');
      return validBirth(body.birth, false);
    };
    route('POST', '/api/us/guest/today', async ({ body, ip }) => {
      const t = todayFor(guestChart(body, ip), null, validDay(body.date), { moodKit: moodKit() });
      delete t.arts;
      return t;
    });
    route('POST', '/api/us/guest/week', async ({ body, ip }) => weekStrip(chart(guestChart(body, ip), null, engineVer()), stripDay(new URLSearchParams({ date: String(body.date || '') }))));
    route('POST', '/api/us/guest/calendar', async ({ body, ip }) => calendarFor(guestChart(body, ip), null, new URLSearchParams({ y: String(body.y), m: String(body.m), today: String(body.today || '') })));
    route('POST', '/api/us/guest/pick', async ({ body, ip }) => {
      const b = guestChart(body, ip), type = C.pickType(body.type);
      if (!type) throw bad('请选一类事');
      const range = ['month', '1m', '3m'].includes(body.range) ? body.range : '1m';
      return { type: type.name, range, ...pickDays(chart(b, null, engineVer()), type, C.pick.all_ji, validDay(body.today), range) };
    });
  }

  // 我的 2027：年干对日主的十神定是哪一张牌；十二个月按每天分数的平均值排，只和这个人自己的一年比（最顺三个月、慢一点两个月）。
  // 每个月最好的一天只给会员。一年要算 365 天，同一张命盘算过就记住
  const YEAR = 2027, yearSeen = new Map();
  const yearOf = (c, member) => {
    const key = JSON.stringify([c.pillars, c.xi, c.ji, c.gender, c.engine, c.dayuns?.[0]?.startYear]);
    let r = yearSeen.get(key);
    if (!r) {
      const raw = Array.from({ length: 12 }, (_, k) => {
        const days = Array.from({ length: new Date(Date.UTC(YEAR, k + 1, 0)).getUTCDate() }, (_, i) => dayOut(c, YEAR, k + 1, i + 1, false)), top = days.reduce((a, b) => (b.score > a.score ? b : a));
        return { m: k + 1, avg: days.reduce((s, x) => s + x.score, 0) / days.length, ten: shishen(c.dm, days[14].mgz[0]), best: `${YEAR}-${String(k + 1).padStart(2, '0')}-${String(top.d).padStart(2, '0')}` };
      });
      const order = [...raw].sort((a, b) => b.avg - a.avg || a.m - b.m), hi = order[0].avg, span = hi - order[11].avg || 1;
      // xi、ji、n：挑「多一点 / 少一点」用（year.js 的 picks），n 由四柱定，同一张命盘每次一样
      r = { y: YEAR, ten: shishen(c.dm, dayOut(c, YEAR, 7, 1, false).ygz[0]), xi: c.xi, ji: c.ji, n: [...c.pillars.join('')].reduce((h, x) => (h * 31 + x.codePointAt(0)) % 9973, 7), months: raw.map((x) => ({ m: x.m, v: Math.round((1 - (hi - x.avg) / span) * 100), tag: order.indexOf(x) < 3 ? 'good' : order.indexOf(x) > 9 ? 'slow' : 'mid', ten: x.ten, best: x.best })) };
      if (yearSeen.size > 500) yearSeen.clear();
      yearSeen.set(key, r);
    }
    return member ? r : { ...r, months: r.months.map(({ best, ...x }) => x) };
  };
  route('GET', '/api/year', async ({ req }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    return yearOf(chartOf(u), paidPlus(u));
  });
  if (env.US_EDITION === '1') route('POST', '/api/us/guest/year', async ({ body, ip }) => {
    if (!limit('guest-year:' + ip, 60, 3600000)) throw new HttpError(429, '操作太频繁，请稍后再试');
    return yearOf(chart(validBirth(body.birth, false), null, engineVer()), false);
  });

  // 能量卡：访客不用注册就能看（不保存），登录用户看自己的
  route('POST', '/api/preview/card', async ({ body, ip }) => {
    if (!limit('preview:' + ip, 30, 3600000)) throw new HttpError(429, '操作太频繁，请稍后再试');
    const c = chart(validBirth(body.birth));
    return { card: C.energyCard(c), nickname: str(body.nickname, 12, '称呼') };
  });
  // 月度回顾：这个月打开了几天、每天的好坏、心情、最顺的一天、最好的一支签、做了几件好事。
  // 不传月份时：每月 1–7 号看上个月，之后看这个月（到今天为止）
  route('GET', '/api/recap', async ({ req, q }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const today = bjDay(), cur = today.slice(0, 7);
    const prevMonth = () => { const [y, m] = cur.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
    let month = String(q.get('month') || '');
    if (!/^\d{4}-\d{2}$/.test(month)) month = +today.slice(8) <= 7 ? prevMonth() : cur;
    if (month > cur || month < u.created_at.slice(0, 7)) month = cur;
    const like = month + '-%', [yy, mm] = month.split('-').map(Number);
    const opened = db.all('SELECT day FROM open_days WHERE user_id = ? AND day LIKE ? ORDER BY day', u.id, like).map((r) => r.day);
    // 心情：每种记了几次
    const MKc = C.moods, mrows = db.all("SELECT mood, extra FROM moods WHERE user_id = ? AND day LIKE ? AND mood != ''", u.id, like);
    const moodN = {};
    for (const r of mrows) for (const k of [r.mood, ...jsonList(r.extra)]) if (k) moodN[k] = (moodN[k] || 0) + 1;
    const moods = MKc.moods.filter((x) => moodN[x.key]).map((x) => { const pc = MKc.colors.find((k) => k.key === x.color) || MKc.colors[0]; return { key: x.key, word: x.word, char: x.char, light: pc.light, dark: pc.dark, n: moodN[x.key] }; }).sort((a, b) => b.n - a.n);
    const notes = db.get('SELECT COUNT(*) n FROM moods WHERE user_id = ? AND day LIKE ?', u.id, like).n;
    // 这个月的每一天（到今天为止）：系统给的分，和「你的一条线」——按你那天做了什么给分（满分 100）：
    // 打开 20；记心情 4×心情分（1–5）；每件好事 15（最多 30）；开福袋 15；求签 上签 20 / 中签 10 / 下签 5
    const c = chartOf(u), openSet = new Set(opened), last = month === cur ? +today.slice(8) : new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    const moodScore = Object.fromEntries(C.moods.moods.map((x) => [x.key, x.score])), byDay = (rows) => { const o = {}; for (const r of rows) (o[r.day] ||= []).push(r); return o; };
    const mDay = byDay(db.all("SELECT day, mood FROM moods WHERE user_id = ? AND day LIKE ? AND mood != ''", u.id, like));
    const dDay = byDay(db.all('SELECT day FROM deeds WHERE user_id = ? AND day LIKE ?', u.id, like));
    const pDay = byDay(db.all('SELECT created_at FROM amulets WHERE user_id = ? AND created_at >= ? AND created_at < ?', u.id, month + '-01', nextMonthStart(month) + 'T23:59:59Z').map((r) => ({ day: bjDay(new Date(r.created_at)) })));
    const lDay = byDay(db.all("SELECT day, lot_no FROM draws WHERE user_id = ? AND day LIKE ? AND status = 'done' AND burned_at IS NULL", u.id, like).map((r) => ({ day: r.day, grade: C.lot(r.lot_no, 0).grade })));
    const LOT = { 上签: 20, 中签: 10, 下签: 5 }, joined = bjDay(new Date(u.created_at)), pb = bonusDays(u, month + '-01', `${month}-${String(last).padStart(2, '0')}`); // 注册之前的日子没有「你的线」
    const days = Array.from({ length: last }, (_, i) => {
      const day = `${month}-${String(i + 1).padStart(2, '0')}`, x = addBonus(c, dayOut(c, yy, mm, i + 1, false), pb[day]);
      const ms = (mDay[day] || []).map((r) => moodScore[r.mood]).filter(Boolean), mood = ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length * 10) / 10 : 0;
      const did = { open: openSet.has(day), mood, moodKey: mDay[day]?.[0]?.mood || null, deeds: (dDay[day] || []).length, pouches: (pDay[day] || []).length, lot: (lDay[day] || []).map((r) => r.grade).sort((a, b) => (LOT[b] || 0) - (LOT[a] || 0))[0] || null }; // 一天几支签：取最好的那支
      const you = Math.min(100, (did.open ? 20 : 0) + Math.round(mood * 4) + Math.min(30, did.deeds * 15) + (did.pouches ? 15 : 0) + (LOT[did.lot] || 0));
      return { day, k: x.level.k, score: x.score, you, ...did, ...(day < joined ? { before: true } : {}) };
    });
    // 最长连续打开
    let run = 0, longest = 0; for (const d of days) { run = d.open ? run + 1 : 0; longest = Math.max(longest, run); }
    // 最顺的一天：这个月打开过的日子里，系统给的分最高的那天
    let best = null;
    for (const day of opened) {
      const [y, m, d] = day.split('-').map(Number), x = addBonus(c, dayOut(c, y, m, d, false), pb[day]);
      if (!best || x.score > best.score) best = { day, m, d, score: x.score, theme: THEME[x.ssG][0], level: x.level.p };
    }
    // 最好的一支签：上签 > 中签 > 下签，同档取最近的
    const RANK = { 上签: 3, 中签: 2, 下签: 1 };
    const lots = db.all("SELECT day, lot_no, question FROM draws WHERE user_id = ? AND day LIKE ? AND status = 'done' AND burned_at IS NULL ORDER BY day DESC, matter DESC", u.id, like).map((r) => ({ day: r.day, question: r.question, ...C.lot(r.lot_no, 0) }));
    const bestLot = lots.slice().sort((a, b) => (RANK[b.grade] || 0) - (RANK[a.grade] || 0))[0] || null;
    return {
      month, y: yy, m: mm, inProgress: month === cur, first: u.created_at.slice(0, 7), name: u.nickname, card: C.energyCard(c),
      opened: opened.length, longest, days, len: new Date(Date.UTC(yy, mm, 0)).getUTCDate(), moods, notes,
      best, lots: lots.length, bestLot: bestLot && { no: bestLot.no, grade: bestLot.grade, title: bestLot.title, keyword: bestLot.keyword, day: bestLot.day },
      deeds: db.get('SELECT COUNT(*) n FROM deeds WHERE user_id = ? AND day LIKE ?', u.id, like).n,
      amulets: db.get('SELECT COUNT(*) n FROM amulets WHERE user_id = ? AND created_at >= ? AND created_at < ?', u.id, month + '-01', nextMonthStart(month)).n,
      asks: db.get('SELECT COUNT(*) n FROM asks WHERE user_id = ? AND created_at >= ? AND created_at < ?', u.id, month + '-01', nextMonthStart(month)).n,
      match: rateMonth(u, month + '-01'),
    };
  });
  // ----- 月度回顾的三句话：用这个月自己记下的事（好事、签、静心、心情、计划、福袋），让 AI 写三句走心的话 -----
  // 数据变了且离上次写超过 12 小时才重写；月份过完就定稿。写好之前先返回 writing，AI 失败或没开就返回 fallback（页面用模板拼）
  const LINES_LANG = { en: '英文', zh: '简体中文', 'zh-Hant': '繁體中文', es: '西班牙文' }, LINES_STALE = 12 * 3600000, linesJobs = new Set();
  const LINES_AI = makeLinesWriter(env, fetchImpl);
  // 签名、心情、计划类型用页面上这个语言的说法（usContent），模型照用户看到的名字写，不把中文直译过去
  function monthFacts(u, month, lang = 'zh') {
    const L = usContent(lang), lotOf = (no) => L.oracle.lots[String(no)] || {}, grade = (g) => L.oracle.grades[g] || g;
    const like = month + '-%', from = month + '-01', to = nextMonthStart(month);
    const between = 'created_at >= ? AND created_at < ?';
    const deeds = db.all('SELECT day, text FROM deeds WHERE user_id = ? AND day LIKE ? ORDER BY id', u.id, like);
    const prs = db.all(`SELECT kind, minutes, detail FROM practices WHERE user_id = ? AND ${between} ORDER BY id`, u.id, from, to);
    const lots = db.all("SELECT day, lot_no, question, burned_at FROM draws WHERE user_id = ? AND day LIKE ? AND status = 'done' ORDER BY day, matter", u.id, like).map((r) => ({ ...r, lot: C.lot(r.lot_no, 0) }));
    const moods = db.all("SELECT day, mood, extra, note FROM moods WHERE user_id = ? AND day LIKE ? AND mood != '' ORDER BY id", u.id, like);
    const plans = db.all(`SELECT name, type, custom, date, done_at FROM plans WHERE user_id = ? AND (${between} OR done_at LIKE ?) ORDER BY id`, u.id, from, to, like);
    const pouches = db.all(`SELECT design FROM amulets WHERE user_id = ? AND ${between}`, u.id, from, to);
    const opened = db.get('SELECT COUNT(*) n FROM open_days WHERE user_id = ? AND day LIKE ?', u.id, like).n;
    const word = L.moods, moodN = {};
    for (const m of moods) for (const k of [m.mood, ...jsonList(m.extra)]) if (k) moodN[k] = (moodN[k] || 0) + 1;
    const calm = prs.reduce((t, r) => t + r.minutes, 0), lets = prs.filter((r) => r.kind === 'release').map((r) => { try { const d = JSON.parse(r.detail); return d.before != null ? `${d.before}→${d.after}` : null; } catch { return null; } }).filter(Boolean);
    const out = [`- 打开应用 ${opened} 天`];
    if (deeds.length) out.push(`- 记下的好事（${deeds.length} 件）：${deeds.slice(-12).map((d) => `「${d.text}」`).join('、')}`);
    if (prs.length) out.push(`- 静心：一共 ${calm} 分钟，呼吸 ${prs.filter((r) => r.kind === 'meditate').length} 次，「放下」练习 ${lets.length} 次${lets.length ? `（心里的分数从前到后：${lets.slice(-5).join('、')}，满分 10）` : ''}`);
    if (lots.length) out.push(`- 抽签 ${lots.length} 次：${lots.slice(-8).map((l) => `${grade(l.lot.grade)}「${lotOf(l.lot_no).title || l.lot.title}」${l.question ? `，问的是「${l.question}」` : ''}${l.burned_at ? '（抽到下签后烧掉放下了）' : ''}`).join('；')}`);
    if (moods.length) out.push(`- 心情：${Object.entries(moodN).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${word[k] || k} ${n} 次`).join('、')}${moods.some((m) => m.note) ? `；写下的备注：${moods.filter((m) => m.note).slice(-6).map((m) => `「${m.note}」`).join('、')}` : ''}`);
    const named = (p) => (p.custom || !C.pickType(p.type) ? p.name : L.pickTypes[p.type] || p.type);
    if (plans.length) out.push(`- 安排的事：${plans.slice(-10).map((p) => `「${named(p)}」${p.date ? '' : p.done_at ? '（待办，已做完）' : '（待办，还没定日子）'}`).join('、')}`);
    if (pouches.length) out.push(`- 开了 ${pouches.length} 个福袋`);
    const inputs = deeds.length + prs.length + lots.length + moods.length + plans.length;
    const top = Object.entries(moodN).sort((a, b) => b[1] - a[1])[0];
    return { text: out.join('\n'), inputs, fallback: { opened, deeds: deeds.length, deed: deeds.at(-1)?.text || null, calm, lots: lots.length, upper: lots.filter((l) => l.lot.grade === '上签').length, burned: lots.filter((l) => l.burned_at).length, mood: top ? top[0] : null, plans: plans.length, todosDone: plans.filter((p) => !p.date && p.done_at).length } };
  }
  route('GET', '/api/recap/lines', async ({ req, q }) => {
    const u = requireUser(req), cur = bjDay().slice(0, 7);
    const month = /^\d{4}-\d{2}$/.test(q.get('month') || '') && q.get('month') <= cur ? q.get('month') : cur;
    const lang = LINES_LANG[q.get('lang')] ? q.get('lang') : 'en';
    const f = monthFacts(u, month, lang);
    if (f.inputs < 3) return { status: 'few' };
    const basis = sha256(f.text).slice(0, 16), row = db.get('SELECT * FROM recap_lines WHERE user_id = ? AND month = ? AND lang = ?', u.id, month, lang);
    const done = month < cur, age = row ? Date.now() - Date.parse(row.created_at) : Infinity;
    const out = (r) => ({ count: f.inputs, ...(r.ai ? { status: 'ready', lines: JSON.parse(r.lines) } : { status: 'fallback', facts: f.fallback }) });
    if (row && (row.basis === basis || age < LINES_STALE || (done && row.ai))) return out(row);
    if (!canShare(u, 'recap')) return { status: 'fallback', facts: f.fallback, count: f.inputs, canOptIn: true };
    if (!LINES_AI) return { status: 'fallback', facts: f.fallback, count: f.inputs };
    const key = `${u.id}:${month}:${lang}`;
    if (!linesJobs.has(key)) {
      linesJobs.add(key);
      const save = (lines, ai) => db.run('INSERT INTO recap_lines(user_id, month, lang, basis, lines, ai, created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id, month, lang) DO UPDATE SET basis = excluded.basis, lines = excluded.lines, ai = excluded.ai, created_at = excluded.created_at', u.id, month, lang, basis, JSON.stringify(lines), ai, nowIso());
      const prompt = C.recapPrompt.replace(/\{\{(\w+)\}\}/g, (m, k) => ({ month: `${+month.slice(5)} 月`, facts: f.text, language: LINES_LANG[lang] })[k] ?? m);
      LINES_AI.write(prompt).then((lines) => save(checkLines(lines, C.ask.banned, lang.startsWith('zh')), 1))
        .catch((e) => { console.error('[recap-lines]', e.message); if (!row?.ai) save([], 0); })
        .finally(() => linesJobs.delete(key));
    }
    return row ? out(row) : { status: 'writing', count: f.inputs }; // 有旧的先给旧的，新的写好下次再换
  });
  const nextMonthStart = (month) => { const [y, m] = month.split('-').map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`; };
  // 我的足迹：在 Flow Day 里做过的事，各自的总数（每一项在别的页面都有明细）
  route('GET', '/api/me/footprint', async ({ req }) => {
    const u = requireUser(req), n = (sql) => db.get(sql, u.id).n || 0;
    const days = db.all('SELECT day FROM open_days WHERE user_id = ? ORDER BY day DESC', u.id).map((r) => r.day);
    const prevDay = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd - 1)).toISOString().slice(0, 10); };
    let streak = 0, want = days[0] === bjDay() ? bjDay() : prevDay(bjDay());
    for (const d of days) { if (d !== want) break; streak++; want = prevDay(want); }
    return {
      days: days.length, streak, since: days.length ? days[days.length - 1] : null,
      lots: n('SELECT COUNT(*) n FROM draws WHERE user_id = ?'), asks: n('SELECT COUNT(*) n FROM asks WHERE user_id = ?'),
      pouches: n('SELECT COUNT(*) n FROM amulets WHERE user_id = ?'), deeds: n('SELECT COUNT(*) n FROM deeds WHERE user_id = ?'),
      calm: n('SELECT COALESCE(SUM(minutes), 0) n FROM practices WHERE user_id = ?'), moods: n('SELECT COUNT(*) n FROM moods WHERE user_id = ?'),
      ratings: n('SELECT COUNT(*) n FROM ratings WHERE user_id = ?'), friends: friendsOf(u, true).length,
    };
  });
  route('GET', '/api/me/card', async ({ req }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    return { card: C.energyCard(chartOf(u)), nickname: u.nickname };
  });

  // 今天
  route('GET', '/api/today', async ({ req, q }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const date = validDay(q.get('date'));
    const [y, m, d] = date.split('-').map(Number);
    // 打开记录和会员无关：体验用完、会员到期也照样记下今天来过；fresh = 今天第一次打开（用来撕昨天那页日历）
    const fresh = recordOpen(u) && date === bjDay(), gz = dayGz(date);
    // 撕日历：每天第一次打开，先撕掉昨天那一页
    const yd = new Date(Date.UTC(y, m - 1, d - 1)), prev = almanac(yd.getUTCFullYear(), yd.getUTCMonth() + 1, yd.getUTCDate());
    const a = access(u);
    if (a.mode === 'blocked') throw new HttpError(402, '免费体验已用完', { error: 'paywall', access: a, almanac: almanac(y, m, d), art: { gz, ...C.arts[gz] }, fresh, prev, term: jieqiOn(date) ? C.termCard(jieqiOn(date), chartOf(u)) : null, ...priceInfo() });
    recordUse(u);
    activateInvite(u);
    const drawn = drawsOn(u, date);
    const t = todayFor(birthOf(u), xiOf(u), date, { access: access(requireUser(req)), name: u.nickname });
    t.plans = plansOf(u, t.chart);
    // 待办：还没做完、没定日子的；分了类的里面，今天正适合办的挑一件提出来
    const todo = t.plans.filter((p) => !p.date && !p.done);
    const fit = todo.find((p) => C.pickType(p.type) && fitsDay(chartOf(u), C.pickType(p.type), C.pick.all_ji, y, m, d));
    t.todo = { open: todo.length, fit: fit ? { id: fit.id, name: fit.name, type: fit.type, custom: fit.custom } : null };
    t.bday = bdaySoon(u); // 会员录的档案里 14 天内的生日：今天页待办下面、会员卡顶上提醒
    const pb = bonusDays(u, t.strip.days[0].date, t.strip.days.at(-1).date);
    addBonus(t.chart, t.day, pb[date]); for (const w of t.strip.days) addBonus(t.chart, w.day, pb[w.date]);
    // 会员一天能问几件事：draw 是最后一件（签页打开就接着它：没掷完的接着掷，求完的显示签文），draws 是今天全部
    t.draw = drawOut(drawn.at(-1), t.day.level.k);
    t.draws = drawn.map((r) => drawOut(r, t.day.level.k));
    t.oracle = oracleInfo(u);
    t.jiao = jiaoText();
    t.rate = rateInfo(u, t.chart, date);
    t.moods = moodsOn(u, date);
    t.moodKit = moodKit();
    t.fresh = fresh;
    t.prev = prev;
    t.luck = { unused: deedsHave(u), per: C.luck.deeds.per_amulet, energy: energyHave(u), energyPer: C.luck.energy.per_amulet_minutes, hanging: hangHoliday(u) };
    withMoods(u, t.strip);
    t.news = newsFor(u);
    t.chat = { on: chatOn };
    return t;
  });
  // 今天页滑到别的周：那一周 7 天的数据
  route('GET', '/api/week', async ({ req, q }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const a = access(u);
    if (a.mode === 'blocked') throw new HttpError(402, '免费体验已用完', { error: 'paywall', access: a, ...priceInfo() });
    const c = chart(birthOf(u), xiOf(u), engineVer()), w = weekStrip(c, stripDay(q)), pb = bonusDays(u, w.days[0].date, w.days.at(-1).date);
    for (const x of w.days) addBonus(c, x.day, pb[x.date]);
    return withMoods(u, w);
  });
  route('GET', '/api/demo/week', async ({ q }) => weekStrip(chart(DEMO_BIRTH, null, engineVer()), stripDay(q)));
  route('GET', '/api/demo/today', async ({ q }) => {
    return todayFor(DEMO_BIRTH, null, validDay(q.get('date')), { name: DEMO_NAME, demo: true, plans: [], draw: null });
  });
  // Ask Flow Day（server/chat.js）：解签要用它算「那一天对你怎样」，接口在后面和别的一起注册
  const chatApi = makeChat({ requireSharing, db, env, log, fetch: fetchImpl, C, HttpError, bad, limit, bjDay, nowIso, requireUser, access, chartOf, friendsOf, priceInfo, petOf: (u) => petOf(u, chartOf(u), paidPlus(u)) });
  let names = null; // 中文名（server/names.js，后面注册）：签卡上盖名章
  // ----- 每日一签：默念所求 → 摇签（先只知道签号）→ 掷筊向神明确认 → 解签 -----
  // status：pending 摇出了签、还没掷出圣杯；done 圣杯，签文可以看；
  // reask 连续 max_tries 次都是阴杯，换个问题重新摇（一天最多 max_rounds 轮）；closed 掷满了没有圣杯，今天不能再求
  // 一签问一事（再求一签，2026-12）：免费（含公测期 MEMBER_FOR_ALL）一天一件事；真付费会员（paidPlus）一天最多 MATTERS 件，
  // 每件是一次完整的求签（matter = 1、2、3）：自己的问题、自己的摇签和掷筊、自己的签号和解读，都留在签谱里。
  // 同一件事不重求：是不是「另一件事」由页面上的话引导，程序只拦今天问过的一模一样的问题。不卖「重抽」，也不卖福袋。
  const J = C.jiao, MATTERS = 3;
  const mattersFor = (u) => (paidPlus(u) ? MATTERS : 1);
  const jiaoText = () => ({ steps: J.steps, intro: J.intro, drawn: J.drawn, rules: J.rules, results: J.results, giveUp: J.give_up, reask: J.reask, roundsOut: J.rounds_out, maxTries: J.max_tries, maxRounds: J.max_rounds });
  function drawOut(r, level) {
    if (!r) return null;
    const tosses = JSON.parse(r.tosses || '[]'), matter = r.matter || 1;
    if (r.status === 'done') return { status: 'done', matter, ...C.lot(r.lot_no, level, topicOf(r)), question: r.question, tosses, round: r.rounds, burned: !!r.burned_at, deep: !!r.reading };
    return { status: r.status, matter, no: r.lot_no, question: r.question, tosses, round: r.rounds, roundsLeft: Math.max(0, J.max_rounds - r.rounds) };
  }
  // 问的是哪类事：从问题里认，认出来的那类在解签里排第一
  const topicOf = (r) => C.lotTopicOf(r.question);
  const drawGate = (u) => {
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const a = access(u);
    if (a.mode === 'blocked') throw new HttpError(402, '免费体验已用完', { error: 'paywall', access: a, ...priceInfo() });
  };
  const levelOn = (u, date) => { const [y, m, d] = date.split('-').map(Number); return dayOut(chartOf(u), y, m, d, false).level.k; };
  const drawsOn = (u, date) => db.all('SELECT * FROM draws WHERE user_id = ? AND day = ? ORDER BY matter', u.id, date);
  const drawRow = (u, date, matter) => db.get('SELECT * FROM draws WHERE user_id = ? AND day = ? AND matter = ?', u.id, date, matter);
  // 哪一件：不传就是今天最后一件（老页面只认一件，照旧可用）
  const matterOf = (v, rows) => {
    if (v == null || v === '') return rows.at(-1)?.matter || 1;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > MATTERS) throw bad('Invalid matter');
    return n;
  };
  // 同一个问题：忽略大小写、空格和标点
  const sameAsk = (a, b) => { const f = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, ''); return !!f(a) && f(a) === f(b); };
  // 签号：由「用户 + 日期 + 第几件 + 第几轮」决定，当天不变（第 1 件和以前一样）；同一天几件事不重号
  function lotFor(u, date, matter, round, rows) {
    const key = (matter > 1 ? `${date}~${matter}` : date) + (round > 1 ? `#${round}` : '');
    const taken = rows.filter((r) => r.matter !== matter).map((r) => r.lot_no);
    let no = C.lotNumber(u.id, key);
    for (let k = 1; taken.includes(no) && k < 400; k++) no = C.lotNumber(u.id, `${key}~${k}`);
    return no;
  }
  // 今天页、签页用：今天的几件事，和这个人一天能问几件、名章
  const oracleInfo = (u) => ({ max: mattersFor(u), plus: paidPlus(u), seal: names.sealName(u) });
  // 摇签：每件事一支，当天不变；摇出来先是 pending，要掷筊确认
  route('POST', '/api/draws/today', async ({ req, body }) => {
    const u = requireUser(req);
    drawGate(u);
    const date = validDay(body.date);
    const question = str(body.question, env.US_EDITION === '1' ? 80 : 30, '所问之事');
    const rows = drawsOn(u, date), matter = matterOf(body.matter, rows), old = rows.find((r) => r.matter === matter);
    const others = rows.filter((r) => r.matter !== matter);
    if (old) {
      // 三次都是阴杯：换个问题重新摇一支（签号跟着轮次变）
      if (old.status === 'reask') {
        if (old.rounds >= J.max_rounds) throw new HttpError(409, J.rounds_out);
        if (!question || question === old.question) throw bad('换个问题再求，写下新的问题');
        if (others.some((r) => sameAsk(r.question, question))) throw new HttpError(400, 'You already asked about this today.', { error: 'same_matter' });
        const round = old.rounds + 1;
        db.run("UPDATE draws SET lot_no = ?, question = ?, status = 'pending', tosses = '[]', rounds = ? WHERE user_id = ? AND day = ? AND matter = ?", lotFor(u, date, matter, round, rows), question, round, u.id, date, matter);
      }
    } else {
      const last = rows.at(-1);
      if (matter !== (last?.matter || 0) + 1) throw bad('Ask one matter at a time');
      if (matter > 1) {
        // 再求一签：真付费会员才有；前一件要先求完；问的要是另一件事
        if (matter > mattersFor(u)) throw new HttpError(402, 'One lot answers one matter a day. Flow Day Signature members can ask about up to three.', { error: 'need_plus', max: mattersFor(u) });
        if (!['done', 'closed'].includes(last.status)) throw new HttpError(409, 'Finish the lot you are asking about first.', { error: 'matter_open' });
        if (!question) throw bad('Write down the new matter first.');
        if (rows.some((r) => sameAsk(r.question, question))) throw new HttpError(400, 'You already asked about this today.', { error: 'same_matter' });
      }
      db.run("INSERT OR IGNORE INTO draws(user_id, day, matter, lot_no, question, status, tosses, created_at) VALUES(?,?,?,?,?,'pending','[]',?)", u.id, date, matter, lotFor(u, date, matter, 1, rows), question, nowIso());
    }
    return { draw: drawOut(drawRow(u, date, matter), levelOn(u, date)) };
  });
  // 掷筊：结果由服务器定，按两块筊杯各自正反一半的概率：圣杯 1/2，笑杯 1/4，阴杯 1/4
  route('POST', '/api/draws/today/toss', async ({ req, body }) => {
    const u = requireUser(req);
    drawGate(u);
    const date = validDay(body.date);
    const rows = drawsOn(u, date), matter = matterOf(body.matter, rows), r = drawRow(u, date, matter);
    if (!r) throw bad('先摇一支签');
    if (r.status !== 'pending') return { toss: null, draw: drawOut(r, levelOn(u, date)) };
    const question = 'question' in body ? str(body.question, env.US_EDITION === '1' ? 80 : 30, '所问之事') : r.question;
    // 掷筊时改了问题：和求签一样，不能是今天另一件已经问过的事
    if (question !== r.question && rows.some((x) => x.matter !== matter && sameAsk(x.question, question))) throw new HttpError(400, 'You already asked about this today.', { error: 'same_matter' });
    const before = JSON.parse(r.tosses || '[]');
    // 本地开发和浏览器走查用：JIAO_FAKE=xiao,sheng 表示第 1 次笑杯、第 2 次圣杯，依此类推。线上不要设
    const fake = (process.env.JIAO_FAKE || '').split(',').filter((x) => ['sheng', 'xiao', 'yin'].includes(x));
    const faces = [crypto.randomInt(2), crypto.randomInt(2)];
    const toss = fake.length ? fake[before.length % fake.length] : faces[0] !== faces[1] ? 'sheng' : faces[0] ? 'xiao' : 'yin';
    const tosses = [...before, toss];
    const status = toss === 'sheng' ? 'done' : tosses.length < J.max_tries ? 'pending'
      : tosses.every((x) => x === 'yin') ? (r.rounds < J.max_rounds ? 'reask' : 'closed') : 'closed';
    db.run('UPDATE draws SET tosses = ?, status = ?, question = ? WHERE user_id = ? AND day = ? AND matter = ?', JSON.stringify(tosses), status, question, u.id, date, matter);
    return { toss, draw: drawOut(drawRow(u, date, matter), levelOn(u, date)) };
  });
  // 签谱：抽过的签都在这里，可以回看（同一天几件事，后问的在前）
  route('GET', '/api/draws', async ({ req }) => {
    const u = requireUser(req);
    return {
      list: db.all("SELECT day, matter, lot_no, question, reading FROM draws WHERE user_id = ? AND status = 'done' AND burned_at IS NULL ORDER BY day DESC, matter DESC LIMIT 200", u.id)
        .map((r) => ({ day: r.day, matter: r.matter, question: r.question, deep: !!r.reading, ...C.lot(r.lot_no, 0, topicOf(r)) })),
      oracle: oracleInfo(u),
    };
  });
  // 烧签：只烧自己的下签，一支一支烧（matter 不传是当天最后一件，和摇签、掷筊一样）。不删记录，只记下烧掉的时间，签谱和月度回顾里就不再出现。
  // 福袋照旧：一周最多一个，烧几支都一样
  route('POST', '/api/draws/burn', async ({ req, body }) => {
    const u = requireUser(req);
    const day = String(body.day || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw bad('Invalid date');
    const matter = matterOf(body.matter, drawsOn(u, day));
    const r = db.get("SELECT * FROM draws WHERE user_id = ? AND day = ? AND matter = ? AND status = 'done'", u.id, day, matter);
    if (!r) throw new HttpError(404, 'Lot not found');
    if (C.lot(r.lot_no, 0).grade !== '下签') throw bad('Only a Lower lot can be burned');
    if (!r.burned_at) { db.run('UPDATE draws SET burned_at = ? WHERE user_id = ? AND day = ? AND matter = ?', nowIso(), u.id, day, matter); burnPouch(u, day, matter); }
    return { ok: true, day, matter, pouch: pouchState(u) };
  });
  // 解签（the lot master's reading）：真付费会员，一支签逐句讲签诗，再给一份按点开那一刻起卦得出的建议（casting.js）；每支签每种语言只生成一次（draws.reading）。
  // 接着想问的交给 Ask Flow Day（对话的背景里带着这份解签），这里不做第二个对话。
  const lotReader = makeLotReader(env, fetchImpl, log), readingJobs = new Map();
  route('POST', '/api/draws/reading', async ({ req, body }) => {
    const u = requireUser(req);
    const day = String(body.day || ''), matter = Number(body.matter ?? 1);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isInteger(matter) || matter < 1 || matter > MATTERS) throw bad('Invalid lot');
    const lang = ['en', 'es', 'zh', 'zh-Hant'].includes(req.headers['x-lang']) ? req.headers['x-lang'] : 'en';
    const row = () => db.get("SELECT * FROM draws WHERE user_id = ? AND day = ? AND matter = ? AND status = 'done' AND burned_at IS NULL", u.id, day, matter);
    const r = row();
    if (!r) throw new HttpError(404, 'Lot not found');
    const have = (x) => { try { return JSON.parse(x.reading || '{}')[lang] || null; } catch { return null; } };
    // 起卦的底（cast）只存着，不给页面
    const show = ({ cast, ...x }) => (x.advice && cast ? { ...x, advice: { ...x.advice, lean: cast.lean, at: cast.at } } : x);
    if (have(r)) return { reading: show(have(r)) };
    // 已经写好的解签一直能看（会员到期也能看），新写一份要真付费会员
    if (!paidPlus(u)) throw new HttpError(402, "Flow Day Master's reading comes with Flow Day Signature.", { error: 'need_plus' });
    if (!lotReader.mode) throw new HttpError(503, 'The reading is not available right now.', { error: 'reading_off' });
    const check = () => requireSharing(u, 'lot');
    check();
    const key = `${u.id}:${day}:${matter}:${lang}`;
    if (!readingJobs.has(key)) {
      // 新写一份才算次数（写好的直接给）：失败不缓存、一次失败是两次模型调用，所以每人每天最多试 20 次
      if (!limit('reading:' + u.id, 20, DAY_MS)) throw new HttpError(429, 'You have asked for many readings today. Please try again tomorrow.', { error: 'reading_limit' });
      const L = usContent(lang), en = L.oracle.lots[String(r.lot_no)] || {}, lot = C.lot(r.lot_no, levelOn(u, day), topicOf(r)), asked = lot.topics.find((x) => x.asked);
      const f = { lang, no: r.lot_no, title: en.title, grade: L.oracle.grades[lot.grade] || lot.grade, keyword: en.keyword, verse: en.verse, poem: lot.poem, jieqian: lot.jieqian, plain: lot.plain, reading: en.reading,
        topic: asked ? `${L.oracle.topics?.[asked.key]?.name || asked.name}: ${asked.stars} of 5 stars. ${L.oracle.topics?.[asked.key]?.advice?.[String(asked.stars)]?.say || asked.say}` : '',
        question: r.question, day, today: chatApi.dayFacts(u, lang, day) };
      // 「给你的建议」按点开解签的那一刻起卦：这个人当地的钟点（页面带来，离现在太远就不认，用服务器的钟点）。
      // 同一支签换一种语言再写，用第一次起卦的那一刻，建议不会变成另一回事
      let prev = null; try { prev = Object.values(JSON.parse(r.reading || '{}')).find((x) => x?.cast?.at)?.cast.at || null; } catch {}
      const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(body.at || '')), now = new Date();
      const local = m && Math.abs(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - now.getTime()) < 15 * 3600000 ? { y: +m[1], m: +m[2], d: +m[3], h: +m[4], min: +m[5] } : null;
      const wall = prev || local || { y: now.getUTCFullYear(), m: now.getUTCMonth() + 1, d: now.getUTCDate(), h: now.getUTCHours(), min: now.getUTCMinutes() };
      const { xi, ji } = mapLuck(chartOf(u)), casting = castAdvice(M, wall, { xi, ji, topic: asked?.key || '' });
      f.casting = casting.facts;
      readingJobs.set(key, lotReader.read(f, C.ask.banned, check).then((x) => {
        const out = { ...x, lines: en.verse.map((v, i) => ({ verse: v, meaning: x.lines[i] })), lang, at: nowIso(), cast: casting.cast };
        const cur = row(); let all = {}; try { all = JSON.parse(cur?.reading || '{}'); } catch {}
        db.run('UPDATE draws SET reading = ? WHERE user_id = ? AND day = ? AND matter = ?', JSON.stringify({ ...all, [lang]: out }), u.id, day, matter);
        log.info(`[lot-reading] user=${u.id} ${day}#${matter} lot=${r.lot_no} ${lang}`);
        return out;
      }).finally(() => readingJobs.delete(key)));
    }
    try { return { reading: show(await readingJobs.get(key)) }; } catch (e) {
      log.error(`[lot-reading] user=${u.id} ${e.message}`);
      throw new HttpError(502, 'The reading could not be written just now. Please try again.', { error: 'reading_failed' });
    }
  });

  // 埋点：批量上报，失败不影响使用
  route('POST', '/api/events', async ({ req, body, ip }) => {
    if (!limit('ev:' + ip, 600, 3600000)) return { ok: false };
    const u = currentUser(req);
    const list = Array.isArray(body.events) ? body.events.slice(0, 30) : [];
    const anon = String(body.anonId || '').slice(0, 64);
    for (const e of list) {
      const name = String(e?.name || '');
      if (!/^[a-z][a-z0-9_]{1,39}$/.test(name)) continue;
      db.run('INSERT INTO events(user_id, anon_id, name, props, created_at, ip, ua) VALUES(?,?,?,?,?,?,?)', u ? u.id : null, anon, name, JSON.stringify(e.props && typeof e.props === 'object' ? e.props : {}).slice(0, 1000), nowIso(), String(ip || '').slice(0, 64) || null, String(req.headers['user-agent'] || '').slice(0, 300) || null);
    }
    return { ok: true };
  });


  // 计划
  // 挑日子：给一件事在一段时间里挑 3 个合适的日子
  route('POST', '/api/pick', async ({ req, body }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const a = access(u);
    if (a.mode === 'blocked') throw new HttpError(402, '免费体验已用完', { error: 'paywall', access: a, ...priceInfo() });
    const type = C.pickType(body.type);
    if (!type) throw bad('请选一类事');
    const range = ['month', '1m', '3m'].includes(body.range) ? body.range : '1m';
    return { type: type.name, range, ...pickDays(chartOf(u), type, C.pick.all_ji, validDay(body.today), range) };
  });
  const planFields = (body, partial) => {
    const f = {};
    if (!partial || 'name' in body) f.name = str(body.name, 60, '计划名称') || (C.pickType(body.type) ? body.type : '');
    // 自己写的事：名字照用户写的显示，type 是它最像的那类事（挑日子用）
    if (!partial || 'custom' in body) f.custom = body.custom ? 1 : 0;
    if (f.custom && 'name' in f && f.name.length < 2) throw bad('写一下要做什么事');
    // 自己写的事可以不分类（只是一条待办，不帮它挑日子）
    if (!partial || 'type' in body) { if (body.custom && !body.type) f.type = ''; else if (!C.pickType(body.type)) throw bad('计划类型不对'); else f.type = body.type; }
    if ('done' in body) f.done_at = body.done ? nowIso() : null;
    if (!partial || 'date' in body) { f.date = body.date == null ? null : planDate(body.date); if (body.date != null && !f.date) throw bad('日期格式不对'); }
    if (!partial || 'hour' in body) { const h = body.hour == null ? null : parseInt(body.hour, 10); if (h != null && !(h >= 0 && h <= 11)) throw bad('时段不对'); f.hour = h; }
    if (!partial || 'reason' in body) f.reason = str(body.reason, 120, '理由');
    if (!partial && !f.type && !(f.custom && f.date == null)) throw bad('计划类型不对'); // 不分类的只能是没定日子的待办
    return f;
  };
  route('POST', '/api/plans', async ({ req, body }) => {
    const u = requireUser(req);
    const f = planFields(body, false);
    if (!f.name) throw bad('写一下要做什么事');
    // 只算还没过的（和没定日子的）：过去的计划页面上不显示、也删不了，不能占名额
    const today = planUtc(bjDay());
    if (db.all('SELECT date FROM plans WHERE user_id = ? AND done_at IS NULL', u.id).filter((p) => !p.date || planUtc(p.date) >= today).length >= 50) throw bad('计划太多了，先删掉一些吧');
    const r = db.run('INSERT INTO plans(user_id, name, type, date, hour, reason, custom, created_at) VALUES(?,?,?,?,?,?,?,?)', u.id, f.name, f.type, f.date, f.hour, f.reason, f.custom, nowIso());
    const pl = db.get('SELECT id, name, type, date, hour, reason, custom FROM plans WHERE id = ?', Number(r.lastInsertRowid));
    return { plan: { ...pl, custom: !!pl.custom } };
  });
  route('PUT', '/api/plans/:id', async ({ req, body, params }) => {
    const u = requireUser(req);
    const f = planFields(body, true);
    const keys = Object.keys(f);
    if (!keys.length) return { ok: true };
    const r = db.run(`UPDATE plans SET ${keys.map((k) => k + ' = ?').join(', ')} WHERE id = ? AND user_id = ?`, ...keys.map((k) => f[k]), Number(params.id), u.id);
    if (!r.changes) throw new HttpError(404, '计划不存在');
    return { ok: true };
  });
  // ----- 外部日历（只读）：订阅链接或 .ics 文件，取前一个月到后三个月；订阅链接 6 小时内看月历时顺手重取 -----
  const EXT_MAX = 5, EXT_STALE = 6 * 3600000;
  // 每个日历一种颜色（避开计划的绿色和杯子的黄、粉），新连的取第一个没人用的
  const urlBox = makeUrlBox({ key: env.EXTCAL_KEY, keyFile: env.EXTCAL_KEY_FILE });
  const EXT_COLORS = ['#5b7fb5', '#8a6bb0', '#3f8f8a', '#d07a3a', '#b0517a', '#6b7280'];
  const extWindow = () => { const t = Date.now(); return { from: new Date(t - 31 * DAY_MS).toISOString().slice(0, 10), to: new Date(t + 92 * DAY_MS).toISOString().slice(0, 10) }; };
  const extTz = (body, req) => String(body.tz || req.headers['x-tz'] || '').slice(0, 64) || null;
  function extStore(cal, parsed) {
    db.tx(() => {
      db.run('DELETE FROM ext_events WHERE cal_id = ?', cal.id);
      for (const e of parsed.events) db.run('INSERT INTO ext_events(cal_id, user_id, title, all_day, start, end) VALUES(?,?,?,?,?,?)', cal.id, cal.user_id, e.title, e.allDay ? 1 : 0, e.start, e.end);
      db.run('UPDATE ext_cals SET synced_at = ?, error = NULL WHERE id = ?', nowIso(), cal.id);
    });
  }
  async function extSync(cal) {
    try { extStore(cal, parseIcs(await fetchIcs(urlBox.open(cal.url)), { ...extWindow(), tz: cal.tz })); return true; }
    catch (e) { db.run('UPDATE ext_cals SET error = ?, synced_at = ? WHERE id = ?', String(e.message).slice(0, 60), nowIso(), cal.id); return false; }
  }
  const extSyncing = new Set();
  function extEventsOf(u, ym) {
    const cals = db.all('SELECT * FROM ext_cals WHERE user_id = ?', u.id);
    for (const c of cals) if (c.kind === 'url' && !extSyncing.has(c.id) && (!c.synced_at || Date.now() - Date.parse(c.synced_at) > EXT_STALE)) { extSyncing.add(c.id); extSync(c).finally(() => extSyncing.delete(c.id)); }
    if (!cals.length) return [];
    const [y, m] = ym.split('-').map(Number), a = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10), b = new Date(Date.UTC(y, m, 2)).toISOString().slice(0, 10);
    return db.all('SELECT cal_id c, title t, all_day a, start s, end e FROM ext_events WHERE user_id = ? AND start < ? AND end > ? ORDER BY start LIMIT 1500', u.id, b, a);
  }
  const extOut = (c) => ({ id: c.id, kind: c.kind, name: c.name, color: c.color || EXT_COLORS[0], host: c.host || '', syncedAt: c.synced_at, error: c.error, n: db.get('SELECT COUNT(*) n FROM ext_events WHERE cal_id = ?', c.id).n });
  route('GET', '/api/extcals', async ({ req }) => { const u = requireUser(req); return { list: db.all('SELECT * FROM ext_cals WHERE user_id = ? ORDER BY id', u.id).map(extOut), colors: EXT_COLORS }; });
  async function extAdd(u, kind, { url = null, name, tz, text }) {
    if (db.get('SELECT COUNT(*) n FROM ext_cals WHERE user_id = ?', u.id).n >= EXT_MAX) throw bad(`最多连接 ${EXT_MAX} 个日历`);
    let parsed;
    try { parsed = parseIcs(text ?? await fetchIcs(url), { ...extWindow(), tz }); } catch (e) { throw bad(kind === 'url' ? '这个链接打不开，或者不是日历订阅地址' : '这个文件不是日历文件（.ics）'); }
    const label = parsed.name || str(name, 40, '名称') || (url ? new URL(url).hostname : '日历');
    const used = new Set(db.all('SELECT color FROM ext_cals WHERE user_id = ?', u.id).map((r) => r.color));
    const color = EXT_COLORS.find((c) => !used.has(c)) || EXT_COLORS[0];
    const id = Number(db.run('INSERT INTO ext_cals(user_id, kind, name, url, host, tz, color, created_at) VALUES(?,?,?,?,?,?,?,?)', u.id, kind, label, urlBox.seal(url), url ? new URL(url).hostname : null, tz, color, nowIso()).lastInsertRowid);
    const cal = db.get('SELECT * FROM ext_cals WHERE id = ?', id);
    extStore(cal, parsed);
    return { cal: extOut(db.get('SELECT * FROM ext_cals WHERE id = ?', id)) };
  }
  route('POST', '/api/extcals', async ({ req, body }) => {
    const u = requireUser(req);
    if (!limit('extcal:' + u.id, 30, DAY_MS)) throw new HttpError(429, '今天连得有点多了，明天再来吧');
    const url = normalizeUrl(body.url);
    if (!url || url.length > 1000) throw bad('请贴一个以 https:// 或 webcal:// 开头的日历链接');
    return extAdd(u, 'url', { url, name: body.name, tz: extTz(body, req) });
  });
  route('POST', '/api/extcals/file', async ({ req, body }) => {
    const u = requireUser(req);
    if (!limit('extcal:' + u.id, 30, DAY_MS)) throw new HttpError(429, '今天连得有点多了，明天再来吧');
    return extAdd(u, 'file', { name: body.name, tz: extTz(body, req), text: String(body.ics || '') });
  });
  route('POST', '/api/extcals/:id/refresh', async ({ req, params }) => {
    const u = requireUser(req), c = db.get("SELECT * FROM ext_cals WHERE id = ? AND user_id = ? AND kind = 'url'", Number(params.id), u.id);
    if (!c) throw new HttpError(404, '没有这个日历');
    if (!limit('extsync:' + u.id, 60, DAY_MS)) throw new HttpError(429, '刷新太频繁了，稍后再试');
    await extSync(c);
    return { cal: extOut(db.get('SELECT * FROM ext_cals WHERE id = ?', c.id)) };
  });
  route('PUT', '/api/extcals/:id', async ({ req, params, body }) => {
    const u = requireUser(req), c = db.get('SELECT * FROM ext_cals WHERE id = ? AND user_id = ?', Number(params.id), u.id);
    if (!c) throw new HttpError(404, '没有这个日历');
    if (body.color != null) { if (!EXT_COLORS.includes(body.color)) throw bad('颜色不对'); db.run('UPDATE ext_cals SET color = ? WHERE id = ?', body.color, c.id); }
    if (body.name != null) { const n = str(body.name, 40, '名称'); if (n) db.run('UPDATE ext_cals SET name = ? WHERE id = ?', n, c.id); }
    return { cal: extOut(db.get('SELECT * FROM ext_cals WHERE id = ?', c.id)), colors: EXT_COLORS };
  });
  route('DELETE', '/api/extcals/:id', async ({ req, params }) => {
    const u = requireUser(req), id = Number(params.id);
    db.tx(() => { if (db.run('DELETE FROM ext_cals WHERE id = ? AND user_id = ?', id, u.id).changes) db.run('DELETE FROM ext_events WHERE cal_id = ?', id); });
    return { ok: true };
  });
  route('DELETE', '/api/plans/:id', async ({ req, params }) => {
    const u = requireUser(req);
    db.run('DELETE FROM plans WHERE id = ? AND user_id = ?', Number(params.id), u.id);
    return { ok: true };
  });

  // ----- 问事 -----
  // 起卦和倾向由规则算好并立刻返回；白话解读交给 AI 在后台写，页面轮询。AI 两次都失败就退回次数，稍后再自动重试。
  // 会员问事不限次（只有每天 20 次的防刷）；体验期送 1 次；以前单买的次数没会员时还能用
  function askQuota(u) {
    const a = access(u), member = a.mode === 'member';
    const used = member ? 0 : db.get("SELECT COUNT(*) n FROM asks WHERE user_id = ? AND charge = 'free'", u.id).n;
    return { mode: a.mode, unlimited: member, free: a.mode === 'free' ? Math.max(0, 1 - used) : 0, credits: u.ask_credits || 0, ready: AI.enabled };
  }
  const qkeyOf = (q) => q.replace(/[\s\p{P}\p{S}]/gu, '').toLowerCase();
  // 追问和回看：次数、天数、回看选项都在 content/ask.json 的 follow 里
  const FO = C.ask.follow;
  // 八卦按先天数排好（页面演推算时转的那个八卦环）
  const TRIS = Object.entries(C.ask.trigrams).sort((x, y) => x[1].num - y[1].num).map(([name, t]) => ({ name, num: t.num, lines: t.lines, image: t.image, wx: t.wx }));
  const bjAfter = (iso, days) => bjDay(new Date(Date.parse(iso) + days * DAY_MS));
  const outcomeOf = (key) => C.ask.follow.outcomes.find((o) => o.key === key) || null;
  function reviewOf(a) {
    const dueDay = bjAfter(a.created_at, FO.review_days), today = bjDay();
    const o = a.outcome && a.outcome !== 'dismiss' ? outcomeOf(a.outcome) : null;
    return {
      dueDay, due: a.status === 'done' && today >= dueDay,
      outcome: o ? { key: o.key, text: o.text } : null, note: a.outcome_note || '', reviewedAt: a.reviewed_at || null,
      // 今天页要不要提醒：到了日子、还没回看也没点过“不用了”、没过提醒期
      remind: a.status === 'done' && !a.outcome && today >= dueDay && today <= bjAfter(a.created_at, FO.review_days + FO.review_window),
    };
  }
  const askOut = (a) => ({
    id: a.id, question: a.question, category: a.category, gua: JSON.parse(a.gua), days: JSON.parse(a.days),
    pickType: (C.ask.categories.find((x) => x.name === a.category) || {}).pick || null,
    status: a.status, reading: a.reading ? JSON.parse(a.reading) : null, createdAt: a.created_at, review: reviewOf(a),
  });
  const followOut = (f) => ({ id: f.id, question: f.question, status: f.status, reading: f.reading ? JSON.parse(f.reading) : null, createdAt: f.created_at });
  // 失败的追问不算次数
  const followsOf = (a) => db.all('SELECT * FROM ask_follows WHERE ask_id = ? ORDER BY id', a.id);
  function followInfo(a, list = followsOf(a)) {
    const until = bjAfter(a.created_at, FO.days);
    const used = list.filter((f) => f.status !== 'failed').length;
    const open = a.status === 'done' && bjDay() <= until;
    return { max: FO.max, left: open ? Math.max(0, FO.max - used) : 0, until, open };
  }
  const askDetail = (a) => { const list = followsOf(a); return { ...askOut(a), follows: list.map(followOut), follow: followInfo(a, list) }; };
  function askPrompt(a) {
    const g = JSON.parse(a.gua), T = C.ask.trigrams;
    const tri = (x) => `${x.name}卦（${T[x.name].image}）`;
    const v = {
      question: a.question, category: a.category, time: g.cast.text, moving: g.moving, tendency: g.tendency, today: g.today || '',
      method: g.cast.method === 'time' ? '用问事那一刻的时间起卦' : `用户报了三个数 ${g.cast.nums.join('、')}`,
      ben: g.ben.name, ben_gist: g.ben.gist, hu: g.hu.name, hu_gist: g.hu.gist, bian: g.bian.name, bian_gist: g.bian.gist,
      ti: tri(g.ti), ti_wx: g.ti.wx, yong: tri(g.yong), yong_wx: g.yong.wx, bian_yong: tri(g.bianYong), bian_yong_wx: g.bianYong.wx,
      now_rel: `${g.now.rel}（${g.now.text}）`, later_rel: `${g.later.rel}（${g.later.text}）`,
      month: `${g.month.zhi}月（${g.month.wx}当令）`, ti_state: g.month.state,
    };
    return C.askPrompt.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in v ? String(v[k]) : m));
  }
  const asking = new Set();
  function runAsk(id) {
    if (asking.has(id)) return;
    const a = db.get("SELECT * FROM asks WHERE id = ? AND status = 'pending'", id);
    if (!a) return;
    asking.add(id);
    db.run('UPDATE asks SET attempts = attempts + 1, tried_at = ? WHERE id = ?', nowIso(), id);
    AI.write(askPrompt(a)).then(({ reading, ms }) => {
      const r = checkReading(reading, C.ask.banned);
      db.run("UPDATE asks SET status = 'done', reading = ?, model = ?, ms = ?, done_at = ?, error = NULL WHERE id = ?", JSON.stringify(r), AI.model, ms, nowIso(), id);
    }).catch((e) => {
      const cur = db.get('SELECT attempts, charge, user_id FROM asks WHERE id = ?', id);
      if (!cur) return;
      if (cur.attempts % 2 === 1) { setTimeout(() => runAsk(id), 1500); return; } // 每轮失败自动再试一次
      db.tx(() => {
        db.run("UPDATE asks SET status = 'failed', error = ?, charge = 'none' WHERE id = ?", String(e.message).slice(0, 300), id);
        if (cur.charge === 'credit') db.run('UPDATE users SET ask_credits = ask_credits + 1 WHERE id = ?', cur.user_id);
      });
    }).finally(() => asking.delete(id));
  }
  function followPrompt(a, f) {
    const g = JSON.parse(a.gua), r = JSON.parse(a.reading);
    const prev = db.all("SELECT question, reading FROM ask_follows WHERE ask_id = ? AND id < ? AND status = 'done' ORDER BY id", a.id, f.id);
    const v = {
      question: a.question, category: a.category, tendency: g.tendency,
      ben: g.ben.name, ben_gist: g.ben.gist, hu: g.hu.name, hu_gist: g.hu.gist, bian: g.bian.name, bian_gist: g.bian.gist,
      now_rel: `${g.now.rel}（${g.now.text}）`, later_rel: `${g.later.rel}（${g.later.text}）`,
      reading: [r.headline, ...r.body, '建议：' + r.advice].join(' '),
      history: prev.length ? prev.map((p, i) => { const x = JSON.parse(p.reading); return `${i + 1}. 问：${p.question}\n   答：${x.answer}（建议：${x.advice}）`; }).join('\n') : '（没有）',
      follow: f.question,
    };
    return C.askFollowPrompt.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in v ? String(v[k]) : m));
  }
  const following = new Set();
  function runFollow(id) {
    if (following.has(id)) return;
    const f = db.get("SELECT * FROM ask_follows WHERE id = ? AND status = 'pending'", id);
    const a = f && db.get("SELECT * FROM asks WHERE id = ? AND status = 'done'", f.ask_id);
    if (!a) return;
    following.add(id);
    db.run('UPDATE ask_follows SET attempts = attempts + 1, tried_at = ? WHERE id = ?', nowIso(), id);
    AI.write(followPrompt(a, f), 'follow').then(({ reading, ms }) => {
      const r = checkFollow(reading, C.ask.banned);
      db.run("UPDATE ask_follows SET status = 'done', reading = ?, model = ?, ms = ?, done_at = ?, error = NULL WHERE id = ?", JSON.stringify(r), AI.model, ms, nowIso(), id);
    }).catch((e) => {
      const cur = db.get('SELECT attempts FROM ask_follows WHERE id = ?', id);
      if (!cur) return;
      if (cur.attempts % 2 === 1) { setTimeout(() => runFollow(id), 1500); return; }
      db.run("UPDATE ask_follows SET status = 'failed', error = ? WHERE id = ?", String(e.message).slice(0, 300), id);
    }).finally(() => following.delete(id));
  }
  // 重启后把没写完的接着写
  setTimeout(() => {
    for (const a of db.all("SELECT id FROM asks WHERE status = 'pending'")) runAsk(a.id);
    for (const f of db.all("SELECT id FROM ask_follows WHERE status = 'pending'")) runFollow(f.id);
  }, 1000).unref?.();
  const refuseCheck = (question) => {
    for (const [kind, words] of Object.entries(C.ask.refuse)) {
      if (words.some((w) => question.includes(w))) throw new HttpError(400, C.ask.refuse_text.replace('{kind}', kind), { error: 'refused' });
    }
  };

  route('GET', '/api/asks/quota', async ({ req }) => {
    const u = requireUser(req);
    return { ...askQuota(u), categories: C.ask.categories.map((x) => x.name), moment: (({ text, inputs }) => ({ text, inputs }))(momentOf(Date.now())) };
  });
  route('GET', '/api/asks', async ({ req }) => {
    const u = requireUser(req);
    return { list: db.all('SELECT * FROM asks WHERE user_id = ? ORDER BY id DESC LIMIT 50', u.id).map((a) => { const o = askOut(a); return { id: o.id, question: o.question, category: o.category, tendency: o.gua.tendency, ben: o.gua.ben.name, lines: o.gua.ben.lines, moving: o.gua.moving, trend: [o.gua.now.rel, o.gua.later.rel], status: o.status, createdAt: o.createdAt, outcome: o.review.outcome, remind: o.review.remind }; }) };
  });
  route('GET', '/api/asks/:id', async ({ req, params }) => {
    const u = requireUser(req);
    let a = db.get('SELECT * FROM asks WHERE id = ? AND user_id = ?', Number(params.id), u.id);
    if (!a) throw new HttpError(404, '没有这条问事记录');
    // 失败的过一会儿自动重来（最多再来两轮），不再扣次数
    if (a.status === 'failed' && a.attempts < 6 && Date.now() - Date.parse(a.tried_at || a.created_at) > 60000 && AI.enabled) {
      db.run("UPDATE asks SET status = 'pending' WHERE id = ?", a.id);
      runAsk(a.id);
      a = db.get('SELECT * FROM asks WHERE id = ?', a.id);
    }
    return { ask: askDetail(a), outcomes: FO.outcomes.map(({ key, text, hint }) => ({ key, text, hint })), trigrams: TRIS };
  });
  // 追问：同一卦里再问细节，不重新起卦、不另收费；起卦后 FO.days 天内最多 FO.max 次
  route('POST', '/api/asks/:id/follows', async ({ req, body, params }) => {
    const u = requireUser(req);
    const a = db.get('SELECT * FROM asks WHERE id = ? AND user_id = ?', Number(params.id), u.id);
    if (!a) throw new HttpError(404, '没有这条问事记录');
    if (a.status !== 'done') throw new HttpError(409, '等解读写好了再追问');
    const question = str(body.question, 60, '追问');
    if (question.length < 2) throw bad('把想追问的写具体一点');
    refuseCheck(question);
    const info = followInfo(a);
    if (!info.open) throw new HttpError(409, `这一卦的追问到 ${info.until} 截止了，想问新情况可以另起一卦`, { error: 'follow_closed' });
    if (!info.left) throw new HttpError(409, `每一卦最多追问 ${FO.max} 次，想问新情况可以另起一卦`, { error: 'follow_used' });
    if (db.get("SELECT 1 x FROM ask_follows WHERE ask_id = ? AND status = 'pending'", a.id)) throw new HttpError(409, '上一个追问还在写，稍等一下');
    if (!limit('ask:' + u.id, 20, DAY_MS)) throw new HttpError(429, '今天问得有点多了，明天再来吧');
    const id = Number(db.run('INSERT INTO ask_follows(ask_id, user_id, question, created_at) VALUES(?,?,?,?)', a.id, u.id, question, nowIso()).lastInsertRowid);
    runFollow(id);
    return { ask: askDetail(db.get('SELECT * FROM asks WHERE id = ?', a.id)) };
  });
  // 回看：那件事后来怎样了。随时可以记，可以改；dismiss 表示“不用提醒了”
  route('POST', '/api/asks/:id/review', async ({ req, body, params }) => {
    const u = requireUser(req);
    const a = db.get('SELECT * FROM asks WHERE id = ? AND user_id = ?', Number(params.id), u.id);
    if (!a) throw new HttpError(404, '没有这条问事记录');
    if (a.status !== 'done') throw new HttpError(409, '等解读写好了再回看');
    const outcome = String(body.outcome || '');
    if (outcome !== 'dismiss' && !outcomeOf(outcome)) throw bad('选一下后来怎样了');
    const note = outcome === 'dismiss' ? a.outcome_note : str(body.note, 60, '一句话');
    if (outcome === 'dismiss' && a.outcome && a.outcome !== 'dismiss') return { ask: askDetail(a) };
    db.run('UPDATE asks SET outcome = ?, outcome_note = ?, reviewed_at = ? WHERE id = ?', outcome, note || '', nowIso(), a.id);
    return { ask: askDetail(db.get('SELECT * FROM asks WHERE id = ?', a.id)) };
  });
  route('POST', '/api/asks', async ({ req, body }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const question = str(body.question, 60, '问题');
    if (question.length < 4) throw bad('把想问的事写具体一点，至少 4 个字');
    const cat = C.ask.categories.find((x) => x.name === body.category);
    if (!cat) throw bad('选一下是哪方面的事');
    refuseCheck(question);
    let nums = null;
    if (body.method === 'nums') {
      nums = (Array.isArray(body.nums) ? body.nums : []).map((n) => parseInt(n, 10));
      if (nums.length !== 3 || nums.some((n) => !(n >= 1 && n <= 999))) throw bad('报三个 1 到 999 之间的数');
    }
    // 同一件事 24 小时内再问，直接给上次的结果
    const qkey = qkeyOf(question);
    const same = db.get('SELECT * FROM asks WHERE user_id = ? AND qkey = ? AND created_at >= ? ORDER BY id DESC LIMIT 1', u.id, qkey, addMs(nowIso(), -DAY_MS));
    if (same) return { ask: askDetail(same), repeat: true };
    const q = askQuota(u);
    if (q.mode === 'blocked') throw new HttpError(402, '免费体验已用完', { error: 'paywall', access: access(u), ...priceInfo() });
    if (!q.unlimited && !q.free && !q.credits) throw new HttpError(402, '体验期送的 1 次用完了，开通会员后问事不限次', { error: 'need_member', access: access(u), ...priceInfo() });
    if (!limit('ask:' + u.id, 20, DAY_MS)) throw new HttpError(429, '今天问得有点多了，明天再来吧');
    const c = chartOf(u), date = bjDay(), [y, m, d] = date.split('-').map(Number);
    const g = nums ? M.byNums(nums, Date.now()) : M.byTime(Date.now());
    const x = dayOut(c, y, m, d, false);
    g.today = `${THEME[x.ssG][0]} · ${x.level.p} ${x.score}`;
    // 接下来两周里最合适的两天，按日期排（问的多是眼前的事）
    const days = cat.pick ? pickDays(c, C.pickType(cat.pick), C.pick.all_ji, date, '2w').picks.slice(0, 2).sort((p, q) => Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(q.y, q.m - 1, q.d)) : [];
    const id = db.tx(() => {
      let charge = q.unlimited ? 'member' : 'free';
      if (!q.unlimited && !q.free) {
        if (!db.run('UPDATE users SET ask_credits = ask_credits - 1 WHERE id = ? AND ask_credits > 0', u.id).changes) throw new HttpError(402, '体验期送的 1 次用完了，开通会员后问事不限次', { error: 'need_member', access: access(u), ...priceInfo() });
        charge = 'credit';
      }
      return Number(db.run('INSERT INTO asks(user_id, question, qkey, category, gua, days, charge, created_at) VALUES(?,?,?,?,?,?,?,?)',
        u.id, question, qkey, cat.name, JSON.stringify(g), JSON.stringify(days), charge, nowIso()).lastInsertRowid);
    });
    runAsk(id);
    return { ask: askDetail(db.get('SELECT * FROM asks WHERE id = ?', id)) };
  });

  // ----- 转运御守 -----
  // 御守两种来路：每周一个盲盒福袋（做满善行、静心满分钟数或烧掉下签，见下面的「盲盒福袋」）；
  // 或者直接买（转运款、节气款、生日款，¥3.9）。善缘款、静心款、转运款都用幸运元素的颜色。
  const CN_MONTH = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
  function amuletInfo(u) {
    const today = bjDay(), month = today.slice(0, 7), m = +today.slice(5, 7);
    const term = termOf(today);
    const season = Object.entries(C.amulets.seasons).find(([, x]) => x.terms.includes(term))[0];
    return {
      month, monthCn: CN_MONTH[m - 1] + '月', term, season, element: WX[chartOf(u).xi[0]],
      birthdayMonth: !!u.birth_date && +u.birth_date.slice(5, 7) === m,
      basicTaken: !!db.get("SELECT 1 x FROM amulets WHERE user_id = ? AND month = ? AND style = 'basic'", u.id, month),
      credits: u.amulet_credits || 0, priceCents: settings.int('amulet_price_cents'),
    };
  }
  // 三种款式的样子：基础款用幸运元素的颜色；节气款按当月节气的季节换颜色和图案；生日款是金色
  function lookOf(style, info) {
    const A = C.amulets;
    const look = style === 'basic' || style === 'deed' || style === 'energy' ? { colors: A.element_colors[info.element], element: info.element }
      : style === 'term' ? { colors: A.seasons[info.season].colors, motif: A.seasons[info.season].motif, term: info.term }
        : { colors: A.birthday.colors, ink: A.birthday.ink, motif: 'star' };
    return { ...look, monthCn: info.monthCn };
  }
  // ----- 盲盒福袋：每周（周一到周日）一个。善行、静心、烧下签哪个先到就得，得到后照常记录、不再触发；打开时才抽款式 -----
  const PZ = C.amulets.pouches;
  const dayAdd = (d, n) => new Date(Date.parse(d) + n * DAY_MS).toISOString().slice(0, 10);
  const monday = (d = bjDay()) => dayAdd(d, -((new Date(d).getUTCDay() + 6) % 7));
  const KIND = Object.fromEntries([...Object.values(PZ.everyday).map((k) => [k, 'everyday']), ...Object.values(PZ.season).map((k) => [k, 'season']), ...Object.keys(PZ.holiday).map((k) => [k, 'holiday']), ...PZ.lucky.map((k) => [k, 'lucky'])]);
  // 一个节日从 day 起（含当天）最近的一次
  const holidayNext = (k, day) => { const d = PZ.holiday[k], y = +day.slice(0, 4); return (Array.isArray(d) ? d : [`${y}-${d}`, `${y + 1}-${d}`]).find((x) => x >= day) || null; };
  // 当前节气、今天是不是节日，还有收纳架上每一款下次什么时候来
  let poolCache = { day: '' };
  function pouchPool(day = bjDay()) {
    if (poolCache.day === day) return poolCache;
    const season = [], now = termSpan(day);
    for (let i = 0, t = now; i < 24; i++) { season.push({ key: PZ.season[t.name], term: t.name, no: Object.keys(PZ.season).indexOf(t.name) + 1, start: t.start, end: dayAdd(t.next.start, -1), now: i === 0 }); t = termSpan(t.next.start); }
    const holiday = Object.keys(PZ.holiday).map((k) => { const date = process.env.HOLIDAY_FAKE === k ? day : holidayNext(k, day); return { key: k, date, now: date === day }; })
      .sort((x, y) => ((x.date || '9') < (y.date || '9') ? -1 : 1));
    poolCache = { day, season, holiday };
    return poolCache;
  }
  const oneOf = (a) => a[crypto.randomInt(a.length)];
  function drawDesign() {
    let r = crypto.randomInt(100);
    const kind = Object.keys(PZ.odds).find((k) => (r -= PZ.odds[k]) < 0);
    return kind === 'season' ? pouchPool().season[0].key : kind === 'lucky' ? oneOf(PZ.lucky) : oneOf(Object.values(PZ.everyday));
  }
  // 这一周的福袋拿到没有；改规则那一周，按老规则开过普通福袋的也算拿到了
  const grantOf = (u) => db.get('SELECT * FROM pouch_grants WHERE user_id = ? AND week = ?', u.id, monday())
    || db.all("SELECT id, way, created_at FROM amulets WHERE user_id = ? AND way IN ('deed', 'energy') AND id NOT IN (SELECT amulet_id FROM pouch_grants WHERE user_id = ? AND amulet_id IS NOT NULL) ORDER BY id DESC LIMIT 1", u.id, u.id)
      .map((a) => ({ way: a.way, amulet_id: a.id, created_at: a.created_at, old: true })).find((a) => a.created_at && bjDay(new Date(a.created_at)) >= monday()) || null;
  // 静心每周一清零：只算这一周（周一到周日）练的
  const countFrom = () => monday();
  // 善行长的叶子不清零（2026-12 起，从 content/luck.json 的 deeds.from 那天算）。4 片叶子一棵四叶草，一棵两用：
  // 换一个福袋（每周最多一个，多的留给下周），也够小伙伴出一趟门（server/petmail.js）。两边各记各的
  const leafFrom = env.LEAF_FROM || C.luck.deeds.from;
  function leavesOf(u) {
    const n = deedsHave(u), per = C.luck.deeds.per_amulet, grown = Math.floor(n / per);
    const pouches = db.get("SELECT COUNT(*) n FROM pouch_grants WHERE user_id = ? AND way = 'deed' AND week >= ?", u.id, leafFrom).n, trips = db.get('SELECT COUNT(*) n FROM pet_mail WHERE user_id = ? AND clover = 1', u.id).n;
    return { n, per, pouch: Math.max(0, grown - pouches), trips: Math.max(0, grown - trips), spent: Math.max(pouches, trips) * per }; // spent：已经用掉的叶子，这些善行不能删
  }
  // 满了就记下这一周的福袋。已经拿到的不再记
  function earnPouch(u) {
    if (grantOf(u)) return;
    const by = leavesOf(u).pouch > 0 ? 'deed' : energyHave(u) >= C.luck.energy.per_amulet_minutes ? 'energy' : null;
    if (by) db.run('INSERT OR IGNORE INTO pouch_grants(user_id, week, way, created_at) VALUES(?,?,?,?)', u.id, monday(), by, nowIso());
  }
  // 烧掉一支下签另送一个，不占每周那一个（抽到下签是碰运气的事，不是攒出来的）：每支烧掉的签一个。
  // 表里 (user_id, week) 不能重复，这种福袋的 week 记成「burn:哪天#第几件事」，和每周的（周一的日期）分开，同一支签也不会送两次
  const burnPouch = (u, day, matter) => db.run("INSERT OR IGNORE INTO pouch_grants(user_id, week, way, created_at) VALUES(?,?,'burn',?)", u.id, `burn:${day}#${matter}`, nowIso());
  // 给页面看的：有没有等着打开的（不会过期，先得的先开）、这周拿到没有、下一个从哪天开始攒
  function pouchState(u) {
    earnPouch(u);
    const wait = db.get('SELECT way FROM pouch_grants WHERE user_id = ? AND amulet_id IS NULL ORDER BY id LIMIT 1', u.id);
    const g = grantOf(u), a = g?.amulet_id && db.get('SELECT design FROM amulets WHERE id = ?', g.amulet_id);
    return { ready: wait?.way || null, earned: !!g, way: g?.way || null, design: a ? designOf(a) : null, next: dayAdd(monday(), 7) };
  }
  // 以前换的福袋没有款式，算成姻缘款
  const designOf = (a) => a.design || PZ.everyday['姻缘'];
  const statusOf = (a) => (!a.hung_at ? 'ready' : a.expires_at <= nowIso() ? 'used' : a.down_at ? 'ready' : 'on');
  // 挂错了可以反悔：挂上 undo_minutes 分钟内取下，算没用过。节日福袋自己挂上的，也是这几分钟内能收回去
  const undoUntil = (a) => { if (statusOf(a) !== 'on') return null; const t = new Date(Date.parse(a.hung_at) + PZ.undo_minutes * 60000).toISOString(); return t > nowIso() ? t : null; };
  const giftFrom = (a) => (a.box === 'gift' ? (db.get('SELECT from_name, note FROM pouch_gifts WHERE id = ?', Number(a.box_key)) || { from_name: '', note: '' }) : null);
  const amuletOut = (a) => ({ ...(a.box === 'gift' ? (({ from_name, note }) => ({ from: from_name, note }))(giftFrom(a)) : {}), id: a.id, month: a.month, wish: a.wish, way: a.way, minutes: a.minutes, style: a.style, look: JSON.parse(a.look), design: designOf(a), words: a.words || '', kind: KIND[designOf(a)] || 'everyday', bonus: PZ.bonus[KIND[designOf(a)] || 'everyday'] ?? PZ.bonus.everyday,
    status: statusOf(a), undoUntil: undoUntil(a), hungDay: a.hung_at ? bjDay(new Date(a.hung_at)) : null, expiresAt: a.expires_at || null, createdAt: a.created_at });
  // 福袋给当天运势加分：挂上的那一天（按挂上时间算），这一天挂过的福袋里取最高的一个；普通 2、节气 3、节日 2、特别款 5（content/amulets.json bonus）
  // 今天页、周条、月历、月度回顾都用它，所以同一天在哪儿看都是同一个分。返回 { 'YYYY-MM-DD': { n, design, kind } }
  function bonusDays(u, from, to) {
    const out = {};
    for (const a of db.all('SELECT design, hung_at FROM amulets WHERE user_id = ? AND hung_at IS NOT NULL AND down_at IS NULL AND hung_at >= ? AND hung_at < ?', u.id, dayAdd(from, -1), dayAdd(to, 2))) {
      const day = bjDay(new Date(a.hung_at)); if (day < from || day > to) continue;
      const kind = KIND[designOf(a)] || 'everyday', n = PZ.bonus[kind] ?? PZ.bonus.everyday;
      if (!out[day] || n > out[day].n) out[day] = { n, design: designOf(a), kind };
    }
    return out;
  }
  function addBonus(c, day, b) {
    if (!b || day.bonus) return day;
    const score = Math.min(98, day.score + b.n);
    return Object.assign(day, { base: day.score, score, level: levelFor(c, score), bonus: { ...b, n: score - day.score } });
  }
  // 今天挂着的：自己挂的排在节日福袋前面（盖住它，到期后节日福袋再露出来）
  const hangingOf = (u) => { const a = db.get("SELECT * FROM amulets WHERE user_id = ? AND expires_at > ? AND down_at IS NULL ORDER BY COALESCE(box, '') = 'holiday', id LIMIT 1", u.id, nowIso()); return a ? amuletOut(a) : null; };
  // 用户当地今天结束的时刻
  function dayEnd() { const day = bjDay(); let lo = Date.now(), hi = lo + 27 * 3600000; while (hi - lo > 1000) { const m = (lo + hi) / 2; if (bjDay(new Date(m)) > day) hi = m; else lo = m; } return new Date(hi).toISOString(); }
  // 节日福袋：节日当天打开 App 就自动得到并挂上，到当天结束；不占每周的盲盒名额
  function hangHoliday(u) {
    const day = bjDay();
    for (const h of pouchPool(day).holiday) {
      if (!h.now || db.get("SELECT 1 x FROM amulets WHERE user_id = ? AND box = 'holiday' AND box_key = ? AND design = ?", u.id, day, h.key)) continue;
      db.run("INSERT INTO amulets(user_id, month, wish, way, minutes, style, look, design, box, box_key, hung_at, expires_at, created_at) VALUES(?,?,'','holiday',0,'deed','{}',?,'holiday',?,?,?,?)", u.id, day.slice(0, 7), h.key, day, nowIso(), dayEnd(), nowIso());
    }
    return hangingOf(u);
  }
  route('GET', '/api/amulets', async ({ req }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const A = C.amulets, info = amuletInfo(u);
    return {
      ...info, mode: access(u).mode, wishes: A.wishes, minutes: A.minutes, breath: A.breath,
      looks: { basic: lookOf('basic', info), term: lookOf('term', info), birthday: lookOf('birthday', info) },
      pouch: pouchState(u), hanging: hangHoliday(u), gifts: giftState(u),
      list: db.all('SELECT * FROM amulets WHERE user_id = ? ORDER BY id DESC', u.id).map(amuletOut), hangHours: PZ.hang_hours, shelf: shelfInfo(),
    };
  });
  const shelfInfo = () => { const p = pouchPool(); return { everyday: Object.values(PZ.everyday), season: p.season, holiday: p.holiday, lucky: PZ.lucky, odds: PZ.odds }; };
  // 访客也能看到收纳架上有哪些款
  route('GET', '/api/pouches/shelf', async () => ({ shelf: shelfInfo(), hangHours: PZ.hang_hours }));
  // 打开一个等着的福袋。普通款的心愿就是它的类别；旧客户端会自己带一个心愿来
  function openPouch(u, wish) {
    luckGate(u);
    const info = amuletInfo(u);
    earnPouch(u);
    const id = db.tx(() => {
      const g = db.get('SELECT * FROM pouch_grants WHERE user_id = ? AND amulet_id IS NULL ORDER BY id LIMIT 1', u.id);
      if (!g) throw new HttpError(409, '还没有可以打开的福袋', { error: 'no_pouch', pouch: pouchState(u) });
      const design = drawDesign(), style = g.way === 'energy' ? 'energy' : 'deed';
      const cat = wish || Object.keys(PZ.everyday).find((w) => PZ.everyday[w] === design) || '';
      const aid = Number(db.run('INSERT INTO amulets(user_id, month, wish, way, minutes, style, look, design, created_at) VALUES(?,?,?,?,?,?,?,?,?)',
        u.id, info.month, cat, g.way, 0, style, JSON.stringify(lookOf(style, info)), design, nowIso()).lastInsertRowid);
      db.run('UPDATE pouch_grants SET amulet_id = ? WHERE id = ?', aid, g.id);
      return aid;
    });
    const a = amuletOut(db.get('SELECT * FROM amulets WHERE id = ?', id));
    const same = db.all('SELECT design FROM amulets WHERE user_id = ?', u.id).filter((r) => designOf(r) === a.design).length;
    return { amulet: a, same, pouch: pouchState(u), deeds: deedInfo(u), practice: practiceInfo(u) };
  }
  route('POST', '/api/pouches/open', async ({ req }) => openPouch(requireUser(req)));

  // ----- 送好运锦囊：专属会员每周多得一个，只能送人，这一周（到周日）不送就没了、不攒到下周；对方打开就是一个福袋（照常抽款式），收纳架上记着是谁送的 -----
  const GIFT_NAME = 24, GIFT_NOTE = 80, oneLine = (s, max) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
  const giftWeek = (u) => { if (!paidPlus(u)) return null; db.run('INSERT OR IGNORE INTO pouch_gifts(from_id, week, created_at) VALUES(?,?,?)', u.id, monday(), nowIso()); return db.get('SELECT * FROM pouch_gifts WHERE from_id = ? AND week = ?', u.id, monday()); };
  const nameOfUser = (me, id) => { const f = db.get('SELECT * FROM users WHERE id = ?', id); return f ? notedName(me, id) || shownName(f) : ''; };
  // 收到的、还没打开的（先到的先开）
  const giftsWaiting = (u) => db.all('SELECT id, from_name, note, sent_at FROM pouch_gifts WHERE to_id = ? AND amulet_id IS NULL ORDER BY id', u.id).map((g) => ({ id: g.id, from: g.from_name, note: g.note, at: g.sent_at }));
  // 送出去的福袋后来怎样：谁领了、打开没有、开出哪一款
  const givenOut = (g) => { const a = g.amulet_id && db.get('SELECT * FROM amulets WHERE id = ?', g.amulet_id); return { id: g.id, to: g.to_id ? nameOfUser(g.from_id, g.to_id) : null, opened: !!g.amulet_id, design: a ? designOf(a) : null, at: g.sent_at }; };
  const giftsGiven = (u) => db.all('SELECT * FROM pouch_gifts WHERE from_id = ? AND sent_at IS NOT NULL ORDER BY id DESC LIMIT 12', u.id).map(givenOut);
  function giftState(u) {
    const g = giftWeek(u);
    return { member: paidPlus(u), next: dayAdd(monday(), 7), last: dayAdd(monday(), 6), waiting: giftsWaiting(u), given: giftsGiven(u),
      mine: g ? { sent: !!g.sent_at, to: g.to_id ? nameOfUser(u.id, g.to_id) : null, claimed: !!g.claimed_at, opened: !!g.amulet_id, design: givenOut(g).design, token: g.sent_at && !g.claimed_at ? g.token : null, from: g.from_name || u.nickname || '', note: g.note } : null,
      friends: g && !g.sent_at ? db.all(`SELECT CASE WHEN a = ? THEN b ELSE a END id FROM friend_links WHERE a = ? OR b = ?
        UNION SELECT invitee_id FROM invites WHERE inviter_id = ? UNION SELECT inviter_id FROM invites WHERE invitee_id = ?`, u.id, u.id, u.id, u.id, u.id)
        .map((r) => db.get("SELECT id, nickname, username FROM users WHERE id = ? AND status = 'active'", r.id)).filter(Boolean).map((f) => ({ id: f.id, name: notedName(u.id, f.id) || shownName(f) })) : [] };
  }
  route('GET', '/api/gifts', async ({ req }) => giftState(requireUser(req)));
  // 送出：给一位朋友（to），或者不给 to，拿一条链接自己发
  route('POST', '/api/gifts/send', async ({ req, body }) => {
    const u = requireUser(req);
    if (!paidPlus(u)) throw new HttpError(402, '送好运锦囊是专属会员的功能', { error: 'need_plus' });
    const g = giftWeek(u);
    if (g.sent_at) throw new HttpError(409, '这周的好运锦囊已经送出去了', { error: 'sent' });
    const from = oneLine(body.from, GIFT_NAME), note = oneLine(body.note, GIFT_NOTE);
    if (!from) throw bad('写上你的名字，TA 才知道是谁送的');
    let to = null;
    if (body.to != null) {
      to = Number(body.to);
      const ok = areFriends(u.id, to);
      if (!ok || !db.get("SELECT 1 x FROM users WHERE id = ? AND status = 'active'", to)) throw bad('只能送给你的朋友');
    }
    db.run('UPDATE pouch_gifts SET from_name = ?, note = ?, to_id = ?, token = ?, sent_at = ?, claimed_at = ? WHERE id = ?', from, note, to, crypto.randomBytes(12).toString('base64url'), nowIso(), to ? nowIso() : null, g.id);
    if (from !== u.nickname && !u.nickname) db.run('UPDATE users SET nickname = ? WHERE id = ? AND nickname = ?', from, u.id, '');
    return giftState(db.get('SELECT * FROM users WHERE id = ?', u.id));
  });
  // 送出以后改署名和祝福：对方打开之前都行。链接页和对方收到的那张卡读的是同一行，改完就是新的
  route('POST', '/api/gifts/edit', async ({ req, body }) => {
    const u = requireUser(req), g = giftWeek(u);
    if (!g?.sent_at) throw new HttpError(404, '还没有送出去的锦囊', { error: 'no_gift' });
    const from = oneLine(body.from, GIFT_NAME);
    if (!from) throw bad('写上你的名字，TA 才知道是谁送的');
    if (!db.run('UPDATE pouch_gifts SET from_name = ?, note = ? WHERE id = ? AND amulet_id IS NULL', from, oneLine(body.note, GIFT_NOTE), g.id).changes) throw new HttpError(409, '对方已经打开了，祝福不能再改', { error: 'opened', gifts: giftState(u) });
    return giftState(u);
  });
  // 链接上的：谁送的、写了什么、领过没有（不登录也能看）
  route('GET', '/api/gifts/link/:token', async ({ params }) => {
    const g = db.get('SELECT * FROM pouch_gifts WHERE token = ? AND sent_at IS NOT NULL', String(params.token));
    if (!g) throw new HttpError(404, '这个好运锦囊找不到了', { error: 'gone' });
    return { from: g.from_name, note: g.note, taken: !!g.to_id };
  });
  // 领取链接上的锦囊：谁先领算谁的，不能领自己送的
  route('POST', '/api/gifts/link/:token/claim', async ({ req, params }) => {
    const u = requireUser(req);
    const g = db.get('SELECT * FROM pouch_gifts WHERE token = ? AND sent_at IS NOT NULL', String(params.token));
    if (!g) throw new HttpError(404, '这个好运锦囊找不到了', { error: 'gone' });
    if (g.from_id === u.id) throw new HttpError(409, '这是你送出去的锦囊', { error: 'own' });
    if (g.to_id && g.to_id !== u.id) throw new HttpError(409, '这个锦囊已经被领走了', { error: 'taken' });
    if (!g.to_id) {
      db.run('UPDATE pouch_gifts SET to_id = ?, claimed_at = ? WHERE id = ? AND to_id IS NULL', u.id, nowIso(), g.id);
      // 领了谁的好运，两人就成了朋友：下周可以直接送，也能在朋友页看到彼此
      if (g.from_id) db.run('INSERT OR IGNORE INTO friend_links(a, b, created_at) VALUES(?,?,?)', Math.min(u.id, g.from_id), Math.max(u.id, g.from_id), nowIso());
    }
    return giftState(u);
  });
  // 打开收到的锦囊：和自己的福袋一样抽款式，开出来的福袋记着是谁送的
  route('POST', '/api/gifts/:id/open', async ({ req, params }) => {
    const u = requireUser(req);
    luckGate(u);
    const info = amuletInfo(u);
    const id = db.tx(() => {
      const g = db.get('SELECT * FROM pouch_gifts WHERE id = ? AND to_id = ? AND amulet_id IS NULL', Number(params.id), u.id);
      if (!g) throw new HttpError(404, '没有这个锦囊', { error: 'no_gift' });
      const design = drawDesign(), cat = Object.keys(PZ.everyday).find((w) => PZ.everyday[w] === design) || '';
      const aid = Number(db.run("INSERT INTO amulets(user_id, month, wish, way, minutes, style, look, design, box, box_key, created_at) VALUES(?,?,?,'gift',0,'deed',?,?,'gift',?,?)",
        u.id, info.month, cat, JSON.stringify(lookOf('deed', info)), design, String(g.id), nowIso()).lastInsertRowid);
      db.run('UPDATE pouch_gifts SET amulet_id = ? WHERE id = ?', aid, g.id);
      return aid;
    });
    const a = amuletOut(db.get('SELECT * FROM amulets WHERE id = ?', id));
    const same = db.all('SELECT design FROM amulets WHERE user_id = ?', u.id).filter((r) => designOf(r) === a.design).length;
    return { amulet: a, same, gifts: giftState(u) };
  });
  // 挂到今天：从现在起 hang_hours 小时，每个福袋只挂一次，同一时间只挂一个
  route('POST', '/api/amulets/:id/hang', async ({ req, params }) => {
    const u = requireUser(req);
    const a = db.get('SELECT * FROM amulets WHERE id = ? AND user_id = ?', Number(params.id), u.id);
    if (!a) throw new HttpError(404, 'Pouch not found');
    if (statusOf(a) !== 'ready') throw new HttpError(409, '这个福袋已经用过了', { error: 'used' });
    const cur = hangingOf(u);
    if (cur && cur.kind !== 'holiday') throw new HttpError(409, '今天已经挂着一个福袋了', { error: 'busy' });
    if (a.down_at) db.run('UPDATE amulets SET down_at = NULL, hung_at = ? WHERE id = ?', nowIso(), a.id); // 收回去的节日福袋再挂上，还是到当天结束
    else db.run('UPDATE amulets SET hung_at = ?, expires_at = ? WHERE id = ? AND hung_at IS NULL', nowIso(), new Date(Date.now() + PZ.hang_hours * 3600000).toISOString(), a.id);
    return { hanging: hangingOf(u) };
  });
  // 取下：只在挂上 undo_minutes 分钟内。节日福袋收回收纳架，当天还能再挂；其他福袋取下后算没挂过
  route('POST', '/api/amulets/:id/down', async ({ req, params }) => {
    const u = requireUser(req);
    const a = db.get('SELECT * FROM amulets WHERE id = ? AND user_id = ?', Number(params.id), u.id);
    if (!a || statusOf(a) !== 'on') throw new HttpError(404, 'Pouch not found');
    if (!undoUntil(a)) throw new HttpError(409, '挂上超过 5 分钟，不能取下了', { error: 'too_late' });
    if (a.box === 'holiday') db.run('UPDATE amulets SET down_at = ? WHERE id = ?', nowIso(), a.id);
    else db.run('UPDATE amulets SET hung_at = NULL, expires_at = NULL WHERE id = ?', a.id);
    return { hanging: hangingOf(u) };
  });
  // 在自己的福袋上写一句祝福，随时能改，也能清空
  route('POST', '/api/amulets/:id/words', async ({ req, params, body }) => {
    const u = requireUser(req), words = oneLine(body.words, GIFT_NOTE);
    if (!db.run('UPDATE amulets SET words = ? WHERE id = ? AND user_id = ?', words, Number(params.id), u.id).changes) throw new HttpError(404, 'Pouch not found');
    return { words };
  });
  const luckGate = (u) => {
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    if (access(u).mode === 'blocked') throw new HttpError(402, '免费体验已用完', { error: 'paywall', access: access(u), ...priceInfo() });
  };
  const wishOf = (name) => { const w = C.amulets.wishes.find((x) => x.name === name); if (!w) throw bad('选一个心愿'); return w; };
  // 直接买一枚：转运款（basic）、节气款、生日款
  route('POST', '/api/amulets', async ({ req, body }) => {
    const u = requireUser(req);
    luckGate(u);
    const info = amuletInfo(u), wish = wishOf(body.wish);
    if (!['basic', 'term', 'birthday'].includes(body.style)) throw bad('选一个款式');
    if (body.way && body.way !== 'buy') throw bad('御守现在靠做好事、提能量来换，也可以直接买一枚');
    const style = body.style;
    if (style === 'birthday' && !info.birthdayMonth) throw bad('生日款只在你的生日月才有');
    const look = lookOf(style, info);
    const id = db.tx(() => {
      if (!db.run('UPDATE users SET amulet_credits = amulet_credits - 1 WHERE id = ? AND amulet_credits > 0', u.id).changes) {
        throw new HttpError(402, `御守 ¥${(info.priceCents / 100).toFixed(1)} 一枚`, { error: 'need_pay', product: 'amulet', priceCents: info.priceCents });
      }
      return Number(db.run('INSERT INTO amulets(user_id, month, wish, way, minutes, style, look, created_at) VALUES(?,?,?,?,?,?,?,?)',
        u.id, info.month, wish.name, 'buy', 0, style, JSON.stringify(look), nowIso()).lastInsertRowid);
    });
    return { amulet: amuletOut(db.get('SELECT * FROM amulets WHERE id = ?', id)) };
  });
  // 做好事：记一件善行；攒够 per_amulet 件换一枚善缘款
  const LK = C.luck;
  const deedOut = (r) => ({ id: r.id, day: r.day, text: r.text, used: !!r.amulet_id, createdAt: r.created_at });
  // 一共长了几片叶子（amulet_id 是老规则里已经换掉的，不算）
  const deedsHave = (u) => db.get('SELECT COUNT(*) n FROM deeds WHERE user_id = ? AND amulet_id IS NULL AND day >= ?', u.id, leafFrom).n;
  function deedInfo(u) {
    return {
      per: LK.deeds.per_amulet, dailyMax: LK.deeds.daily_max, maxLen: LK.deeds.max_len, examples: LK.deeds.examples,
      unused: deedsHave(u), today: db.get('SELECT COUNT(*) n FROM deeds WHERE user_id = ? AND day = ?', u.id, bjDay()).n,
      total: db.get('SELECT COUNT(*) n FROM deeds WHERE user_id = ?', u.id).n,
      list: db.all('SELECT * FROM deeds WHERE user_id = ? AND day >= ? ORDER BY id DESC LIMIT 30', u.id, leafFrom).map(deedOut),
      from: leafFrom,
    };
  }
  // 能量：这一周练了多少分钟
  function energyHave(u) {
    const from = countFrom(u);
    return db.all('SELECT minutes, created_at FROM practices WHERE user_id = ? AND created_at >= ?', u.id, dayAdd(from, -1)).filter((r) => bjDay(new Date(r.created_at)) >= from).reduce((t, r) => t + r.minutes, 0);
  }
  function practiceInfo(u) {
    const since = new Date(Date.now() - 7 * DAY_MS).toISOString();
    const n = (kind, from) => db.get('SELECT COUNT(*) n FROM practices WHERE user_id = ? AND kind = ? AND created_at >= ?', u.id, kind, from).n;
    return {
      week: { meditate: n('meditate', since), release: n('release', since) }, total: { meditate: n('meditate', ''), release: n('release', '') },
      have: energyHave(u), weekStart: countFrom(u), per: LK.energy.per_amulet_minutes, releaseMinutes: LK.energy.release_minutes,
      minutes: db.get('SELECT COALESCE(SUM(minutes), 0) n FROM practices WHERE user_id = ?', u.id).n,
    };
  }
  route('GET', '/api/luck', async ({ req }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const A = C.amulets, info = amuletInfo(u);
    return {
      mode: access(u).mode, pouch: pouchState(u), deeds: deedInfo(u), practice: practiceInfo(u), release: LK.release,
      meditate: { minutes: A.minutes, breath: A.breath },
      amulets: {
        count: db.get('SELECT COUNT(*) n FROM amulets WHERE user_id = ?', u.id).n, wishes: A.wishes, monthCn: info.monthCn,
        credits: info.credits, priceCents: info.priceCents, birthdayMonth: info.birthdayMonth, term: info.term,
        looks: { deed: lookOf('deed', info), energy: lookOf('energy', info), basic: lookOf('basic', info), term: lookOf('term', info), birthday: lookOf('birthday', info) },
      },
    };
  });
  route('POST', '/api/deeds', async ({ req, body }) => {
    const u = requireUser(req);
    luckGate(u);
    const text = str(body.text, LK.deeds.max_len, '这件好事');
    if (text.length < 2) throw bad('写一句做了什么好事');
    const day = bjDay();
    if (db.get('SELECT COUNT(*) n FROM deeds WHERE user_id = ? AND day = ?', u.id, day).n >= LK.deeds.daily_max) throw new HttpError(409, `一天最多记 ${LK.deeds.daily_max} 件，明天再来`);
    db.run('INSERT INTO deeds(user_id, day, text, created_at) VALUES(?,?,?,?)', u.id, day, text, nowIso());
    return { pouch: pouchState(u), deeds: deedInfo(u) };
  });
  // 历史记录：善举和练习，各自按时间倒序翻页（before = 上一页最后一条的 id）
  const before = (q) => { const n = parseInt(q.get('before'), 10); return n > 0 ? n : 2 ** 53; };
  route('GET', '/api/deeds', async ({ req, q }) => {
    const u = requireUser(req);
    const list = db.all('SELECT * FROM deeds WHERE user_id = ? AND id < ? ORDER BY id DESC LIMIT 51', u.id, before(q));
    return { list: list.slice(0, 50).map(deedOut), more: list.length > 50, total: db.get('SELECT COUNT(*) n FROM deeds WHERE user_id = ?', u.id).n };
  });
  // 改一件善举的文字（不改日子，不影响福袋）
  route('PUT', '/api/deeds/:id', async ({ req, params, body }) => {
    const u = requireUser(req);
    const r = db.get('SELECT * FROM deeds WHERE id = ? AND user_id = ?', Number(params.id), u.id);
    if (!r) throw new HttpError(404, '这条善行不在了');
    const text = str(body.text, LK.deeds.max_len, '这件好事');
    if (text.length < 2) throw bad('写一句做了什么好事');
    db.run('UPDATE deeds SET text = ? WHERE id = ?', text, r.id);
    return { deed: deedOut({ ...r, text }), deeds: deedInfo(u) };
  });
  route('GET', '/api/practices', async ({ req, q }) => {
    const u = requireUser(req);
    const list = db.all('SELECT * FROM practices WHERE user_id = ? AND id < ? ORDER BY id DESC LIMIT 51', u.id, before(q));
    const out = (r) => { let d = {}; try { d = JSON.parse(r.detail); } catch {} return { id: r.id, kind: r.kind, minutes: r.minutes, before: d.before, after: d.after, at: r.created_at }; };
    return { list: list.slice(0, 50).map(out), more: list.length > 50 };
  });
  route('DELETE', '/api/deeds/:id', async ({ req, params }) => {
    const u = requireUser(req);
    const r = db.get('SELECT * FROM deeds WHERE id = ? AND user_id = ?', Number(params.id), u.id);
    if (!r) throw new HttpError(404, '这条善行不在了');
    if (r.amulet_id) throw bad('这件已经换成御守了，不能删');
    if (r.day >= leafFrom) { const v = leavesOf(u); if (v.n - 1 < v.spent) throw bad('这件的叶子已经用掉了，不能删'); }
    db.run('DELETE FROM deeds WHERE id = ?', r.id);
    return { deeds: deedInfo(u) };
  });
  // 旧中文版页面的「换一枚」：现在等于打开这一周的福袋，心愿由用户选
  route('POST', '/api/amulets/exchange', async ({ req, body }) => openPouch(requireUser(req), wishOf(body.wish).name));
  // 提能量：冥想、释放练习，只记一次练习
  route('POST', '/api/practices', async ({ req, body }) => {
    const u = requireUser(req);
    luckGate(u);
    const kind = body.kind;
    if (!['meditate', 'release'].includes(kind)) throw bad('练习类型不对');
    if (!limit('practice:' + u.id, 40, DAY_MS)) throw new HttpError(429, '今天练得够多了，休息一下');
    let minutes = 0, detail = {};
    if (kind === 'meditate') {
      minutes = parseInt(body.minutes, 10);
      if (!C.amulets.minutes.includes(minutes)) throw bad('时长不对');
      detail = { way: body.way === 'bowl' ? 'bowl' : 'incense' };
    } else {
      const sc = (v) => { const n = parseInt(v, 10); if (!(n >= 0 && n <= 10)) throw bad('分数在 0 到 10 之间'); return n; };
      detail = { before: sc(body.before), after: sc(body.after), rounds: Math.min(LK.release.max_rounds, Math.max(1, parseInt(body.rounds, 10) || 1)) };
      minutes = LK.energy.release_minutes;
    }
    db.run('INSERT INTO practices(user_id, kind, minutes, detail, created_at) VALUES(?,?,?,?,?)', u.id, kind, minutes, JSON.stringify(detail), nowIso());
    return { pouch: pouchState(u), practice: practiceInfo(u) };
  });

  // 每晚自评：今天或昨天，1–5 分；同时记下系统当天的判断，用来对照
  route('POST', '/api/ratings', async ({ req, body }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const day = validDay(body.day);
    const score = parseInt(body.score, 10);
    if (!(score >= 1 && score <= 5)) throw bad('分数不对');
    const note = str(body.note, 60, '这句话');
    const [y, m, d] = day.split('-').map(Number);
    const x = dayOut(chartOf(u), y, m, d, false);
    // 自己打的分（src = 'score'）优先：之后再贴心情也不会改它
    db.run(`INSERT INTO ratings(user_id, day, score, sys_score, sys_level, note, src, created_at) VALUES(?,?,?,?,?,?,'score',?) ON CONFLICT(user_id, day) DO UPDATE SET score = excluded.score${'note' in body ? ', note = excluded.note' : ''}, src = 'score', created_at = excluded.created_at`,
      u.id, day, score, x.score, x.level.k, note, nowIso());
    return { summary: rateMonth(u, day) };
  });

  // 今天的记录：可以只记心情、只记事情，或者都记（今天或前后两天内，按用户本地日期）；撕掉一条
  route('POST', '/api/moods', async ({ req, body }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const day = validDay(body.day);
    // 一张便签可以一次选好几个心情（moods，最多 picks_max 个），第一个当主心情；旧客户端只传 mood
    const picks = Array.isArray(body.moods) ? [...new Set(body.moods.map(String))] : body.mood ? [String(body.mood)] : [];
    if (picks.length > (MK.picks_max || 1)) throw bad(`一次最多选 ${MK.picks_max || 1} 个心情`);
    if (picks.some((k) => !MK.moods.some((m) => m.key === k))) throw bad('这个心情不认识');
    const mood = picks[0] || '', extra = picks.slice(1);
    const tags = Array.isArray(body.tags) ? [...new Set(body.tags.map(String))] : [];
    if (tags.some((t) => !(MK.tags || []).includes(t))) throw bad('这个原因不认识');
    // 便签颜色：选了心情就用主心情的颜色，没选（只记事情）用客户端给的
    const color = mood ? MK.moods.find((m) => m.key === mood).color : body.color;
    if (!MK.colors.some((c) => c.key === color)) throw bad('选一张便签');
    const note = str(body.note, MK.note_max, '这条记录');
    if (!mood && !note) throw bad('写点什么，或者选一个心情');
    const n = db.get('SELECT COUNT(*) n FROM moods WHERE user_id = ? AND day = ?', u.id, day).n;
    if (n >= MK.max_per_day) throw new HttpError(409, `一天最多记 ${MK.max_per_day} 条，可以先撕掉一张`);
    db.tx(() => {
      db.run('INSERT INTO moods(user_id, day, mood, color, note, extra, tags, created_at) VALUES(?,?,?,?,?,?,?,?)', u.id, day, mood, color, note, JSON.stringify(extra), JSON.stringify(tags), nowIso());
      syncMoodRating(u, day);
    });
    return { moods: moodsOn(u, day), summary: rateMonth(u, day) };
  });
  route('DELETE', '/api/moods/:id', async ({ req, params }) => {
    const u = requireUser(req);
    const r = db.get('SELECT * FROM moods WHERE id = ? AND user_id = ?', Number(params.id), u.id);
    if (!r) throw new HttpError(404, '这张便签不在了');
    db.tx(() => { db.run('DELETE FROM moods WHERE id = ?', r.id); syncMoodRating(u, r.day); });
    return { moods: moodsOn(u, r.day), summary: rateMonth(u, r.day) };
  });

  // 邀请：落地页能看到邀请人的本命形象（不含生日）；我的邀请页
  // 分享卡上的二维码：只给本站的邀请链接（i/码）和画像链接（s/slug），扫码打开同一个页面
  route('GET', '/api/qr.svg', async ({ req, q }) => {
    const path = String(q.get('p') || ''), lg = String(q.get('lang') || '');
    if (!/^(?:i\/[A-Z0-9]{3,10}|s\/[a-z0-9-]{1,40}|)$/.test(path) || (lg && !LANG_CODES.includes(lg))) throw new HttpError(404, 'Not found');
    const url = publicBase(req).replace(/\/?$/, '/') + path + '?utm_source=share&utm_content=' + (path.startsWith('s/2027-') ? 'year_qr' : 'pair_qr') + (lg && lg !== 'en' ? '&lang=' + lg : '');
    return { __raw: qrSvg(url), __type: 'image/svg+xml', __headers: { 'Cache-Control': 'public, max-age=86400' } };
  });
  route('GET', '/api/invite/:code', async ({ params }) => {
    const inv = db.get("SELECT * FROM users WHERE invite_code = ? AND status = 'active'", String(params.code).toUpperCase());
    if (!inv) throw new HttpError(404, '邀请链接已失效');
    const card = inv.birth_date ? C.energyCard(chartOf(inv)) : null;
    return { name: inv.nickname || '你的朋友', days: settings.int('invite_days'), card: card && { symbol: card.symbol, element: card.element, image: card.image, traits: card.traits, pillar: { gz: card.pillar.gz, name: card.pillar.name, art: card.pillar.art } } };
  });
  route('POST', '/api/pair', async ({ req, body, ip }) => {
    if (!limit('preview:' + ip, 30, 3600000)) throw new HttpError(429, '操作太频繁，请稍后再试');
    const inv = db.get("SELECT * FROM users WHERE invite_code = ? AND status = 'active'", String(body.code || '').toUpperCase());
    if (!inv || !inv.birth_date) throw new HttpError(404, '邀请链接已失效');
    const me = chart(validBirth(body.birth)), you = chartOf(inv);
    // 没登录的朋友看了画：在邀请人的朋友页留一张「打开了你的链接」（同一设备只留一张，邀请人自己的设备不算，每人最多 50 张）
    const anon = String(body.anonId || '').slice(0, 64), u = currentUser(req);
    if (anon && !u && !db.get('SELECT 1 x FROM events WHERE user_id = ? AND anon_id = ? LIMIT 1', inv.id, anon)
      && (db.get('SELECT 1 x FROM invite_views WHERE inviter_id = ? AND anon_id = ?', inv.id, anon) || db.get('SELECT COUNT(*) n FROM invite_views WHERE inviter_id = ?', inv.id).n < 50))
      db.run('INSERT OR REPLACE INTO invite_views(inviter_id, anon_id, dm, created_at) VALUES(?,?,?,?)', inv.id, anon, me.dm, nowIso());
    return { name: inv.nickname || '你的朋友', pair: pairOf(me, you), best: pairBest(me, you) };
  });
  // 朋友的画：通过链接连上的人——你邀请的、邀请你的、已经注册后点链接互相配的。双方只看到对方的日干形象和这张画
  // withDm：AI 追问看两个人时要对方的日干（不发给页面）
  // 两个人共同的幸运五行（关系卡的配色）：交集；没有交集就各取自己的第一个
  const WX_EN = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
  const luckOf = (a, b) => { const both = a.xi.filter((i) => b.xi.includes(i)); return (both.length ? both.slice(0, 2) : [...new Set([a.xi[0], b.xi[0]])]).map((i) => WX_EN[i]); };
  const pairOf = (a, b) => ({ ...C.pair(a.dm, b.dm), lucky: luckOf(a, b) });
  // 送礼指南（会员功能，没付费的不给）：朋友最需要的两行五行（礼物往这上面挑）、不宜多送的那一行。
  // 只给五行的名字，不给日柱和分数，拼不出生日。自己录的档案（kin）生日本来就是他填的，才给下一个生日还有几天
  const bdayIn = (birth) => { const [ty, tm, td] = bjDay().split('-').map(Number), [, bm, bd] = birth.split('-').map(Number), at = (y) => Date.UTC(y, bm - 1, bd), now = Date.UTC(ty, tm - 1, td); return { m: bm, d: bd, in: Math.round(((at(ty) >= now ? at(ty) : at(ty + 1)) - now) / 86400000) }; };
  const giftOf = (c, birth) => ({ want: c.xi.slice(0, 2).map((i) => WX_EN[i]), skip: c.ji.length ? WX_EN[c.ji[0]] : null, ...(birth ? { bday: bdayIn(birth) } : {}) });
  // 生日提醒（今天页待办下面、会员卡顶上）：会员录的档案里，14 天内最近的一个生日，带上最适合送的那一行
  const BDAY_SOON = 14;
  function bdaySoon(u) {
    if (!u.birth_date || !paidPlus(u)) return null;
    const k = db.all('SELECT * FROM kin WHERE user_id = ? ORDER BY id DESC LIMIT ?', u.id, KIN_CAP).map((k) => ({ k, b: bdayIn(k.birth_date) })).filter((x) => x.b.in <= BDAY_SOON).sort((x, y) => x.b.in - y.b.in)[0];
    return k ? { kin: k.k.id, name: k.k.name, ...k.b, want: WX_EN[chart({ date: k.k.birth_date }, null, engineVer()).xi[0]] } : null;
  }
  function friendsOf(u, brief = false, withDm = false) {
    const rows = db.all(`SELECT invitee_id id, created_at, 'invited' src FROM invites WHERE inviter_id = ?
      UNION ALL SELECT inviter_id, created_at, 'inviter' FROM invites WHERE invitee_id = ?
      UNION ALL SELECT CASE WHEN a = ? THEN b ELSE a END, created_at, 'link' FROM friend_links WHERE a = ? OR b = ?`, u.id, u.id, u.id, u.id, u.id);
    const byId = new Map();
    for (const r of rows) if (!byId.has(r.id)) byId.set(r.id, r);
    const mine = u.birth_date ? chartOf(u) : null, plus = paidPlus(u);
    const usToday = env.US_EDITION === '1' && mine ? (() => { const [y, m, d] = bjDay().split('-').map(Number); const x = dayOut(mine, y, m, d, false); return { y, m, d, me: { k: x.level.k, s: x.score } }; })() : null;
    // 每位朋友都要排盘、算两周，只取最近的 100 位；brief（美国版今天页）只取 6 位、不算一起做事的日子
    return [...byId.values()].sort((x, y) => (x.created_at < y.created_at ? 1 : -1)).slice(0, brief ? 6 : 100).map((r) => {
      const f = db.get("SELECT * FROM users WHERE id = ? AND status = 'active'", r.id);
      if (!f) return null;
      const fc = mine && f.birth_date ? chartOf(f) : null;
      // 两个人今天各自的档位（美国版「朋友的今天」）：只给 1–5 档，不给精确分数和日柱，免得被拼出生日
      const tx = fc && usToday ? dayOut(fc, usToday.y, usToday.m, usToday.d, false) : null, today = tx ? { me: usToday.me, them: { k: tx.level.k, s: tx.score } } : undefined;
      const noted = notedName(u.id, f.id);
      return { name: noted || shownName(f), ...(noted ? { noted: true } : {}), ...(brief ? {} : { uid: f.id }), src: r.src, at: r.created_at, today, pair: fc ? { ...pairOf(mine, fc), ...(brief ? {} : { best: pairBest(mine, fc) }) } : null, ...(fc && !brief && !withDm && plus ? { gift: giftOf(fc) } : {}), ...(withDm && fc ? { id: f.id, dm: fc.dm } : {}) };
    }).filter(Boolean);
  }
  // 打开了我的链接、还没注册的朋友：只有两人的画和打开的日子
  function openedOf(u) {
    if (!u.birth_date) return [];
    const mine = chartOf(u);
    return db.all('SELECT dm, created_at FROM invite_views WHERE inviter_id = ? ORDER BY created_at DESC LIMIT 50', u.id).map((r) => ({ at: r.created_at, pair: C.pair(mine.dm, r.dm) }));
  }
  // 合拍档案：按生日录入的人。免费能录 1 位，会员 50 位。会员到期后，已录的照样能看，只是不能再加
  const KIN_CAP = 50, KIN_FREE = 1;
  const kinCount = (u) => db.get('SELECT COUNT(*) n FROM kin WHERE user_id = ?', u.id).n;
  const canKin = (u) => kinCount(u) < (paidPlus(u) ? KIN_CAP : KIN_FREE);
  function kinOut(mine, k, plus) {
    // 不给 TA 今天的状态：每天的状态要 TA 自己注册来看（不然录个生日就能替不注册的人天天看）
    const kc = chart({ date: k.birth_date }, null, engineVer());
    return { kin: k.id, name: k.name, at: k.created_at, pair: { ...pairOf(mine, kc), best: pairBest(mine, kc) }, ...(plus ? { gift: giftOf(kc, k.birth_date) } : {}) };
  }
  function kinOf(u) {
    if (!u.birth_date) return [];
    const mine = chartOf(u), plus = paidPlus(u);
    return db.all('SELECT * FROM kin WHERE user_id = ? ORDER BY id DESC LIMIT ?', u.id, KIN_CAP).map((k) => kinOut(mine, k, plus));
  }
  // 心灵音乐（2026-12）：按生日写的一首歌。人人都有自己的第一首（注册那个月的），会员每月一首新的。歌在浏览器里现场合成（public/us/js/song.js），这里只给「谱子的配方」。
  // 配方是歌里的五行占比，加起来 100：大头是你的喜用（第一喜用最重，奏主旋律，也定调子和快慢；第二喜用伴奏；第三喜用铺底），
  // 剩下的是这个月的五行（月支，分阴阳：请一件客串乐器，阳月活泼、阴月柔和；季节定自然声），平常占 10，对这个人不利时占 5。
  // 这个月和你合不合定情绪，四周的平均分定四段的起伏，这两样只在声音里。旋律每月一个新种子，种子也决定用东方还是西方的乐器。
  // 种子按人按月（带一把只在服务器的盐，猜不出来），只发给这首歌的主人能听的那几个月。
  const MONTH_EL = [4, 2, 0, 0, 2, 1, 1, 2, 3, 3, 2, 4]; // 月支的五行：子丑寅卯辰巳午未申酉戌亥
  const MONTH_YANG = [0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 1]; // 月支的阴阳，按藏干本气算：子藏癸是阴水、亥藏壬是阳水，午藏丁是阴火、巳藏丙是阳火
  const songSeed = (...parts) => {
    let salt = settings.get('song_salt');
    if (!salt) { salt = crypto.randomBytes(16).toString('hex'); settings.set('song_salt', salt); }
    return crypto.createHash('sha256').update([salt, ...parts].join('|')).digest().readUInt32LE(0);
  };
  const monthAdd = (ym, n) => { const [y, m] = ym.split('-').map(Number), k = y * 12 + m - 1 + n; return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`; };
  const songMonths = new Map(); // 同一张盘同一个月算一次就够了
  function songMonth(c, key, ym) {
    const k = key + '|' + ym;
    if (songMonths.has(k)) return songMonths.get(k);
    const avgOf = (m) => { const [y, mo] = m.split('-').map(Number), n = new Date(y, mo, 0).getDate(), days = []; for (let d = 1; d <= n; d++) days.push(dayOut(c, y, mo, d, false).score); return days; };
    const days = avgOf(ym), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const weeks = [days.slice(0, 7), days.slice(7, 14), days.slice(14, 21), days.slice(21)].map((w) => Math.round(mean(w)));
    // 顺不顺按你自己的一年比：这个月比你前后一年的平均高 2.5 分以上算顺，低 2.5 分以上算该慢下来
    let year = 0; for (let i = -6; i < 6; i++) year += mean(i ? avgOf(monthAdd(ym, i)) : days);
    const diff = mean(days) - year / 12, [y, mo] = ym.split('-').map(Number);
    const z = ZHI.indexOf(dayOut(c, y, mo, 15, false).mgz[1]);
    const out = { m: mo, weeks, mood: diff >= 2.5 ? 1 : diff <= -2.5 ? -1 : 0, guest: MONTH_EL[z], yang: MONTH_YANG[z], season: [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 0][mo - 1] };
    if (songMonths.size > 2000) songMonths.clear();
    songMonths.set(k, out);
    return out;
  }
  route('GET', '/api/music', async ({ req, q }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw bad('需要先填生日');
    const c = chartOf(u), full = paidPlus(u), now = bjDay().slice(0, 7), key = `${u.birth_date}|${c.xi.join('')}`;
    // 会员的歌单：从注册那个月开始，最多往回 12 个月。没付费的只有第一首：注册那个月的，一直是这一首
    const joined = String(u.created_at).slice(0, 7), first = joined < now ? joined : now, months = [];
    if (full) for (let m = now; m >= first && months.length < 12; m = monthAdd(m, -1)) months.push(m);
    else months.push(first);
    const month = months.includes(q.get('m')) ? q.get('m') : months[0];
    // 喜用按顺序取前三个；自己改过喜用、只留了一个的，用生它的那一行伴奏
    const me = GAN_ORDER.indexOf(c.dm) >> 1, lucky = c.xi.length ? c.xi.slice(0, 3) : [me];
    const lead = lucky[0], second = lucky[1] ?? (lead + 4) % 5, third = lucky[2] ?? null;
    // 占比依次是第一、第二、第三喜用和这个月的元素。这个月的元素平常占 10%；它对这个人不利时只占 5%，让出来的给喜用
    const SHARES = third === null ? { 10: [55, 35, 0, 10], 5: [60, 35, 0, 5] } : { 10: [45, 28, 17, 10], 5: [48, 30, 17, 5] };
    // 整份配方和谱子：seed、四周起伏、心情、用哪边的乐器，浏览器照着写出这首歌
    const recipeOf = (m) => {
      const { weeks, mood, ...mo } = songMonth(c, key, m), against = c.ji.includes(mo.guest) && !lucky.includes(mo.guest);
      const recipe = { lead, second, third, shares: SHARES[against ? 5 : 10], ...mo };
      const seed = songSeed('m', u.id, u.birth_date, m);
      return { ...recipe, seed, style: seed % 2 ? 'west' : 'east', weeks, mood };
    };
    return {
      month, full, me, lucky,
      recipe: recipeOf(month),
      months: months.map((m) => { const r = recipeOf(m); return { month: m, guest: r.guest, yang: r.yang }; }),
    };
  });
  // ----- 这个月的真日子：专属页每天一件事、事业方向的「这个月」 -----
  makeMonth({ db, C, bad, bjDay, requireUser, chartOf, paidPlus, kinCap: KIN_CAP }).routes(route);
  // ----- 旺运地图：没开通的人看得到方位、最合的那一座城市和自己住的城市，全部城市和出发日子是会员的 -----
  // 出发城市：选过的用选过的；没选过按浏览器时区猜一个，页面上会问对不对
  const homeOf = (u, req) => {
    const saved = placeById(u.home_place);
    if (saved) return { ...placeOut(saved), guessed: false };
    return { ...placeOut(placeForZone(String(req.headers['x-tz'] || '')) || placeForZone(env.DAY_TZ) || placeForZone('Asia/Singapore')), guessed: true };
  };
  const tripMonths = new Map(); // 同一张盘同一个月哪几天适合出行，算一次就够了
  function tripMonth(c, key, ym) {
    const k = key + '|' + ym;
    if (tripMonths.has(k)) return tripMonths.get(k);
    const [y, mo] = ym.split('-').map(Number), n = new Date(y, mo, 0).getDate(), type = C.pickType('出行'), days = [];
    for (let d = 1; d <= n; d++) if (fitsDay(c, type, C.pick.all_ji, y, mo, d)) days.push(d);
    if (tripMonths.size > 4000) tripMonths.clear();
    tripMonths.set(k, days);
    return days;
  }
  // 这个人的幸运元素（按重要程度，主方位跟第一个、次方位跟第二个）和不利的元素；自己改过、一个幸运元素都没留的，用自己的元素
  const mapLuck = (c) => { const xi = c.xi.length ? c.xi : [GAN_ORDER.indexOf(c.dm) >> 1]; return { xi, lucky: xi.slice(0, 2), ji: c.ji.filter((e) => !xi.includes(e)) }; };
  const MAX_CITIES = 12;
  const citiesOf = (u) => { try { return JSON.parse(u.map_cities || '[]').map(placeById).filter(Boolean).slice(0, MAX_CITIES); } catch { return []; } };
  route('GET', '/api/map', async ({ req }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw bad('需要先填生日');
    const c = chartOf(u), full = paidPlus(u), today = bjDay(), key = `${u.id}|${u.birth_date}|${u.birth_time || ''}|${c.xi.join('')}`;
    const { xi, lucky, ji } = mapLuck(c), home = homeOf(u, req), { dirs, bands } = luckyPlaces(home, lucky, { lang: String(req.headers['x-lang'] || ''), xi, ji });
    // 城市合不合：没开通的人能看全自己住的城市、最合的那一座和地图上的例子；另加的城市只看到它的元素
    const g = cityGuide(home, xi, ji, String(req.headers['x-lang'] || '')), tease = full ? null : teaser(bands), open = full ? null : [home.id, g.live[0]?.id, tease.sample?.id];
    const match = (p) => { const a = cityMatch(p, home, xi, ji, dirs); return !open || open.includes(p.id) ? a : matchTeaser(a); };
    const mine = match(placeById(home.id)), cities = citiesOf(u).filter((p) => p.id !== home.id).map(match);
    // 城市指南：没开通的人只看到最合的那一座
    const guide = full ? g : { live: g.live.slice(0, 1), care: [] };
    const ideas = IDEAS.filter((p) => p.id !== home.id && !cities.some((x) => x.id === p.id)).slice(0, 6).map(placeOut); // 还没加过的几座名城，点一下就能看
    // 什么时候出发：接下来 12 个月里每个月哪几天适合出行（这个月从今天算起），和未来三个月里最好的三天
    const months = [];
    for (let i = 0, ym = today.slice(0, 7); i < 12; i++, ym = monthAdd(ym, 1)) months.push({ month: ym, days: tripMonth(c, key, ym).filter((d) => i > 0 || d >= Number(today.slice(8))) });
    if (!full) return { full, home, lucky, dirs, mine, cities, ideas, guide, ...tease };
    const best = pickDays(c, C.pickType('出行'), C.pick.all_ji, today, '3m').picks.map((p) => ({ date: `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`, level: p.level, hours: p.hours }));
    // 最上面那张登机牌：从今天算起最近的三个适合出行的日子，和那天最顺的时段
    const soon = [];
    for (let i = 0, ym = today.slice(0, 7); i < 12 && soon.length < 3; i++, ym = monthAdd(ym, 1)) for (const d of tripMonth(c, key, ym)) {
      if (soon.length === 3 || (i === 0 && d < Number(today.slice(8)))) continue;
      const [y, mo] = ym.split('-').map(Number);
      soon.push({ date: `${ym}-${String(d).padStart(2, '0')}`, hours: bestHours(dayOut(c, y, mo, d, true)).top.map((h) => h.i) });
    }
    return { full, home, lucky, dirs, mine, cities, ideas, guide, bands, best, months, soon, today };
  });
  route('PUT', '/api/map/home', async ({ req, body }) => {
    const u = requireUser(req), p = placeById(body.id);
    if (!p) throw bad('没有这个城市');
    db.run('UPDATE users SET home_place = ? WHERE id = ?', p.id, u.id);
    return { ok: true };
  });
  // 一座城市对这个人的分析。没开通的人只有自己住的城市、最合的那一座和地图上的例子能看到合不合，别的城市只看到它的元素
  const cityFor = (u, req, id) => {
    const p = placeById(id);
    if (!u.birth_date) throw bad('需要先填生日');
    if (!p) throw bad('没有这个城市');
    const { xi, lucky, ji } = mapLuck(chartOf(u)), home = homeOf(u, req), city = cityMatch(p, home, xi, ji, dirsOf(lucky)), lang = String(req.headers['x-lang'] || '');
    const open = paidPlus(u) || p.id === home.id || p.id === cityGuide(home, xi, ji, lang).live[0]?.id || p.id === teaser(luckyPlaces(home, lucky, { lang, xi, ji }).bands).sample?.id;
    return open ? city : matchTeaser(city);
  };
  // 只看不存（点地图上推荐的地方时用）
  route('GET', '/api/map/city', async ({ req, q }) => ({ city: cityFor(requireUser(req), req, q.get('id')) }));
  // 加一座想看的城市（新加的排最前，重复加的挪到最前，超出的挤掉最旧的），回这座城市的分析
  route('POST', '/api/map/cities', async ({ req, body }) => {
    const u = requireUser(req), city = cityFor(u, req, body.id);
    db.run('UPDATE users SET map_cities = ? WHERE id = ?', JSON.stringify([city.id, ...citiesOf(u).map((x) => x.id).filter((id) => id !== city.id)].slice(0, MAX_CITIES)), u.id);
    return { city };
  });
  route('DELETE', '/api/map/cities/:id', async ({ req, params }) => {
    const u = requireUser(req);
    db.run('UPDATE users SET map_cities = ? WHERE id = ?', JSON.stringify(citiesOf(u).map((x) => x.id).filter((id) => id !== Number(params.id))), u.id);
    return { ok: true };
  });
  route('GET', '/api/places', async ({ req, q }) => { requireUser(req); return { list: searchPlaces(q.get('q')) }; });
  route('GET', '/api/friends', async ({ req, q }) => { const u = requireUser(req), brief = q.get('brief') === '1'; return brief ? { list: friendsOf(u, true) } : { list: friendsOf(u), opened: openedOf(u), kin: kinOf(u), canKin: canKin(u), inviteDays: settings.int('invite_days') }; });
  route('POST', '/api/kin', async ({ req, body }) => {
    const u = requireUser(req);
    if (!paidPlus(u) && !canKin(u)) throw new HttpError(402, '免费能录 1 位，录更多是专属会员功能', { error: 'need_plus' });
    if (!u.birth_date) throw bad('先填好你自己的生日');
    const name = String(body.name || '').trim().slice(0, 20), date = String(body.date || '');
    if (!name) throw bad('给 TA 起个名字');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1901-01-01' || date > bjDay() || isNaN(Date.parse(date + 'T12:00:00Z'))) throw bad('生日不对');
    if (!canKin(u)) throw bad(`最多录 ${KIN_CAP} 位`);
    const id = Number(db.run('INSERT INTO kin(user_id, name, birth_date, created_at) VALUES(?,?,?,?)', u.id, name, date, nowIso()).lastInsertRowid);
    return kinOut(chartOf(u), db.get('SELECT * FROM kin WHERE id = ?', id), paidPlus(u));
  });
  route('DELETE', '/api/kin/:id', async ({ req, params }) => {
    const u = requireUser(req);
    db.run('DELETE FROM kin WHERE id = ? AND user_id = ?', +params.id, u.id);
    return { ok: true };
  });
  // 已经注册的人打开朋友的邀请链接：两人连上，互相看到你们俩的画（不算邀请奖励）
  route('POST', '/api/friends/link', async ({ req, body }) => {
    const u = requireUser(req);
    // 限次数：免得有人试邀请码，把自己挂到陌生人的朋友里
    if (!limit('link:' + u.id, 20, DAY_MS)) throw new HttpError(429, '今天连得有点多了，明天再来吧');
    if (u.invite_code && u.invite_code === String(body.code || '').trim().toUpperCase()) throw bad('这是你自己的邀请链接，发给朋友吧');
    const f = connectFriend(u.id, body.code, body.anonId);
    if (!f) throw new HttpError(404, '链接已失效');
    const me = u.birth_date ? chartOf(u) : null, fc = f.birth_date ? chartOf(f) : null;
    return { name: shownName(f), pair: me && fc ? pairOf(me, fc) : null, best: me && fc ? pairBest(me, fc) : null };
  });
  // 给朋友起备注名（只有自己看得到）；传空就是用回 TA 自己填的名字
  route('PUT', '/api/friends/name', async ({ req, body }) => {
    const u = requireUser(req), id = Number(body.id), name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 20);
    if (!areFriends(u.id, id)) throw new HttpError(404, '没有这位朋友');
    if (name) db.run('INSERT INTO friend_names(user_id, friend_id, name) VALUES(?,?,?) ON CONFLICT(user_id, friend_id) DO UPDATE SET name = excluded.name', u.id, id, name);
    else db.run('DELETE FROM friend_names WHERE user_id = ? AND friend_id = ?', u.id, id);
    return { ok: true };
  });
  route('GET', '/api/me/invite', async ({ req }) => {
    const u = requireUser(req);
    const days = settings.int('invite_days'), cap = settings.int('invite_cap');
    const list = db.all('SELECT i.status, i.created_at, i.done_at, i.invitee_id, u.nickname, u.username, (SELECT COUNT(*) FROM usage_days d WHERE d.user_id = u.id) uses, u.birth_date FROM invites i JOIN users u ON u.id = i.invitee_id WHERE i.inviter_id = ? ORDER BY i.id DESC LIMIT 100', u.id);

    const monthStart = new Date(Date.parse(bjDay().slice(0, 8) + '01T00:00:00+08:00')).toISOString();
    const usedThisMonth = db.get("SELECT COUNT(*) n FROM invites WHERE inviter_id = ? AND status = 'done' AND done_at >= ?", u.id, monthStart).n;
    const done = list.filter((r) => r.status === 'done').length;
    return {
      code: inviteCodeOf(u), days, cap, left: Math.max(0, cap - usedThisMonth),
      stats: { invited: list.length, done, days: done * days },
      list: list.map((r) => ({
        name: shownName(r), status: r.status, at: r.done_at || r.created_at,
        need: r.status !== 'pending' ? '' : !r.birth_date ? '等 TA 测完能量卡' : '等 TA 明天再打开一次',
      })),
    };
  });

  // AI 追问（美国版）：一天一段对话，技能由规则算，见 server/chat.js
  chatApi(route);
  const petApi = registerPet({ route, db, requireUser, chartOf, paidPlus, HttpError, bad });
  // 信箱里的城市：75 座画好的城市，按合不合这个人排（和好运城市同一套算法）
  const rankFor = (u, req) => {
    const { xi, lucky, ji } = mapLuck(chartOf(u)), home = homeOf(u, req), dirs = dirsOf(lucky);
    return Object.entries(MAIL.cities).filter(([, id]) => id !== home.id && advisable(placeById(id), home)).map(([k, id]) => [k, cityMatch(placeById(id), home, xi, ji, dirs).score]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map((x) => x[0]);
  };
  registerWear({ route, db, requireUser, bad, bjDay, tzNow: () => reqTz.getStore() || 'Asia/Shanghai', env });
  registerPetMail({ route, db, requireUser, HttpError, bad, bjDay, tzNow: () => reqTz.getStore() || 'Asia/Shanghai', nowIso, leaves: leavesOf, rankFor, holidays: PZ.holiday, petFor: petApi.petFor, limit });
  // 每日故事：今天的幸运色和白天最好的一段时辰，都是算好的
  story = registerStory({ route, db, requireUser, requireSharing, HttpError, bad, limit, log, env, fetch: fetchImpl, bjDay, nowIso, petFor: petApi.petFor, rankFor, facts(u, lang) {
    const c = chartOf(u), [y, m, d] = bjDay().split('-').map(Number), day = dayOut(c, y, m, d, true), col = C.outfit(c, day).colors[0], h = day.hours.filter((x) => x.i >= 4 && x.i <= 10).sort((a, b) => b.score - a.score)[0];
    const L = usContent(lang), a = (h.i * 2 + 23) % 24, zh = lang.startsWith('zh');
    return { date: bjDay(), dayLevel: L?.levels?.[day.level.k]?.word || day.level.k, color: { hex: col.hex, name: (zh ? col.name : L?.luckyColors?.[col.hex.toUpperCase()]) || col.name || col.hex }, hour: { from: a, text: hourText(h.i, lang) } };
  } });
  registerHome({ route, db, env, log, fetch: fetchImpl, HttpError, bad, requireUser, requireSharing, chartOf, nowIso, bjDay, paidPlus, limit });
  names = registerNames({ requireSharing, route, db, env, log, fetch: fetchImpl, HttpError, bad, requireUser, chartOf, bjDay, nowIso, yearlyPlus, unlocked, grantUnlock, limit, nameOffer: (u) => onceOffer(u, 'name') });
  report = registerReport({ route, db, env, log, fetch: fetchImpl, HttpError, requireUser, requireSharing, canShare, birthOf, nowIso, yearlyPlus, unlocked, grantUnlock, limit, offer: (u) => { const p = paymentOptions(); return { ...onceOffer(u, REPORT), yearly: { gumroad: p.gumroad?.yearly ?? null, alipay: p.alipay ? p.alipay.yearly.cents : null } }; } });

  // 订阅到手机日历：订阅链接里只有一个随机令牌，可以重置
  const publicBase = (req) => env.PUBLIC_URL || `${String(req.headers['x-forwarded-proto'] || 'http').split(',')[0]}://${req.headers['x-forwarded-host'] || req.headers.host}${BASE}`;
  const feedOut = (req, u) => {
    const https = `${publicBase(req)}/api/ics/${u.cal_token}.ics`;
    return { url: https, webcal: https.replace(/^https?:/, 'webcal:') };
  };
  route('GET', '/api/me/calendar-feed', async ({ req }) => {
    let u = requireUser(req);
    if (!u.cal_token) { db.run('UPDATE users SET cal_token = ? WHERE id = ?', randToken(), u.id); u = db.get('SELECT * FROM users WHERE id = ?', u.id); }
    const preview = [];
    if (u.birth_date) {
      const c = chartOf(u);
      const t0 = Date.parse(bjDay() + 'T00:00:00Z');
      for (let k = 0; k < 3; k++) { const dt = new Date(t0 + k * DAY_MS); preview.push(dayEvent(c, C, dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())); }
    }
    return { ...feedOut(req, u), preview, fetchedAt: u.cal_fetched_at };
  });
  route('POST', '/api/me/calendar-feed/reset', async ({ req }) => {
    const u = requireUser(req);
    db.run('UPDATE users SET cal_token = ?, cal_fetched_at = NULL WHERE id = ?', randToken(), u.id);
    return feedOut(req, db.get('SELECT * FROM users WHERE id = ?', u.id));
  });
  route('GET', '/api/ics/:token', async ({ req, params, ip }) => {
    if (!limit('ics:' + ip, 120, 3600000)) throw new HttpError(429, '请求太频繁');
    const token = String(params.token).replace(/\.ics$/, '');
    const u = token.length > 20 && db.get("SELECT * FROM users WHERE cal_token = ? AND status = 'active'", token);
    if (!u || !u.birth_date) throw new HttpError(404, '订阅链接已失效');
    db.run('UPDATE users SET cal_fetched_at = ? WHERE id = ?', nowIso(), u.id);
    const c = chartOf(u);
    const opts = { c, C, userId: u.id, name: u.nickname, today: bjDay(), plans: plansOf(u, null), expired: access(u).mode === 'blocked', url: publicBase(req) + '/' };
    const lg = u.lang || env.DEFAULT_LANG || 'en'; // 没选过语言的账号按这份网站的默认（新加坡那份是中文）
    const body = usSite ? usSite.ics({ ...opts, lang: lg, url: publicBase(req) + (US_ROOT ? '/' : '/us/') + (lg !== 'en' ? '?lang=' + lg : '') }) : buildIcs(opts);
    return { __raw: body, __type: 'text/calendar; charset=utf-8', __headers: { 'Cache-Control': 'private, max-age=1800', 'Content-Disposition': 'inline; filename="liurili.ics"' } };
  });

  // 注销账号：删掉这个人的全部数据；订单只留金额、时间和支付宝交易号用于对账
  route('POST', '/api/me/delete', async ({ req, res, body }) => {
    const u = requireUser(req);
    if (u.pass_hash ? !checkPassword(String(body.password || ''), u.pass_hash) : String(body.email || '').trim().toLowerCase() !== u.username.toLowerCase()) throw bad(u.pass_hash ? '密码不对' : '邮箱不对');
    removeUser(u.id);
    adminLog('用户注销', '#' + u.id, '', '');
    setCookie(res, 'lrl_sid', '', 0);
    return { ok: true };
  });

  // 会员与支付
  apple?.register({ route, requireUser, sessionOf, limit, enabled: applePurchases });
  route('GET', '/api/membership', async ({ req }) => {
    const u = requireUser(req);
    const orders = db.all("SELECT * FROM orders WHERE user_id = ? AND status != 'closed' ORDER BY id DESC LIMIT 50", u.id).map((o) => orderOut(o, false));
    const pay = paymentOptions();
    if (u.iap?.active) { pay.alipay = false; pay.gumroad = null; }
    return { access: access(u), orders, pay, apple: u.iap, userId: u.id, nameUnlocked: unlocked(u, 'name'), name: onceOffer(u, 'name'), report: onceOffer(u, REPORT), reportUnlocked: unlocked(u, REPORT), ...priceInfo() };
  });
  route('POST', '/api/pay/orders', async ({ req, ip, body }) => {
    if (env.PAY_OFF === '1') throw new HttpError(503, 'Payments are paused.');
    const u = requireUser(req);
    if (body.product === 'ask') throw bad('问事已经包含在会员里，开通会员就能问');
    const P = product(body.product, body.plan === 'yearly' ? 'yearly' : 'monthly');
    if (P.kind === 'member' && u.iap?.active) throw bad('Already subscribed through Apple.');
    if (ONCE.includes(P.kind) && unlocked(u, P.kind)) throw bad('Already unlocked.');
    const intl = P.kind === 'member' ? gumroadInfo() : ONCE.includes(P.kind) && gumroad?.once?.[P.kind] ? { [P.kind]: gumroad.once[P.kind].cents } : null;
    if (!alipay) { if (intl) return { order: null, intl }; throw new HttpError(503, '支付暂时不可用，请稍后再试'); }
    if (!limit('order:' + u.id, 10, 3600000)) throw new HttpError(429, '下单太频繁，请稍后再试');
    const reuse = db.get("SELECT * FROM orders WHERE user_id = ? AND status = 'pending' AND product = ? AND provider = 'alipay' AND expires_at > ? ORDER BY id DESC LIMIT 1", u.id, P.kind, addMs(nowIso(), 60000));
    if (reuse && reuse.amount_cents === P.amountCents && reuse.days === P.days) return { order: orderOut(reuse, true), intl };
    const t = nowIso();
    const outTradeNo = 'LRL' + t.replace(/\D/g, '').slice(0, 14) + String(u.id).padStart(5, '0') + crypto.randomBytes(2).toString('hex');
    const { amountCents, days, subject } = P;
    let qr;
    try { qr = await alipay.precreate({ outTradeNo, amountCents, subject }); } catch (e) {
      log.error(`[pay] ${e.message}`);
      throw new HttpError(502, '支付宝暂时连不上，请稍后再试');
    }
    db.run('INSERT INTO orders(out_trade_no, user_id, amount_cents, days, subject, qr_code, created_at, expires_at, product, qty) VALUES(?,?,?,?,?,?,?,?,?,?)',
      outTradeNo, u.id, amountCents, days, subject, qr, t, addMs(t, ORDER_MINUTES * 60000), P.kind, 1);
    return { order: orderOut(db.get('SELECT * FROM orders WHERE out_trade_no = ?', outTradeNo), true), intl };
  });
  // 海外付款：建一张 Gumroad 待支付订单，返回结账链接（前端新开页面付款，回来后照常轮询订单状态）
  route('POST', '/api/pay/gumroad', async ({ req, body }) => {
    if (env.PAY_OFF === '1') throw new HttpError(503, 'Payments are paused.');
    const u = requireUser(req);
    const plan = body.plan === 'yearly' ? 'yearly' : 'monthly', kind = ONCE.includes(body.product) ? body.product : 'member';
    if (kind === 'member' && u.iap?.active) throw bad('Already subscribed through Apple.');
    if (!gumroad) throw new HttpError(503, '海外付款暂时不可用');
    if (kind !== 'member' && !gumroad.once[kind]) throw new HttpError(503, '海外付款暂时不可用');
    if (kind !== 'member' && unlocked(u, kind)) throw bad('Already unlocked.');
    if (!limit('order:' + u.id, 10, 3600000)) throw new HttpError(429, '下单太频繁，请稍后再试');
    const t = nowIso();
    const outTradeNo = gumroadPrefix + t.replace(/\D/g, '').slice(0, 14) + String(u.id).padStart(5, '0') + crypto.randomBytes(2).toString('hex');
    if (kind !== 'member') {
      db.run("INSERT INTO orders(out_trade_no, user_id, amount_cents, days, subject, created_at, expires_at, product, qty, provider, currency) VALUES(?,?,?,0,?,?,?,?,1,'gumroad','USD')",
        outTradeNo, u.id, gumroad.once[kind].cents, kind === REPORT ? 'Flow Day year report' : 'Flow Day Chinese name', t, addMs(t, DAY_MS), kind);
      return { order: orderOut(db.get('SELECT * FROM orders WHERE out_trade_no = ?', outTradeNo), false), url: gumroad.checkoutUrl({ ref: outTradeNo, kind }) };
    }
    db.run("INSERT INTO orders(out_trade_no, user_id, amount_cents, days, subject, created_at, expires_at, product, qty, provider, currency) VALUES(?,?,?,?,?,?,?,'member',1,'gumroad','USD')",
      outTradeNo, u.id, gumroad.plans[plan].cents, gumroadDays(plan), plan === 'yearly' ? 'MindFlow 年度会员' : 'MindFlow 月度会员', t, addMs(t, DAY_MS));
    return { order: orderOut(db.get('SELECT * FROM orders WHERE out_trade_no = ?', outTradeNo), false), url: gumroad.checkoutUrl({ ref: outTradeNo, plan }) };
  });
  // Gumroad Ping：先验签、立刻回 200（它只等 5 秒），再回查订单并开通
  route('POST', '/api/pay/gumroad/ping', async ({ req, rawBody }) => {
    if (!gumroad) throw new HttpError(404, '接口不存在');
    if (!gumroad.verify(rawBody, req.headers['x-gumroad-signature'])) { log.error('[gumroad] Ping 验签失败'); throw new HttpError(400, 'bad signature'); }
    const p = new URLSearchParams(rawBody);
    // 转过来的 Ping 不再往外转：两份网站都配了转发时，谁都不认的 Ping 不会在两边来回转
    if (gumroadForward && !req.headers['x-flowday-forwarded'] && gumroad.kindOf(p.get('product_id')) && notOurs(p)) {
      // 美国版的单：原样转发（同一个签名头，对方用同一个密钥验签），失败只记日志
      fetch(gumroadForward, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Gumroad-Signature': String(req.headers['x-gumroad-signature'] || ''), 'X-Flowday-Forwarded': '1' }, body: rawBody, signal: AbortSignal.timeout(10000) })
        .then((r) => { if (!r.ok) log.error(`[gumroad] 转发 ${p.get('sale_id')} 失败 ${r.status}`); else log.info(`[gumroad] 已转发 ${p.get('resource_name') || 'sale'} ${p.get('sale_id')}`); })
        .catch((e) => log.error(`[gumroad] 转发 ${p.get('sale_id')} 出错 ${e.message}`));
      return { __text: 'ok' };
    }
    setImmediate(() => onGumroadPing(p, rawBody).catch((e) => log.error(`[gumroad] 处理 Ping 出错 ${p.get('sale_id')}: ${e.message}`)));
    return { __text: 'ok' };
  });
  route('GET', '/api/pay/orders/:no', async ({ req, params, q }) => {
    const u = requireUser(req);
    let o = db.get('SELECT * FROM orders WHERE out_trade_no = ? AND user_id = ?', params.no, u.id);
    if (!o) throw new HttpError(404, '订单不存在');
    o = await syncOrder(o, q.get('force') === '1');
    const fresh = db.get('SELECT * FROM users WHERE id = ?', u.id);
    return { order: orderOut(o, false), access: access(fresh), credits: { ask: fresh.ask_credits, amulet: fresh.amulet_credits } };
  });
  route('POST', '/api/pay/notify', async ({ rawBody }) => {
    const params = Object.fromEntries(new URLSearchParams(rawBody));
    if (!alipay || !alipay.verifyNotify(params)) { log.error('[pay] 通知验签失败'); return { __text: 'fail' }; }
    if (params.app_id !== alipay.appId) return { __text: 'fail' };
    if (params.trade_status === 'TRADE_SUCCESS' || params.trade_status === 'TRADE_FINISHED') {
      grant(params.out_trade_no, { tradeNo: params.trade_no, buyer: params.buyer_logon_id, amount: params.total_amount, raw: rawBody.slice(0, 4000) });
    }
    return { __text: 'success' };
  });

  // 反馈
  route('GET', '/api/feedback', async ({ req }) => {
    const u = requireUser(req);
    const list = db.all('SELECT id, type, content, contact, status, reply, replied_at, user_seen, created_at FROM feedback WHERE user_id = ? ORDER BY id DESC LIMIT 50', u.id);
    db.run('UPDATE feedback SET user_seen = 1 WHERE user_id = ? AND user_seen = 0', u.id);
    return { list };
  });
  route('POST', '/api/feedback', async ({ req, body }) => {
    const u = requireUser(req);
    if (!limit('fb:' + u.id, 20, DAY_MS)) throw new HttpError(429, '今天提交得有点多了，明天再来吧');
    if (!FEEDBACK_TYPES.includes(body.type)) throw bad('请选择反馈类型');
    const content = str(body.content, 500, '反馈内容');
    if (!content) throw bad('写一下你遇到的问题或建议');
    const contact = str(body.contact, 50, '联系方式');
    const a = access(u);
    const meta = JSON.stringify({ ...(typeof body.meta === 'object' && body.meta ? body.meta : {}), access: a.mode, ua: req.headers['user-agent'] || '' }).slice(0, 2000);
    db.run('INSERT INTO feedback(user_id, username, type, content, contact, meta, created_at) VALUES(?,?,?,?,?,?,?)', u.id, u.username, body.type, content, contact, meta, nowIso());
    return { ok: true };
  });

  // 公开文本
  route('GET', '/api/legal', async () => {
    // Flow Day: the same Terms and Privacy as the app and /terms, /privacy (public/us/js/legal.js), not the old edition's text
    if (env.US_EDITION === '1') {
      const text = ([title, parts]) => [title, ...parts.map(([h, p]) => (h ? h + '\n' : '') + p)].join('\n\n');
      const L = legal((x) => x);
      return { terms: text(L.terms), privacy: text(L.privacy), updated: LEGAL_UPDATED };
    }
    const s = settings.all();
    return { disclaimer: s.disclaimer, terms: s.terms, privacy: s.privacy, ...priceInfo(), freeUses: parseInt(s.free_uses, 10) };
  });

  // ---------- 后台 ----------
  const adminLog = (action, target, detail, reason) => db.run('INSERT INTO admin_logs(action, target, detail, reason, created_at) VALUES(?,?,?,?,?)', action, String(target ?? ''), String(detail ?? ''), String(reason ?? ''), nowIso());

  route('POST', '/api/admin/login', async ({ res, body, ip }) => {
    if (!limit('admin:' + ip, 10, 15 * 60000)) throw new HttpError(429, '尝试太频繁，请稍后再试');
    const user = env.ADMIN_USER || 'admin', pw = env.ADMIN_PASSWORD || '';
    const a = Buffer.from(sha256(String(body.password || ''))), b = Buffer.from(sha256(pw));
    if (!pw || String(body.username || '') !== user || !crypto.timingSafeEqual(a, b)) throw bad('账号或密码不对');
    newSession(res, 'admin', null);
    return { ok: true };
  });
  route('POST', '/api/admin/logout', async ({ req, res }) => {
    const s = sessionOf(req, 'admin');
    if (s) db.run('DELETE FROM sessions WHERE token_hash = ?', s.token_hash);
    setCookie(res, 'lrl_admin', '', 0);
    return { ok: true };
  });
  route('GET', '/api/admin/me', async ({ req }) => { requireAdmin(req); return { ok: true, user: env.ADMIN_USER || 'admin' }; });

  route('GET', '/api/admin/overview', async ({ req }) => {
    requireAdmin(req);
    const t = nowIso(), today = bjDay();
    const d30 = bjDay(new Date(Date.now() - 29 * DAY_MS));
    const dayStartIso = (d) => new Date(Date.parse(d + 'T00:00:00+08:00')).toISOString();
    const one = (sql, ...a) => db.get(sql, ...a);
    const users = one('SELECT COUNT(*) n FROM users').n;
    const paying = one("SELECT COUNT(DISTINCT user_id) n FROM orders WHERE status = 'paid'").n;
    const series = [];
    for (let i = 29; i >= 0; i--) {
      const d = bjDay(new Date(Date.now() - i * DAY_MS)), s = dayStartIso(d), e = addMs(s, DAY_MS);
      series.push({
        day: d,
        signups: one('SELECT COUNT(*) n FROM users WHERE created_at >= ? AND created_at < ?', s, e).n,
        active: one('SELECT COUNT(*) n FROM usage_days WHERE day = ?', d).n,
        paid: one("SELECT COUNT(*) n FROM orders WHERE status IN ('paid','refunded') AND paid_at >= ? AND paid_at < ?", s, e).n,
        revenueCents: one("SELECT COALESCE(SUM(amount_cents),0) n FROM orders WHERE status = 'paid' AND currency = 'CNY' AND paid_at >= ? AND paid_at < ?", s, e).n,
        revenueUsdCents: one("SELECT COALESCE(SUM(amount_cents),0) n FROM orders WHERE status = 'paid' AND currency = 'USD' AND paid_at >= ? AND paid_at < ?", s, e).n,
      });
    }
    const sum = (k, from) => series.filter((x) => x.day >= from).reduce((a, x) => a + x[k], 0);
    return {
      today: { signups: sum('signups', today), active: sum('active', today), paid: sum('paid', today), revenueCents: sum('revenueCents', today), revenueUsdCents: sum('revenueUsdCents', today) },
      last30: { signups: sum('signups', d30), active: one('SELECT COUNT(DISTINCT user_id) n FROM usage_days WHERE day >= ?', d30).n, paid: sum('paid', d30), revenueCents: sum('revenueCents', d30), revenueUsdCents: sum('revenueUsdCents', d30) },
      totals: {
        users, payingUsers: paying, conversion: users ? paying / users : 0,
        activeMembers: one('SELECT COUNT(*) n FROM users WHERE member_until > ?', t).n,
        revenueCents: one("SELECT COALESCE(SUM(amount_cents),0) n FROM orders WHERE status = 'paid' AND currency = 'CNY'").n,
        revenueUsdCents: one("SELECT COALESCE(SUM(amount_cents),0) n FROM orders WHERE status = 'paid' AND currency = 'USD'").n,
        openFeedback: one("SELECT COUNT(*) n FROM feedback WHERE status = 'open'").n,
      },
      series,
    };
  });

  route('GET', '/api/admin/stats', async ({ req }) => { requireAdmin(req); return adminStats(db, settings); });
  // 投放：花费和站内来源对到一起（口径在 server/ads.js）
  route('GET', '/api/admin/ads', async ({ req, q }) => { requireAdmin(req); return adsReport(db, settings, { days: [1, 7, 30].includes(+q.get('days')) ? +q.get('days') : 30, platform: q.get('platform') || '', sync: tiktokAds?.status() || { configured: false } }); });
  route('POST', '/api/admin/ads/spend', async ({ req, body }) => { requireAdmin(req); const r = addSpend(db, body, bad); adminLog('记投放花费', r.ad || r.campaign, `${r.platform} ${r.day} ${r.cost} ${r.currency}`, ''); return { ok: true }; });
  route('POST', '/api/admin/ads/csv', async ({ req, body }) => { requireAdmin(req); const r = importCsv(db, body, bad); adminLog('导入投放花费', body.platform, `${r.from} 到 ${r.to}，${r.rows} 行`, ''); return r; });
  route('POST', '/api/admin/ads/video', async ({ req, body }) => { requireAdmin(req); const r = saveVideo(db, body, bad); adminLog('记视频', r.title, `${r.platform} ${r.id}`, ''); return r; });
  route('POST', '/api/admin/ads/video/remove', async ({ req, body }) => { requireAdmin(req); const r = removeVideo(db, body, bad); adminLog('移除视频', r.title, `${body.platform} ${body.id}`, ''); return { ok: true }; });
  route('POST', '/api/admin/ads/creators', async ({ req, body }) => { requireAdmin(req); const r = addCreators(db, body, bad); adminLog('加达人', body.platform, `${r.n} 个`, ''); return r; });
  route('POST', '/api/admin/ads/sync', async ({ req }) => { requireAdmin(req); if (!tiktokAds?.status().configured) throw bad('还没接上 TikTok 广告账户'); return tiktokAds.sync(); });
  route('POST', '/api/admin/ads/settings', async ({ req, body }) => {
    requireAdmin(req);
    const fx = Number(body.fx), cap = Number(body.cap), tz = String(body.tz || '').trim();
    if (!(fx > 0 && fx < 10)) throw bad('汇率不对');
    if (body.cap === '' || !(cap >= 0 && cap < 1e6)) throw bad('提醒线不对');
    if (!validTz(tz)) throw bad('时区要写成 America/New_York 这样');
    settings.set('ads_cny_usd', fx); settings.set('ads_cap_usd', cap); settings.set('ads_tz', tz);
    adminLog('改投放设置', '', `汇率 ${fx}，提醒线 $${cap}，时区 ${tz}`, '');
    return { ok: true };
  });
  // 访客：按设备看最近谁来过，分真实用户和测试（判断规则在 server/visitors.js）
  route('GET', '/api/admin/visitors', async ({ req, q }) => { requireAdmin(req); purgeVisitLogs(db); return visitorStats(db, settings, Math.min(90, Math.max(1, parseInt(q.get('days'), 10) || 30))); });
  // 把一个账号或设备标成（或取消）自己人：存在设置 own_ids 里
  route('POST', '/api/admin/visitors/own', async ({ req, body }) => {
    requireAdmin(req);
    const id = String(body.id || '').trim();
    if (!/^[^\s,]{1,100}$/.test(id)) throw bad('账号或设备不对');
    const set = ownIds(settings);
    if (body.own) set.add(id); else set.delete(id);
    settings.set('own_ids', [...set].join(','));
    adminLog(body.own ? '标记自己人' : '取消自己人', '', id, '');
    return { ownIds: [...set] };
  });
  // 把一个 IP 记成（或取消）测试：存在设置 test_ips 里
  route('POST', '/api/admin/visitors/test-ip', async ({ req, body }) => {
    requireAdmin(req);
    const ip = String(body.ip || '').trim();
    if (!/^[0-9a-f:.]{3,64}$/i.test(ip)) throw bad('IP 不对');
    const set = testIps(settings);
    if (body.test) set.add(ip); else set.delete(ip);
    settings.set('test_ips', [...set].join(','));
    adminLog(body.test ? '标记测试 IP' : '取消测试 IP', '', ip, '');
    return { testIps: [...set] };
  });

  // 规则对比：同一个生日、同一个月，v1 和 v2 每天的分数、档位和理由；再拿全部每晚自评看哪一版和用户感受更一致
  route('GET', '/api/admin/compare', async ({ req, q }) => {
    requireAdmin(req);
    let b, who;
    if (q.get('username')) {
      const u = db.get('SELECT * FROM users WHERE username = ?', q.get('username').trim());
      if (!u || !u.birth_date) throw bad('没找到这个用户，或者他还没填出生信息');
      b = birthOf(u); who = u.nickname || u.username;
    } else {
      b = validBirth({ date: q.get('date'), time: q.get('time') || null, gender: q.get('gender'), city: q.get('city') || null });
      who = '手动输入';
    }
    const y = parseInt(q.get('y'), 10), m = parseInt(q.get('m'), 10);
    if (!(y >= 1901 && y <= 2099 && m >= 1 && m <= 12)) throw bad('月份不对');
    const c1 = chart(b, null, 'v1'), c2 = chart(b, null, 'v2');
    const n = new Date(Date.UTC(y, m, 0)).getUTCDate(), days = [];
    const pick = (x) => ({ score: x.score, k: x.level.k, p: x.level.p, why: x.why.map((w) => `${w.v > 0 ? '+' : ''}${w.v} ${w.t}`) });
    for (let d = 1; d <= n; d++) {
      const a = dayOut(c1, y, m, d, false), z = dayOut(c2, y, m, d, false);
      days.push({ d, gz: a.gz, ss: a.ssG, v1: pick(a), v2: pick(z) });
    }
    const share = (k) => [1, 2, 3, 4, 5].map((l) => days.filter((x) => x[k].k === l).length);
    // 每晚自评：系统档位和用户打分落在同一段（低 / 中 / 高）算一致
    const charts = new Map(), rows = db.all('SELECT r.user_id, r.day, r.score, r.sys_level FROM ratings r JOIN users u ON u.id = r.user_id');
    let m1 = 0, m2 = 0;
    for (const r of rows) {
      if (!charts.has(r.user_id)) { const u = db.get('SELECT * FROM users WHERE id = ?', r.user_id); charts.set(r.user_id, chart(birthOf(u), xiOf(u), 'v2')); }
      const [yy, mm, dd] = r.day.split('-').map(Number);
      if (band(r.score) === band(r.sys_level)) m1++;
      if (band(r.score) === band(dayOut(charts.get(r.user_id), yy, mm, dd, false).level.k)) m2++;
    }
    return {
      who, birth: { date: b.date, time: b.time, gender: b.gender, city: b.city }, pillars: c1.pillars, strong: c1.strong, xi: c1.xi,
      days, levels: { v1: share('v1'), v2: share('v2') },
      changed: days.filter((x) => x.v1.k !== x.v2.k).length, big: days.filter((x) => Math.abs(x.v1.k - x.v2.k) >= 2).length,
      ratings: { n: rows.length, v1: rows.length ? m1 / rows.length : null, v2: rows.length ? m2 / rows.length : null },
      current: engineVer(),
    };
  });

  route('GET', '/api/admin/users', async ({ req, q }) => {
    requireAdmin(req);
    const kw = (q.get('q') || '').trim();
    const page = Math.max(1, parseInt(q.get('page') || '1', 10));
    const where = kw ? 'WHERE u.username LIKE ? OR u.nickname LIKE ?' : '';
    const args = kw ? [`%${kw}%`, `%${kw}%`] : [];
    const total = db.get(`SELECT COUNT(*) n FROM users u ${where}`, ...args).n;
    const list = db.all(`SELECT u.id, u.username, u.nickname, u.bio, u.birth_date, u.birth_time, u.gender, u.birth_city, u.status, u.member_until, u.created_at, u.last_seen_at, u.locked_until,
      (SELECT COUNT(*) FROM usage_days d WHERE d.user_id = u.id) uses,
      (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid') paid_orders,
      (SELECT COALESCE(SUM(amount_cents),0) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid' AND o.currency = 'CNY') paid_cents
      FROM users u ${where} ORDER BY u.id DESC LIMIT 50 OFFSET ?`, ...args, (page - 1) * 50);
    return { total, page, list };
  });
  route('POST', '/api/admin/users/:id/reset-password', async ({ req, params }) => {
    requireAdmin(req);
    const u = db.get('SELECT * FROM users WHERE id = ?', Number(params.id));
    if (!u) throw new HttpError(404, '用户不存在');
    const pw = crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x').slice(0, 10);
    db.run('UPDATE users SET pass_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?', hashPassword(pw), u.id);
    db.run("DELETE FROM sessions WHERE kind='user' AND user_id = ?", u.id);
    adminLog('重置密码', u.username, '', '');
    return { password: pw };
  });
  route('POST', '/api/admin/users/:id/adjust-days', async ({ req, params, body }) => {
    requireAdmin(req);
    const days = parseInt(body.days, 10);
    const reason = str(body.reason, 200, '原因');
    if (!days || Math.abs(days) > 3650) throw bad('天数不对');
    if (!reason) throw bad('请填写原因');
    const u = db.get('SELECT * FROM users WHERE id = ?', Number(params.id));
    if (!u) throw new HttpError(404, '用户不存在');
    const until = addMemberDays(u.id, days);
    adminLog('调整会员天数', u.username, `${days > 0 ? '+' : ''}${days} 天，至 ${until}`, reason);
    return { memberUntil: until };
  });
  route('POST', '/api/admin/users/:id/status', async ({ req, params, body }) => {
    requireAdmin(req);
    const status = body.status === 'disabled' ? 'disabled' : 'active';
    const u = db.get('SELECT * FROM users WHERE id = ?', Number(params.id));
    if (!u) throw new HttpError(404, '用户不存在');
    db.run('UPDATE users SET status = ? WHERE id = ?', status, u.id);
    if (status === 'disabled') db.run("DELETE FROM sessions WHERE kind='user' AND user_id = ?", u.id);
    adminLog(status === 'disabled' ? '停用账号' : '启用账号', u.username, '', str(body.reason, 200, '原因'));
    return { ok: true };
  });

  route('GET', '/api/admin/orders', async ({ req, q }) => {
    requireAdmin(req);
    const status = q.get('status') || '';
    const kw = (q.get('q') || '').trim();
    const conds = [], args = [];
    if (status) { conds.push('o.status = ?'); args.push(status); }
    if (kw) { conds.push('(o.out_trade_no LIKE ? OR u.username LIKE ? OR o.trade_no LIKE ?)'); args.push(`%${kw}%`, `%${kw}%`, `%${kw}%`); }
    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
    const list = db.all(`SELECT o.out_trade_no, o.amount_cents, o.currency, o.provider, o.days, o.product, o.qty, o.status, o.trade_no, o.buyer, o.created_at, o.paid_at, o.closed_at, o.refunded_at, COALESCE(u.username, '（已注销）') username, o.user_id
      FROM orders o LEFT JOIN users u ON u.id = o.user_id ${where} ORDER BY o.id DESC LIMIT 200`, ...args);
    return { list };
  });
  route('POST', '/api/admin/orders/:no/query', async ({ req, params }) => {
    requireAdmin(req);
    if (!alipay) throw new HttpError(503, '支付未配置');
    const o = db.get('SELECT * FROM orders WHERE out_trade_no = ?', params.no);
    if (!o) throw new HttpError(404, '订单不存在');
    const q = await alipay.query(o.out_trade_no);
    let granted = false;
    if (q.exists && (q.status === 'TRADE_SUCCESS' || q.status === 'TRADE_FINISHED') && o.status !== 'paid' && o.status !== 'refunded') {
      grant(o.out_trade_no, { tradeNo: q.tradeNo, buyer: q.buyer, amount: q.amount });
      granted = true;
      adminLog('查单补开通', o.out_trade_no, `支付宝状态 ${q.status}`, '');
    }
    return { alipay: q, granted, order: db.get('SELECT out_trade_no, status, paid_at, trade_no FROM orders WHERE out_trade_no = ?', o.out_trade_no) };
  });
  route('POST', '/api/admin/orders/:no/refund', async ({ req, params, body }) => {
    requireAdmin(req);
    const reason = str(body.reason, 200, '原因');
    if (!reason) throw bad('请填写退款原因');
    const o = db.get('SELECT * FROM orders WHERE out_trade_no = ?', params.no);
    if (!o) throw new HttpError(404, '订单不存在');
    if (o.status !== 'paid' && o.status !== 'test') throw bad('只有已支付的订单（含测试单）可以登记退款');
    refundOrder(o);
    adminLog('登记退款', o.out_trade_no, CREDIT_COL[o.product] ? `扣回 ${PRODUCT_NAME[o.product]} ${o.qty} 次` : ONCE.includes(o.product) ? `${PRODUCT_NAME[o.product]}（解锁不收回）` : `扣回 ${o.days} 天`, reason);
    return { ok: true };
  });

  route('GET', '/api/admin/feedback', async ({ req, q }) => {
    requireAdmin(req);
    const conds = [], args = [];
    if (q.get('status')) { conds.push('status = ?'); args.push(q.get('status')); }
    if (q.get('type')) { conds.push('type = ?'); args.push(q.get('type')); }
    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
    return { list: db.all(`SELECT * FROM feedback ${where} ORDER BY (status = 'open') DESC, id DESC LIMIT 200`, ...args) };
  });
  route('POST', '/api/admin/feedback/:id', async ({ req, params, body }) => {
    requireAdmin(req);
    const f = db.get('SELECT * FROM feedback WHERE id = ?', Number(params.id));
    if (!f) throw new HttpError(404, '反馈不存在');
    const sets = [], args = [];
    if ('reply' in body) {
      const reply = str(body.reply, 1000, '回复');
      sets.push('reply = ?', 'replied_at = ?', 'user_seen = ?', "status = CASE WHEN status = 'closed' THEN status ELSE 'replied' END");
      args.push(reply, reply ? nowIso() : null, reply && f.user_id ? 0 : 1);
    }
    if ('note' in body) { sets.push('note = ?'); args.push(str(body.note, 1000, '备注')); }
    if ('status' in body) {
      if (!['open', 'replied', 'closed'].includes(body.status)) throw bad('状态不对');
      sets.push('status = ?'); args.push(body.status);
    }
    if (sets.length) db.run(`UPDATE feedback SET ${sets.join(', ')} WHERE id = ?`, ...args, f.id);
    return { item: db.get('SELECT * FROM feedback WHERE id = ?', f.id) };
  });

  route('GET', '/api/admin/settings', async ({ req }) => { requireAdmin(req); return { settings: settings.all() }; });
  route('PUT', '/api/admin/settings', async ({ req, body }) => {
    requireAdmin(req);
    const before = settings.all();
    const changes = [];
    const num = (k, min, max, name) => {
      if (!(k in body)) return;
      const v = parseInt(body[k], 10);
      if (!(v >= min && v <= max)) throw bad(`${name}不对`);
      if (String(v) !== before[k]) { settings.set(k, v); changes.push(`${name} ${before[k]} → ${v}`); }
    };
    num('price_cents', 1, 100000, '价格（分）');
    num('year_price_cents', 1, 1000000, '年度价格（分）');
    num('free_uses', 0, 30, '免费次数');
    num('invite_days', 0, 60, '邀请奖励天数');
    if ('engine' in body && ['v1', 'v2'].includes(body.engine) && body.engine !== before.engine) { settings.set('engine', body.engine); changes.push(`打分规则 ${before.engine} → ${body.engine}`); }
    num('amulet_price_cents', 1, 100000, '特别款御守单价（分）');
    num('name_price_cents', 1, 100000, '中文名单价（分）');
    num('report_price_cents', 1, 100000, '年度报告单价（分）');
    num('invite_cap', 0, 100, '每月邀请奖励上限');
    for (const [k, name, max] of [['order_subject', '订单名称', 60], ['year_order_subject', '年度订单名称', 60], ['disclaimer', '娱乐声明', 2000], ['terms', '用户协议', 20000], ['privacy', '隐私政策', 20000]]) {
      if (!(k in body)) continue;
      const v = String(body[k]).trim();
      if (!v || v.length > max) throw bad(`${name}不能为空且不超过 ${max} 字`);
      if (v !== before[k]) { settings.set(k, v); changes.push(`修改${name}`); }
    }
    if (changes.length) adminLog('修改设置', '', changes.join('；'), '');
    return { settings: settings.all() };
  });
  route('GET', '/api/admin/logs', async ({ req }) => {
    requireAdmin(req);
    return { list: db.all('SELECT * FROM admin_logs ORDER BY id DESC LIMIT 300') };
  });

  // 本地开发用的模拟支付（只有 ALIPAY_FAKE=1 时存在）
  if (alipay && alipay.fake) {
    route('POST', '/api/dev/pay/:no', async ({ params }) => { alipay.fake.paid.add(params.no); return { ok: true }; });
  }

  // 美国版：分享链接预览页、邮件重设密码
  const mailer = makeMailer(env, log, fetchImpl); // 发信（重设密码、邮件登录链接），配了 RESEND_API_KEY 才真发
  const oauth = registerOAuth({ route, requireUser, db, env, log, limit, HttpError, publicBase, home: `${BASE}${US_ROOT ? '/' : '/us/'}`, cookies: parseCookies, setCookie, signIn: (res, uid) => newSession(res, 'user', uid), createUser, connectFriend, validBirth, ageOf, nowIso, fetch: fetchImpl });
  const usSite = env.US_EDITION === '1' ? registerUsSite({ route, db, env, log, limit, bad, HttpError, hashPassword, chartOf, publicBase, requireUser, access, pair: C.pair, homePath: US_ROOT ? '/' : '/us/', mailer, settle: oauth.settle, validBirth }) : null;

  // ---------- 静态文件 ----------
  function serveStatic(req, res, p) {
    if (US_ROOT && !p.startsWith('/us/') && servePublicFile(req, res, '/us' + p)) return true;
    return (!US_ROOT || (p !== '/' && p !== '/index.html')) && servePublicFile(req, res, p);
  }

  function servePublicFile(req, res, p) {
    if (p === '/' || p === '') p = '/index.html';
    if (p === '/admin') p = '/admin.html';
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(PUBLIC_DIR, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(PUBLIC_DIR)) return false;
    let st;
    try { st = fs.statSync(file); } catch { return false; }
    if (!st.isFile()) return false;
    // DEFAULT_LANG=zh（新加坡那份）：页面告诉前端，没选过语言的人先看中文
    const usHome = file.endsWith(`${path.sep}us${path.sep}index.html`);
    if (usHome && (env.DEFAULT_LANG === 'zh' || (usSite && /[?&]pv=/.test(req.url)))) {
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
      const html = fs.readFileSync(file, 'utf8');
      if (!html.includes('<html lang="en"')) log.error('[lang] public/us/index.html 里找不到 <html lang="en"，DEFAULT_LANG 没生效');
      const page = env.DEFAULT_LANG === 'zh' ? html.replace('<html lang="en"', '<html lang="en" data-default-lang="zh"') : html;
      res.end(usSite ? usSite.withPreview(page, req) : page);
      return true;
    }
    const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag }); res.end(); return true; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      // 插画：文件名带版本号的（-v1）缓存 7 天（重画时常沿用原名覆盖，所以不设永久）；其他插画缓存一天。字体缓存一年。
      // 页面和脚本每次协商，保证总是最新。Flow Day 的文件在 /us/ 下（/art/… 实际读的是 /us/art/…），两种路径都要认
      'Cache-Control': /^\/(?:us\/)?art\/.*-v\d+\.\w+$/.test(p) ? 'public, max-age=604800'
        : /^\/(?:us\/)?art\//.test(p) ? 'public, max-age=86400' : p.startsWith('/us/fonts/') ? 'public, max-age=31536000, immutable' : 'no-cache', ETag: etag,
    });
    fs.createReadStream(file).pipe(res);
    return true;
  }

  // ---------- 处理请求 ----------
  const tzOfReq = (req) => { if (!env.DAY_TZ) return null; const h = String(req.headers['x-tz'] || '').slice(0, 64); return h && tzFmt(h) ? h : env.DAY_TZ; };
  return (req, res) => reqTz.run(tzOfReq(req), () => handle(req, res));
  async function handle(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    const url = new URL(req.url, 'http://x');
    let p = url.pathname;
    if (BASE && (p === BASE || p.startsWith(BASE + '/'))) p = p.slice(BASE.length) || '/';
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    try {
      if (US_ROOT && /^\/(?:admin(?:\/|$)|api(?:\/|$)|[is]\/)/.test(p)) {
        res.setHeader('X-Robots-Tag', 'noindex');
      }
      if (usSite?.seo && (req.method === 'GET' || req.method === 'HEAD')) {
        const page = usSite.seo.get(p, { signedIn: !!parseCookies(req).lrl_sid });
        if (page) {
          res.writeHead(200, { 'Content-Type': page.type, 'Cache-Control': 'no-cache' });
          res.end(req.method === 'HEAD' ? undefined : p === '/' ? usSite.withPreview(page.body, req) : page.body);
          return;
        }
        const withoutSlash = p.slice(0, -1);
        if (p.endsWith('/') && usSite.seo.get(withoutSlash)) {
          res.writeHead(308, { Location: withoutSlash + url.search });
          res.end();
          return;
        }
      }
      if (p.startsWith('/api/')) {
        const r = routes.find((x) => (x.method === req.method || (req.method === 'HEAD' && x.method === 'GET')) && x.re.test(p));
        if (!r) throw new HttpError(404, '接口不存在');
        const m = p.match(r.re);
        const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        let body = {}, rawBody = '';
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          rawBody = await readBody(req, p === '/api/extcals/file' || p === '/api/home/read' || p === '/api/chat' || p === '/api/admin/ads/csv' ? 4 * 1024 * 1024 : undefined);
          const ct = String(req.headers['content-type'] || '');
          if (p === '/api/pay/notify' || p === '/api/pay/gumroad/ping' || /^\/api\/auth\/\w+\/callback$/.test(p)) { /* 支付宝、Gumroad 的表单通知；Apple 登录表单 POST 回来 */ } else {
            if (!ct.includes('application/json')) throw new HttpError(415, '请求格式不对');
            try { body = rawBody ? JSON.parse(rawBody) : {}; } catch { throw bad('请求格式不对'); }
            if (!body || typeof body !== 'object') body = {};
          }
        }
        const out = await r.handler({ req, res, q: url.searchParams, params, body, rawBody, ip });
        if (out && out.__streamed) return; // 接口自己边写边发（AI 追问）
        if (out && out.__redirect) { res.writeHead(302, { Location: out.__redirect, 'Cache-Control': 'no-store' }); res.end(); return; }
        if (out && out.__text) { res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(out.__text); return; }
        if (out && out.__raw != null) { res.writeHead(200, { 'Content-Type': out.__type, ...out.__headers }); res.end(req.method === 'HEAD' ? undefined : out.__raw); return; }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(build && { 'X-FD-Build': build }) });
        res.end(JSON.stringify(out ?? { ok: true }));
        return;
      }
      if (usSite && (req.method === 'GET' || req.method === 'HEAD')) { const html = usSite.page(p, req); if (html) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(req.method === 'HEAD' ? undefined : html); return; } }
      if ((req.method === 'GET' || req.method === 'HEAD') && serveStatic(req, res, p)) return;
      if (p === '/admin/') { res.writeHead(301, { Location: `${BASE}/admin` }); res.end(); return; }
      if (p === '/us') { res.writeHead(301, { Location: `${BASE}/us/` }); res.end(); return; }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) log.error(e);
      if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: e.extra?.error || 'error', message: status === 500 ? '服务器出了点问题，请稍后再试' : e.message, ...(e.extra || {}) }));
    }
  }
}

export function createServer(opts) {
  return http.createServer(createApp(opts));
}
