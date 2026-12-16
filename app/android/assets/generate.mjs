import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('./flow-day-sticker.png', import.meta.url));
const resources = 'android/app/src/main/res';
const densities = { ldpi: 0.75, mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

function transparentCanvas(size) {
  return sharp({ create: { width: size, height: size, channels: 4, background: '#00000000' } });
}

async function roundedArtwork(size, radius) {
  const mask = Buffer.from(
    `<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="white"/></svg>`,
  );
  return sharp(source).resize(size, size).ensureAlpha()
    .composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
}

const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
for (let y = 0; y < info.height; y++) {
  for (let x = 0; x < info.width; x++) {
    // Blend the yellow edge of the original into the adaptive icon's solid background.
    const distance = Math.min(x, y, info.width - 1 - x, info.height - 1 - y);
    const opacity = Math.min(distance / 56, 1);
    data[(y * info.width + x) * info.channels + 3] = Math.round(255 * opacity * opacity * (3 - 2 * opacity));
  }
}

for (const [density, scale] of Object.entries(densities)) {
  const mipmap = join(resources, `mipmap-${density}`);
  const drawable = join(resources, `drawable-${density}`);
  await Promise.all([mkdir(mipmap, { recursive: true }), mkdir(drawable, { recursive: true })]);

  const adaptiveLayerSize = Math.round(108 * scale);
  const safeArtworkSize = Math.floor(66 * scale);
  const foreground = await sharp(data, { raw: info }).resize(safeArtworkSize, safeArtworkSize).png().toBuffer();
  const legacySize = Math.round(48 * scale);

  const splashTile = await roundedArtwork(Math.round(152 * scale), Math.round(34 * scale));
  await Promise.all([
    transparentCanvas(adaptiveLayerSize).composite([{ input: foreground, gravity: 'centre' }])
      .png().toFile(join(mipmap, 'ic_launcher_foreground.png')),
    roundedArtwork(legacySize, Math.round(legacySize * 0.22))
      .then((png) => sharp(png).toFile(join(mipmap, 'ic_launcher.png'))),
    roundedArtwork(legacySize, legacySize / 2)
      .then((png) => sharp(png).toFile(join(mipmap, 'ic_launcher_round.png'))),
    // A 152dp tile with 34dp corners fits within the system splash screen's 192dp circle.
    transparentCanvas(Math.round(288 * scale)).composite([{ input: splashTile, gravity: 'centre' }])
      .png().toFile(join(drawable, 'flow_day_splash_icon.png')),
  ]);
}
