// 后台「访客」：按设备（浏览器里的 anon_id）汇总最近的访问，分出真实用户和测试。
// 测试的判断：无头浏览器/脚本的 UA、后台设置里的「测试 IP」、@example.com 的账号。
// 2026-12-08 之前的事件没记 IP 和 UA，算「旧数据」，单独列出不计入真实用户。
const BOT_UA = /HeadlessChrome|Playwright|puppeteer|Lighthouse|curl\/|python-|python\/|node-fetch|undici|Go-http|okhttp|bot\b|crawler|spider|preview|facebookexternalhit|Slackbot|Discordbot|WhatsApp|TelegramBot/i;
const APPS = [[/Instagram/, 'Instagram'], [/FBAN|FBAV|FB_IAB/, 'Facebook'], [/TikTok|musical_ly|BytedanceWebview|trill/, 'TikTok'], [/Pinterest/, 'Pinterest'], [/Twitter/, 'X'], [/Snapchat/, 'Snapchat'], [/Reddit/, 'Reddit'], [/MicroMessenger/, '微信'], [/Line\//, 'LINE'], [/Threads/, 'Threads']];

export function device(ua) {
  if (!ua) return '';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '其他';
  const app = APPS.find(([r]) => r.test(ua));
  const br = app ? app[1] + ' 内置浏览器' : /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return br ? `${os} · ${br}` : os;
}

export const testIps = (settings) => new Set(String(settings.get('test_ips') || '').split(/[\s,]+/).filter(Boolean));

export function visitorStats(db, settings, days = 30) {
  const from = new Date(Date.now() - days * 86400000).toISOString();
  const ips = testIps(settings);
  const rows = db.all('SELECT e.anon_id, e.user_id, e.name, e.props, e.ip, e.ua, e.created_at, u.username FROM events e LEFT JOIN users u ON u.id = e.user_id WHERE e.created_at >= ? ORDER BY e.id', from);
  const by = new Map();
  for (const r of rows) {
    const key = r.anon_id || (r.user_id ? 'u' + r.user_id : r.ip || '?');
    let d = by.get(key);
    if (!d) by.set(key, (d = { id: key, first: r.created_at, last: r.created_at, ip: null, ua: null, user: null, events: 0, days: new Set(), pages: new Set(), did: new Set() }));
    d.last = r.created_at; d.events++; d.days.add(r.created_at.slice(0, 10)); d.did.add(r.name);
    if (r.ip) d.ip = r.ip; if (r.ua) d.ua = r.ua; if (r.username) d.user = r.username;
    if (r.name === 'us_visit') { try { const p = JSON.parse(r.props).page; if (p) d.pages.add(p); } catch {} }
  }
  const list = [...by.values()].map((d) => {
    const why = !d.ip && !d.ua ? 'old' : BOT_UA.test(d.ua || '') ? 'bot' : ips.has(d.ip) ? 'ip' : /@example\.com$/i.test(d.user || '') ? 'account' : '';
    return { id: d.id, first: d.first, last: d.last, ip: d.ip, ua: d.ua, device: device(d.ua), user: d.user, events: d.events, days: d.days.size,
      pages: [...d.pages], reveal: d.did.has('us_reveal'), today: d.did.has('us_guest_today') || d.pages.has('today'), share: d.did.has('us_share'), signup: d.did.has('us_signup'),
      kind: why === '' ? 'real' : why === 'old' ? 'old' : 'test', why };
  }).sort((a, b) => b.last.localeCompare(a.last));
  // 每天：真实设备、测试设备、旧数据
  const daily = new Map();
  for (const r of rows) {
    const day = r.created_at.slice(0, 10), d = list.find((x) => x.id === (r.anon_id || (r.user_id ? 'u' + r.user_id : r.ip || '?')));
    if (!daily.has(day)) daily.set(day, { day, real: new Set(), test: new Set(), old: new Set() });
    daily.get(day)[d.kind].add(d.id);
  }
  const real = list.filter((x) => x.kind === 'real');
  return {
    days,
    summary: { real: real.length, test: list.filter((x) => x.kind === 'test').length, old: list.filter((x) => x.kind === 'old').length,
      reveal: real.filter((x) => x.reveal).length, today: real.filter((x) => x.today).length, share: real.filter((x) => x.share).length,
      signup: real.filter((x) => x.signup).length, returning: real.filter((x) => x.days >= 2).length },
    daily: [...daily.values()].map((x) => ({ day: x.day, real: x.real.size, test: x.test.size, old: x.old.size })).sort((a, b) => a.day.localeCompare(b.day)),
    list: list.slice(0, 200),
    testIps: [...ips],
  };
}

// 访问记录里的 IP 和 UA 只留 90 天（隐私政策里写了）
export function purgeVisitLogs(db) {
  db.run('UPDATE events SET ip = NULL, ua = NULL WHERE created_at < ? AND (ip IS NOT NULL OR ua IS NOT NULL)', new Date(Date.now() - 90 * 86400000).toISOString());
}
