// 给日柱画（art/nature）和两人合画（art/nature-pairs）各做一份 1024 宽的副本，放在同目录的 m/ 下、同名。
// 页面上显示副本（public/us/js/artsize.js 的 mid），分享图和服务端出图用原图。
// 副本是不是对应当前的原图，看 m/sources.json 里记的原图内容哈希（不看文件时间：git 拉下来的文件时间不可靠）。
// 加了新画或换了画以后跑一次：
//   node scripts/art-sizes.mjs          生成缺的、原图换过的
//   node scripts/art-sizes.mjs --check  只检查，有缺的或过期的就退出 1（测试里用）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadImage, createCanvas } from '@napi-rs/canvas';

const ART = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/us/art');
const DIRS = ['nature', 'nature-pairs'], WIDTH = 1024, QUALITY = 86;
const check = process.argv.includes('--check');
const hash = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
let made = 0; const stale = [];
for (const dir of DIRS) {
  const src = path.join(ART, dir), out = path.join(src, 'm'), listFile = path.join(out, 'sources.json');
  const list = fs.existsSync(listFile) ? JSON.parse(fs.readFileSync(listFile, 'utf8')) : {};
  const next = {};
  for (const f of fs.readdirSync(src).filter((x) => /\.(webp|png|jpe?g)$/.test(x)).sort()) {
    const from = path.join(src, f), to = path.join(out, f), h = hash(from);
    next[f] = h;
    if (fs.existsSync(to) && list[f] === h) continue;
    if (check) { stale.push(`${dir}/${f}`); continue; }
    fs.mkdirSync(out, { recursive: true });
    const img = await loadImage(fs.readFileSync(from));
    if (img.width <= WIDTH) fs.copyFileSync(from, to);
    else {
      const h2 = Math.round(img.height * WIDTH / img.width), cv = createCanvas(WIDTH, h2), ctx = cv.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, WIDTH, h2);
      fs.writeFileSync(to, await cv.encode('webp', QUALITY));
    }
    made++;
  }
  if (!check) {
    for (const f of fs.existsSync(out) ? fs.readdirSync(out) : []) if (f !== 'sources.json' && !(f in next)) fs.unlinkSync(path.join(out, f)); // original gone
    fs.writeFileSync(listFile, JSON.stringify(next, null, 1) + '\n');
  }
}
if (check && stale.length) { console.error(`${stale.length} 张画缺 1024 宽副本或原图换过了（如 ${stale.slice(0, 3).join('、')}）：跑 node scripts/art-sizes.mjs`); process.exit(1); }
if (!check) console.log(`made ${made}`);
