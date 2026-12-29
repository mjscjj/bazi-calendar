// 后台「访客」：按设备（浏览器里的 anon_id）汇总最近的访问，分出真正在用的人和其余的。只分类，不拦、不删记录。
// 不算用户的，依次看：
//   bot      自报家门的爬虫、脚本、无头浏览器
//   scan     伪装成普通电脑手机的链接扫描（有人在微信、飞书里发链接，安全检测会先打开一遍）：设备多半是编的，特征和「岛主说了算」共用
//   emu      手机模拟器
//   own      自己人：后台设置 own_ids 里的账号和设备（页面上点「是自己人」加进去）、@example.com 的账号；没登录、但和自己人的账号或模拟器用同一个 IP 的设备
//   ip       后台设置 test_ips 里的 IP（我们自己的服务器）
//   review   苹果审核员：苹果的网段、审核用的机房网段和审核账号
//   glance   打开就走：只打开过一个页面，什么都没点。漏网的扫描也在这里，单独数，不算在用
// 2026-12-08 之前的事件没记 IP 和 UA，算「旧数据」（old）。
const BOT_UA = /HeadlessChrome|Playwright|puppeteer|Lighthouse|curl\/|python-|python\/|node-fetch|undici|Go-http|okhttp|bot\b|bot\/|crawl|spider|slurp|google-|preview|facebookexternalhit|Slackbot|Discordbot|WhatsApp|TelegramBot/i;
// 不存在的组合（iOS 15.0 配 Safari 17.4、Edge 12 配新 Chrome）、十几年前的微信和手机、同一个小版本从好几个网络各来一次
const SCAN_UA = /iPhone OS 15_0 .*Version\/17\.4|MicroMessenger\/5\.0\.1|WeTest|Chrome\/157\.0\.8103\.38|iPhone OS 26_3_0 .*CriOS\/144\.0\.7559\.95|Edge\/12\.|Nexus 5 Build\/MRA58N/;
const LINUX_PC = /X11; Linux/; // 云机房的电脑居多；真点过东西的还是算人
const EMULATOR = /sdk_gphone|Android SDK built for|Emulator/i;
const REVIEW_IP = /^17\.|^139\.178\.(12[89]|1[3-8]\d|19[01])\./;
const REVIEW_USER = /^appreview@/i;
const PASSIVE = new Set(['us_visit', 'us_app_start', 'us_update', 'us_lang', 'us_invite_open', 'visit', 'landing']); // 打开页面自己就会记的
const APPS = [[/Instagram/, 'Instagram'], [/FBAN|FBAV|FB_IAB/, 'Facebook'], [/TikTok|musical_ly|trill/, 'TikTok'], [/Pinterest/, 'Pinterest'], [/Twitter/, 'X'], [/Snapchat/, 'Snapchat'], [/Reddit/, 'Reddit'], [/MicroMessenger/, '微信'], [/Line\//, 'LINE'], [/Threads/, 'Threads']];

export function device(ua) {
  if (!ua) return '';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '其他';
  const app = APPS.find(([r]) => r.test(ua));
  const br = app ? app[1] + ' 内置浏览器' : /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return br ? `${os} · ${br}` : os;
}

const setOf = (settings, key) => new Set(String(settings.get(key) || '').split(/[\s,]+/).filter(Boolean));
export const testIps = (settings) => setOf(settings, 'test_ips');
export const ownIds = (settings) => setOf(settings, 'own_ids');

const keyOf = (r) => r.anon_id || (r.user_id ? 'u' + r.user_id : r.ip || '?');
const isOwn = (u, own) => own.has(u) || /@example\.com$/i.test(u);
function whyNot(d, ips, own, ownNet) {
  const ua = [...d.uas].join('\n'), used = d.pages.size > 1 || [...d.did].some((n) => !PASSIVE.has(n));
  if (own.has(d.id) || [...d.users].some((u) => isOwn(u, own))) return 'own';
  if (!d.ips.size && !ua) return 'old';
  if (BOT_UA.test(ua)) return 'bot';
  if (SCAN_UA.test(ua) || (LINUX_PC.test(ua) && !used)) return 'scan';
  if (EMULATOR.test(ua)) return 'emu';
  if ([...d.ips].some((x) => ips.has(x))) return 'ip';
  if ([...d.ips].some((x) => REVIEW_IP.test(x)) || [...d.users].some((u) => REVIEW_USER.test(u))) return 'review';
  if (!d.users.size && [...d.ips].some((x) => ownNet.has(x))) return 'own';
  return used ? '' : 'glance';
}

// 近 days 天来过的设备，每台带上分类
export function devices(db, settings, days) {
  const from = new Date(Date.now() - days * 86400000).toISOString(), by = new Map();
  for (const r of db.all('SELECT e.anon_id, e.user_id, e.name, e.props, e.ip, e.ua, e.created_at, u.username FROM events e LEFT JOIN users u ON u.id = e.user_id WHERE e.created_at >= ? ORDER BY e.id', from)) {
    const key = keyOf(r);
    let d = by.get(key);
    if (!d) by.set(key, (d = { id: key, first: r.created_at, last: r.created_at, ip: null, ua: null, user: null, events: 0, ips: new Set(), uas: new Set(), users: new Set(), days: new Set(), pages: new Set(), did: new Set(), src: '', content: '', ref: '' }));
    d.last = r.created_at; d.events++; d.days.add(r.created_at.slice(0, 10)); d.did.add(r.name);
    if (r.ip) d.ips.add(d.ip = r.ip); if (r.ua) d.uas.add(d.ua = r.ua); if (r.username) d.users.add(d.user = r.username);
    let p = {}; try { p = JSON.parse(r.props) || {}; } catch {}
    if (r.name === 'us_visit' && p.page) d.pages.add(p.page);
    // 来源按这台设备第一次带来的算（之后直接打开不覆盖）
    if (!d.src && !d.ref && (p.src || p.ref)) { d.src = String(p.src || '').toLowerCase(); d.content = String(p.content || ''); d.ref = String(p.ref || ''); }
  }
  const ips = testIps(settings), own = ownIds(settings);
  const ownNet = new Set([...by.values()].filter((d) => [...d.users].some((u) => isOwn(u, own)) || [...d.uas].some((x) => EMULATOR.test(x))).flatMap((d) => [...d.ips]));
  for (const d of by.values()) { d.why = whyNot(d, ips, own, ownNet); d.kind = !d.why ? 'real' : d.why === 'old' || d.why === 'glance' ? d.why : 'test'; }
  return [...by.values()];
}

// 真正在用的设备（概览里的漏斗只数这些）
export const realDevices = (db, settings, days) => new Set(devices(db, settings, days).filter((d) => d.kind === 'real').map((d) => d.id));

export function visitorStats(db, settings, days = 30) {
  const all = devices(db, settings, days);
  const list = all.map((d) => ({ id: d.id, first: d.first, last: d.last, ip: d.ip, ua: d.ua, device: device(d.ua), user: d.user, events: d.events, days: d.days.size,
    channel: d.src || d.ref || '直接打开', content: d.content, ref: d.ref, pages: [...d.pages], reveal: d.did.has('us_reveal'), today: d.did.has('us_guest_today') || d.pages.has('today'),
    share: d.did.has('us_share'), signup: d.did.has('us_signup'), kind: d.kind, why: d.why })).sort((a, b) => b.last.localeCompare(a.last));
  const real = list.filter((x) => x.kind === 'real'), n = (k) => list.filter((x) => x.kind === k).length;
  // 几个人：同一个账号的几台设备算一个；没登录的按 IP 并到同一网络的账号或彼此（微信里打开一次、浏览器里又打开一次）
  const userAt = new Map(real.filter((x) => x.user).map((x) => [x.ip, x.user]));
  const people = (xs) => new Set(xs.map((x) => x.user || userAt.get(x.ip) || x.ip || x.id)).size, week = new Date(Date.now() - 7 * 86400000).toISOString();
  // 每天各有几台设备
  const daily = new Map();
  for (const d of all) for (const day of d.days) {
    if (!daily.has(day)) daily.set(day, { day, real: 0, glance: 0, test: 0, old: 0 });
    daily.get(day)[d.kind]++;
  }
  // 按来源：真正在用的和打开就走的
  const ch = new Map();
  for (const x of list) {
    if (x.kind !== 'real' && x.kind !== 'glance') continue;
    const c = ch.get(x.channel) || { channel: x.channel, real: 0, glance: 0, reveal: 0, today: 0, share: 0, signup: 0, returning: 0, contents: {} };
    ch.set(x.channel, c); c[x.kind]++;
    if (x.content) c.contents[x.content] = (c.contents[x.content] || 0) + 1;
    if (x.kind === 'glance') continue;
    if (x.reveal) c.reveal++; if (x.today) c.today++; if (x.share) c.share++; if (x.signup) c.signup++; if (x.days >= 2) c.returning++;
  }
  const why = {}; for (const x of list) if (x.kind === 'test') why[x.why] = (why[x.why] || 0) + 1;
  return {
    days,
    summary: { people: people(real), week: people(real.filter((x) => x.last >= week)), real: real.length, glance: n('glance'), test: n('test'), old: n('old'), why,
      reveal: real.filter((x) => x.reveal).length, today: real.filter((x) => x.today).length, share: real.filter((x) => x.share).length,
      signup: real.filter((x) => x.signup).length, returning: real.filter((x) => x.days >= 2).length },
    daily: [...daily.values()].sort((a, b) => a.day.localeCompare(b.day)),
    channels: [...ch.values()].sort((a, b) => b.real - a.real || b.glance - a.glance),
    list: ['real', 'glance', 'test', 'old'].flatMap((k) => list.filter((x) => x.kind === k).slice(0, 200)).sort((a, b) => b.last.localeCompare(a.last)),
    testIps: [...testIps(settings)], ownIds: [...ownIds(settings)],
  };
}

// 访问记录里的 IP 和 UA 只留 90 天（隐私政策里写了）
export function purgeVisitLogs(db) {
  db.run('UPDATE events SET ip = NULL, ua = NULL WHERE created_at < ? AND (ip IS NOT NULL OR ua IS NOT NULL)', new Date(Date.now() - 90 * 86400000).toISOString());
}
