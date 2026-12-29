// 后台「投放」：花费（ad_spend）和站内的来源（events、users.last_src）按广告对到一起。
// 花费三种来法：TikTok 自动同步（server/tiktok-ads.js，source='api'）、导入平台导出的 CSV（'csv'）、手动填（'manual'）。
// 同一个平台同一天的广告花费只留一种来法：自动同步的最准，会盖掉另外两种；达人合作费（kind='creator'）单独记，同步不会动它。
// 口径：算给注册前 30 天内最后一次带来源的点击；只有自己人、爬虫、测试不算（server/visitors.js），「打开就走」算到站，因为也花了钱。
import { devices, ownIds } from './visitors.js';

const DAY_MS = 86400000;
export const PLATFORMS = { tiktok: 'TikTok', xhs: '小红书' };
const WINDOW_DAYS = 30, SMALL = 10;
const PAID = /^(paid|cpc|ppc|paid_social|paidsocial|ads?)$/i;
// 广告平台没替换掉的占位符（__CID__、预览时常见）当没有
const clean = (v, n = 64) => { const s = String(v ?? '').slice(0, n); return /^__.*__$/.test(s) ? '' : s; };
const key = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9_.\-\u4e00-\u9fff]/g, ''); // 链接里的名字会去掉空格和符号，比对时两边都去掉

// 一条事件的 props 里的来源；没有就是 null
export function touchOf(props, at) {
  let p = props; if (typeof p === 'string') { try { p = JSON.parse(p); } catch { return null; } }
  if (!p?.src) return null;
  const src = String(p.src).toLowerCase().slice(0, 32);
  return { src: src === 'xiaohongshu' ? 'xhs' : src, paid: !!p.tt || PAID.test(p.medium || ''), bio: p.medium === 'bio', campaign: clean(p.campaign), group: clean(p.term), ad: clean(p.content), at };
}

// 注册时：把这台设备 30 天内第一次、最后一次带来源的访问记到账号上
export function saveUserSource(db, uid, anonId, now = Date.now()) {
  if (!anonId) return;
  const rows = db.all("SELECT props, created_at FROM events WHERE anon_id = ? AND created_at >= ? AND props LIKE '%\"src\":%' ORDER BY id", String(anonId).slice(0, 64), new Date(now - WINDOW_DAYS * DAY_MS).toISOString());
  const ts = rows.map((r) => touchOf(r.props, r.created_at)).filter(Boolean);
  if (ts.length) db.run('UPDATE users SET first_src = ?, last_src = ? WHERE id = ?', JSON.stringify(ts[0]), JSON.stringify(ts.at(-1)), uid);
}

// ---------- 日期：广告账户按自己的时区切天，站内数据跟着它切，两边才对得上 ----------
export const validTz = (tz) => { try { new Intl.DateTimeFormat('en-CA', { timeZone: tz }); return !!tz; } catch { return false; } };
export function dayIn(tz) { const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }); return (at) => f.format(new Date(at)); }
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(Date.parse(d + 'T00:00:00Z') || 0).toISOString().slice(0, 10) === d;

// ---------- 花费 ----------
const COLS = 'platform, kind, day, campaign_id, campaign, group_id, group_name, ad_id, ad, cost_micros, currency, impressions, clicks, source, updated_at';
const micros = (v) => Math.round(Number(v) * 1e6);
function put(db, r, source, at) {
  db.run(`INSERT INTO ad_spend(${COLS}) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(platform, kind, day, campaign_id, group_id, ad_id) DO UPDATE SET campaign=excluded.campaign, group_name=excluded.group_name, ad=excluded.ad, cost_micros=excluded.cost_micros,
    currency=excluded.currency, impressions=excluded.impressions, clicks=excluded.clicks, source=excluded.source, updated_at=excluded.updated_at`,
  r.platform, r.kind || 'ads', r.day, r.campaignId || r.campaign || '', r.campaign || '', r.groupId || r.group || '', r.group || '', r.adId || r.ad || '', r.ad || '',
  micros(r.cost), r.currency, r.impressions || 0, r.clicks || 0, source, at);
}
// 自动同步：这段日子的广告花费整段换成平台刚给的
export function replaceSpend(db, platform, from, to, rows, at = new Date().toISOString()) {
  db.tx(() => {
    db.run("DELETE FROM ad_spend WHERE platform = ? AND kind = 'ads' AND day >= ? AND day <= ?", platform, from, to);
    for (const r of rows) put(db, { ...r, platform }, 'api', at);
  });
}
const apiDays = (db, platform) => new Set(db.all("SELECT DISTINCT day FROM ad_spend WHERE platform = ? AND kind = 'ads' AND source = 'api'", platform).map((r) => r.day));

export function addSpend(db, b, bad) {
  const r = { platform: String(b.platform || ''), kind: b.kind === 'creator' ? 'creator' : 'ads', day: String(b.day || ''), campaign: String(b.campaign || '').trim().slice(0, 120), ad: String(b.ad || '').trim().replace(/^@/, '').slice(0, 120), cost: Number(b.cost), currency: b.currency === 'CNY' ? 'CNY' : 'USD', clicks: Math.max(0, parseInt(b.clicks, 10) || 0) };
  if (!PLATFORMS[r.platform]) throw bad('平台不对');
  if (!isDay(r.day)) throw bad('日期要写成 2026-12-29 这样');
  if (b.cost === '' || b.cost == null || !(r.cost >= 0 && r.cost < 1e6)) throw bad('花费不对');
  if (r.kind === 'creator' && !r.ad) throw bad('写一下达人的用户名');
  if (r.kind === 'ads' && !r.campaign) throw bad('写一下计划的名称或编号');
  if (r.kind === 'ads' && apiDays(db, r.platform).has(r.day)) throw bad(`${r.day} 已经由平台自动同步，不用再填`);
  put(db, r, 'manual', new Date().toISOString());
  return r;
}

// ---------- CSV：平台后台导出的表，中英文列名都认 ----------
export function parseCsv(text) {
  const s = String(text).replace(/^\uFEFF/, ''), head = s.split(/\r?\n/, 1)[0], sep = head.includes('\t') ? '\t' : head.includes(';') && !head.includes(',') ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell) q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
}
const HEADS = {
  day: ['date', 'day', 'byday', '日期', '时间', '投放日期', '按天', '数据日期'],
  campaignId: ['campaignid', '计划id', '推广系列id', '广告计划id'], campaign: ['campaignname', 'campaign', '计划名称', '计划', '推广系列名称', '广告计划名称'],
  groupId: ['adgroupid', '单元id', '广告组id'], group: ['adgroupname', 'adgroup', '单元名称', '广告组名称'],
  adId: ['adid', '创意id', '广告id', '笔记id'], ad: ['adname', 'ad', '创意名称', '广告名称', '笔记标题'],
  cost: ['cost', 'spend', 'amountspent', '消费', '消耗', '花费', '消费金额', '总消耗'],
  impressions: ['impressions', 'impression', '展现量', '展示量', '展现', '曝光量'], clicks: ['clicks', 'clicksdestination', 'clicksall', '点击量', '点击数', '点击'], currency: ['currency', '币种', '货币'],
};
const num = (v) => { const t = String(v ?? '').replace(/[,\s$¥￥]|USD|CNY/gi, ''); return t === '' || t === '-' || t === '--' ? 0 : /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
export function importCsv(db, { platform, currency, text }, bad) {
  if (!PLATFORMS[platform]) throw bad('平台不对');
  const rows = parseCsv(text);
  const norm = (h) => h.toLowerCase().replace(/[（(].*?[)）]/g, '').replace(/[^a-z\u4e00-\u9fff]/g, '');
  const at = rows.findIndex((r) => { const n = r.map(norm); return HEADS.day.some((h) => n.includes(h)) && HEADS.cost.some((h) => n.includes(h)); });
  if (at < 0) throw bad('没找到「日期」和「花费」两列。导出时请选按天的数据');
  const heads = rows[at].map(norm), col = Object.fromEntries(Object.entries(HEADS).map(([k, names]) => [k, names.map((n) => heads.indexOf(n)).find((i) => i >= 0) ?? -1]));
  const by = new Map(), locked = apiDays(db, platform);
  rows.slice(at + 1).forEach((r, i) => {
    const g = (k) => (col[k] < 0 ? '' : r[col[k]] || '');
    if (/^(total|合计|总计|汇总)/i.test(r.find(Boolean) || '') || !g('day')) return; // 合计行
    const m = g('day').match(/^(\d{4})[-/.年]?(\d{1,2})[-/.月]?(\d{1,2})/), day = m && `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, line = at + i + 2;
    if (!day || !isDay(day)) throw bad(`第 ${line} 行的日期看不懂：${g('day').slice(0, 30)}`);
    const cost = num(g('cost')), impressions = num(g('impressions')), clicks = num(g('clicks')), cur = (g('currency') || currency || '').toUpperCase();
    if ([cost, impressions, clicks].some(Number.isNaN)) throw bad(`第 ${line} 行的数字看不懂`);
    if (cur !== 'USD' && cur !== 'CNY') throw bad(`第 ${line} 行的币种只支持 USD 和 CNY`);
    if (locked.has(day)) throw bad(`${day} 已经由平台自动同步，不用再导入`);
    const x = { platform, day, campaignId: g('campaignId'), campaign: g('campaign'), groupId: g('groupId'), group: g('group'), adId: g('adId'), ad: g('ad'), cost, impressions, clicks, currency: cur };
    const k = [day, x.campaignId || x.campaign, x.groupId || x.group, x.adId || x.ad].join('\u0000'), o = by.get(k);
    if (o && o.currency !== cur) throw bad(`第 ${line} 行和前面同一条广告的币种不一样`);
    if (o) { o.cost += cost; o.impressions += impressions; o.clicks += clicks; } else by.set(k, x);
  });
  if (!by.size) throw bad('表里没有数据');
  const days = [...new Set([...by.values()].map((x) => x.day))].sort(), now = new Date().toISOString();
  db.tx(() => {
    for (const d of days) db.run("DELETE FROM ad_spend WHERE platform = ? AND kind = 'ads' AND day = ?", platform, d);
    for (const x of by.values()) put(db, x, 'csv', now);
  });
  return { rows: by.size, from: days[0], to: days.at(-1) };
}

// 达人名单：每行「用户名, 发信日期」，日期可以不写
export function addCreators(db, { platform, text }, bad) {
  if (!PLATFORMS[platform]) throw bad('平台不对');
  const list = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const [h, d = ''] = l.split(/[,，\s]+/), handle = h.replace(/^@/, '');
    if (!/^[\w.\-\u4e00-\u9fff]{1,60}$/.test(handle)) throw bad(`用户名不对：${h.slice(0, 40)}`);
    if (d && !isDay(d)) throw bad(`日期不对：${d.slice(0, 20)}`);
    return [handle, d || null];
  });
  if (!list.length) throw bad('一行写一个达人');
  db.tx(() => { for (const [h, d] of list) db.run('INSERT INTO ad_creators(platform, handle, sent_on, created_at) VALUES(?,?,?,?) ON CONFLICT(platform, handle) DO UPDATE SET sent_on = COALESCE(excluded.sent_on, sent_on)', platform, h, d, new Date().toISOString()); });
  return { n: list.length };
}

// ---------- 自己发的视频 ----------
// 视频下面放不了能点的链接，能点的是主页那一个。所以分两种：链接里写明了是哪条视频的，准；从主页链接进来的，算给当时最新的一条，是估算。
// 平台编号里带着发布时间：TikTok 编号的高 32 位、小红书编号的前 8 位（16 进制）都是秒数
export function parseVideoUrl(url) {
  let u; try { u = new URL(String(url).trim()); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  let m;
  if (/(^|\.)tiktok\.com$/.test(u.hostname) && (m = u.pathname.match(/^\/@[\w.-]+\/(?:video|photo)\/(\d{15,20})\/?$/))) return { platform: 'tiktok', id: m[1], url: u.origin + u.pathname, at: Number(BigInt(m[1]) >> 32n) * 1000 };
  if (/(^|\.)xiaohongshu\.com$/.test(u.hostname) && (m = u.pathname.match(/^\/(?:explore|discovery\/item)\/([0-9a-f]{24})\/?$/))) return { platform: 'xhs', id: m[1], url: u.origin + u.pathname, at: parseInt(m[1].slice(0, 8), 16) * 1000 };
  return null;
}
const STATS = [['views', '播放'], ['likes', '点赞'], ['comments', '评论'], ['shares', '分享']];
// 平台分析页的明细：只收认识的字段，数字不对的丢掉。比例都是 0–1；trend.unit：1 按小时、2 按天
function cleanDetail(d) {
  if (!d || typeof d !== 'object') return null;
  const n = (v, max = 1e12) => (typeof v === 'number' && v >= 0 && v <= max ? v : null), rows = (v, max, cap) => (Array.isArray(v) ? v.slice(0, cap).filter((x) => Array.isArray(x) && n(x[1], max) != null) : []);
  const share = (v) => rows(v, 1, 30).map(([k, x]) => [String(k).slice(0, 40), x]), curve = (v, max, cap) => rows(v, max, cap).filter((x) => n(x[0]) != null).map(([k, x]) => [k, x]);
  const out = { desc: String(d.desc || '').slice(0, 2200), sec: n(d.sec), saves: n(d.saves), watch: n(d.watch), avg: n(d.avg), finish: n(d.finish, 1), fans: n(d.fans), viewers: n(d.viewers), fresh: n(d.fresh, 1),
    trend: { unit: d.trend?.unit === 1 ? 1 : 2, list: curve(d.trend?.list, 1e12, 200) }, retention: curve(d.retention, 10, 700), traffic: share(d.traffic), age: share(d.age), gender: share(d.gender), countries: share(d.countries) };
  return JSON.stringify(out);
}
export function saveVideo(db, b, bad, now = Date.now()) {
  const v = parseVideoUrl(b.url);
  if (!v) throw bad('要视频的完整链接，像 https://www.tiktok.com/@用户名/video/数字；手机上复制的短链接先在浏览器里打开，再复制地址栏');
  if (!(v.at > Date.parse('2016-01-01') && v.at < now + DAY_MS)) throw bad('这个链接里的视频编号不对');
  const old = db.get('SELECT title FROM ad_videos WHERE platform = ? AND id = ?', v.platform, v.id); // 自动更新时不带名字，沿用原来的
  const title = String(b.title || '').trim().slice(0, 120) || old?.title; if (!title) throw bad('给视频写个名字，方便认');
  // 编号里是上传时间；定时发布的会晚几个小时，读到了平台显示的发布时间就用它
  const shown = Date.parse(b.postedAt || ''), posted = shown >= v.at - 60000 && shown < now + DAY_MS ? new Date(shown).toISOString() : null;
  const nums = STATS.map(([k, label]) => { const s = String(b[k] ?? '').replace(/[,\s]/g, ''); if (!s) return null; if (!/^\d{1,12}$/.test(s)) throw bad(`${label}要填整数`); return Number(s); });
  const at = new Date(now).toISOString(), any = nums.some((n) => n != null);
  db.run(`INSERT INTO ad_videos(platform, id, title, url, posted_at, views, likes, comments, shares, stats_at, created_at, detail) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(platform, id) DO UPDATE SET title=excluded.title, posted_at=COALESCE(?,posted_at), views=COALESCE(excluded.views,views), likes=COALESCE(excluded.likes,likes), comments=COALESCE(excluded.comments,comments), shares=COALESCE(excluded.shares,shares), stats_at=COALESCE(excluded.stats_at,stats_at), detail=COALESCE(excluded.detail,detail)`,
  v.platform, v.id, title, v.url, posted || new Date(v.at).toISOString(), ...nums, any ? at : null, at, cleanDetail(b.detail), posted);
  return { platform: v.platform, id: v.id, title };
}
export function removeVideo(db, b, bad) {
  const v = db.get('SELECT title FROM ad_videos WHERE platform = ? AND id = ?', String(b.platform || ''), String(b.id || ''));
  if (!v) throw bad('没有这条视频');
  db.run('DELETE FROM ad_videos WHERE platform = ? AND id = ?', b.platform, b.id);
  return v;
}
function videoFinder(db) {
  const all = db.all('SELECT platform, id, title, posted_at FROM ad_videos ORDER BY posted_at DESC');
  return (t) => {
    if (!t || t.paid) return null;
    const v = t.ad && all.find((x) => x.platform === t.src && x.id === t.ad); if (v) return { id: v.id, est: false };
    const w = t.bio && all.find((x) => x.platform === t.src && x.posted_at <= t.at); return w ? { id: w.id, est: true } : null;
  };
}
// 每条视频到现在一共带来多少（到站和激活看近 90 天的访问记录，注册和收入不限时间）
export function videoReport(db, settings) {
  const zero = () => ({ arrivals: 0, activated: 0, signups: 0, buyers: 0, revenue: 0, est: 0 }), find = videoFinder(db), fx = Number(settings.get('ads_cny_usd')) || 0.14, own = ownIds(settings);
  const rows = new Map(db.all('SELECT * FROM ad_videos ORDER BY posted_at DESC').map((v) => [v.platform + '|' + v.id, { ...v, detail: v.detail ? JSON.parse(v.detail) : null, ...zero() }]));
  const hit = (t) => { const v = find(t); return v && { row: rows.get(t.src + '|' + v.id), est: v.est }; };
  const kinds = new Map(devices(db, settings, 90).map((d) => [d.id, d.kind])), last = new Map(), seen = new Set();
  for (const e of db.all('SELECT anon_id, name, props, created_at FROM events WHERE created_at >= ? ORDER BY id', new Date(Date.now() - 90 * DAY_MS).toISOString())) {
    const id = e.anon_id, kind = kinds.get(id); if (!id || (kind !== 'real' && kind !== 'glance')) continue;
    const t = touchOf(e.props, e.created_at);
    if (t) { last.set(id, t); const h = hit(t), k = h && id + '|' + h.row.platform + h.row.id; if (h && !seen.has(k)) { seen.add(k); h.row.arrivals++; } }
    if (e.name === 'us_reveal' && !seen.has('r' + id)) { seen.add('r' + id); const h = hit(last.get(id)); if (h) h.row.activated++; }
  }
  for (const u of db.all('SELECT id, username, last_src FROM users WHERE last_src IS NOT NULL')) {
    if (own.has(u.username) || /@example\.com$/i.test(u.username)) continue;
    let t = null; try { t = JSON.parse(u.last_src); } catch {}
    const h = hit(t); if (!h) continue;
    h.row.signups++; if (h.est) h.row.est++;
    const s = db.all("SELECT amount_cents c, currency FROM orders WHERE user_id = ? AND status = 'paid'", u.id); if (s.length) h.row.buyers++;
    for (const o of s) h.row.revenue += (o.c / 100) * (o.currency === 'CNY' ? fx : 1);
  }
  return [...rows.values()];
}

// ---------- 报表 ----------
const blank = () => ({ cost: 0, impressions: 0, clicks: 0, arrivals: 0, glance: 0, activated: 0, signups: 0, buyers: 0, revenue: 0 });
const sumInto = (a, b) => { for (const k of Object.keys(blank())) a[k] += b[k]; return a; };

export function adsReport(db, settings, { days = 30, platform = '', sync = null, now = Date.now() } = {}) {
  const tz = validTz(settings.get('ads_tz')) ? settings.get('ads_tz') : 'Asia/Shanghai', dayOf = dayIn(tz), fx = Number(settings.get('ads_cny_usd')) || 0.14, cap = Number(settings.get('ads_cap_usd')) || 0;
  const to = dayOf(now), from = addDays(to, 1 - days), prevFrom = addDays(from, -days);
  const plats = platform && PLATFORMS[platform] ? [platform] : Object.keys(PLATFORMS), usd = (m, cur) => (m / 1e6) * (cur === 'CNY' ? fx : 1);
  const since = new Date(now - (days * 2 + 1) * DAY_MS).toISOString(); // 多取一天，时区差切完再按日期筛

  const spend = db.all('SELECT * FROM ad_spend WHERE day >= ? AND day <= ?', prevFrom, to).filter((r) => plats.includes(r.platform));
  // 链接里可能是编号也可能是名字：两样都能找到那条花费的编号
  const ids = { campaign: new Map(), group: new Map(), ad: new Map() }, names = new Map();
  for (const r of db.all("SELECT DISTINCT platform, campaign_id, campaign, group_id, group_name, ad_id, ad FROM ad_spend WHERE kind = 'ads' ORDER BY day")) {
    for (const [lv, id, name] of [['campaign', r.campaign_id, r.campaign], ['group', r.group_id, r.group_name], ['ad', r.ad_id, r.ad]]) {
      if (!id) continue;
      ids[lv].set(r.platform + '|' + key(id), id); if (name && !ids[lv].has(r.platform + '|' + key(name))) ids[lv].set(r.platform + '|' + key(name), id);
      names.set(`${r.platform}|${lv}|${id}`, name || id);
    }
  }
  const parent = new Map(db.all("SELECT DISTINCT platform, campaign_id, ad_id FROM ad_spend WHERE kind = 'ads' AND ad_id <> '' ORDER BY day").map((r) => [r.platform + '|' + r.ad_id, r.campaign_id]));
  const creators = db.all('SELECT * FROM ad_creators').filter((c) => plats.includes(c.platform)), known = new Map(creators.map((c) => [c.platform + '|' + key(c.handle), c.handle]));
  for (const r of db.all("SELECT DISTINCT platform, ad_id FROM ad_spend WHERE kind = 'creator'")) if (!known.has(r.platform + '|' + key(r.ad_id))) known.set(r.platform + '|' + key(r.ad_id), r.ad_id);
  const videoOf = videoFinder(db);
  // 一次来源 → 它属于哪一行
  const place = (t) => {
    if (!t || !plats.includes(t.src)) return null;
    const find = (lv, v) => (v ? ids[lv].get(t.src + '|' + key(v)) || v : '');
    if (!t.paid && (t.bio || videoOf(t))) return { platform: t.src, kind: 'video', campaign: '', ad: videoOf(t)?.id || '' };
    if (!t.paid) return { platform: t.src, kind: 'creator', campaign: '', ad: known.get(t.src + '|' + key(t.ad)) || t.ad };
    const ad = find('ad', t.ad);
    return { platform: t.src, kind: 'ads', campaign: parent.get(t.src + '|' + ad) || find('campaign', t.campaign), ad };
  };
  const slot = (p) => [p.platform, p.kind, p.campaign, p.ad].join('\u0000');

  const cur = { rows: new Map(), total: blank() }, prev = { rows: new Map(), total: blank() }, daily = new Map();
  for (let d = from; d <= to; d = addDays(d, 1)) daily.set(d, { day: d, ...blank() });
  const add = (day, p, field, n = 1) => {
    const side = day >= from && day <= to ? cur : day >= prevFrom && day < from ? prev : null;
    if (!side) return;
    const k = slot(p); if (!side.rows.has(k)) side.rows.set(k, { ...p, ...blank() });
    side.rows.get(k)[field] += n; side.total[field] += n;
    if (side === cur) daily.get(day)[field] += n;
  };

  for (const r of spend) {
    const p = { platform: r.platform, kind: r.kind, campaign: r.kind === 'creator' ? '' : r.campaign_id, ad: r.kind === 'creator' ? known.get(r.platform + '|' + key(r.ad_id)) || r.ad_id : r.ad_id };
    add(r.day, p, 'cost', usd(r.cost_micros, r.currency)); add(r.day, p, 'impressions', r.impressions); add(r.day, p, 'clicks', r.clicks);
  }

  // 到站和激活：同一台设备、同一条广告、同一天算一次到站；激活算给之前最后一次来源
  const kinds = new Map(devices(db, settings, days * 2 + 1).map((d) => [d.id, d.kind])), last = new Map(), seen = new Set();
  for (const e of db.all('SELECT anon_id, user_id, name, props, created_at FROM events WHERE created_at >= ? ORDER BY id', since)) {
    const id = e.anon_id || (e.user_id ? 'u' + e.user_id : ''), kind = kinds.get(id);
    if (!id || (kind !== 'real' && kind !== 'glance')) continue;
    const t = touchOf(e.props, e.created_at), day = dayOf(e.created_at);
    if (t) {
      last.set(id, t);
      const p = place(t), k = p && [id, day, slot(p)].join('\u0000');
      if (p && !seen.has(k)) { seen.add(k); add(day, p, 'arrivals'); if (kind === 'glance') add(day, p, 'glance'); }
    }
    if (e.name === 'us_reveal' && !seen.has('r' + id)) { seen.add('r' + id); const p = place(last.get(id)); if (p) add(day, p, 'activated'); }
  }

  // 注册和收入：看账号上记的来源；自己人不算。退款的订单状态不是 paid，自然扣掉了
  const own = ownIds(settings), srcOf = new Map();
  for (const u of db.all('SELECT id, username, last_src, created_at FROM users WHERE last_src IS NOT NULL')) {
    if (own.has(u.username) || /@example\.com$/i.test(u.username)) continue;
    let t = null; try { t = JSON.parse(u.last_src); } catch {}
    const p = place(t); if (!p) continue;
    srcOf.set(u.id, p); add(dayOf(u.created_at), p, 'signups');
  }
  const firstPaid = new Map();
  const sale = (uid, at, amount) => { const p = srcOf.get(uid); if (!p) return; if (!firstPaid.has(uid)) { firstPaid.set(uid, at); add(dayOf(at), p, 'buyers'); } add(dayOf(at), p, 'revenue', amount); };
  const sales = db.all("SELECT user_id, paid_at at, amount_cents, currency FROM orders WHERE status = 'paid' AND paid_at IS NOT NULL").map((o) => [o.user_id, o.at, (o.amount_cents / 100) * (o.currency === 'CNY' ? fx : 1)]);
  for (const x of db.all("SELECT user_id, purchased, price, currency FROM iap_transactions WHERE env = 'Production' AND revoked = 0 AND price IS NOT NULL")) if (x.currency === 'USD' || x.currency === 'CNY') sales.push([x.user_id, new Date(x.purchased).toISOString(), (x.price / 1000) * (x.currency === 'CNY' ? fx : 1)]);
  for (const s of sales.sort((a, b) => a[1].localeCompare(b[1]))) sale(...s);

  const nameOf = (plat, lv, id) => names.get(`${plat}|${lv}|${id}`) || id;
  const camps = new Map();
  for (const r of cur.rows.values()) {
    if (r.kind !== 'ads') continue;
    const k = r.platform + '|' + r.campaign; if (!camps.has(k)) camps.set(k, { platform: r.platform, id: r.campaign, name: nameOf(r.platform, 'campaign', r.campaign) || '没带计划编号', ...blank(), ads: [] });
    const c = camps.get(k); sumInto(c, r); c.ads.push({ ...r, name: nameOf(r.platform, 'ad', r.ad) || '没分到素材' });
  }
  const campaigns = [...camps.values()].sort((a, b) => b.cost - a.cost || b.arrivals - a.arrivals);
  for (const c of campaigns) c.ads.sort((a, b) => b.cost - a.cost || b.arrivals - a.arrivals);
  const creatorRows = new Map([...cur.rows.values()].filter((r) => r.kind === 'creator').map((r) => [r.platform + '|' + r.ad, { platform: r.platform, handle: r.ad || '没写是谁', sentOn: null, ...r }]));
  for (const c of creators) { const k = c.platform + '|' + c.handle; creatorRows.set(k, { platform: c.platform, handle: c.handle, ...blank(), ...creatorRows.get(k), sentOn: c.sent_on }); }

  const alerts = [], money = (v) => '$' + v.toFixed(2);
  for (const c of campaigns) {
    const who = `${PLATFORMS[c.platform]}「${c.name}」`;
    if (c.cost > 0 && !c.arrivals) alerts.push(`${who}花了 ${money(c.cost)}，网站一次到站都没记到：检查广告链接有没有带来源参数`);
    else if (c.clicks >= 20 && c.arrivals < c.clicks / 2) alerts.push(`${who}平台说有 ${c.clicks} 次点击，网站只记到 ${c.arrivals} 次到站`);
    if (cap > 0 && c.cost >= cap && !c.signups) alerts.push(`${who}花了 ${money(c.cost)} 还没有人注册（提醒线 ${money(cap)}）`);
  }
  if (sync?.configured) {
    if (sync.error) alerts.unshift(`TikTok 花费同步失败：${sync.error}`);
    else if (!sync.okAt || now - Date.parse(sync.okAt) > DAY_MS) alerts.unshift('TikTok 花费超过 24 小时没有更新');
  }
  return { days, from, to, tz, fx, cap, small: cur.total.signups < SMALL, hasAds: spend.length > 0 || campaigns.length > 0, videos: videoReport(db, settings), total: cur.total, prev: prev.total, daily: [...daily.values()], campaigns, creators: [...creatorRows.values()].sort((a, b) => b.arrivals - a.arrivals || b.cost - a.cost || String(b.sentOn || '').localeCompare(String(a.sentOn || ''))), alerts, sync, platforms: PLATFORMS };
}
