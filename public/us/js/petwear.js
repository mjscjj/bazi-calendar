// Things a companion can wear, brought home as gifts. One picture per thing, laid over any of the thirty pets:
// [the middle of the forehead, where a brim sits, how wide a hat is, how far the head leans], in percent of the pet's picture.
const HEAD = {
  betta: [36, 31, 28, -6], bichon: [36, 19, 40, -2], blackcat: [44, 19, 32, 6], bluecat: [42, 17, 32, 5], bordercollie: [42, 15, 32, 5], budgie: [40, 19, 42, -3],
  chinchilla: [38, 30, 28, 7], cockatiel: [38, 30, 32, -6], corgi: [40, 22, 28, 8], gecko: [33, 20, 36, 4], golden: [41, 14, 38, 4], goldfish: [37, 25, 36, 0],
  guineapig: [38, 20, 34, 8], hamster: [42, 21, 36, 4], husky: [43, 23, 28, 5], koi: [36, 21, 36, -4], orangecat: [42, 18, 32, 8], pomeranian: [40, 26, 30, 6],
  poodle: [47, 17, 44, 3], pug: [41, 15, 40, 4], rabbit: [43, 37, 30, 8], ragdoll: [42, 20, 32, 6], russianblue: [42, 19, 28, 8], samoyed: [43, 17, 32, 5],
  shiba: [41, 23, 30, 6], siamese: [42, 21, 34, 6], sparrow: [37, 21, 38, -4], tortoise: [22, 45, 26, -3], turtle: [26, 40, 30, 5], whitecat: [41, 18, 32, 8],
};
// low heads: a thing on the side would cover the eye, so it goes up and in
const SIDE = { tortoise: [-9, -9], turtle: [-7, -8] };
// n and fest are keys for t(); server/petmail.js knows the same things (WEAR, FEST)
export const WEAR = {
  straw: { n: 'Little straw hat', k: 1.32 }, bow: { n: 'Red bow', k: .8, dx: 14, dy: 3 },
  santa: { n: 'Santa hat', k: 1.08, fest: 'Christmas only' }, lion: { n: 'Lion dance hat', k: 1.2, dy: 9, fest: 'Lunar New Year only' },
  heart: { n: 'Heart headband', k: 1.12, dy: 5, fest: 'Valentine’s Day only' }, moon: { n: 'Moon hairpin', k: .86, dx: 13, dy: 5, fest: 'Mid-Autumn only' }, party: { n: 'Birthday hat', k: .8, dy: -1, fest: 'Your birthday only' },
  // around the body: these wrap differently on every animal, so each pet has its own picture (art/pets/wear/<pet>-<thing>.webp),
  // painted in exactly the same place as the plain one, so a hat still fits on top
  silk: { n: 'Flower silk scarf', body: true }, rain: { n: 'Yellow rain cape', body: true },
  night: { n: 'Halloween cape', body: true, fest: 'Halloween only' }, fu: { n: 'Lucky red scarf', body: true, fest: 'Lunar New Year only' },
};
export const bodySrc = (kind, w) => `art/pets/wear/${kind}-${w}.webp`;
// the thing it has on, as a picture to put right after the pet's own inside a box that is exactly the pet's size
export function wearHtml(kind, w) {
  const a = HEAD[kind], g = WEAR[w]; if (!a || !g || g.body) return '';
  const wd = a[2] * g.k, [sx, sy] = g.dx && SIDE[kind] || [0, 0];
  return `<img class="pw" src="art/mail/wear-${w}.webp" alt="" width="320" height="320" style="width:${wd.toFixed(1)}%;left:${(a[0] - wd / 2 + (g.dx || 0) + sx).toFixed(1)}%;bottom:${(100 - a[1] - 3 - (g.dy || 0) - sy).toFixed(1)}%;transform:rotate(${a[3]}deg)">`;
}
export const KINDS = Object.keys(HEAD);
