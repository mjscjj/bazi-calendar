// 这件东西适不适合我、送 TA 合不合适：颜色为主，材质和图案为辅，对上这个人的幸运元素算出来，AI 只负责说。
// 规则来自「今天穿什么」那套五行穿搭：一种颜色可以带两个元素；不合适只说「小面积用」或换个颜色，不吓人。
export const COLORS = { // 元素（主、次），0 木 1 火 2 土 3 金 4 水
  white: ['#F5F4F0', 3], silver: ['#C3C6CB', 3], gold: ['#D8B56A', 3], cream: ['#EFE3CC', 2, 3], beige: ['#DCC9A9', 2, 3], camel: ['#B78C5E', 2], brown: ['#7A5236', 2], yellow: ['#EBC03F', 2],
  caramel: ['#A8622F', 2, 1], orange: ['#E5813A', 1, 2], red: ['#C6362F', 1], burgundy: ['#6E2632', 1], pink: ['#EBA3AE', 1], purple: ['#8A62A8', 1],
  black: ['#2A2A2E', 4], 'dark grey': ['#55585E', 4], navy: ['#2B3D66', 4], blue: ['#3D74B0', 4], 'light blue': ['#A9CBE3', 4, 3], teal: ['#2F8587', 0, 4], green: ['#3F8A5A', 0], 'dark green': ['#30503F', 0], mint: ['#A5D8BE', 0], olive: ['#77793F', 0, 2],
};
export const MATERIALS = { cotton: 0, linen: 0, canvas: 0, wood: 0, velvet: 1, fur: 1, wool: 2, suede: 2, corduroy: 2, ceramic: 2, leather: 3, metal: 3, 'gold metal': 3, 'silver metal': 3, pearl: 3, denim: 4, chiffon: 4 };
export const PATTERNS = { stripes: 0, plants: 0, zigzag: 1, plaid: 2, dots: 3, waves: 4 };
export const ITEMS = ['sweater', 'bag', 'shoes', 'bracelet', 'earrings', 'watch', 'scarf', 'phone', 'mug', 'candle', 'other'];
// 每个元素先推荐哪几种颜色
const FIRST = [['green', 'teal', 'olive'], ['red', 'pink', 'purple'], ['camel', 'yellow', 'brown'], ['white', 'silver', 'gold'], ['navy', 'black', 'light blue']];

const luckyOf = (c) => (c.xi.length ? c.xi : ['甲乙', '丙丁', '戊己', '庚辛', '壬癸'].map((x, i) => (x.includes(c.dm) ? i : -1)).filter((i) => i >= 0));
export function fitOne(c, { color, material, pattern }) {
  const xi = luckyOf(c), of = (e) => (xi.includes(e) ? 1 : c.ji.includes(e) ? -1 : 0), rows = [];
  let sum = 0, all = 0;
  const add = (part, name, els, w) => {
    const v = els.length > 1 ? of(els[0]) * 0.65 + of(els[1]) * 0.35 : of(els[0]);
    sum += v * w; all += w; rows.push({ part, name, els, tone: v > 0.2 ? 'xi' : v < -0.2 ? 'ji' : 'n' });
  };
  if (Object.hasOwn(COLORS, color || '')) add('color', color, COLORS[color].slice(1), 0.65);
  if (Object.hasOwn(MATERIALS, material || '') && !(color && material === `${color} metal`)) add('material', material, [MATERIALS[material]], 0.25);
  if (Object.hasOwn(PATTERNS, pattern || '')) add('pattern', pattern, [PATTERNS[pattern]], 0.1);
  if (!rows.length) throw new Error('need at least a color, material or pattern; ask the user which color it is, or suggest their best colors from the facts');
  const s = sum / all;
  return { color: rows[0].part === 'color' ? color : null, hex: rows[0].part === 'color' ? COLORS[color][0] : null, rows, score: s, v: s >= 0.35 ? 'yes' : s > -0.35 ? 'ok' : 'swap' };
}
export function betterColors(c, skip = [], n = 3) {
  const [a, b] = luckyOf(c), of = (e) => (e == null ? [] : FIRST[e]);
  const list = b == null ? of(a) : [of(a)[0], of(b)[0], of(a)[1], of(b)[1], of(a)[2]];
  return list.filter((k) => !skip.includes(k) && fitOne(c, { color: k }).v === 'yes').slice(0, n).map((k) => ({ color: k, hex: COLORS[k][0] }));
}
export { luckyOf };
