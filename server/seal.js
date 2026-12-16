// 名章和毛笔字：笔画数据来自 hanzi-writer-data（Arphic Public License，楷体轮廓），服务端出 SVG、也能画进 canvas。
// 名章是方形朱印、白文（字刻掉露出纸色），四格从右往左读：三个字的名字补「印」，两个字补「之印」，一个字占满整方。
// 边缘的缺口、斑点、磨损按名字算一个种子，同一个名字每次盖出来都一样。以后壁纸、朋友报告、签卡也用同一个章。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DATA_DIR = path.dirname(require.resolve('hanzi-writer-data/package.json'));
export const SEAL_RED = '#B5352B';
const cache = new Map();

// 一个字的笔画：{ strokes: [svg path…], medians, box: [minX, minY, maxX, maxY] }（字形坐标 1024 见方，y 向上，基线在 -124..900）
export function strokesOf(ch) {
  if (cache.has(ch)) return cache.get(ch);
  if (typeof ch !== 'string' || [...ch].length !== 1) return null;
  const f = path.join(DATA_DIR, ch + '.json');
  if (!fs.existsSync(f)) return null;
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  const nums = d.strokes.join(' ').match(/-?\d+(?:\.\d+)?/g).map(Number);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) { x0 = Math.min(x0, nums[i]); x1 = Math.max(x1, nums[i]); y0 = Math.min(y0, nums[i + 1]); y1 = Math.max(y1, nums[i + 1]); }
  const out = { strokes: d.strokes, medians: d.medians, box: [x0, y0, x1, y1] };
  if (cache.size > 2000) cache.clear();
  cache.set(ch, out);
  return out;
}
export const hasStrokes = (ch) => !!strokesOf(ch);
export const strokeFile = (ch) => path.join(DATA_DIR, ch + '.json');

// 名章四格：三个字补「印」，两个字补「之印」；读法是右列从上到下、再左列从上到下
export function sealChars(chars) {
  const a = [...chars];
  if (a.length === 2) return [a[0], a[1], '之', '印'];
  if (a.length === 3) return [...a, '印'];
  return a.slice(0, 4);
}

function rng(seedStr) {
  let h = 2166136261;
  for (const c of seedStr) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// 把一个字放进一个格子：拉伸到填满格子（印章里的字都撑满格子），横竖比例最多差 1.35 倍。返回 canvas/SVG 通用的矩阵 [a,b,c,d,e,f]
export function fitGlyph(g, x, y, w, h, maxStretch = 1.35) {
  const [x0, y0, x1, y1] = g.box, bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0);
  let sx = w / bw, sy = h / bh;
  if (sx / sy > maxStretch) sx = sy * maxStretch; else if (sy / sx > maxStretch) sy = sx * maxStretch;
  return [sx, 0, 0, -sy, x + (w - bw * sx) / 2 - x0 * sx, y + (h - bh * sy) / 2 + y1 * sy];
}

// 名章的几何：200 见方。border 是带缺口的外框，cells 是每个字和它的矩阵，specks 是刻刀和印泥留下的白点、磨损
export function sealGeometry(chars, seed = '') {
  const r = rng([...chars].join('') + '|' + seed), U = 200, cells = sealChars(chars).map(strokesOf);
  if (!cells.length || cells.some((g) => !g)) return null;
  // 外框：沿四边取点，轻微抖动，偶尔咬一个缺口
  const border = [], M = 5, steps = 26;
  const edge = (ax, ay, bx, by, nx, ny) => {
    for (let i = 0; i < steps; i++) {
      const k = i / steps, bite = r() < 0.06 ? 1.5 + r() * 3.2 : 0, j = (r() - 0.5) * 1.3 - bite;
      border.push([ax + (bx - ax) * k + nx * j, ay + (by - ay) * k + ny * j]);
    }
  };
  edge(M, M, U - M, M, 0, -1); edge(U - M, M, U - M, U - M, 1, 0); edge(U - M, U - M, M, U - M, 0, 1); edge(M, U - M, M, M, -1, 0);
  const P = 17, gap = 7, n = cells.length;
  const place = n === 1 ? [[P, P, U - 2 * P, U - 2 * P]] : (() => {
    const cw = (U - 2 * P - gap) / 2, ch = (U - 2 * P - gap) / 2, right = P + cw + gap;
    // 右列上、右列下、左列上、左列下
    return [[right, P, cw, ch], [right, P + ch + gap, cw, ch], [P, P, cw, ch], [P, P + ch + gap, cw, ch]];
  })();
  const out = cells.map((g, i) => ({ ch: sealChars(chars)[i], strokes: g.strokes, m: fitGlyph(g, ...place[i]) }));
  const specks = [], dots = [];
  for (let i = 0; i < 70; i++) { // 刻刀崩的小白点，靠边的多一些
    const nearEdge = r() < 0.55, t = r() * 4 | 0, a = r() * (U - 2 * M) + M, b = M + r() * 9;
    const [x, y] = nearEdge ? [[a, b], [U - b, a], [a, U - b], [b, a]][t] : [a, M + r() * (U - 2 * M)];
    specks.push({ x, y, r: 0.35 + r() * (nearEdge ? 1.6 : 0.9), o: 0.55 + r() * 0.45 });
  }
  for (let i = 0; i < 6; i++) { // 印泥不匀：一小团一小团的淡斑
    const cx = M + 8 + r() * (U - 2 * M - 16), cy = M + 8 + r() * (U - 2 * M - 16), o = 0.18 + r() * 0.22;
    for (let j = 0; j < 9; j++) specks.push({ x: cx + (r() - 0.5) * 14, y: cy + (r() - 0.5) * 10, r: 0.5 + r() * 1.8, o });
  }
  for (let i = 0; i < 260; i++) specks.push({ x: M + r() * (U - 2 * M), y: M + r() * (U - 2 * M), r: 0.25 + r() * 0.45, o: 0.12 + r() * 0.25 }); // 纸纹
  for (let i = 0; i < 4; i++) { const t = r() * 4 | 0, [x, y] = [[M, M], [U - M, M], [U - M, U - M], [M, U - M]][t]; specks.push({ x: x + (r() - 0.5) * 5, y: y + (r() - 0.5) * 5, r: 2 + r() * 3, o: 1 }); } // 磕掉的角
  for (let i = 0; i < 40; i++) dots.push({ x: P + r() * (U - 2 * P), y: P + r() * (U - 2 * P), r: 0.4 + r() * 1.1 }); // 刻掉的地方残留的一点朱砂
  return { size: U, border, cells: out, specks, dots, strokeWidth: 36 };
}

const num = (v) => Math.round(v * 100) / 100;
// SVG 名章。opts.size：输出宽高（像素），opts.color：印泥颜色
export function sealSvg(chars, { size = 200, color = SEAL_RED, seed = '' } = {}) {
  const g = sealGeometry(chars, seed);
  if (!g) return null;
  const id = 'seal' + rng([...chars].join('') + seed)().toString(36).slice(2, 8);
  const border = 'M' + g.border.map(([x, y]) => `${num(x)} ${num(y)}`).join('L') + 'Z';
  const glyphs = g.cells.map((c) => `<g transform="matrix(${c.m.map((v) => num(v * 1000) / 1000).join(' ')})">${c.strokes.map((d) => `<path d="${d}"/>`).join('')}</g>`).join('');
  const specks = g.specks.map((s) => `<circle cx="${num(s.x)}" cy="${num(s.y)}" r="${num(s.r)}" fill-opacity="${num(s.o)}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.size} ${g.size}" width="${size}" height="${size}" role="img" aria-label="${[...chars].join('')}">`
    + `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${g.size}" height="${g.size}"><rect width="${g.size}" height="${g.size}" fill="#fff"/>`
    + `<g fill="#000" stroke="#000" stroke-width="${g.strokeWidth}" stroke-linejoin="round">${glyphs}</g><g fill="#000">${specks}</g></mask></defs>`
    + `<path d="${border}" fill="${color}" mask="url(#${id})"/><g fill="${color}" fill-opacity=".85">${g.dots.map((d) => `<circle cx="${num(d.x)}" cy="${num(d.y)}" r="${num(d.r)}"/>`).join('')}</g></svg>`;
}

// 画进 @napi-rs/canvas（或浏览器 canvas）：x, y 是左上角，size 是边长
export function drawSeal(ctx, { createCanvas, Path2D }, chars, x, y, size, { color = SEAL_RED, seed = '', angle = 0 } = {}) {
  const g = sealGeometry(chars, seed);
  if (!g) return false;
  const k = size / g.size, cv = createCanvas(Math.ceil(size), Math.ceil(size)), c = cv.getContext('2d');
  c.scale(k, k);
  c.beginPath(); g.border.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.closePath();
  c.fillStyle = color; c.fill();
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#000'; c.strokeStyle = '#000'; c.lineJoin = 'round';
  for (const cell of g.cells) {
    c.save(); c.transform(...cell.m); c.lineWidth = g.strokeWidth;
    for (const d of cell.strokes) { const p = new Path2D(d); c.fill(p); c.stroke(p); }
    c.restore();
  }
  for (const s of g.specks) { c.globalAlpha = s.o; c.beginPath(); c.arc(s.x, s.y, s.r, 0, Math.PI * 2); c.fill(); }
  c.globalAlpha = 0.85; c.globalCompositeOperation = 'source-over'; c.fillStyle = color;
  for (const d of g.dots) { c.beginPath(); c.arc(d.x, d.y, d.r, 0, Math.PI * 2); c.fill(); }
  c.globalAlpha = 1;
  ctx.save(); ctx.translate(x + size / 2, y + size / 2); ctx.rotate(angle); ctx.globalAlpha = 0.94; ctx.drawImage(cv, -size / 2, -size / 2, size, size); ctx.restore();
  return true;
}

// 一个字用毛笔楷体画在 (x, y, w, h) 的格子里（不拉伸）
export function drawGlyph(ctx, Path2D, ch, x, y, w, h, color = '#1C1915') {
  const g = strokesOf(ch);
  if (!g) return false;
  const s = Math.min(w, h) / 1024; // 用完整字框（y 从 -124 到 900），字和字之间的大小关系保持原样
  ctx.save(); ctx.translate(x + (w - 1024 * s) / 2, y + (h - 1024 * s) / 2); ctx.transform(s, 0, 0, -s, 0, 900 * s); ctx.fillStyle = color;
  for (const d of g.strokes) ctx.fill(new Path2D(d));
  ctx.restore();
  return true;
}
