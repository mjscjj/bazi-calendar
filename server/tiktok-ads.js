// TikTok 广告花费自动同步（TikTok API for Business v1.3，只读报表）。
// 配置：TIKTOK_ADS_TOKEN、TIKTOK_ADVERTISER_ID（在 /etc/flowday.env；用 scripts/tiktok-token.mjs 换出令牌）。没配就不同步，后台照样能导入 CSV。
// 平台的数会在之后几天修正，所以每次都把最近 7 天重取一遍；第一次取 30 天（接口一次最多 30 天）。
import { replaceSpend, addDays, dayIn, validTz } from './ads.js';

const API = 'https://business-api.tiktok.com/open_api/v1.3/';
const PAGE = 1000, FIRST_DAYS = 30, AGAIN_DAYS = 7;

export function makeTikTokAds({ db, settings, env, log = console, fetch: fetchImpl = globalThis.fetch }) {
  const token = (env.TIKTOK_ADS_TOKEN || '').trim(), advertiser = (env.TIKTOK_ADVERTISER_ID || '').trim(), configured = !!(token && advertiser);
  const saved = () => { try { return JSON.parse(settings.get('tiktok_sync') || '{}'); } catch { return {}; } };
  const status = () => ({ configured, ...saved() });

  async function get(path, params) {
    const u = new URL(path, API);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, typeof v === 'string' ? v : JSON.stringify(v));
    const r = await fetchImpl(u, { headers: { 'Access-Token': token }, signal: AbortSignal.timeout(30000) });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d || d.code !== 0) throw new Error(d?.message ? `${String(d.message).slice(0, 200)}（${d.code}）` : `TikTok 返回 ${r.status}`);
    return d.data || {};
  }

  async function pull(now) {
    const info = (await get('advertiser/info/', { advertiser_ids: [advertiser] })).list?.[0];
    if (!info) throw new Error('这个令牌看不到该广告账户');
    const currency = String(info.currency || '').toUpperCase();
    if (currency !== 'USD' && currency !== 'CNY') throw new Error(`广告账户的币种是 ${currency || '未知'}，目前只支持 USD 和 CNY`);
    const tz = [info.timezone, info.display_timezone].find((x) => x && validTz(x));
    if (tz) settings.set('ads_tz', tz); // 站内数据跟广告账户按同一个时区切天
    const to = dayIn(tz || settings.get('ads_tz'))(now), okAt = saved().okAt;
    const gap = okAt ? Math.ceil((now - Date.parse(okAt)) / 86400000) : FIRST_DAYS, from = addDays(to, 1 - Math.min(FIRST_DAYS, AGAIN_DAYS + gap)); // 停过几天就多补几天
    const rows = [];
    for (let page = 1, pages = 1; page <= pages; page++) {
      const d = await get('report/integrated/get/', { advertiser_id: advertiser, report_type: 'BASIC', data_level: 'AUCTION_AD', dimensions: ['ad_id', 'stat_time_day'],
        metrics: ['campaign_id', 'campaign_name', 'adgroup_id', 'adgroup_name', 'ad_name', 'spend', 'impressions', 'clicks'], start_date: from, end_date: to, page, page_size: PAGE });
      if (!Array.isArray(d.list)) throw new Error('TikTok 的报表格式变了');
      for (const { dimensions: x = {}, metrics: m = {} } of d.list) {
        const r = { day: String(x.stat_time_day || '').slice(0, 10), campaignId: String(m.campaign_id || ''), campaign: m.campaign_name || '', groupId: String(m.adgroup_id || ''), group: m.adgroup_name || '', adId: String(x.ad_id || ''), ad: m.ad_name || '',
          cost: Number(m.spend), impressions: Number(m.impressions) || 0, clicks: Number(m.clicks) || 0, currency };
        if (!r.adId || r.day < from || r.day > to || !Number.isFinite(r.cost)) throw new Error('TikTok 的报表格式变了');
        if (r.cost || r.impressions || r.clicks) rows.push(r);
      }
      pages = Number(d.page_info?.total_page) || 1;
    }
    replaceSpend(db, 'tiktok', from, to, rows); // 全部取到才换，中途失败旧数据不动
    return rows.length;
  }

  let running = null;
  function sync(now = Date.now()) {
    if (!configured) return Promise.resolve(status());
    return (running ||= pull(now).then((rows) => {
      settings.set('tiktok_sync', JSON.stringify({ okAt: new Date(now).toISOString(), rows }));
      log.info(`[tiktok-ads] 已同步 ${rows} 行`);
    }, (e) => {
      const { okAt, rows } = saved();
      settings.set('tiktok_sync', JSON.stringify({ okAt, rows, error: e.message, errorAt: new Date(now).toISOString() }));
      log.error(`[tiktok-ads] ${e.message}`);
    }).then(status).finally(() => { running = null; }));
  }
  function start(hours = 6) {
    if (!configured) return;
    void sync(); setInterval(() => void sync(), hours * 3600000).unref();
  }
  return { status, sync, start };
}
