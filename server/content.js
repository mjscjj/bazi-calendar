// 内容库：能量卡、今日一句、幸运色、观音灵签。文案都在 content/ 目录，启动时加载并校验，缺字段直接启动失败。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { GAN, ZHI, WX, bornDay } from './engine.js';

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../content');
// 日柱插画放在 public/art/pillars/，和文案目录无关（测试会把 content 拷到别处）
const ART_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/art/pillars');
const JIAZI = Array.from({ length: 60 }, (_, i) => GAN[i % 10] + ZHI[i % 12]);
const TERM_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/art/terms');
const TERMS = ['立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至', '小寒', '大寒'];
const PAIR_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/us/art/nature-pairs');
// 两个日干的组合键：按天干顺序排，55 种（含同一日干）
const pairKey = (a, b) => (GAN.indexOf(a) <= GAN.indexOf(b) ? a + b : b + a);
const HE = ['甲己', '乙庚', '丙辛', '丁壬', '戊癸'];
const gwx = (g) => Math.floor(GAN.indexOf(g) / 2);
const XIANJI = ['家宅', '自身', '求财', '交易', '婚姻', '六甲', '行人', '田蚕', '六畜', '寻人', '公讼', '移徙', '失物', '疾病', '山坟'];
const TEN = ['正财', '偏财', '正官', '七杀', '正印', '偏印', '比肩', '劫财', '食神', '伤官'];

function need(cond, msg) { if (!cond) throw new Error(`[content] ${msg}`); }
const read = (dir, f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

export function loadContent(dir = DIR) {
  const cards = read(dir, 'energy-cards.json').cards;
  for (const g of GAN) {
    const c = cards[g];
    need(c, `能量卡缺少日干 ${g}`);
    for (const k of ['symbol', 'image', 'measure', 'en', 'intro', 'strong', 'weak']) need(typeof c[k] === 'string' && c[k], `能量卡 ${g} 缺少 ${k}`);
    need(Array.isArray(c.traits) && c.traits.length === 3, `能量卡 ${g} 需要三个性格词`);
  }
  // 日柱图鉴：60 个日柱各一张插画和一段白话（称号、介绍、身强一句、身弱一句）
  const pillars = read(dir, 'day-pillars.json').pillars;
  for (const gz of JIAZI) {
    const p = pillars?.[gz];
    need(p, `日柱图鉴缺少 ${gz}`);
    for (const k of ['name', 'tag', 'intro', 'strong', 'weak', 'art']) need(typeof p[k] === 'string' && p[k], `日柱图鉴 ${gz} 缺少 ${k}`);
    need(fs.existsSync(path.join(ART_DIR, p.art)), `日柱图鉴 ${gz} 的插画 public/art/pillars/${p.art} 不存在`);
  }
  // 两个人的画：55 种日干组合各一张画和画名，六种关系各一个标签和一句话
  const pairs = read(dir, 'pairs.json');
  for (let i = 0; i < 10; i++) for (let j = i; j < 10; j++) {
    const k = GAN[i] + GAN[j], p = pairs.pairs?.[k];
    need(p && p.name && p.art, `两个人的画缺少 ${k}`);
    need(fs.existsSync(path.join(PAIR_DIR, p.art)), `两个人的画 ${k} 的插画 public/us/art/nature-pairs/${p.art} 不存在`);
  }
  for (const k of ['合', '同', '我生', '生我', '我克', '克我']) need(pairs.kinds?.[k]?.tag && pairs.kinds[k].text?.includes('{me}'), `两个人的画缺少关系 ${k}`);
  // 二十四节气：每个节气一张画、一句话和当令的五行；对你说的一句按五行是不是你的幸运元素
  const solarTerms = read(dir, 'terms.json');
  for (const k of TERMS) {
    const t = solarTerms.terms?.[k];
    need(t && t.line && WX.includes(t.element) && t.art, `节气缺少 ${k}`);
    need(fs.existsSync(path.join(TERM_DIR, t.art)), `节气 ${k} 的插画 public/art/terms/${t.art} 不存在`);
  }
  for (const k of ['xi', 'ji', 'neutral']) need(solarTerms.mine?.[k]?.includes('{term}'), `节气缺少对你说的话 ${k}`);
  const line = read(dir, 'daily-line.json');
  for (const t of TEN) need(line.relations?.[t], `今日一句缺少十神 ${t}`);
  for (const k of [1, 2, 3, 4, 5]) need(Array.isArray(line.heads?.[k]) && line.heads[k].length, `今日一句缺少档位 ${k} 的行动话`);
  for (const k of [1, 2, 3, 4, 5]) need(line.draw_hints?.[k], `签的提示缺少档位 ${k}`);
  for (const k of [1, 2, 3, 4, 5]) need(Array.isArray(line.tomorrow?.[k]) && line.tomorrow[k].length && line.tomorrow[k].every((x) => typeof x === 'string' && x), `明天寄语缺少档位 ${k}`);
  const outfit = read(dir, 'outfit.json');
  for (const w of WX) {
    const e = outfit.elements?.[w];
    need(e && e.colors?.length >= 3 && e.colors.every((x) => x.name && /^#[0-9A-Fa-f]{6}$/.test(x.hex)) && e.accessories?.length && e.mood, `幸运色缺少五行 ${w}（至少 3 个颜色，每个要有名字和 #RRGGBB）`);
  }
  for (const k of ['follow', 'balance', 'neutral']) need(outfit.lines?.[k], `幸运色缺少文案 ${k}`);
  const lots = read(dir, 'lots.json').lots;
  need(Array.isArray(lots) && lots.length === 100, '观音灵签需要 100 签');
  lots.forEach((l, i) => {
    need(l.no === i + 1, `签号不连续：第 ${i + 1} 条是 ${l.no}`);
    need(l.grade && l.title && l.plain && l.keyword, `第 ${l.no} 签缺少字段`);
    need(Array.isArray(l.poem) && l.poem.length === 4, `第 ${l.no} 签的签诗不是四句`);
    need(Array.isArray(l.jieqian) && l.jieqian.length === 4 && l.jieqian.every((x) => typeof x === 'string' && x), `第 ${l.no} 签的解曰不是四句`);
    need(l.xianji && typeof l.xianji === 'object' && Object.keys(l.xianji).every((k) => XIANJI.includes(k)), `第 ${l.no} 签的仙机事项不对`);
  });
  // 解签分事：每类事对应几项仙机断语，断语定顺/平/缓
  const lotTopics = read(dir, 'lot-topics.json');
  need(['g', 'm', 'b'].every((k) => lotTopics.tones?.[k]), '分事解签缺少顺/平/缓的叫法');
  need(Array.isArray(lotTopics.topics) && lotTopics.topics.length, '分事解签缺少事项分类');
  for (const t of lotTopics.topics) {
    need(t.key && t.name && Array.isArray(t.items) && t.items.length && t.items.every((k) => XIANJI.includes(k)), `分事解签 ${t.key} 的仙机项不对`);
    need(Array.isArray(t.words) && t.words.length, `分事解签 ${t.key} 缺少关键词`);
    need([1, 2, 3, 4, 5].every((k) => t.advice?.[k]?.say && Array.isArray(t.advice[k].do) && t.advice[k].do.length), `分事解签 ${t.key} 缺少 1–5 星的说明和建议`);
  }
  need(new Set(lotTopics.topics.map((t) => t.key)).size === lotTopics.topics.length, '分事解签的 key 重复');
  need(lotTopics.missing?.text && ['上签', '中签', '下签'].every((g) => lotTopics.missing.grade?.[g] >= 1 && lotTopics.missing.grade[g] <= 5), '分事解签缺少签谱未载时的提示');
  need(['g', 'm', 'b'].every((k) => lotTopics.stars?.[k] >= 1 && lotTopics.stars[k] <= 5) && Array.isArray(lotTopics.stars.high) && Array.isArray(lotTopics.stars.low), '分事解签缺少星数规则');
  for (const [w, v] of Object.entries(lotTopics.words || {})) need(Array.isArray(v) && ['g', 'm', 'b'].includes(v[0]), `断语 ${w} 的语气不对`);
  for (const l of lots) for (const v of Object.values(l.xianji)) need(lotTopics.words[v], `第 ${l.no} 签的断语「${v}」没有收录到 lot-topics.json`);
  const pick = read(dir, 'pick.json');
  need(Array.isArray(pick.all_ji), '挑日子缺少 all_ji');
  need(Array.isArray(pick.types) && pick.types.length, '挑日子缺少事项');
  for (const t of pick.types) {
    need(t.name && t.char, '挑日子的事项缺少名字或单字');
    need(Array.isArray(t.ss) && t.ss.every((x) => TEN.includes(x)), `挑日子「${t.name}」的十神不对`);
    need(Array.isArray(t.avoid) && t.avoid.every((x) => TEN.includes(x)), `挑日子「${t.name}」的 avoid 十神不对`);
    need(Array.isArray(t.yi) && Array.isArray(t.ji), `挑日子「${t.name}」缺少宜忌词`);
    need(!t.tag || ['桃花', '驿马'].includes(t.tag), `挑日子「${t.name}」的 tag 只能是桃花或驿马`);
  }
  const ask = read(dir, 'ask.json');
  const TRI = ['乾', '兑', '离', '震', '巽', '坎', '艮', '坤'];
  for (const k of TRI) need(ask.trigrams?.[k]?.wx && ask.trigrams[k].lines?.length === 3, `问事缺少八卦 ${k}`);
  for (const u of TRI) for (const l of TRI) need(ask.hexagrams?.[u + l]?.name && ask.hexagrams[u + l].gist, `问事缺少卦 ${u}${l}`);
  need(Array.isArray(ask.categories) && ask.categories.length, '问事缺少方面');
  for (const x of ask.categories) need(!x.pick || pick.types.some((t) => t.name === x.pick), `问事方面「${x.name}」对应的挑日子事项不存在`);
  need(ask.refuse && ask.refuse_text && Array.isArray(ask.banned), '问事缺少 refuse、refuse_text 或 banned');
  const askPrompt = fs.readFileSync(path.join(dir, 'ask-prompt.md'), 'utf8');
  for (const k of ['question', 'ben', 'bian', 'tendency']) need(askPrompt.includes(`{{${k}}}`), `问事提示词缺少 {{${k}}}`);
  const fo = ask.follow;
  need(fo && [fo.max, fo.days, fo.review_days, fo.review_window].every((n) => Number.isInteger(n) && n >= 0), '问事缺少 follow 的 max、days、review_days 或 review_window');
  need(Array.isArray(fo.outcomes) && fo.outcomes.length && fo.outcomes.every((o) => /^[a-z]+$/.test(o.key || '') && o.text && o.hint), '问事回看的 outcomes 每条要有 key（小写字母）、text、hint');
  need(new Set(fo.outcomes.map((o) => o.key)).size === fo.outcomes.length, '问事回看的 outcomes 的 key 有重复');
  const askFollowPrompt = fs.readFileSync(path.join(dir, 'ask-follow-prompt.md'), 'utf8');
  for (const k of ['question', 'tendency', 'reading', 'history', 'follow']) need(askFollowPrompt.includes(`{{${k}}}`), `追问提示词缺少 {{${k}}}`);
  const moods = read(dir, 'moods.json');
  need(Number.isInteger(moods.max_per_day) && moods.max_per_day >= 1, '心情便签缺少 max_per_day');
  need(Number.isInteger(moods.note_max) && moods.note_max >= 10 && moods.note_max <= 200, '心情便签的 note_max 要在 10–200 之间');
  need(moods.colors?.some?.((c) => c.key === moods.event_color), '心情便签的 event_color 不在 colors 里');
  need(Array.isArray(moods.moods) && moods.moods.length >= 2, '心情便签至少要两种心情');
  for (const x of moods.moods) need(/^[a-z]+$/.test(x.key || '') && x.word && x.word.length <= 4 && x.char && x.char.length === 1 && [1, 2, 3, 4, 5].includes(x.score), `心情「${x.word || x.key}」要有 key（小写字母）、word（4 个字以内）、char（一个字）、score（1–5）`);
  need(Array.isArray(moods.colors) && moods.colors.length >= 2, '心情便签至少要两种颜色');
  need(!moods.tags || (Array.isArray(moods.tags) && moods.tags.every((t) => /^[a-z]+$/.test(t))), '心情便签的 tags 要是英文小写的 key');
  need(!moods.picks_max || (Number.isInteger(moods.picks_max) && moods.picks_max >= 1 && moods.picks_max <= 5), '心情便签的 picks_max 要在 1–5 之间');
  for (const x of moods.moods) need(moods.colors.some((c) => c.key === x.color), `心情「${x.key}」的颜色不在 colors 里`);
  for (const x of moods.colors) need(/^[a-z]+$/.test(x.key || '') && x.name && /^#[0-9A-Fa-f]{6}$/.test(x.light || '') && /^#[0-9A-Fa-f]{6}$/.test(x.dark || ''), `便签颜色「${x.name || x.key}」要有 key、name、light、dark（#RRGGBB）`);
  for (const x of moods.moods) need(moods.colors.some((c) => c.key === x.color), `心情「${x.word}」的默认颜色 ${x.color} 不在 colors 里`);
  for (const list of [moods.moods, moods.colors]) need(new Set(list.map((x) => x.key)).size === list.length, '心情便签的 key 有重复');
  const jiao = read(dir, 'jiao.json');
  need(Number.isInteger(jiao.max_tries) && jiao.max_tries >= 1 && Number.isInteger(jiao.max_rounds) && jiao.max_rounds >= 1 && jiao.intro && jiao.drawn && jiao.rules && jiao.give_up && jiao.reask && jiao.rounds_out && Array.isArray(jiao.steps) && jiao.steps.length === 4, '掷筊缺少 max_tries、max_rounds、steps（四步）、intro、drawn、rules、reask、give_up 或 rounds_out');
  for (const k of ['sheng', 'xiao', 'yin']) need(jiao.results?.[k]?.name && jiao.results[k].face && jiao.results[k].text, `掷筊缺少结果 ${k} 的 name、face、text`);
  const luck = read(dir, 'luck.json');
  const dz = luck.deeds || {};
  need(Number.isInteger(dz.per_amulet) && dz.per_amulet >= 1 && Number.isInteger(dz.daily_max) && dz.daily_max >= 1 && Number.isInteger(dz.max_len) && dz.max_len >= 10, '转运御守缺少 deeds 的 per_amulet、daily_max 或 max_len');
  need(Array.isArray(dz.examples) && dz.examples.length, '转运御守缺少善行例子 examples');
  need(Number.isInteger(luck.energy?.per_amulet_minutes) && luck.energy.per_amulet_minutes >= 1 && Number.isInteger(luck.energy?.release_minutes) && luck.energy.release_minutes >= 0, '转运御守缺少 energy 的 per_amulet_minutes 或 release_minutes');
  const rl = luck.release || {};
  need(rl.intro && rl.topic?.title && rl.before?.title && rl.after?.title && rl.again && rl.done && rl.note && Number.isInteger(rl.max_rounds), '释放练习的文字不全（intro、topic、before、after、again、done、note、max_rounds）');
  need(Array.isArray(rl.steps) && rl.steps.length && rl.steps.every((x) => x.title && x.text && (x.wait || (Array.isArray(x.choices) && x.choices.length))), '释放练习的每一步要有 title、text，和 wait 或 choices');
  const amulets = read(dir, 'amulets.json');
  need(Array.isArray(amulets.wishes) && amulets.wishes.every((w) => w.name && w.text && w.char), '御守缺少心愿');
  const P = amulets.pouches;
  if (P) {
    need(['common', 'rare', 'secret'].every((k) => Array.isArray(P[k]) && P[k].length && P[k].every((x) => /^[a-z]+$/.test(x))), '盲盒福袋缺少 common / rare / secret 款式');
    need(P.limited && Object.values(P.limited).every((x) => /^[a-z]+$/.test(x)), '盲盒福袋的 limited 要是「节气名 → 款式 key」');
    const sum100 = (o, keys) => o && keys.every((k) => Number(o[k]) >= 0) && keys.reduce((t, k) => t + Number(o[k]), 0) === 100;
    need(sum100(P.odds, ['common', 'rare', 'secret']), '盲盒福袋的 odds 要有 common / rare / secret，加起来 100');
    const B = P.boxes;
    if (B) {
      need(Number.isInteger(B.everyday_gap_days) && B.everyday_gap_days >= 0, '特殊盲盒的 everyday_gap_days 要是整数');
      need(Number.isInteger(B.lucky?.per_month) && B.lucky.per_month >= 1 && sum100(B.lucky.odds, Object.keys(B.lucky.odds || {})) && Object.keys(B.lucky.odds).every((k) => ['common', 'rare', 'secret'].includes(k)), '特殊盲盒 lucky 要有 per_month 和 odds（common / rare / secret，加起来 100）');
      need(Number.isInteger(B.turn?.valid_days) && B.turn.valid_days >= 1 && Number.isInteger(B.turn.gap_days) && sum100(B.turn.odds, Object.keys(B.turn.odds || {})) && Object.keys(B.turn.odds).every((k) => ['common', 'rare', 'secret'].includes(k)), '特殊盲盒 turn 要有 valid_days、gap_days 和 odds（加起来 100）');
    }
    need(Number.isInteger(P.carry_days) && P.carry_days >= 1 && P.carry_days <= 7, '盲盒福袋的 carry_days 要在 1–7 天');
  }
  need(Array.isArray(amulets.minutes) && amulets.minutes.length && Array.isArray(amulets.breath) && amulets.breath.length, '御守缺少时长或呼吸引导');
  for (const w of WX) need(amulets.element_colors?.[w]?.length === 2, `御守缺少五行颜色 ${w}`);
  const terms = Object.values(amulets.seasons || {}).flatMap((x) => x.terms || []);
  need(terms.length === 24 && new Set(terms).size === 24, '御守的季节要覆盖 24 个节气');
  for (const [k, x] of Object.entries(amulets.seasons)) need(x.colors?.length === 2 && ['blossom', 'wave', 'leaf', 'snow'].includes(x.motif), `御守季节 ${k} 缺颜色或图案`);
  need(amulets.birthday?.colors?.length === 2 && amulets.birthday.ink, '御守缺少生日款颜色');
  return { cards, pillars, pairs, solarTerms, line, outfit, lots, lotTopics, pick, ask, askPrompt, askFollowPrompt, amulets, moods, luck, jiao };
}

export function makeContent(c) {
  const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];
  // 60 张日柱画：每一天也有日柱，今天页和「我的一甲子」按日柱找画
  const arts = Object.fromEntries(Object.entries(c.pillars).map(([gz, p]) => [gz, { name: p.name, art: 'art/pillars/' + p.art }]));
  const tone = (chart, w) => (chart.xi.includes(w) ? 'xi' : chart.ji.includes(w) ? 'ji' : 'neutral');
  const dayNum = (day) => day.y * 372 + day.m * 31 + day.d;

  return {
    arts, pick: c.pick, ask: c.ask,
    // 节气卡：节气那天今天页上的一张画、一句话，和这个节气对你意味着什么
    termCard(name, chart) {
      const t = c.solarTerms.terms[name];
      if (!t) return null;
      const w = WX.indexOf(t.element), kind = chart.xi.includes(w) ? 'xi' : chart.ji.includes(w) ? 'ji' : 'neutral';
      return { name, element: t.element, line: t.line, art: 'art/terms/' + t.art, mine: c.solarTerms.mine[kind].replace('{term}', name).replace('{wx}', t.element), kind };
    },
    // 两个人的画：me 是「你」的日干，you 是对方的
    pair(me, you) {
      const p = c.pairs.pairs[pairKey(me, you)], a = gwx(me), b = gwx(you);
      const kind = HE.includes(pairKey(me, you)) ? '合' : a === b ? '同' : (a + 1) % 5 === b ? '我生' : (b + 1) % 5 === a ? '生我' : (a + 2) % 5 === b ? '我克' : '克我';
      const k = c.pairs.kinds[kind];
      return { name: p.name, art: 'art/nature-pairs/' + p.art, kind, tag: k.tag, line: k.text.replace('{me}', c.cards[me].image).replace('{you}', c.cards[you].image) };
    }, askPrompt: c.askPrompt, askFollowPrompt: c.askFollowPrompt, amulets: c.amulets, moods: c.moods, luck: c.luck, jiao: c.jiao,
    pickType: (name) => c.pick.types.find((t) => t.name === name) || null,
    // 能量卡：日柱图鉴（插画、称号、介绍）、本命形象、性格词、五行比例、幸运元素
    energyCard(chart) {
      const card = c.cards[chart.dm];
      const total = chart.force.reduce((a, b) => a + b, 0);
      const gz = chart.pillars[2], p = c.pillars[gz];
      return {
        pillar: { gz, name: p.name, tag: p.tag, intro: p.intro, line: chart.strong ? p.strong : p.weak, art: 'art/pillars/' + p.art },
        born: bornDay(chart.birth.date),
        dm: chart.dm, element: WX[gwx(chart.dm)], symbol: card.symbol, image: card.image, en: card.en,
        traits: card.traits, intro: card.intro, strengthLine: chart.strong ? card.strong : card.weak, strong: chart.strong,
        force: chart.force.map((v, i) => ({ el: WX[i], pct: Math.round((v / total) * 100) })),
        lucky: chart.xi.map((i) => WX[i]), noTime: chart.noTime,
        // 排盘用的时间：按真太阳时（填了城市）或北京时间
        basis: chart.noTime ? null : { time: chart.birth.solar ? chart.birth.solar.time : chart.birth.time, zhi: chart.birth.timeZhi, city: chart.birth.city, solar: !!chart.birth.solar },
      };
    },
    // 今日一句：先一句按档位说的行动话，再说为什么（今天当家的天干对你是什么十神）
    dailyLine(chart, day) {
      const g = day.gz[0], w = gwx(g), card = c.cards[chart.dm];
      const head = pick(c.line.heads[day.level.k], dayNum(day));
      const why = `今天是${g}${WX[w]}当家，对你这${card.measure}${card.image}来说，${WX[w]}是${c.line.relations[day.ssG]}。`;
      return { head, why, text: `${head}${why}`, tone: tone(chart, w), ten: day.ssG };
    },
    // 明天寄语：按明天的档位给一句今晚能做的准备话
    tomorrowPrep(day, theme, hour) {
      return pick(c.line.tomorrow[day.level.k], dayNum(day)).replace(/\{theme\}/g, theme).replace(/\{hour\}/g, hour || '好时段');
    },
    // 今日幸运色：今天的五行是幸运元素就顺着它，否则用第一幸运元素来平衡；
    // 这个五行的颜色每天取两个（第 n 个和第 n+2 个），按连续的天数轮，6 个颜色 6 天一轮
    outfit(chart, day) {
      const dw = gwx(day.gz[0]);
      const follow = chart.xi.includes(dw);
      const el = follow ? dw : chart.xi[0];
      const e = c.outfit.elements[WX[el]];
      const kind = follow ? 'follow' : chart.ji.includes(dw) ? 'balance' : 'neutral';
      const n = e.colors.length, k = Math.floor(Date.UTC(day.y, day.m - 1, day.d) / 86400000) % n;
      return {
        element: WX[el], colors: [e.colors[k], e.colors[(k + 2) % n]], accessory: pick(e.accessories, dayNum(day)), mood: e.mood,
        text: c.outfit.lines[kind].replace('{day}', WX[dw]).replace('{el}', WX[el]).replace('{mood}', e.mood),
      };
    },
    // 每日一签：由「用户 + 日期」决定，当天固定
    lotNumber(seed, date) {
      const h = crypto.createHash('sha256').update(`${seed}:${date}`).digest();
      return (h.readUInt32BE(0) % 100) + 1;
    },
    // 从问题里认出问的是哪类事：命中最长关键词的那类；「整体运势」的词（最近、今年）只在别的都没命中时用
    // 英文关键词按整词认（date 不认 update、job 认 jobs 要单独列）；中文按包含
    lotTopicOf(question) {
      const hit = (q, w) => (/^[a-z ]+$/.test(w) ? new RegExp(`\\b${w}\\b`).test(q) : q.includes(w));
      let best = '', len = 0;
      const q = String(question || '').toLowerCase();
      for (const t of c.lotTopics.topics) {
        for (const w of t.words) {
          const score = w.length - (t.key === 'self' ? 0.5 : 0);
          if (score > len && hit(q, w.toLowerCase())) { best = t.key; len = score; }
        }
      }
      return best;
    },
    // topic：从问题认出来的那类放最前面；每类按断语折成 1–5 颗星，给说明和建议
    lot(no, level, topic = '') {
      const l = c.lots[no - 1], T = c.lotTopics, S = T.stars;
      const starOf = (v, tone) => (S.high.includes(v) ? 5 : S.low.includes(v) ? 1 : S[tone]);
      let topics = T.topics.map((t) => {
        const items = t.items.filter((k) => l.xianji[k]).map((k) => {
          const [tone, gloss] = T.words[l.xianji[k]];
          return { k, v: l.xianji[k], gloss: gloss || '', stars: starOf(l.xianji[k], tone) };
        });
        const stars = items.length ? Math.round(items.reduce((a, x) => a + x.stars, 0) / items.length) : T.missing.grade[l.grade] || 3;
        const adv = t.advice[stars];
        return { key: t.key, name: t.name, items, stars, say: (items.length ? '' : T.missing.text) + adv.say, tips: adv.do, note: t.note || '', asked: t.key === topic };
      });
      topics = [...topics.filter((t) => t.asked), ...topics.filter((t) => !t.asked)];
      return {
        no: l.no, grade: l.grade, title: l.title, poem: l.poem, plain: l.plain, keyword: l.keyword, hint: level ? c.line.draw_hints[level] : '',
        jieqian: l.jieqian, xianji: XIANJI.map((k) => ({ k, v: l.xianji[k] || '' })), topics,
        titles: { list: T.list_title, asked: T.asked_tag, advice: T.advice_label, table: T.table_title },
      };
    },
  };
}
