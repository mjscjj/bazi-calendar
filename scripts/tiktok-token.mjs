// 用 TikTok 授权后回调地址里的 auth_code 换访问令牌。密钥从环境变量读，令牌只写进文件，不打印。
// 用法：TIKTOK_APP_ID=… TIKTOK_APP_SECRET=… TIKTOK_AUTH_CODE=… node scripts/tiktok-token.mjs <输出文件>
import fs from 'node:fs';
const { TIKTOK_APP_ID: app_id, TIKTOK_APP_SECRET: secret, TIKTOK_AUTH_CODE: auth_code } = process.env, out = process.argv[2];
if (!app_id || !secret || !auth_code || !out) { console.error('缺 TIKTOK_APP_ID、TIKTOK_APP_SECRET、TIKTOK_AUTH_CODE 或输出文件'); process.exit(1); }
const r = await fetch('https://business-api.tiktok.com/open_api/v1.3/oauth2/access_token/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app_id, secret, auth_code }) });
const d = await r.json();
if (d.code !== 0 || !d.data?.access_token) { console.error('没换到令牌：', d.message || r.status); process.exit(1); }
const ids = d.data.advertiser_ids || [];
fs.writeFileSync(out, `TIKTOK_ADS_TOKEN=${d.data.access_token}\nTIKTOK_ADVERTISER_ID=${ids[0] || ''}\n`, { mode: 0o600, flag: 'wx' });
console.log(`已写入 ${out}；能看到的广告账户：${ids.join('、') || '无'}`);
