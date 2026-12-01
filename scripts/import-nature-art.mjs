// Convert approved standalone art to web delivery format, keeping the full native resolution.
// Usage: node scripts/import-nature-art.mjs /absolute/manifest.json
// Manifest: [{ cn: '甲子', path: '/absolute/approved.png' }]. No runtime credentials needed.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
const root = new URL('../', import.meta.url).pathname;
const content = JSON.parse(fs.readFileSync(path.join(root, 'public/us/content.json'), 'utf8'));
const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
for (const entry of input) {
  const p = content.pillars.find(x => x.cn === entry.cn);
  if (!p) throw new Error(`Unknown pillar ${entry.cn}`);
  const image = await loadImage(entry.path);
  if (image.width < 1536 || image.height < 1024) throw new Error(`Image too small: ${p.slug}`);
  const canvas = createCanvas(image.width, image.height);
  canvas.getContext('2d').drawImage(image, 0, 0);
  const dest = path.join(root, 'public/us', p.natureArt);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, await canvas.encode('webp', 92));
  console.log(p.slug, image.width, image.height, fs.statSync(dest).size);
}
