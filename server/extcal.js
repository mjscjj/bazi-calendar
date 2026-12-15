// 外部日历（只读）：用户贴来的订阅链接（Google / Apple / Outlook 的私密 iCal 地址）或上传的 .ics 文件。
// 只取一段时间窗口里的日程：开始、结束、标题；重复日程在这里展开成一条条。不改用户原来的日历。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';

const DAY_MS = 86400000;
const MAX_EVENTS = 3000;
const MAX_BYTES = 4 * 1024 * 1024;

// Outlook 导出的时区常用 Windows 名字，换成 IANA 名字；认不出来的按 UTC
const WIN_TZ = {
  'China Standard Time': 'Asia/Shanghai', 'Taipei Standard Time': 'Asia/Taipei', 'Singapore Standard Time': 'Asia/Singapore', 'Tokyo Standard Time': 'Asia/Tokyo',
  'Korea Standard Time': 'Asia/Seoul', 'India Standard Time': 'Asia/Kolkata', 'GMT Standard Time': 'Europe/London', 'W. Europe Standard Time': 'Europe/Berlin',
  'Romance Standard Time': 'Europe/Paris', 'Central Europe Standard Time': 'Europe/Budapest', 'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver', 'US Mountain Standard Time': 'America/Phoenix', 'Pacific Standard Time': 'America/Los_Angeles', 'Alaskan Standard Time': 'America/Anchorage',
  'Hawaiian Standard Time': 'Pacific/Honolulu', 'AUS Eastern Standard Time': 'Australia/Sydney', 'UTC': 'UTC', 'Coordinated Universal Time': 'UTC', 'Mexico Standard Time': 'America/Mexico_City',
  'Central Standard Time (Mexico)': 'America/Mexico_City', 'SA Pacific Standard Time': 'America/Bogota', 'Argentina Standard Time': 'America/Argentina/Buenos_Aires', 'E. South America Standard Time': 'America/Sao_Paulo',
};
const FMT = new Map();
function zoneOk(tz) {
  if (!tz) return null;
  const name = WIN_TZ[tz] || tz.replace(/^\/[^/]+\/[^/]+\//, ''); // 有的日历写成 /mozilla.org/20050126_1/Europe/Berlin
  try { if (!FMT.has(name)) FMT.set(name, new Intl.DateTimeFormat('en-US', { timeZone: name, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })); return name; } catch { return null; }
}
// 某个时区在某一刻比 UTC 快多少毫秒
function offsetAt(ms, tz) {
  const p = Object.fromEntries(FMT.get(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
}
// 某时区的墙上时间 → UTC 毫秒（夏令时切换附近再校一次）
function wallToUtc(w, tz) {
  const guess = Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
  if (!tz || tz === 'UTC') return guess;
  let t = guess - offsetAt(guess, tz);
  t = guess - offsetAt(t, tz);
  return t;
}

const unescape = (s) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').replace(/\s+/g, ' ').trim();
function parseLine(line) {
  // NAME;PARAM=a;PARAM2="b:c":value —— 引号里的冒号不算
  let i = 0, q = false;
  for (; i < line.length; i++) { const c = line[i]; if (c === '"') q = !q; else if (c === ':' && !q) break; }
  const head = line.slice(0, i), value = line.slice(i + 1);
  const [name, ...ps] = head.split(';');
  const params = {};
  for (const p of ps) { const k = p.indexOf('='); if (k > 0) params[p.slice(0, k).toUpperCase()] = p.slice(k + 1).replace(/^"|"$/g, ''); }
  return { name: name.toUpperCase(), params, value };
}
// 一个日期或时间值：全天的只记日期，带时间的记墙上时间和时区（Z = UTC，没有时区 = 用户当地）
function parseWhen(prop, localTz) {
  if (!prop) return null;
  const v = prop.value.trim(), m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const w = { y: +m[1], m: +m[2], d: +m[3], h: +(m[4] || 0), mi: +(m[5] || 0), s: +(m[6] || 0) };
  if (!m[4] || prop.params.VALUE === 'DATE') return { allDay: true, ...w, h: 0, mi: 0, s: 0 };
  const tz = m[7] ? 'UTC' : zoneOk(prop.params.TZID) || zoneOk(localTz) || 'UTC';
  return { allDay: false, tz, ...w };
}
function parseDuration(s) {
  const m = String(s || '').match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  return (m[1] === '-' ? -1 : 1) * ((+(m[2] || 0) * 7 + +(m[3] || 0)) * DAY_MS + (+(m[4] || 0) * 3600 + +(m[5] || 0) * 60 + +(m[6] || 0)) * 1000);
}
const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10);
const dayNum = (w) => Date.UTC(w.y, w.m - 1, w.d) / DAY_MS;
const fromDayNum = (n) => { const d = new Date(n * DAY_MS); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

// 重复规则展开成一串日期（墙上日期，时间沿用开始时间）。支持日 / 周 / 月 / 年，INTERVAL、COUNT、UNTIL、BYDAY、BYMONTHDAY
function* recur(rule, start, toDay) {
  const r = Object.fromEntries(rule.split(';').map((p) => p.split('=')).map(([k, v]) => [k.toUpperCase(), v]));
  const every = Math.max(1, parseInt(r.INTERVAL || '1', 10) || 1), count = r.COUNT ? parseInt(r.COUNT, 10) : Infinity;
  const until = r.UNTIL ? parseWhen({ value: r.UNTIL, params: {} }) : null;
  const untilDay = until ? dayNum(until) : Infinity;
  const byday = (r.BYDAY || '').split(',').filter(Boolean).map((x) => { const m = x.match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/); return m ? { n: m[1] ? +m[1] : 0, wd: WD.indexOf(m[2]) } : null; }).filter(Boolean);
  const bymd = (r.BYMONTHDAY || '').split(',').filter(Boolean).map(Number);
  const s0 = dayNum(start);
  let n = 0;
  const emit = function* (day) { if (day < s0 || day > untilDay || day > toDay) return false; n++; yield day; return true; };
  const freq = r.FREQ;
  if (freq === 'DAILY') {
    for (let day = s0; day <= Math.min(untilDay, toDay) && n < count; day += every) yield* emit(day);
  } else if (freq === 'WEEKLY') {
    const days = byday.length ? byday.map((b) => b.wd) : [new Date(s0 * DAY_MS).getUTCDay()];
    const wkStart = s0 - new Date(s0 * DAY_MS).getUTCDay();
    for (let wk = wkStart; wk <= Math.min(untilDay, toDay) && n < count; wk += 7 * every) {
      for (const wd of [...days].sort((a, b) => a - b)) { if (n >= count) break; yield* emit(wk + wd); }
    }
  } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
    for (let k = 0; n < count && k < 2400; k += every) {
      const ym = freq === 'MONTHLY' ? { y: start.y + Math.floor((start.m - 1 + k) / 12), m: ((start.m - 1 + k) % 12) + 1 } : { y: start.y + k, m: start.m };
      if (Date.UTC(ym.y, ym.m - 1, 1) / DAY_MS > Math.min(untilDay, toDay)) break;
      const len = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate(), first = Date.UTC(ym.y, ym.m - 1, 1) / DAY_MS;
      let list = [];
      if (byday.length) {
        for (const b of byday) {
          const all = []; for (let i = 0; i < len; i++) if (new Date((first + i) * DAY_MS).getUTCDay() === b.wd) all.push(first + i);
          if (!b.n) list.push(...all); else { const x = b.n > 0 ? all[b.n - 1] : all[all.length + b.n]; if (x != null) list.push(x); }
        }
      } else if (bymd.length) list = bymd.map((d) => (d > 0 ? d : len + d + 1)).filter((d) => d >= 1 && d <= len).map((d) => first + d - 1);
      else if (start.d <= len) list = [first + start.d - 1];
      for (const day of list.sort((a, b) => a - b)) { if (n >= count) break; yield* emit(day); }
    }
  } else yield* emit(s0);
}

// 解析整份 .ics，返回日历名和窗口内的日程：{ title, allDay, start, end }
// 全天：start / end 是日期（end 不含）；带时间：UTC ISO 时间
export function parseIcs(text, { from, to, tz } = {}) {
  const lines = String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  if (!lines.some((l) => /^BEGIN:VCALENDAR/i.test(l))) throw new Error('not ics');
  const fromMs = Date.parse(from + 'T00:00:00Z') - DAY_MS, toMs = Date.parse(to + 'T00:00:00Z') + 2 * DAY_MS;
  const toDay = toMs / DAY_MS;
  let name = '', cur = null, depth = 0;
  const vevents = [];
  for (const raw of lines) {
    if (!raw) continue;
    const p = parseLine(raw);
    if (p.name === 'BEGIN') { if (p.value.toUpperCase() === 'VEVENT' && !cur) { cur = { props: {}, ex: [] }; depth = 0; } else if (cur) depth++; continue; }
    if (p.name === 'END') { if (cur && p.value.toUpperCase() === 'VEVENT' && !depth) { vevents.push(cur); cur = null; } else if (cur) depth--; continue; }
    if (!cur) { if (p.name === 'X-WR-CALNAME' && !name) name = unescape(p.value).slice(0, 40); continue; }
    if (depth) continue; // VALARM 之类的子块
    if (p.name === 'EXDATE') { for (const v of p.value.split(',')) cur.ex.push({ value: v, params: p.params }); continue; }
    if (!cur.props[p.name]) cur.props[p.name] = p;
  }
  // 单独改过的某一次（RECURRENCE-ID）顶替原来那一次
  const moved = new Set();
  for (const e of vevents) if (e.props['RECURRENCE-ID'] && e.props.UID) { const w = parseWhen(e.props['RECURRENCE-ID'], tz); if (w) moved.add(e.props.UID.value + '|' + whenKey(w)); }
  const out = [];
  for (const e of vevents) {
    if (out.length >= MAX_EVENTS) break;
    if ((e.props.STATUS?.value || '').toUpperCase() === 'CANCELLED') continue;
    const s = parseWhen(e.props.DTSTART, tz); if (!s) continue;
    const title = unescape(e.props.SUMMARY?.value || '').slice(0, 80);
    const endW = parseWhen(e.props.DTEND, tz) || parseWhen(e.props.DUE, tz);
    const dur = endW ? (s.allDay ? (dayNum(endW) - dayNum(s)) * DAY_MS : wallToUtc(endW, endW.tz) - wallToUtc(s, s.tz)) : parseDuration(e.props.DURATION?.value) ?? (s.allDay ? DAY_MS : 0);
    const ex = new Set(e.ex.map((x) => parseWhen(x, tz)).filter(Boolean).map(whenKey));
    const uid = e.props.UID?.value || '';
    const rule = e.props['RECURRENCE-ID'] ? null : e.props.RRULE?.value;
    const days = rule ? recur(rule, s, toDay) : [dayNum(s)];
    for (const day of days) {
      const w = { ...s, ...fromDayNum(day) }, key = whenKey(w);
      if (ex.has(key) || (rule && moved.has(uid + '|' + key))) continue;
      if (s.allDay) {
        const a = day * DAY_MS, b = a + Math.max(dur, DAY_MS);
        if (b <= fromMs || a >= toMs) continue;
        out.push({ title, allDay: true, start: isoDate(a), end: isoDate(b) });
      } else {
        const a = wallToUtc(w, s.tz), b = a + Math.max(dur, 0);
        if (b < fromMs || a >= toMs) continue;
        out.push({ title, allDay: false, start: new Date(a).toISOString(), end: new Date(b).toISOString() });
      }
      if (out.length >= MAX_EVENTS) break;
    }
  }
  out.sort((a, b) => a.start.localeCompare(b.start));
  return { name, events: out };
}
const whenKey = (w) => `${w.y}-${w.m}-${w.d}`;

// ---------- 取订阅链接：只许公网的 http(s)，不跟到内网，限大小和时间 ----------
export function normalizeUrl(s) {
  let u = String(s || '').trim();
  if (/^webcals?:\/\//i.test(u)) u = u.replace(/^webcals?:/i, 'https:');
  let url;
  try { url = new URL(u); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
  return url.toString();
}
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb');
}
export async function fetchIcs(link, { fetchImpl = fetch, lookup = dns.lookup } = {}) {
  let url = normalizeUrl(link);
  for (let hop = 0; hop < 4 && url; hop++) {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
    const ips = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
    if (!ips.length) throw new Error('unreachable');
    if (ips.some((x) => privateIp(x.address))) throw new Error('blocked');
    const r = await fetchImpl(url, { redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'FlowDay-Calendar/1.0', accept: 'text/calendar, */*' } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = normalizeUrl(new URL(r.headers.get('location'), url).toString()); continue; }
    if (!r.ok) throw new Error('http ' + r.status);
    const reader = r.body.getReader(), chunks = [];
    let size = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_BYTES) { reader.cancel(); throw new Error('too big'); } chunks.push(value); }
    return Buffer.concat(chunks).toString('utf8');
  }
  throw new Error('bad url');
}

// 订阅链接里常带私密 token，落库前用 AES-256-GCM 加密。
// 密钥优先读环境变量 EXTCAL_KEY（64 位十六进制），否则放在数据库同目录的 extcal.key（不进 Git）。
export function makeUrlBox({ key, keyFile } = {}) {
  let k = key && /^[0-9a-f]{64}$/i.test(key) ? Buffer.from(key, 'hex') : null;
  if (!k && keyFile) {
    try { k = Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'hex'); }
    catch { k = crypto.randomBytes(32); fs.mkdirSync(path.dirname(keyFile), { recursive: true }); fs.writeFileSync(keyFile, k.toString('hex') + '\n', { mode: 0o600, flag: 'wx' }); }
    if (k.length !== 32) throw new Error('extcal key must be 32 bytes');
  }
  if (!k) k = crypto.randomBytes(32);
  return {
    seal(s) {
      if (s == null) return null;
      const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv);
      const body = Buffer.concat([c.update(String(s), 'utf8'), c.final()]);
      return 'v1:' + Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
    },
    open(s) {
      if (!s || !String(s).startsWith('v1:')) return s || null;
      const b = Buffer.from(s.slice(3), 'base64'), d = crypto.createDecipheriv('aes-256-gcm', k, b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    },
  };
}
