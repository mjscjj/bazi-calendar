// 旺运地图：从出发城市看，旺运方位上有哪些地方值得去。
// 方位按恒向线算（一路朝同一个罗盘方向走）：这样「正东」就是地图上水平向右，和人看地图的直觉一致
// （按大圆算的话，从上海看洛杉矶是东北偏北，谁都不会这么想）。页面用墨卡托投影画，恒向线在上面是直线，
// 所以画出来的扇形正好框住挑出来的地方。距离照常按大圆算。
// 城市表 places.json 由 scripts/make-map.mjs 生成。
import fs from 'node:fs';

const DATA = JSON.parse(fs.readFileSync(new URL('./places.json', import.meta.url), 'utf8'));
export const PLACES = DATA.places;
// 知名城市的「气质」：人在那里过的是什么日子（city-life.json，人工标注：城市 id → [名字, 气质…]）
const LIFE = JSON.parse(fs.readFileSync(new URL('./city-life.json', import.meta.url), 'utf8'));
const BY_ID = new Map(PLACES.map((p) => [p.id, p]));
export const placeById = (id) => BY_ID.get(Number(id)) || null;
// 没选过出发城市的人：按浏览器时区猜（这个时区里人最多的城市）
export const placeForZone = (tz) => (tz && Object.hasOwn(DATA.zone, tz) ? placeById(DATA.zone[tz]) : null);

// 选城市时先列出来的几座：和用户时区同一个国家里最有名的，点一下就选好
export const bigCities = (tz, n = 8) => { const z = placeForZone(tz); return z ? PLACES.filter((p) => p.cc === z.cc).sort((a, b) => worth(b) - worth(a)).slice(0, n).map(brief) : []; };

// 幸运元素（木火土金水）→ 方位，度数从正北顺时针。土在中央，取东北和西南两头
export const DIRS = [[90], [180], [45, 225], [270], [0]];
export const HALF = 22.5; // 每个方位左右各 22.5 度，正好是八方里的一格
// 三档距离：周边（开车、火车能到）、短途（两三个小时的飞机）、远行。[名字, 最近, 最远, 挑出来的地方彼此至少隔多远]，单位公里
export const BANDS = [['near', 40, 400, 40], ['mid', 400, 2000, 200], ['far', 2000, 12000, 700]];

const RAD = Math.PI / 180;
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2));
const turn = (d) => ((d + 540) % 360) - 180; // 折到 -180..180
export function bearing(a, b) { return (Math.atan2(turn(b.lng - a.lng) * RAD, merc(b.lat) - merc(a.lat)) / RAD + 360) % 360; }
export function distance(a, b) {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
// 值不值得去：名气（多少种语言的维基百科写了它，200 封顶）为主，人口为辅
const worth = (p) => Math.min(p.f, 200) + 25 * Math.log10(Math.max(p.pop, 10000) / 100000);
const brief = (p) => ({ id: p.id, n: p.n, ...(p.zh ? { zh: p.zh } : {}), ...(p.es ? { es: p.es } : {}), cc: p.cc, ...(p.r ? { r: p.r } : {}), ...(p.rz ? { rz: p.rz } : {}), lat: p.lat, lng: p.lng });
export const placeOut = brief;

// ---------- 一座城市的元素 ----------
// 城市偏哪几个元素，先看它的气质，再看水土。
// 气质：现在在那里生活是什么样（金融、贸易、科技、文化…），只有知名城市标了（city-life.json）。标了的城市，气质占六成、水土占四成；
// 没标的只看水土。下面是每种气质 → 木火土金水各几分：钱和规则属金，流通往来属水，电与光、热闹属火，生长和学问属木，厚重安稳属土
const TRAITS = {
  finance: [0, 0, 0, 4, 1], trade: [0, 0, 0, 1, 3], tech: [0, 3, 0, 1, 0], industry: [0, 1, 0, 3, 0], energy: [0, 3, 0, 0, 0], culture: [3, 1, 0, 0, 0],
  capital: [0, 0, 3, 1, 0], heritage: [0, 0, 3, 0, 0], green: [3, 0, 0, 0, 1], show: [0, 3, 0, 0, 0], resort: [0, 1, 0, 0, 3], faith: [0, 2, 2, 0, 0],
};
const LIFE_SHARE = 0.6;
const GREEN = { rain: 3, monsoon: 2, humid: 2, oceanic: 2, spring: 2, savanna: 1, med: 1, conthot: 1, cont: 1, subarctic: 1 };
// 水土看四样实在的东西：气候、草木、地势、水（数据在 places.json 里：k 气候分区、h 海拔、sea / lake / river）。
// 气候按「五气」对：温润多绿属木、热属火、湿属土、燥属金、寒属水。下面是柯本 30 类气候 → [页面上说的那一类, 木火土金水各几分]
const CLIMATE = [null,
  ['rain', [2, 3, 2, 0, 1]], ['rain', [2, 3, 2, 0, 1]], ['savanna', [1, 4, 1, 1, 0]],
  ['hotdesert', [0, 3, 0, 4, 0]], ['colddesert', [0, 0, 1, 4, 1]], ['hotsteppe', [0, 3, 1, 3, 0]], ['coldsteppe', [0, 0, 2, 3, 1]],
  ['med', [2, 2, 0, 2, 0]], ['med', [3, 1, 0, 2, 0]], ['med', [2, 0, 0, 2, 1]],
  ['monsoon', [2, 2, 2, 0, 0]], ['spring', [3, 0, 2, 1, 0]], ['spring', [2, 0, 2, 1, 1]],
  ['humid', [2, 2, 2, 0, 1]], ['oceanic', [4, 0, 1, 0, 2]], ['oceanic', [2, 0, 1, 0, 3]],
  ['conthot', [1, 1, 1, 2, 2]], ['cont', [2, 0, 1, 1, 3]], ['subarctic', [1, 0, 0, 1, 5]], ['subarctic', [1, 0, 0, 1, 5]],
  ['conthot', [1, 1, 2, 1, 2]], ['cont', [2, 0, 1, 1, 3]], ['subarctic', [1, 0, 0, 1, 5]], ['subarctic', [1, 0, 0, 1, 5]],
  ['conthot', [2, 1, 2, 0, 2]], ['cont', [3, 0, 1, 0, 3]], ['subarctic', [2, 0, 0, 0, 5]], ['subarctic', [2, 0, 0, 0, 5]],
  ['polar', [0, 0, 0, 1, 5]], ['polar', [0, 0, 0, 1, 6]]];
// 返回 { els: 五个元素各占百分之几（加起来 100）, why: 每条理由 [哪一类, 具体是什么, 它添了哪几个元素（多的在前）, 海拔（只有地势带）] }，气质的理由（life）排在前面
export function cityElements(p) {
  const pts = [0, 0, 0, 0, 0], why = [];
  const add = (kind, key, give, n) => { give.forEach((v, e) => { pts[e] += v; }); why.push([kind, key, give.map((v, e) => [v, e]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).map((x) => x[1]), ...(n === undefined ? [] : [n])]); };
  // 气候分量最重（乘 1.5）；南北回归线之间日照足，再添两分火，纬度 30 以内添一分
  if (CLIMATE[p.k]) add('climate', CLIMATE[p.k][0], CLIMATE[p.k][1].map((v) => v * 1.5));
  if (Math.abs(p.lat) <= 23.5) add('sun', 'tropic', [0, 2, 0, 0, 0]); else if (Math.abs(p.lat) <= 30) add('sun', 'warm', [0, 1, 0, 0, 0]);
  // 草木：气候养得出多少绿（没有逐城的植被数据，按气候类型估）。雨林四季常绿添三分木，湿润温和的添两分，有旱季或寒冬的一分，荒漠、草原、极地没有
  const green = GREEN[CLIMATE[p.k]?.[0]] || 0;
  if (green) add('green', ['', 'some', 'leafy', 'lush'][green], [green, 0, 0, 0, 0]);
  // 水：海边（25 公里内）3 分、近海 1 分，大湖边、大河边各 2 分，合起来最多 4 分
  const sea = p.sea <= 25 ? 'sea' : p.sea <= 60 ? 'nearsea' : '', wet = (sea === 'sea' ? 3 : sea ? 1 : 0) + (p.lake ? 2 : 0) + (p.river ? 2 : 0);
  // 地势：高原（2500 米以上）金石气重，山城属土；不高也不靠水的内陆平原算一分土
  if (p.h >= 2500) add('land', 'plateau', [0, 0, 2, 3, 0], p.h); else if (p.h >= 1200) add('land', 'highland', [0, 0, 3, 1, 0], p.h); else if (p.h >= 400) add('land', 'hills', [0, 0, 2, 0, 0], p.h); else if (!wet) add('land', 'plain', [0, 0, 1, 0, 0]);
  if (wet) add('water', [sea, p.lake ? 'lake' : '', p.river ? 'river' : ''].filter(Boolean).join('+'), [0, 0, 0, 0, Math.min(wet, 4)]);
  // 气质：各项相加，和水土各自折成一份，再按六四合起来
  const traits = (LIFE[p.id] || []).slice(1).filter((k) => TRAITS[k]), life = [0, 0, 0, 0, 0], lifeWhy = [];
  for (const k of traits) { TRAITS[k].forEach((v, e) => { life[e] += v; }); lifeWhy.push(['life', k, TRAITS[k].map((v, e) => [v, e]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).map((x) => x[1])]); }
  const sum = pts.reduce((a, b) => a + b, 0) || 1, lifeSum = life.reduce((a, b) => a + b, 0), share = lifeSum ? LIFE_SHARE : 0;
  // 折成百分比：先各自取整，差的几个点补给小数部分最大的
  const exact = pts.map((v, e) => ((v / sum) * (1 - share) + (lifeSum ? (life[e] / lifeSum) * share : 0)) * 100), els = exact.map(Math.floor);
  for (const e of exact.map((v, i) => [v - els[i], i]).sort((a, b) => b[0] - a[0]).slice(0, 100 - els.reduce((a, b) => a + b, 0))) els[e[1]]++;
  return { els, why: [...lifeWhy, ...why], icon: iconOf(why) };
}
// 城市的代表景物（页面上画成图标，填它主要元素的颜色）：高原山城画山，极寒画雪，沙漠画沙丘，热带画椰树，
// 海边画浪，大河边画河，丘陵画丘，温润多绿的画树，其余画城
function iconOf(why) {
  const has = (kind, ...keys) => why.some((w) => w[0] === kind && keys.some((k) => w[1].split('+').includes(k)));
  if (has('land', 'plateau', 'highland')) return 'mountain';
  if (has('climate', 'polar', 'subarctic')) return 'snow';
  if (has('climate', 'hotdesert', 'colddesert')) return 'desert';
  if (has('climate', 'rain', 'savanna')) return 'palm';
  if (has('water', 'sea')) return 'wave';
  if (has('water', 'river', 'lake')) return 'river';
  if (has('land', 'hills')) return 'hill';
  if (has('climate', 'oceanic', 'spring', 'med', 'humid', 'monsoon')) return 'tree';
  return 'city';
}
const ELS = new Map(PLACES.map((p) => [p.id, cityElements(p)]));
export const dirsOf = (els) => els.flatMap((el, rank) => DIRS[el].map((deg) => ({ el, rank, deg })));
// 合不合一个人（0–100）：城市里每个元素的占比，对上幸运元素加分（第一个算足、第二个七成、第三个五成），对上不利的元素减七成；
// 落在旺运方位上再加几分（主方位 10、次方位 6）。全是第一幸运元素的城市接近满分，全是不利元素的垫底
// 每个元素在分数里的分量：第一幸运元素 1，第二 0.7，其余幸运的 0.5，不利的 -0.7，别的不算
const weightOf = (e, xi, ji) => { const i = xi.indexOf(e); return i === 0 ? 1 : i === 1 ? 0.7 : i >= 2 ? 0.5 : ji.includes(e) ? -0.7 : 0; };
const BASE = 52, SPAN = 75, dirBonus = (dir) => (dir ? (dir.rank ? 6 : 10) : 0);
const fitOf = (els, dir, xi, ji) => {
  let raw = 0;
  els.forEach((pct, e) => { raw += (pct / 100) * weightOf(e, xi, ji); });
  return Math.max(18, Math.min(99, Math.round(BASE + SPAN * raw + dirBonus(dir))));
};
// 分数是怎么加出来的，给页面一行行列出来：{ base 起步分, parts: [元素, 占比, 第几幸运元素（不利的是 -1）, 加减几分], dir 方位加分, total 加起来（封顶封底之前） }
// 各行取整后要正好加到 total，差的一两分补在分量最大的那一行
function fitSum(els, dir, xi, ji) {
  const rows = els.map((pct, e) => [e, pct, ji.includes(e) && !xi.includes(e) ? -1 : xi.indexOf(e), SPAN * (pct / 100) * weightOf(e, xi, ji)]).filter((r) => r[1] > 0 && r[3] !== 0).sort((a, b) => b[3] - a[3]);
  const bonus = dirBonus(dir), total = Math.round(BASE + rows.reduce((n, r) => n + r[3], 0) + bonus), parts = rows.map((r) => [r[0], r[1], r[2], Math.round(r[3])]);
  const off = total - BASE - bonus - parts.reduce((n, r) => n + r[3], 0);
  if (off && parts.length) parts.reduce((a, b) => (Math.abs(b[3]) > Math.abs(a[3]) ? b : a))[3] += off;
  return { base: BASE, parts, dir: bonus, total };
}
// 一座城市对一个人的完整分析。home：出发城市；xi：幸运元素（按重要程度）；ji：不利的元素；dirs：旺运方位（dirsOf 给的）
export function cityMatch(p, home, xi, ji, dirs) {
  const { els, why, icon } = ELS.get(p.id), away = home.id !== p.id, km = away ? distance(home, p) : 0, deg = away ? bearing(home, p) : 0;
  const dir = (km >= BANDS[0][1] && dirs.find((d) => Math.abs(turn(deg - d.deg)) <= HALF)) || null;
  // 占 15% 以上的元素里，哪些对这个人是幸运的（带上是第几幸运元素）、哪些是不利的：页面用来说明分数怎么来的
  const big = els.map((pct, e) => [e, pct]).filter((x) => x[1] >= 15).sort((a, b) => b[1] - a[1]);
  return {
    ...brief(p), els, icon, why, km: Math.round(km), deg: Math.round(deg), dir, score: fitOf(els, dir, xi, ji), sum: fitSum(els, dir, xi, ji),
    good: big.filter((x) => xi.includes(x[0])).map((x) => [...x, xi.indexOf(x[0])]), bad: big.filter((x) => ji.includes(x[0])),
  };
}
// 页面上「试试这些」的城市：大家都知道、气候水土又各不相同的几座
export const IDEAS = [1850147, 2988507, 5128581, 2643743, 1880252, 2147714, 292223, 3413829, 1609350, 5368361, 3128760, 1819729].map((id) => BY_ID.get(id)).filter(Boolean);
// 没开通的人看别的城市：元素和理由照给，合不合（分数、哪些幸运哪些不利）不给
export const matchTeaser = ({ score, sum, good, bad, ...rest }) => ({ ...rest, locked: true });

// 战乱或多国劝阻前往的国家（2026-12 定，局势变了就改这里）：不推荐去住、去玩。住在本国的人照常推荐本国的；自己搜、自己加也照常能看
const RISKY = new Set('AF BF BY CD CF HT IQ IR KP LB LY ML MM NE PK PS RU SD SO SS SY TD UA VE YE'.split(' '));
export const advisable = (p, home) => !RISKY.has(p.cc) || p.cc === home.cc;

// els：幸运元素，按重要程度排（第一个是主方位，第二个是次方位）。
// 挑地方。每一档里主方位挑 4 个、次方位挑 3 个；元素有两个方位的（土）两头轮着挑。挑的时候彼此隔开、远行每个国家最多两个，免得挤在一处。
// 人口不到 2 万的不推荐（表里有些是很小的首府，只为了能被选作出发城市）；看中文的人，没有中文名的地方往后排（多半没听说过）
// 同样名气的地方，和这个人更合的排前面（分数每高 1 分，顶 0.8 分名气）
export function luckyPlaces(home, els, { lang = '', xi = els, ji = [] } = {}) {
  const zh = String(lang).startsWith('zh');
  const dirs = dirsOf(els);
  const pool = BANDS.map(() => dirs.map(() => []));
  for (const p of PLACES) {
    if (p.id === home.id || p.pop < 20000 || !advisable(p, home)) continue;
    const km = distance(home, p), band = BANDS.findIndex((b) => km >= b[1] && km < b[2]);
    if (band < 0) continue;
    const deg = bearing(home, p), dir = dirs.findIndex((d) => Math.abs(turn(deg - d.deg)) <= HALF);
    if (dir >= 0) { const score = fitOf(ELS.get(p.id).els, dirs[dir], xi, ji); pool[band][dir].push({ p, km, deg, score, s: worth(p) + (score - 60) * 0.8 - (zh && !p.zh ? 60 : 0) }); }
  }
  const bands = BANDS.map(([key, min, max, gap], b) => {
    const picked = [], perCountry = {};
    // 和这个人明显不合的（40 分以下）排到最后：同一个方向上还有别的地方可挑时，不推荐它们
    for (const q of pool[b]) q.sort((x, y) => (x.score < 40) - (y.score < 40) || y.s - x.s);
    els.forEach((el, rank) => {
      const mine = dirs.map((d, i) => (d.el === el && d.rank === rank ? i : -1)).filter((i) => i >= 0), at = mine.map(() => 0);
      for (let left = rank ? 3 : 4, idle = 0, k = 0; left > 0 && idle < mine.length; k = (k + 1) % mine.length) {
        const list = pool[b][mine[k]];
        while (at[k] < list.length && (picked.some((x) => distance(x.p, list[at[k]].p) < gap) || (key === 'far' && perCountry[list[at[k]].p.cc] >= 2))) at[k]++;
        if (at[k] >= list.length) { idle++; continue; }
        const got = list[at[k]++]; idle = 0; left--;
        perCountry[got.p.cc] = (perCountry[got.p.cc] || 0) + 1;
        picked.push({ ...got, el, rank, dir: dirs[mine[k]].deg });
      }
    });
    return { key, min, max, places: picked.sort((x, y) => x.rank - y.rank || x.km - y.km).map((x) => ({ ...brief(x.p), km: Math.round(x.km), deg: Math.round(x.deg), el: x.el, rank: x.rank, dir: x.dir, w: Math.round(x.s), score: x.score, els: ELS.get(x.p.id).els })) };
  });
  return { dirs, bands };
}
// 没开通的人看到的：每档各有几个地方，外加一个完整的例子
export function teaser(bands) {
  // 例子取主方位上最值得去的那个：先看远行（页面默认打开的那一档），再看短途，最后周边
  const sample = [2, 1, 0].map((i) => bands[i].places.filter((p) => p.rank === 0).sort((a, b) => b.w - a.w)[0]).find(Boolean) || null;
  return {
    sample: sample && { ...sample, w: undefined },
    bands: bands.map((b) => ({ key: b.key, min: b.min, max: b.max, count: b.places.length })),
  };
}
// 城市指南：大家都知道的城市里，哪几座最合这个人（适合长住、旅行），哪几座最耗他（去了要多留意）。
// 只看城市本身的元素，不算方位（搬去住就不是「从这里往哪走」的事了）
const FAMOUS = PLACES.filter((p) => p.f >= 120 && p.pop >= 1000000);
export function cityGuide(home, xi, ji, lang = '') {
  const zh = String(lang).startsWith('zh');
  // 分数为主，名气和人口为辅：同样合的城市里，先说大家更熟的大城市
  const known = (p) => Math.min(p.f, 250) * 0.14 + 10 * Math.log10(p.pop / 1e6);
  const all = FAMOUS.filter((p) => p.id !== home.id && (!zh || p.zh)).map((p) => { const score = fitOf(ELS.get(p.id).els, null, xi, ji); return { p, score, up: score + known(p), down: score - known(p) }; });
  // 适合的：幸运元素第一、第二、第三位各推荐一座，挑以这个元素为主的城市里最合、大家又最熟的；每座带上是冲哪个元素来的（el）
  const top = (p) => { const e = ELS.get(p.id).els; return e.indexOf(Math.max(...e)); }, live = [];
  for (const el of xi.slice(0, 3)) {
    const x = all.filter((a) => advisable(a.p, home) && top(a.p) === el && a.score >= 52 && !live.some((l) => l.id === a.p.id)).sort((a, b) => b.up - a.up)[0];
    if (x) live.push({ ...cityMatch(x.p, home, xi, ji, []), el });
  }
  // 要留意的三座：本国先挑一座（常去的多半在国内），国外每个国家最多一座，最耗人的排前面
  const worst = all.filter((x) => x.score < 50).sort((a, b) => a.down - b.down), care = worst.filter((x) => x.p.cc === home.cc).slice(0, 1), per = {};
  for (const x of worst) { if (care.length >= 3) break; if (x.p.cc === home.cc || per[x.p.cc]) continue; per[x.p.cc] = 1; care.push(x); }
  return { live, care: care.map((x) => cityMatch(x.p, home, xi, ji, [])).sort((a, b) => a.score - b.score) };
}

// 选出发城市时的搜索：英文、中文、西语名都认，不分大小写和重音；名字开头对上的排前面，再按名气
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const KEYS = PLACES.map((p) => [fold(p.n), p.zh || '', fold(p.es)]);
export function searchPlaces(q, limit = 8) {
  const raw = String(q || '').trim().slice(0, 40), k = fold(raw);
  if (!k) return [];
  const hits = [];
  for (let i = 0; i < PLACES.length; i++) {
    const [n, zh, es] = KEYS[i];
    const at = Math.min(...[n.indexOf(k), zh ? zh.indexOf(raw) : -1, es ? es.indexOf(k) : -1].map((x) => (x < 0 ? 99 : x)));
    if (at < 99) hits.push([at ? 1 : 0, -worth(PLACES[i]), PLACES[i]]);
  }
  return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, limit).map((h) => brief(h[2]));
}
