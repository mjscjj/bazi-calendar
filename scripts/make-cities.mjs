// 美国版出生地：全球国家 → 城市。数据来自 GeoNames（CC BY 4.0，https://www.geonames.org/）。
// 用法：下载 cities15000.zip（解压）、admin1CodesASCII.txt、countryInfo.txt 到同一个目录，然后
//   node scripts/make-cities.mjs <那个目录>
// 产出：public/us/geo/countries.json（有哪些国家、各几座城）、public/us/geo/<CC>.json（每国城市，按人口排）、
//      public/us/geo/zh.json（中日港澳台城市的中文名，设置页显示用）、server/cities-world.json（服务端校验用：名字 → 经度、时区）。
// 每国收人口 10 万以上的城市，人少的国家至少收前 12 座和首都。旧版 85 座城市的名字原样保留（老用户存的就是这些名字）。
import fs from 'node:fs';
import path from 'node:path';

const SRC = process.argv[2];
if (!SRC) { console.error('usage: node scripts/make-cities.mjs <geonames dir>'); process.exit(1); }
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'public/us/geo');
const lines = (f) => fs.readFileSync(path.join(SRC, f), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));

const country = {}; // CC → English name
for (const l of lines('countryInfo.txt')) { const c = l.split('\t'); country[c[0]] = c[4]; }
const admin1 = {}; // CC.code → name
for (const l of lines('admin1CodesASCII.txt')) { const c = l.split('\t'); admin1[c[0]] = c[2]; }
const ZH = new Set(['CN', 'TW', 'HK', 'MO', 'JP']);
// 中文名：GeoNames 的别名里混着简称（沪）和别称（天府），优先取「X」且别名里也有「X市/都/府/县」的，其次去掉「市」
const cjk = (alts) => {
  const c = alts.filter((a) => /^[㐀-鿿]{2,}$/.test(a)), has = new Set(c);
  const paired = c.filter((x) => ['市', '都', '府', '县', '縣'].some((t) => has.has(x + t))).sort((a, b) => a.length - b.length)[0];
  if (paired) return paired;
  const shi = c.find((x) => x.endsWith('市') && x.length > 2);
  return shi ? shi.slice(0, -1) : c.sort((a, b) => a.length - b.length)[0] || null;
};
const all = lines('cities15000.txt').map((l) => {
  const c = l.split('\t');
  return { id: +c[0], city: c[1], ascii: c[2], alts: c[3] ? c[3].split(',') : [], lat: +c[4], lng: +c[5], code: c[7], cc: c[8], a1: c[10], pop: +c[14], tz: c[17] };
}).filter((c) => c.tz && country[c.cc] && !['PPLX', 'PPLH', 'PPLQ', 'PPLW'].includes(c.code) // 城区、历史上的、废弃的不收
  && !(c.cc === 'US' && c.a1 === 'NY' && ['Brooklyn', 'Queens', 'Manhattan', 'The Bronx', 'Bronx', 'Staten Island'].includes(c.city))); // 纽约的区，选 New York 就行
const byCc = {};
for (const c of all) (byCc[c.cc] ||= []).push(c);
const keep = {};
for (const [cc, list] of Object.entries(byCc)) {
  list.sort((a, b) => b.pop - a.pop);
  keep[cc] = list.filter((c, i) => c.pop >= 100000 || i < 12 || c.code === 'PPLC');
}

// 旧名字：美国「City, ST」，其他「City, Country」或单名
const LEGACY = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/us/cities.json'), 'utf8'));
const SUFFIX = { UK: 'GB', UAE: 'AE', 'South Korea': 'KR', Taiwan: 'TW', Vietnam: 'VN', 'South Africa': 'ZA', 'New Zealand': 'NZ', Netherlands: 'NL' };
const legacyCc = (n) => { const [city, tail] = n.split(/, (?=[^,]+$)/); if (!tail) return [n, { 'Hong Kong': 'HK', Singapore: 'SG' }[n]]; if (/^[A-Z]{2}$/.test(tail) && tail !== 'UK') return [city, 'US', tail]; return [city, SUFFIX[tail] || Object.keys(country).find((k) => country[k] === tail)]; };
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^st\.? /, 'saint ').replace(/[^a-z ]/g, '');
const named = new Map();
for (const L of LEGACY) {
  const [city, cc, st] = legacyCc(L.name);
  if (!cc) throw new Error('no country for ' + L.name);
  const pool = (byCc[cc] || []).filter((c) => !st || c.a1 === st);
  const want = norm(city);
  const hit = pool.filter((c) => [c.city, c.ascii, ...c.alts].some((a) => { const x = norm(a); return x === want || x === want + ' city'; }))
    .sort((a, b) => Math.abs(a.lng - L.lng) - Math.abs(b.lng - L.lng) || b.pop - a.pop)[0];
  if (hit && Math.abs(hit.lng - L.lng) < 1) {
    named.set(hit.id, L.name);
    if (!keep[cc].includes(hit)) keep[cc].push(hit);
  } else {
    console.warn('legacy kept as is:', L.name);
    keep[cc].push({ id: -keep[cc].length, city, ascii: city, alts: [], lng: L.lng, cc, a1: st || '', pop: 1e9, tz: L.tz, legacy: L.name });
  }
}

const world = [], zhNames = {}, countries = [];
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (/^[A-Z]{2}\.json$/.test(f)) fs.unlinkSync(path.join(OUT, f));
for (const [cc, list] of Object.entries(keep).sort()) {
  list.sort((a, b) => b.pop - a.pop);
  const seen = new Map();
  for (const c of list) { const k = c.ascii || c.city; seen.set(k, (seen.get(k) || 0) + 1); }
  const out = list.map((c) => {
    const region = cc === 'US' ? c.a1 : admin1[`${cc}.${c.a1}`] || '';
    const base = c.legacy || named.get(c.id) || (cc === 'US' ? `${c.city}, ${c.a1}` : seen.get(c.ascii || c.city) > 1 && region ? `${c.city}, ${region}, ${country[cc]}` : `${c.city}, ${country[cc]}`);
    const zh = ZH.has(cc) ? cjk(c.alts) : null;
    return { name: base, city: c.city, region: region && region !== c.city ? region : '', zh: zh || undefined, lng: Math.round(c.lng * 1000) / 1000, tz: c.tz, alt: c.ascii && c.ascii !== c.city ? c.ascii : undefined };
  });
  // 同名去重（极少数）
  const names = new Set();
  for (const o of out) { let n = o.name, i = 2; while (names.has(n)) n = `${o.name} (${i++})`; o.name = n; names.add(n); }
  fs.writeFileSync(path.join(OUT, `${cc}.json`), JSON.stringify(out));
  countries.push({ cc, n: out.length, en: country[cc] });
  for (const o of out) { world.push({ name: o.name, lng: o.lng, tz: o.tz }); if (o.zh) zhNames[o.name] = o.zh; }
}
fs.writeFileSync(path.join(OUT, 'countries.json'), JSON.stringify(countries));
fs.writeFileSync(path.join(OUT, 'zh.json'), JSON.stringify(zhNames));
fs.writeFileSync(path.join(ROOT, 'server/cities-world.json'), JSON.stringify(world));
console.log(`${countries.length} countries, ${world.length} cities, ${Object.keys(zhNames).length} Chinese names`);
