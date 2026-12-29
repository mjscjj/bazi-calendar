// 投放：来源记到账号、花费对到来源、CSV、TikTok 同步、权限。
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';
import { makeSettings } from '../server/settings.js';
import { makeTikTokAds } from '../server/tiktok-ads.js';
import { parseCsv, replaceSpend, adsReport } from '../server/ads.js';

const quiet = { info() {}, error() {} }, UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1';
let server, base, db, admin;
before(async () => {
  db = openDb(':memory:');
  server = createServer({ db, alipay: null, env: { BASE_PATH: '/', US_EDITION: '1', COOKIE_SECURE: '0', ADMIN_USER: 'admin', ADMIN_PASSWORD: 'adminpass123' }, log: quiet });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'adminpass123' }) });
  admin = r.headers.getSetCookie()[0].split(';')[0];
});
after(() => server.close());
async function call(method, path, body, { cookie = '', ip = '10.1.0.1' } = {}) {
  const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Forwarded-For': ip, 'User-Agent': UA }, body: body && JSON.stringify(body) });
  return { status: r.status, data: await r.json() };
}
const adm = (method, path, body) => call(method, '/api/admin/ads' + path, body, { cookie: admin });
const visit = (anonId, ip, props, names = ['us_visit']) => call('POST', '/api/events', { anonId, events: names.map((name) => ({ name, props: { page: 'home', ...props } })) }, { ip });
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());

test('没登录后台的人什么都看不到、改不了', async () => {
  assert.equal((await call('GET', '/api/admin/ads')).status, 401);
  for (const p of ['spend', 'csv', 'creators', 'sync', 'settings']) assert.equal((await call('POST', '/api/admin/ads/' + p, {})).status, 401, p);
});

test('广告点击 → 激活 → 注册 → 付费，都算到那条广告上；花费按编号对上', async () => {
  replaceSpend(db, 'tiktok', today(), today(), [{ day: today(), campaignId: '111', campaign: 'US test', groupId: '22', group: 'g', adId: '333', ad: 'video A', cost: 12.5, currency: 'USD', impressions: 1000, clicks: 3 }]);
  const paid = { src: 'tiktok', medium: 'paid', campaign: '111', term: '22', content: '333', tt: 1 };
  await visit('dev-a', '10.1.0.2', { src: 'share', content: 'invite' });
  await visit('dev-a', '10.1.0.2', paid); await visit('dev-a', '10.1.0.2', paid);
  await visit('dev-a', '10.1.0.2', {}, ['us_reveal']);
  await visit('dev-b', '10.1.0.3', paid); // 打开就走
  await visit('dev-c', '10.1.0.4', { src: 'tiktok', content: 'linydeetarot' }); // 达人
  const reg = await call('POST', '/api/auth/register', { username: 'buyer@mail.test', password: '12345678', agree: true, anonId: 'dev-a' }, { ip: '10.1.0.2' });
  assert.equal(reg.status, 200);
  const u = db.get("SELECT * FROM users WHERE username = 'buyer@mail.test'");
  assert.equal(JSON.parse(u.first_src).src, 'share'); assert.equal(JSON.parse(u.last_src).ad, '333');
  const now = new Date().toISOString();
  for (const [no, st] of [['A', 'paid'], ['B', 'refunded'], ['C', 'test']]) db.run("INSERT INTO orders(out_trade_no, user_id, amount_cents, days, subject, status, created_at, expires_at, paid_at, provider, currency) VALUES(?,?,2999,365,'x',?,?,?,?,'gumroad','USD')", no, u.id, st, now, now, now);
  const { data: d } = await adm('GET', '?days=7');
  assert.equal(d.campaigns.length, 1);
  const c = d.campaigns[0]; assert.equal(c.name, 'US test'); assert.equal(c.ads[0].name, 'video A');
  assert.deepEqual([c.cost, c.clicks, c.arrivals, c.glance, c.activated, c.signups, c.buyers, c.revenue], [12.5, 3, 2, 1, 1, 1, 1, 29.99], '退款单和测试单不算收入');
  assert.equal(d.creators.find((x) => x.handle === 'linydeetarot').arrivals, 1);
  assert.equal(d.total.arrivals, 3); assert.equal(d.small, true);
  assert.equal((await adm('GET', '?days=7&platform=xhs')).data.total.cost, 0);
});

test('没替换的占位符、没来源的注册不乱算', async () => {
  await visit('dev-m', '10.1.0.9', { src: 'tiktok', medium: 'paid', campaign: '__CAMPAIGN_ID__', content: '__CID__' });
  await call('POST', '/api/auth/register', { username: 'plain@mail.test', password: '12345678', agree: true, anonId: 'dev-none' }, { ip: '10.1.0.10' });
  assert.equal(db.get("SELECT last_src s FROM users WHERE username = 'plain@mail.test'").s, null);
  const { data: d } = await adm('GET', '?days=7');
  assert.ok(d.campaigns.some((c) => c.id === '' && c.arrivals === 1)); assert.equal(d.total.signups, 1);
});

test('CSV：中英文列名、引号、合计行、同一条合并；重复导入不翻倍；同步过的日子不让导', async () => {
  assert.deepEqual(parseCsv('a,b\n"x, ""y""",2\n'), [['a', 'b'], ['x, "y"', '2']]);
  const text = '\uFEFF日期,计划ID,计划名称,创意ID,消费(元),展现量,点击量\n2026-12-01,9,"冬, 测试",91,"1,000.50",10,2\n2026/12/1,9,"冬, 测试",91,0.5,1,1\n合计,,,,1001,11,3\n';
  for (let i = 0; i < 2; i++) { const r = await adm('POST', '/csv', { platform: 'xhs', currency: 'CNY', text }); assert.equal(r.status, 200, r.data.message); assert.equal(r.data.rows, 1); }
  const r = db.all("SELECT * FROM ad_spend WHERE platform = 'xhs'"); assert.equal(r.length, 1); assert.deepEqual([r[0].cost_micros, r[0].clicks, r[0].campaign], [1001000000, 3, '冬, 测试']);
  assert.equal((await adm('POST', '/csv', { platform: 'xhs', currency: 'CNY', text: '日期,消费\n2026-12-01,abc' })).status, 400);
  assert.equal((await adm('POST', '/csv', { platform: 'xhs', currency: 'CNY', text: '日期,名称\n2026-12-01,abc' })).status, 400);
  assert.equal((await adm('POST', '/csv', { platform: 'tiktok', currency: 'USD', text: `Date,Cost,Campaign name\n${today()},5,x` })).status, 400);
  assert.equal((await adm('POST', '/spend', { platform: 'tiktok', kind: 'ads', day: today(), campaign: 'x', cost: '5' })).status, 400);
  assert.equal((await adm('POST', '/spend', { platform: 'tiktok', kind: 'creator', day: today(), ad: '@LinydeeTarot', cost: '50' })).status, 200);
  assert.equal((await adm('POST', '/creators', { platform: 'tiktok', text: 'linydeetarot, 2026-12-12\n@someone' })).data.n, 2);
  const { data: d } = await adm('GET', '?days=7'), l = d.creators.filter((x) => /liny/i.test(x.handle));
  assert.equal(l.length, 1, '大小写不同算同一个达人'); assert.deepEqual([l[0].cost, l[0].arrivals, l[0].sentOn], [50, 1, '2026-12-12']);
});

test('TikTok 同步：翻页取全、按账户时区、整段替换；中途失败旧数据不动，也不丢上次成功的时间', async () => {
  const d2 = openDb(':memory:'), settings = makeSettings(d2), now = Date.parse('2026-12-29T03:00:00Z'), asked = []; let mode = 'ok';
  const row = (id, day, spend) => ({ dimensions: { ad_id: id, stat_time_day: day + ' 00:00:00' }, metrics: { campaign_id: '1', campaign_name: 'c', adgroup_id: '2', adgroup_name: 'g', ad_name: 'n' + id, spend, impressions: '10', clicks: '1' } });
  const fake = async (u, o) => {
    assert.equal(o.headers['Access-Token'], 'tok'); assert.ok(!String(u).includes('tok='));
    if (u.pathname.endsWith('/advertiser/info/')) return Response.json({ code: 0, data: { list: [{ currency: 'USD', timezone: 'America/New_York' }] } });
    const page = +u.searchParams.get('page'); asked.push([u.searchParams.get('start_date'), u.searchParams.get('end_date'), page]);
    if (mode === 'bad' && page === 2) return Response.json({ code: 40100, message: 'Too many requests' });
    return Response.json({ code: 0, data: { list: [row(String(page), '2026-12-28', '1.25')], page_info: { total_page: 2 } } });
  };
  const s = makeTikTokAds({ db: d2, settings, env: { TIKTOK_ADS_TOKEN: 'tok', TIKTOK_ADVERTISER_ID: '7' }, log: quiet, fetch: fake });
  d2.run("INSERT INTO ad_spend(platform, kind, day, ad_id, cost_micros, currency, source, updated_at) VALUES('tiktok','creator','2026-12-28','amy',1,'USD','manual','x')");
  const [a] = await Promise.all([s.sync(now), s.sync(now)]);
  assert.equal(a.rows, 2); assert.equal(asked.length, 2, '同时点两次只取一次');
  assert.deepEqual(asked[0], ['2026-11-29', '2026-12-28', 1], '纽约还是 28 号；第一次 30 天');
  assert.equal(settings.get('ads_tz'), 'America/New_York');
  mode = 'bad'; const b = await s.sync(now + 3600000);
  assert.match(b.error, /Too many/); assert.equal(b.okAt, a.okAt);
  assert.equal(d2.get("SELECT COUNT(*) n FROM ad_spend WHERE source = 'api'").n, 2);
  assert.equal(d2.get("SELECT COUNT(*) n FROM ad_spend WHERE kind = 'creator'").n, 1, '达人合作费不受影响');
  assert.match(adsReport(d2, settings, { days: 7, sync: b, now: now + 3600000 }).alerts[0], /同步失败/);
});

test('自己的视频：发布时间从编号认；专用链接准确，主页链接算给当时最新的一条；更新数据不清掉没填的', async () => {
  const idAt = (ms) => String((BigInt(Math.floor(ms / 1000)) << 32n) + 5n), now = Date.now(), oldId = idAt(now - 3 * 86400000), newId = idAt(now - 3600000), url = (id) => `https://www.tiktok.com/@flowday/video/${id}`;
  for (const bad of ['https://vm.tiktok.com/ZM123/', 'javascript:alert(1)', 'https://eviltiktok.com/@a/video/' + newId, 'https://www.tiktok.com/@a/video/100000000000000']) assert.equal((await adm('POST', '/video', { url: bad, title: 'x' })).status, 400, bad);
  assert.equal((await adm('POST', '/video', { url: url(oldId) + '?is_from_webapp=1', title: '旧的', views: '12,000', likes: '300' })).status, 200);
  assert.equal((await adm('POST', '/video', { url: url(newId), title: '新的' })).status, 200);
  await adm('POST', '/video', { url: url(oldId), title: '旧的', views: '15000', likes: '' });
  const join = async (n, props) => { await visit('vid-' + n, '10.2.0.' + n, props); await visit('vid-' + n, '10.2.0.' + n, {}, ['us_reveal']); assert.equal((await call('POST', '/api/auth/register', { username: `v${n}@mail.test`, password: '12345678', agree: true, anonId: 'vid-' + n }, { ip: '10.2.0.' + n })).status, 200); };
  await join(1, { src: 'tiktok', medium: 'video', content: oldId });
  await join(2, { src: 'tiktok', medium: 'bio' });
  await join(3, { src: 'xhs', medium: 'bio' }); // 小红书还没加笔记：总数里有，不算给哪条
  const { data: d } = await adm('GET', '?days=7'), by = (id) => d.videos.find((v) => v.id === id), pick = (v) => [v.arrivals, v.activated, v.signups, v.est];
  assert.deepEqual(pick(by(oldId)), [1, 1, 1, 0]); assert.deepEqual(pick(by(newId)), [1, 1, 1, 1]);
  assert.deepEqual([by(oldId).views, by(oldId).likes, by(newId).views], [15000, 300, null]);
  assert.ok(Math.abs(Date.parse(by(oldId).posted_at) - (now - 3 * 86400000)) < 1000);
  assert.ok(!d.creators.some((c) => c.handle === oldId), '视频不混进达人表');
  assert.equal((await adm('GET', '?days=7&platform=xhs')).data.total.signups, 1);
  assert.equal((await adm('POST', '/video/remove', { platform: 'tiktok', id: newId })).status, 200);
  assert.equal((await call('POST', '/api/admin/ads/video', {})).status, 401); assert.equal((await call('POST', '/api/admin/ads/video/remove', {})).status, 401);
});

test('视频明细：只收认识的字段；不带名字、不带明细的更新沿用原来的', async () => {
  const id = String((BigInt(Math.floor(Date.now() / 1000) - 7200) << 32n) + 9n), url = `https://www.tiktok.com/@flowday/video/${id}`;
  assert.equal((await adm('POST', '/video', { url, views: '5' })).status, 400, '新视频要有名字');
  const detail = { desc: '<b>x</b>', avg: 2.5, finish: 0.03, viewers: -4, trend: { unit: 1, list: [[1, 3], ['x', 1], [2, 4]] }, retention: [[0, 1], [1, 0.5]], traffic: [['For You', 0.9], ['Bad', 7]], countries: [['MY', 0.5]], evil: 'no' };
  assert.equal((await adm('POST', '/video', { url, title: '有明细', views: '5', detail })).status, 200);
  assert.equal((await adm('POST', '/video', { url, views: '9' })).status, 200);
  const v = (await adm('GET', '?days=7')).data.videos.find((x) => x.id === id);
  assert.deepEqual([v.title, v.views, v.detail.avg, v.detail.viewers, v.detail.evil], ['有明细', 9, 2.5, null, undefined]);
  const shown = new Date(Date.now() - 3600000).toISOString();
  await adm('POST', '/video', { url, postedAt: shown }); await adm('POST', '/video', { url, postedAt: '2020-01-01' }); await adm('POST', '/video', { url });
  assert.equal((await adm('GET', '?days=7')).data.videos.find((x) => x.id === id).posted_at, shown, '定时发布的用平台显示的时间；明显不对的不收');
  assert.deepEqual(v.detail.trend, { unit: 1, list: [[1, 3], [2, 4]] }); assert.deepEqual(v.detail.traffic, [['For You', 0.9]]);
});
