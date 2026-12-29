// 把读到的视频数据写进这台机器的后台（走后台自己的接口，照样校验、记操作日志）。在服务器上跑：
//   set -a; . /etc/flowday.env; set +a; node scripts/import-videos.mjs < videos.json
// videos.json 是数组：[{ url, title?, views, likes, comments, shares, detail }]；已有的视频不带 title 就沿用原来的名字。
import fs from 'node:fs';
const base = `http://127.0.0.1:${process.env.PORT || 3201}/api/`, list = JSON.parse(fs.readFileSync(0, 'utf8'));
let cookie = '';
async function post(path, body) {
  const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) }), d = await r.json();
  if (!r.ok) throw new Error(`${path} ${r.status} ${d.message || ''}`);
  const c = r.headers.getSetCookie(); if (c.length) cookie = c[0].split(';')[0];
  return d;
}
await post('admin/login', { username: process.env.ADMIN_USER || 'admin', password: process.env.ADMIN_PASSWORD });
try { for (const v of list) { const r = await post('admin/ads/video', v); console.log('已写入', r.id, r.title); } } finally { await post('admin/logout', {}); }
