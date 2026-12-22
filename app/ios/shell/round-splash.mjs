// The launch picture with the same rounded corners as the page's loading picture (index.html, #bootImg: 128 pt, radius 29).
// Run by assets.sh after the squares are cut; sharp comes with @capacitor/assets.
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
const dir = 'ios/App/App/Assets.xcassets/Splash.imageset/';
for (const scale of [1, 2, 3]) for (const dark of ['', '-dark']) {
  const file = `${dir}Default@${scale}x~universal~anyany${dark}.png`, n = 128 * scale, r = 29 * scale;
  const mask = Buffer.from(`<svg width="${n}" height="${n}"><rect width="${n}" height="${n}" rx="${r}" fill="#fff"/></svg>`);
  await writeFile(file, await sharp(await readFile(file)).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer());
}
