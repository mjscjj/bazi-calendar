// 给日柱画（art/nature）和两人合画（art/nature-pairs）各做一份 1024 宽的副本，放在同目录的 m/ 下、同名。
// 页面上显示副本（public/us/js/artsize.js 的 mid），分享图和服务端出图用原图。加了新画或换了画以后跑一次：
//   node scripts/art-sizes.mjs          生成缺的、比原图旧的
//   node scripts/art-sizes.mjs --check  只检查，有缺的就退出 1（测试里用）
import fs from 'node:fs';
import path from 'node:path';
import { loadImage, createCanvas } from '@napi-rs/canvas';

const ART = path.join(path.dirname(new URL(import.meta.url).pathname), '../public/us/art');
const DIRS = ['nature', 'nature-pairs'], WIDTH = 1024, QUALITY = 86;
const check = process.argv.includes('--check');
let made = 0; const missing = [];
for (const dir of DIRS) {
  const src = path.join(ART, dir), out = path.join(src, 'm');
  if (!check) fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(src).filter((x) => /\.(webp|png|jpe?g)$/.test(x))) {
    const from = path.join(src, f), to = path.join(out, f);
    if (fs.existsSync(to) && fs.statSync(to).mtimeMs >= fs.statSync(from).mtimeMs) continue;
    if (check) { missing.push(`${dir}/${f}`); continue; }
    const img = await loadImage(fs.readFileSync(from));
    if (img.width <= WIDTH) { fs.copyFileSync(from, to); made++; continue; }
    const h = Math.round(img.height * WIDTH / img.width), cv = createCanvas(WIDTH, h), ctx = cv.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, WIDTH, h);
    fs.writeFileSync(to, await cv.encode('webp', QUALITY));
    made++;
  }
}
if (check && missing.length) { console.error(`缺 ${missing.length} 张 1024 宽副本（如 ${missing.slice(0, 3).join('、')}）：跑 node scripts/art-sizes.mjs`); process.exit(1); }
if (!check) console.log(`made ${made}`);
