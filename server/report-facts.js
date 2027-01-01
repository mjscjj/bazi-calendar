// 年运报告的底稿：全部由历法引擎算出，写稿的模型只许照用。factsOf 返回 { facts（给模型看，按语言写标签）, page（页面排版用，和语言无关） }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chart, dayOut, shishen, isChong } from './engine.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => JSON.parse(fs.readFileSync(path.join(HERE, f), 'utf8'));
const G = '甲乙丙丁戊己庚辛壬癸', Z = '子丑寅卯辰巳午未申酉戌亥', WX = '木火土金水', EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
const HIDE = { 子: '癸', 丑: '己癸辛', 寅: '甲丙戊', 卯: '乙', 辰: '戊乙癸', 巳: '丙戊庚', 午: '丁己', 未: '己丁乙', 申: '庚壬戊', 酉: '辛', 戌: '戊辛丁', 亥: '壬甲' };
const HE = { 子: '丑', 丑: '子', 寅: '亥', 亥: '寅', 卯: '戌', 戌: '卯', 辰: '酉', 酉: '辰', 巳: '申', 申: '巳', 午: '未', 未: '午' };
const HAI = { 子: '未', 未: '子', 丑: '午', 午: '丑', 寅: '巳', 巳: '寅', 卯: '辰', 辰: '卯', 申: '亥', 亥: '申', 酉: '戌', 戌: '酉' };
const XING = new Set(['寅巳', '巳申', '申寅', '巳寅', '申巳', '寅申', '丑戌', '戌未', '未丑', '戌丑', '未戌', '丑未', '子卯', '卯子', '辰辰', '午午', '酉酉', '亥亥']);
const TRI = [['申子辰', 4], ['亥卯未', 0], ['寅午戌', 1], ['巳酉丑', 3], ['亥子丑', 4], ['寅卯辰', 0], ['巳午未', 1], ['申酉戌', 3]]; // 前四个三合，后四个三会
const HUA = { 甲: '己', 己: '甲', 乙: '庚', 庚: '乙', 丙: '辛', 辛: '丙', 丁: '壬', 壬: '丁', 戊: '癸', 癸: '戊' };
const gw = (g) => G.indexOf(g) >> 1;
export const yearGz = (y) => G[(((y - 4) % 10) + 10) % 10] + Z[(((y - 4) % 12) + 12) % 12];

// 旺弱的复核：按《滴天髓阐微》里写明强弱的 272 个命例拟合（约八成一致）；没有时辰就不复核
const W = [0.9774, 0.4917, 1.4559, 0.9116, 0.0072, 0.2017, 1.3043, 0.439, 1.7285, 1.0807, 1.6572, 1.3384, 1.4336, 1.1974, 0.131, 0.6631, 0.2716, 0.3838, 0.9019, -3.3891];
function second(c) {
  if (c.pillars.length !== 4 || W.length !== 20) return null;
  const me = gw(c.dm), mo = (me + 4) % 5, p = c.pillars, v = [];
  for (const i of [0, 1, 3]) v.push(+(gw(p[i][0]) === me), +(gw(p[i][0]) === mo));
  for (let i = 0; i < 4; i++) { const q = gw(HIDE[p[i][1]][0]); v.push(+(q === me), +(q === mo)); }
  for (let i = 0; i < 4; i++) v.push([...HIDE[p[i][1]]].slice(1).reduce((a, g, j) => a + ([me, mo].includes(gw(g)) ? [0.5, 0.3][j] : 0), 0));
  const zs = p.map((x) => x[1]).join('');
  v.push(TRI.filter(([t]) => [...t].every((z) => zs.includes(z))).reduce((a, [, e]) => a + ([me, mo].includes(e) ? 1 : -1), 0), 1);
  return 1 / (1 + Math.exp(-v.reduce((a, x, i) => a + x * W[i], 0)));
}

// 好日子能用来做什么：键 → [挑日子里的事项, 1 工作日 / 0 周末和周五 / 2 都行]
const PICK = read('../content/pick.json').types, T = (n) => PICK.find((t) => t.name === n);
export const USES = { meet: ['面试', 1], deal: ['签约', 1], launch: ['发布', 1], people: ['约会', 0], travel: ['出行', 2], move: ['搬家', 0] };
export const USE_NAME = {
  zh: { meet: '面试汇报', deal: '谈判签约', launch: '发布开新', people: '约会见家人', travel: '出行', move: '搬家' },
  en: { meet: 'interview or presentation', deal: 'negotiate or sign', launch: 'launch or start', people: 'date or see family', travel: 'travel', move: 'move house' },
};
const C = { zh: read('../public/us/content.zh.json'), en: read('../public/us/content.json') };

export function factsOf(birth, year, lang = 'en') {
  const zh = lang === 'zh' || lang === 'zh-Hant', k = zh ? 'zh' : 'en', ct = C[k], c = chart(birth, null, 'v1'), c4 = c.pillars.length === 4;
  const pil = (gz) => C.en.pillars.find((p) => p.cn === gz), animal = (z) => C.en.pillars.find((p) => p.cn[1] === z).animal;
  const pos = zh ? ['年', '月', '日', '时'] : ['year', 'month', 'day', 'hour'];
  const god = (g) => (zh ? shishen(c.dm, g) : `${C.en.tenGods[shishen(c.dm, g)][1]} (${C.en.tenGods[shishen(c.dm, g)][0].toLowerCase()})`);
  const el = (g) => (zh ? g : `${G.indexOf(g) % 2 ? 'Yin' : 'Yang'} ${EL[gw(g)]}`), br = (z) => (zh ? z : animal(z));
  const info = (gz, self) => (zh ? { 干支: gz, 天干: `${gz[0]}=${self ? '日主' : god(gz[0])}`, 地支: `${gz[1]}（${[...HIDE[gz[1]]].map((g) => g + god(g)).join('、')}）` }
    : { sign: `${el(gz[0])} ${br(gz[1])}`, stem: `${el(gz[0])} = ${self ? 'you (day master)' : god(gz[0])}`, branch: `${br(gz[1])} (holds ${[...HIDE[gz[1]]].map((g) => `${el(g)} = ${god(g)}`).join(', ')})` });
  const rel = (gz, yz) => {
    const r = [], zs = [...c.pillars.map((p, i) => [p[1], zh ? `${pos[i]}支${p[1]}` : `the ${pos[i]} branch (${br(p[1])})`]), ...(yz ? [[yz, zh ? `流年支${yz}` : `the year’s branch (${br(yz)})`]] : [])], me = br(gz[1]);
    for (const [z, n] of zs) {
      if (isChong(gz[1], z)) r.push(zh ? `${me}冲${n}` : `${me} clashes with ${n}`);
      if (HE[gz[1]] === z) r.push(zh ? `${me}合${n}` : `${me} combines with ${n}`);
      if (HAI[gz[1]] === z) r.push(zh ? `${me}害${n}` : `${me} harms ${n}`);
      if (XING.has(gz[1] + z)) r.push(zh ? `${me}刑${n}` : `${me} punishes (rubs against) ${n}`);
    }
    const set = new Set(zs.map((x) => x[0]));
    TRI.forEach(([t, e], i) => { if (t.includes(gz[1]) && [...t].every((z) => z === gz[1] || set.has(z))) r.push(zh ? `凑齐${t}${i < 4 ? '三合' : '三会'}${WX[e]}${i < 4 ? '局' : ''}` : `${[...t].map(br).join('-')} completes a full ${EL[e]} ${i < 4 ? 'trine' : 'season'}`); });
    if (HUA[gz[0]] === c.dm) r.push(zh ? `${gz[0]}合日主${c.dm}` : `its stem (${el(gz[0])}) combines with you (${el(c.dm)})`);
    return [...new Set(r)];
  };
  const wk = zh ? ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const days = [];
  for (let t = Date.UTC(year, 1, 5); t <= Date.UTC(year + 1, 1, 4); t += 864e5) {
    const D = new Date(t), x = dayOut(c, D.getUTCFullYear(), D.getUTCMonth() + 1, D.getUTCDate(), true), w = D.getUTCDay();
    const bad = isChong(x.gz[1], x.mgz[1]) || isChong(x.gz[1], x.ygz[1]) || x.chongDay || x.lunar.ji.includes('诸事不宜');
    const uses = bad ? [] : Object.entries(USES).filter(([, [n, wd]]) => { const q = T(n); return !x.lunar.ji.some((v) => q.ji.includes(v)) && !q.avoid.includes(x.ssG) && (wd === 1 ? w % 6 : wd === 0 ? !(w % 6) || w === 5 : true); })
      .map(([u, [n]]) => [u, x.lunar.yi.some((v) => T(n).yi.includes(v))]);
    const top = (a, b) => x.hours.filter((h) => h.i >= a && h.i <= b).sort((p, q) => q.score - p.score)[0].range;
    days.push({ d: D.toISOString().slice(0, 10), w, gz: x.gz, mgz: x.mgz, s: x.score, uses, work: top(5, 8), best: top(4, 10) });
  }
  const months = [];
  for (const x of days) { if (months.at(-1)?.gz !== x.mgz) months.push({ gz: x.mgz, d: [] }); months.at(-1).d.push(x); }
  const sum = c.force.reduce((a, b) => a + b, 0), share = c.force.map((f) => Math.round((f / sum) * 100)), prob = second(c);
  // 没填出生时间：十二个时辰各算一遍，看有几个和现在的旺弱一致。不稳的，页面会请人先补时间
  const hours = c4 ? null : Array.from({ length: 12 }, (_, i) => chart({ date: birth.date, time: `${String(i * 2).padStart(2, '0')}:00`, gender: birth.gender }, null, 'v1').strong === c.strong).filter(Boolean).length;
  const wx = (i) => (zh ? WX[i] : EL[i]), ys = yearGz(year), dy = birth.gender ? c.dayuns.filter((x) => x.endYear >= year - 12 && x.startYear <= year + 10) : [];
  const now = dy.find((x) => year >= x.startYear && year <= x.endYear);
  const mm = months.map((g) => {
    const lo = Math.min(...g.d.map((x) => x.s)), ok = g.d.filter((x) => x.uses.length).sort((a, b) => b.s - a.s).slice(0, 9).sort((a, b) => (a.d < b.d ? -1 : 1));
    return { gz: g.gz, from: g.d[0].d, to: g.d.at(-1).d, avg: +(g.d.reduce((a, x) => a + x.s, 0) / g.d.length).toFixed(1), low: g.d.find((x) => x.s === lo).d, ok };
  });
  const day = (x) => `${x.d} ${wk[x.w]} ${zh ? x.gz + ' ' : ''}${x.s} [${x.uses.map(([u, y]) => `${u}=${USE_NAME[k][u]}${y ? (zh ? '·黄历宜' : ' (almanac says yes)') : ''}`).join('; ')}]`;
  const L = (a, b) => (zh ? a : b);
  const facts = {
    [L('出生', 'birth')]: { date: birth.date, time: birth.time || null, gender: birth.gender || null, city: birth.city || null, [L('真太阳时', 'true_solar_time')]: c4 ? c.birth?.used || null : null },
    [L('八字', 'pillars')]: c.pillars.map((p, i) => ({ [L('柱', 'pillar')]: pos[i], ...info(p, i === 2) })),
    [L('日柱名', 'day_sign_name')]: ct.pillars.find((p) => p.cn === c.pillars[2]).name, [L('日主意象', 'day_master_image')]: Object.values(ct.stems).find((s) => s.cn === c.dm),
    [L('五行占比', 'elements')]: Object.fromEntries(share.map((n, i) => [wx(i), n + '%'])),
    [L('强弱', 'strength')]: { [L('结论', 'verdict')]: c.strong ? L('偏旺', 'strong') : L('偏弱', 'gentle (weak)'), [L('自身力量占比', 'own_side_share')]: Math.round(c.selfPct * 100) + '%',
      [L('两套算法一致', 'two_methods_agree')]: prob === null ? L(`没有出生时间。十二个时辰里有 ${hours} 个结论相同`, `no birth time; ${hours} of the 12 possible birth hours give the same verdict`) : (prob >= 0.5) === c.strong, ...(c.selfPct >= 0.85 || c.selfPct <= 0.1 ? { [L('注意', 'note')]: L('极端偏科的盘，各派看法不同，旺弱的结论别写太满', 'an extremely one-sided chart; schools read these differently, so be modest about what helps and what tires') } : {}), [L('喜', 'helps')]: c.xi.map(wx), [L('忌', 'tires')]: c.ji.map(wx) },
    [L('本命地支关系', 'within_the_chart')]: [...new Set(c.pillars.flatMap((p, i) => c.pillars.slice(i + 1).flatMap((q, j) => {
      const a = L(`${pos[i]}支${p[1]}`, `${pos[i]} ${br(p[1])}`), b = L(`${pos[i + 1 + j]}支${q[1]}`, `${pos[i + 1 + j]} ${br(q[1])}`), o = [];
      if (isChong(p[1], q[1])) o.push(`${a} ${L('冲', 'clashes with')} ${b}`); if (HE[p[1]] === q[1]) o.push(`${a} ${L('合', 'combines with')} ${b}`);
      if (HAI[p[1]] === q[1]) o.push(`${a} ${L('害', 'harms')} ${b}`); if (XING.has(p[1] + q[1])) o.push(`${a} ${L('刑', 'punishes')} ${b}`); return o; })))],
    [L('大运（十年一步）', 'decades')]: dy.length ? dy.map((x) => ({ ...info(x.gz), [L('起', 'from')]: x.startYear, [L('止', 'to')]: x.endYear, [L('关系', 'relations')]: rel(x.gz), [L('当前', 'current')]: x === now })) : L('没填性别，大运方向不定，全文不要提大运', 'sex at birth not given, so the decade is unknown: never mention decades'),
    [L('流年', 'the_year')]: { [L('年', 'year')]: year, ...info(ys), [L('关系', 'relations')]: rel(ys) },
    [L('过去八年', 'past_eight_years')]: Array.from({ length: 8 }, (_, i) => year - 8 + i).map((y) => ({ [L('年', 'year')]: y, [L('岁数', 'age')]: y - +birth.date.slice(0, 4), ...info(yearGz(y)), [L('关系', 'relations')]: rel(yearGz(y)) })),
    [L('十二个月', 'months')]: mm.map((m, i) => ({ n: i + 1, ...info(m.gz), from: m.from, to: m.to, [L('平均分', 'average')]: m.avg, [L('关系', 'relations')]: rel(m.gz, ys[1]), [L('候选好日子', 'candidate_days')]: m.ok.map(day) })),
  };
  const page = {
    year, pillars: c.pillars, dm: c.dm, slug: pil(c.pillars[2]).slug, strong: c.strong, agree: prob === null ? null : (prob >= 0.5) === c.strong, hour: c4, hours, solar: c4 ? c.birth?.used || null : null,
    elements: share.map((n, i) => [EL[i], n]), decade: now ? { gz: now.gz, slug: pil(now.gz).slug, from: now.startYear, to: now.endYear } : null,
    months: mm.map(({ ok, avg, ...m }) => ({ ...m, level: avg })), days: days.map((x) => [x.d, x.w, x.s, x.work, x.best]),
  };
  const uses = Object.fromEntries(days.map((x) => [x.d, x.uses.map((u) => u[0])]));
  return { facts, page, uses };
}
