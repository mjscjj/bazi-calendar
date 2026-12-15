// Paintings come in two sizes: the original (art/nature/<slug>-v1.webp, 1536 wide; art/nature-pairs/<file>, 1200 wide)
// and a 1024-wide copy with the same name in m/ (made by scripts/art-sizes.mjs). Pages show the copy: no painting is
// shown wider than ~360 css px, so 1024 stays sharp on a 3x phone at a third of the weight. Share images drawn on a
// canvas and the server (og images, lock screen) use the original.
const SIZED = /^(\/?art\/(?:nature|nature-pairs)\/)(?!m\/)(?=[^/]+$)/;
export const mid = (src) => String(src || '').replace(SIZED, '$1m/');
export const full = (src) => String(src || '').replace(/^(\/?art\/(?:nature|nature-pairs)\/)m\//, '$1');
