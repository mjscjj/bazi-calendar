// 旺运地图的数据：陆地轮廓（public/us/geo/land.json，页面画地图用）和目的地城市（server/places.json，服务端挑地方用）。
// 陆地和湖泊来自 Natural Earth 1:5000 万（公有领域，https://www.naturalearthdata.com/）；
// 城市来自 GeoNames（CC BY 4.0，https://www.geonames.org/）；中文名、西语名和名气来自 Wikidata（CC0，脚本自己联网去取）。
// 用法：把下面这些文件放进同一个目录，然后 node scripts/make-map.mjs <那个目录>
//   ne_50m_land.geojson、ne_50m_lakes.geojson（github.com/nvkelso/natural-earth-vector 的 geojson 目录）
//   cities15000.txt、countryInfo.txt、admin1CodesASCII.txt、alternateNamesV2.txt（download.geonames.org/export/dump，zip 要先解压）
//   ne_10m_rivers_lake_centerlines.geojson（同上 natural-earth-vector 的 geojson 目录）
//   Beck_KG_V1_present_0p083.tif（柯本气候分区，Beck 等 2018，CC BY 4.0，figshare.com/articles/dataset/6396959 的 Beck_KG_V1.zip 里）
// 陆地：每条轮廓抽稀到约 3 公里一个点，丢掉很小的岛；坐标乘 100 取整、逐点记差值，文件约 190 KB。
// 城市：人口 10 万以上的城市、各国首都和名气大的小城，带经纬度、人口、名气、所在的省或州，以及中文名和西语名（没有就用英文名）。
// 每座城市另带算「城市的元素」用的几样：气候分区（k，柯本 30 类的编号）、海拔（h，米）、离海多远（sea，公里，60 以内才记）、是不是在大湖边（lake）、大河边（river）。
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';
import * as OpenCC from 'opencc-js';

const SRC = process.argv[2];
if (!SRC) { console.error('usage: node scripts/make-map.mjs <dir with the source files>'); process.exit(1); }
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const lines = (f) => fs.readFileSync(path.join(SRC, f), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));

// ---------- 陆地 ----------
const rings = (f) => JSON.parse(fs.readFileSync(path.join(SRC, f), 'utf8')).features.flatMap((ft) => (ft.geometry.type === 'Polygon' ? [ft.geometry.coordinates] : ft.geometry.coordinates).map((p) => p[0]));
// Douglas–Peucker：离两端连线不到 tol 度的点丢掉
const thin = (pts, tol) => {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const todo = [[0, pts.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop(), [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1e-12; let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * (pts[i][0] - x1) - dx * (pts[i][1] - y1)) / len; if (d > far) { far = d; at = i; } }
    if (far > tol && at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
};
const ring = (r, tol) => { const h = Math.floor(r.length / 2); return [...thin(r.slice(0, h + 1), tol), ...thin(r.slice(h), tol).slice(1)]; }; // 环分两半抽稀，首尾相接处不会被吃掉
const area = (r) => { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return Math.abs(s / 2); };
const pack = (r) => { const o = []; let px = 0, py = 0; for (const [x, y] of r) { const X = Math.round(x * 100), Y = Math.round(y * 100); o.push(X - px, Y - py); px = X; py = Y; } return o; };
const land = rings('ne_50m_land.geojson').filter((r) => area(r) >= 0.006).map((r) => ring(r, 0.03)).filter((r) => r.length >= 4);
const lakes = rings('ne_50m_lakes.geojson').filter((r) => area(r) >= 0.6).map((r) => ring(r, 0.03));
fs.writeFileSync(path.join(ROOT, 'public/us/geo/land.json'), JSON.stringify({ land: land.map(pack), lakes: lakes.map(pack) }));
console.log(`land.json: ${land.length} outlines, ${lakes.length} lakes, ${land.concat(lakes).reduce((a, r) => a + r.length, 0)} points`);

// ---------- 城市 ----------
const country = {}; // CC → 英文名
for (const l of lines('countryInfo.txt')) { const c = l.split('\t'); country[c[0]] = c[4]; }
const admin1 = {}; // CC.code → [英文名, geonameid]
for (const l of lines('admin1CodesASCII.txt')) { const c = l.split('\t'); admin1[c[0]] = [c[1], +c[3]]; }
const all = lines('cities15000.txt').map((l) => { const c = l.split('\t'); return { id: +c[0], n: c[1], lat: +c[4], lng: +c[5], code: c[7], cc: c[8], a1: c[10], pop: +c[14], h: Math.max(0, +(c[15] || c[16]) || 0), tz: c[17] }; })
  .filter((c) => country[c.cc] && !['PPLX', 'PPLH', 'PPLQ', 'PPLW'].includes(c.code) // 城区、历史上的、废弃的不收
    && !(c.cc === 'US' && c.a1 === 'NY' && ['Brooklyn', 'Queens', 'Manhattan', 'The Bronx', 'Bronx', 'Staten Island'].includes(c.n)));
// GeoNames 的别名表：这里只取每个地方的 Wikidata 编号、别名个数，以及中文、西语别名（Wikidata 没有名字时垫底用）
const names = new Map(); // geonameid → { zh: [[名字, 分数]], es: [...], n: 别名数, qs: [Wikidata 编号], q: 其中写的人最多的那个 }
for (const c of all) { names.set(c.id, { zh: [], es: [], n: 0 }); const a = admin1[`${c.cc}.${c.a1}`]; if (a && !names.has(a[1])) names.set(a[1], { zh: [], es: [], n: 0 }); }
const HAN = new Set(['CN', 'TW', 'HK', 'MO', 'JP']), ccOf = new Map(all.map((c) => [c.id, c.cc]));
for (const [k, a] of Object.entries(admin1)) ccOf.set(a[1], k.slice(0, 2));
const ZH = { 'zh-CN': 4, 'zh-Hans': 4, zh: 3, 'zh-SG': 3, 'zh-Hant': 1, 'zh-TW': 1, 'zh-HK': 1 };
for await (const l of readline.createInterface({ input: fs.createReadStream(path.join(SRC, 'alternateNamesV2.txt')) })) {
  const c = l.split('\t'), w = names.get(+c[1]); if (!w) continue;
  const lang = c[2], name = c[3], preferred = c[4] === '1', short = c[5] === '1', odd = c[6] === '1' || c[7] === '1'; // odd：俗称、历史上的名字
  if (lang === 'wkdt') { if (/^Q\d+$/.test(name)) (w.qs ??= []).push(name); continue; }
  if (lang !== 'link' && lang !== 'post' && lang !== 'iata' && lang !== 'icao' && lang !== 'faac' && lang !== 'unlc') w.n++;
  if (odd) continue;
  const han = /^[㐀-鿿·]{2,}$/.test(name);
  if (ZH[lang] && han) w.zh.push([name, ZH[lang] * 10 + (preferred ? 5 : 0) + (short ? 1 : 0)]);
  else if (han && (lang === '' || lang === 'ja') && HAN.has(ccOf.get(+c[1]))) w.zh.push([name, lang === 'ja' ? 2 : 1]); // 中日港澳台：没标语言的汉字名、日文汉字名垫底
  else if (lang === 'es' && /^[\p{L} .'’-]+$/u.test(name)) w.es.push([name, (preferred ? 5 : 0) + (short ? 1 : 0)]);
}
// 先圈出可能收的：人口 10 万以上、首都，或别名 30 个以上的小城（其中真有名气的，下面按 Wikidata 再筛）
const cand = all.filter((c) => c.pop >= 100000 || c.code === 'PPLC' || names.get(c.id).n >= 30).sort((a, b) => b.pop - a.pop);
// Wikidata（CC0）：规范的简体中文名、西语名，以及有多少种语言的维基百科写了它（当作名气）。结果存在 <目录>/wikidata.json，再跑不用重新取。
// 用 curl 取：Wikidata 会拒绝 Node 自带的 fetch。取得太快会被限速，所以每次之间歇一下，失败了多等一会儿再试
const WD = path.join(SRC, 'wikidata.json'), saved = fs.existsSync(WD) ? JSON.parse(fs.readFileSync(WD, 'utf8')) : {};
const wd = saved.ent || {}, byGn = saved.gn || {}, byTitle = saved.title || {}, save = () => fs.writeFileSync(WD, JSON.stringify({ ent: wd, gn: byGn, title: byTitle }));
const curl = async (args, ok) => {
  let why = '';
  for (let n = 0; n < 6; n++) {
    try { const out = execFileSync('curl', ['-s', '-m', '120', '--compressed', '-A', 'map-data-builder/1.0', ...args], { maxBuffer: 1 << 29 }).toString(); why = out.slice(0, 200); const j = JSON.parse(out); if (ok(j)) { await new Promise((r) => setTimeout(r, 400)); return j; } } catch (e) { why ||= e.message; }
    await new Promise((r) => setTimeout(r, 5000 * (n + 1)));
  }
  save(); console.error(`wikidata failed: ${why.replace(/<[^>]+>|\s+/g, ' ').slice(0, 160)}`); process.exit(1);
};
const LANGS = ['zh-cn', 'zh-hans', 'zh-sg', 'zh', 'zh-hant', 'zh-tw', 'es'], API = 'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&languages=' + LANGS.join('%7C');
const keep = (e) => ({ l: Object.fromEntries(LANGS.map((k) => [k, e.labels?.[k]?.value]).filter((x) => x[1])), s: Object.keys(e.sitelinks || {}).filter((k) => k.endsWith('wiki') && k !== 'commonswiki').length });
const km = (a, b) => { const R = Math.PI / 180, h = Math.sin((b.lat - a.lat) * R / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin((b.lng - a.lng) * R / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
// 自动对不上的几个，手工指定（GeoNames 编号 → Wikidata 编号）：德里、奈良
const PIN = { 1273294: 'Q1353', 1855612: 'Q169134' };
const qsOf = (id) => (PIN[id] ? [PIN[id]] : [...(names.get(id)?.qs || []), ...(byGn[id] || []), ...(byTitle[id] ? [byTitle[id]] : [])]);
// 一个地方可能有几个编号（城市和同名的行政区各一个），名气取写的人最多的那个
const links = (id) => Math.max(-1, ...qsOf(id).filter((q) => wd[q]).map((q) => wd[q].s));
// 1) 已有编号的，取名字和名气
const fetchNames = async () => {
  const want = [...new Set(cand.flatMap((c) => [...qsOf(c.id), ...qsOf(admin1[`${c.cc}.${c.a1}`]?.[1])]).filter((q) => !wd[q]))];
  for (let i = 0; i < want.length; i += 50) {
    const got = await curl([`${API}&ids=${want.slice(i, i + 50).join('%7C')}&props=labels%7Csitelinks`], (j) => j.entities);
    for (const [q, e] of Object.entries(got.entities)) wd[q] = keep(e);
    if (i % 500 === 0) { save(); console.log(`wikidata names: ${i}/${want.length}`); }
  }
  save();
};
await fetchNames();
// 2) GeoNames 没给编号、或给的编号不像是这座城市的（人口 20 万以上、别名一大堆，却没几种语言写它，多半指到了同名的行政区）：
//    先按 GeoNames 编号去 Wikidata 查；还不行再找英文维基百科的同名条目，坐标在 80 公里内才认
const odd = (c) => links(c.id) < 25 && (links(c.id) < 0 || c.pop >= 200000 || names.get(c.id).n >= 40 || c.code === 'PPLC');
const noQ = cand.filter((c) => odd(c) && !byGn[c.id]);
for (let i = 0; i < noQ.length; i += 250) {
  const part = noQ.slice(i, i + 250), q = `SELECT ?item ?gn WHERE { VALUES ?gn { ${part.map((c) => `"${c.id}"`).join(' ')} } ?item wdt:P1566 ?gn }`;
  const got = await curl(['-H', 'Accept: application/sparql-results+json', '--data-urlencode', 'query=' + q, 'https://query.wikidata.org/sparql'], (j) => j.results?.bindings);
  for (const c of part) byGn[c.id] = [];
  for (const b of got.results.bindings) byGn[b.gn.value].push(b.item.value.split('/').pop());
  console.log(`wikidata by GeoNames id: ${Math.min(i + 250, noQ.length)}/${noQ.length}`);
}
save();
await fetchNames();
const noQ2 = cand.filter((c) => odd(c) && byTitle[c.id] === undefined && (c.pop >= 200000 || names.get(c.id).n >= 40 || c.code === 'PPLC'));
for (let i = 0; i < noQ2.length; i += 20) {
  const part = noQ2.slice(i, i + 20);
  const got = await curl([`${API}&sites=enwiki&titles=${part.map((c) => encodeURIComponent(c.n)).join('%7C')}&props=labels%7Csitelinks%7Cclaims`], (j) => j.entities);
  for (const c of part) byTitle[c.id] = null;
  for (const [q, e] of Object.entries(got.entities)) {
    const c = part.find((x) => x.n === e.sitelinks?.enwiki?.title), at = e.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
    if (c && at && km(c, { lat: at.latitude, lng: at.longitude }) < 80) { byTitle[c.id] = q; wd[q] = keep(e); }
  }
  console.log(`wikidata by title: ${Math.min(i + 20, noQ2.length)}/${noQ2.length}`);
}
save();
for (const [id, w] of names) w.q = qsOf(id).filter((q) => wd[q]).sort((a, b) => wd[b].s - wd[a].s)[0];
const t2s = OpenCC.Converter({ from: 't', to: 'cn' }), j2s = OpenCC.Converter({ from: 'jp', to: 'cn' });
// 中文名去掉「市」「省」这类后缀（剩下不到两个字的不去，比如「沙市」）
const CITY_TAIL = ['特别自治市', '特别市', '广域市', '直辖市', '都会区', '市', '县'], REGION_TAIL = ['特别行政区', '维吾尔自治区', '壮族自治区', '回族自治区', '特别自治市', '特别自治道', '特别市', '广域市', '自治区', '自治州', '地区', '大区', '省', '市', '州', '都', '府', '县', '道', '邦', '郡'];
const KEEP = new Set(['胡志明市', '北海道', '墨西哥城', '危地马拉城', '巴拿马城', '科威特城', '吉布提市', '乔治市']), FIX = { 东京都: '东京', 加地夫: '加的夫', 孔波斯特拉的圣地牙哥: '圣地亚哥-德孔波斯特拉', 奈良市: '奈良' };
const bare = (n, tails) => { if (FIX[n]) return FIX[n]; if (KEEP.has(n)) return n; const t = tails.find((x) => n.endsWith(x) && n.length - x.length >= 2); return t ? n.slice(0, -t.length) : n; };
const zhOf = (id, tails) => {
  const w = names.get(id), l = wd[w?.q]?.l || {};
  const k = ['zh-cn', 'zh-hans', 'zh-sg', 'zh', 'zh-hant', 'zh-tw'].find((x) => l[x] && /^[㐀-鿿·]{2,}$/.test(l[x]));
  if (k) return bare(t2s(l[k]), tails);
  // Wikidata 没有：从 GeoNames 的别名里挑。全转成简体后，「X」和「X市」成对出现的是正名（别称不会带后缀），再看分数，最后取短的
  if (!w?.zh.length) return null;
  const cc = ccOf.get(id), c = new Map();
  for (const [n, s] of w.zh) { const x = (cc === 'JP' ? j2s : t2s)(n); c.set(x, Math.max(c.get(x) || 0, s)); }
  const got = [...c.keys()].map((n) => { const b = bare(n, tails); return [b, c.get(n) + (b !== n ? (c.has(b) ? 30 : 0) : tails.some((t) => c.has(n + t)) ? 30 : 0)]; });
  const best = Math.max(...got.map((x) => x[1]));
  return [...new Set(got.filter((x) => x[1] >= best - 2).map((x) => x[0]))].sort((a, b) => a.length - b.length || a.localeCompare(b, 'zh'))[0];
};
const esOf = (id, en) => {
  const w = names.get(id), l = wd[w?.q]?.l?.es; if (l && /^[\p{L} .'’-]+$/u.test(l)) return l === en ? null : l;
  const c = w?.es || []; if (!c.length) return null; const n = c.sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0]; return n === en ? null : n;
};
// 名气：有多少种语言的维基百科写了它；查不到的按别名数折一半算
const fame = (c) => { const w = names.get(c.id); return wd[w.q]?.s ?? Math.round(w.n / 2); };
// 收哪些：人口 10 万以上的城市、各国首都，以及人不多但有名气的地方（5 万人以上要 50 种语言，更小的要 100 种，比如威尼斯）。
// 大城市的区和紧挨着的卫星城不收：30 公里内有一座人口是它 4 倍以上的城市，就算那座城市的一部分（自己就有名气的除外，比如奈良）。
// 中日港澳台查不到中文名的也不收：多半是区、镇，或者和别的条目重复了
const big = cand.filter((c) => c.pop >= 400000);
const DROP = new Set([2818067]); // 于特森：德国一个小镇，有人给它写了两百多种语言的条目，名气是虚的
const cities = cand.filter((c) => !DROP.has(c.id) && (c.code === 'PPLC' || ((c.pop >= 100000 || fame(c) >= 100 || (c.pop >= 50000 && fame(c) >= 50)) && (fame(c) >= 70 || !big.some((b) => b.pop >= 4 * c.pop && Math.abs(b.lat - c.lat) < 0.4 && km(b, c) < 30)))));
// ---------- 城市的气候和水土 ----------
// 气候分区图是一张 8 位、分块、PackBits 压缩的 TIFF，自己读，不用装别的库。格子约 9 公里一个；城市落在海里的格子上时，取 60 公里内最近的陆地格子
function readKoppen(file) {
  const b = fs.readFileSync(path.join(SRC, file)); if (b.toString('latin1', 0, 2) !== 'II') throw new Error('expected a little-endian TIFF');
  const ifd = b.readUInt32LE(4), n = b.readUInt16LE(ifd), tag = {};
  for (let i = 0; i < n; i++) { const o = ifd + 2 + 12 * i; tag[b.readUInt16LE(o)] = { type: b.readUInt16LE(o + 2), cnt: b.readUInt32LE(o + 4), at: o + 8 }; }
  const one = (t) => (tag[t].type === 3 ? b.readUInt16LE(tag[t].at) : b.readUInt32LE(tag[t].at));
  const many = (t) => { const p = b.readUInt32LE(tag[t].at); return Array.from({ length: tag[t].cnt }, (_, i) => b.readUInt32LE(p + 4 * i)); };
  const W = one(256), H = one(257), tw = one(322), th = one(323), offs = many(324), lens = many(325), grid = new Uint8Array(W * H), across = Math.ceil(W / tw);
  offs.forEach((off, ti) => {
    const tile = new Uint8Array(tw * th), end = off + lens[ti]; let o = 0, i = off;
    while (i < end && o < tile.length) { const c = b.readInt8(i++); if (c >= 0) { for (let k = 0; k <= c; k++) tile[o++] = b[i++]; } else if (c !== -128) { const v = b[i++]; for (let k = 0; k < 1 - c; k++) tile[o++] = v; } }
    const tx = (ti % across) * tw, ty = Math.floor(ti / across) * th;
    for (let y = 0; y < th && ty + y < H; y++) for (let x = 0; x < tw && tx + x < W; x++) grid[(ty + y) * W + tx + x] = tile[y * tw + x];
  });
  return (lat, lng) => {
    const cx = Math.min(W - 1, Math.floor(((lng + 180) / 360) * W)), cy = Math.min(H - 1, Math.floor(((90 - lat) / 180) * H));
    for (let r = 0; r <= 7; r++) { let best = 0, bd = 1e9; for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) { if (y < 0 || y >= H) continue; const v = grid[y * W + ((x + W) % W)], d = (x - cx) ** 2 + (y - cy) ** 2; if (v && d < bd) { bd = d; best = v; } } if (best) return best; }
    return 0;
  };
}
const koppen = readKoppen('Beck_KG_V1_present_0p083.tif');
// 离一组折线（海岸、湖岸、大河）最近多少公里：线段按 1 度一格存，只量周围两格以内的，更远的算 999
const lineIndex = (list) => { const cells = new Map(); for (const l of list) for (let i = 0; i < l.length - 1; i++) { const k = `${Math.floor(l[i][0])},${Math.floor(l[i][1])}`; (cells.get(k) || cells.set(k, []).get(k)).push(l[i][0], l[i][1], l[i + 1][0], l[i + 1][1]); } return cells; };
const nearest = (cells, lat, lng) => {
  const kx = 111.32 * Math.cos(lat * Math.PI / 180), ky = 110.57; let best = 999;
  for (let cx = Math.floor(lng) - 2; cx <= Math.floor(lng) + 2; cx++) for (let cy = Math.floor(lat) - 2; cy <= Math.floor(lat) + 2; cy++) {
    const a = cells.get(`${cx},${cy}`); if (!a) continue;
    for (let i = 0; i < a.length; i += 4) { const x1 = (a[i] - lng) * kx, y1 = (a[i + 1] - lat) * ky, dx = (a[i + 2] - lng) * kx - x1, dy = (a[i + 3] - lat) * ky - y1, t = Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy || 1e-9))), d = Math.hypot(x1 + t * dx, y1 + t * dy); if (d < best) best = d; }
  }
  return best;
};
const coast = lineIndex(rings('ne_50m_land.geojson')), shore = lineIndex(rings('ne_50m_lakes.geojson'));
// 大河：Natural Earth 给每条河标了大小（scalerank），7 以内的算（长江、尼罗河、塞纳河、泰晤士河都在内）
const bigRivers = lineIndex(JSON.parse(fs.readFileSync(path.join(SRC, 'ne_10m_rivers_lake_centerlines.geojson'), 'utf8')).features.filter((f) => f.geometry && f.properties.scalerank <= 7).flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates)));
const nature = (c) => { const sea = Math.round(nearest(coast, c.lat, c.lng)); return { k: koppen(c.lat, c.lng), h: Math.round(c.h), ...(sea <= 60 ? { sea } : {}), ...(nearest(shore, c.lat, c.lng) <= 12 ? { lake: 1 } : {}), ...(nearest(bigRivers, c.lat, c.lng) <= 8 ? { river: 1 } : {}) }; };
const places = cities.map((c) => {
  const a = admin1[`${c.cc}.${c.a1}`], zh = zhOf(c.id, CITY_TAIL), es = esOf(c.id, c.n), rz = a ? zhOf(a[1], REGION_TAIL) : null;
  return { id: c.id, n: c.n, ...(zh ? { zh } : {}), ...(es ? { es } : {}), cc: c.cc, ...(a ? { r: a[0] } : {}), ...(rz ? { rz } : {}), lat: +c.lat.toFixed(3), lng: +c.lng.toFixed(3), pop: c.pop, f: fame(c), ...(c.code === 'PPLC' ? { cap: 1 } : {}), ...nature(c), tz: c.tz };
}).filter((p) => p.zh || !HAN.has(p.cc));
// 时区 → 这个时区里人最多的城市：第一次打开地图时，按浏览器时区猜出发城市
const zone = {}; for (const p of places) { zone[p.tz] ??= p.id; delete p.tz; }
fs.writeFileSync(path.join(ROOT, 'server/places.json'), '{"zone":' + JSON.stringify(zone) + ',\n"places":[\n' + places.map((p) => JSON.stringify(p)).join(',\n') + '\n]}\n');
console.log(`places.json: ${places.length} places, ${places.filter((p) => p.zh).length} with a Chinese name, ${places.filter((p) => p.es).length} with a Spanish name, ${Object.keys(zone).length} time zones`);
