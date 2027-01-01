// Gumroad 代收：海外用户用外币卡或 PayPal 开会员（按月/按年自动续费）。
// Gumroad 是卖方（merchant of record），税由它处理；我们只收它的付款通知（Ping）。
// 配置从环境变量读：GUMROAD_PRODUCT_ID、GUMROAD_PRODUCT_URL、GUMROAD_PING_SECRET 必填，GUMROAD_ACCESS_TOKEN 用来回查订单。
// 年运报告也是一次性商品：GUMROAD_REPORT_PRODUCT_ID、GUMROAD_REPORT_PRODUCT_URL（价格 GUMROAD_REPORT_CENTS，默认 1999）。
// 单买的中文名是另一个一次性商品：GUMROAD_NAME_PRODUCT_ID、GUMROAD_NAME_PRODUCT_URL（价格 GUMROAD_NAME_CENTS，默认 999），没配就只能靠会员解锁。
import crypto from 'node:crypto';
import { KIND as REPORT } from './report.js';

const MAX_SKEW_SECONDS = 300;

export function makeGumroad(env = process.env) {
  const productId = (env.GUMROAD_PRODUCT_ID || '').trim();
  const productUrl = (env.GUMROAD_PRODUCT_URL || '').trim();
  const secret = (env.GUMROAD_PING_SECRET || '').trim();
  if (!productId || !productUrl || !secret) return null;
  const token = (env.GUMROAD_ACCESS_TOKEN || '').trim();
  const nameId = (env.GUMROAD_NAME_PRODUCT_ID || '').trim(), nameUrl = (env.GUMROAD_NAME_PRODUCT_URL || '').trim();
  const reportId = (env.GUMROAD_REPORT_PRODUCT_ID || '').trim(), reportUrl = (env.GUMROAD_REPORT_PRODUCT_URL || '').trim();
  return {
    productId,
    // 一次性商品（不续费）：kind → { productId, url, cents }
    once: {
      ...(nameId && nameUrl ? { name: { productId: nameId, url: nameUrl, cents: parseInt(env.GUMROAD_NAME_CENTS || '999', 10) } } : {}),
      ...(reportId && reportUrl ? { [REPORT]: { productId: reportId, url: reportUrl, cents: parseInt(env.GUMROAD_REPORT_CENTS || '1999', 10) } } : {}),
    },
    // Ping 里的 product_id 是哪件商品：'member'、一次性商品的 kind，或 null（不是我们的）
    kindOf(id) { if (id && id === productId) return 'member'; for (const [k, v] of Object.entries(this.once)) if (id && id === v.productId) return k; return null; },
    // 页面上显示的价格，要和 Gumroad 后台的定价一致
    plans: {
      monthly: { cents: parseInt(env.GUMROAD_MONTH_CENTS || '499', 10) },
      yearly: { cents: parseInt(env.GUMROAD_YEAR_CENTS || '2999', 10) },
    },
    checkoutUrl({ ref, plan, kind = 'member' }) {
      const u = new URL(kind === 'member' ? productUrl : this.once[kind].url);
      u.searchParams.set('wanted', 'true');
      if (kind === 'member') u.searchParams.set('recurrence', plan);
      u.searchParams.set('ref', ref);
      return u.toString();
    },
    // X-Gumroad-Signature: t=<秒>,v1=<hex HMAC-SHA256(t + "." + 原始请求体)>
    verify(rawBody, header) {
      const kv = Object.fromEntries(String(header || '').split(',').map((s) => s.trim().split('=')));
      const t = kv.t || '', v1 = kv.v1 || '';
      if (!/^\d+$/.test(t) || Math.abs(Date.now() / 1000 - Number(t)) > MAX_SKEW_SECONDS) return false;
      const expected = Buffer.from(crypto.createHmac('sha256', secret).update(t + '.').update(rawBody).digest('hex'));
      const received = Buffer.from(v1);
      return expected.length === received.length && crypto.timingSafeEqual(expected, received);
    },
    // 回查订单；没配令牌或查不到返回 null
    async sale(id) {
      if (!token) return null;
      const r = await fetch(`https://api.gumroad.com/v2/sales/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
      const d = await r.json().catch(() => ({}));
      if (r.status === 404 || d.success === false) return { missing: true };
      if (!r.ok) throw new Error(`Gumroad 查单失败 ${r.status}`);
      return d.sale || null;
    },
  };
}
