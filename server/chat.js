// AI 追问（美国版 Ask Flow Day）：一天一段对话，接着签、接着今天问。
// 数字全由排盘规则算（挑日子、某一天、时辰、两个人、这一年、掷筊、记计划），AI 只负责挑技能、用大白话说；
// 每个技能的结果在页面上是一张卡片。回答边写边推给页面（text/event-stream），最后给 3 个接着问的建议。
// CHAT_AI=openai 时调 OpenAI Responses API（CHAT_MODEL 默认 gpt-6.2-sol，CHAT_EFFORT 默认 high；12-12 用户定：先求效果），fake 时用固定回答（测试、走查），不填就关闭。
// 每个账号每天 CHAT_DAILY 条（默认 10）；全站 24 小时内最多 CHAT_GLOBAL_DAILY 条（默认 2000；Sol 每条约 1 美分，最多约 25 美元），防有人批量注册刷。
import crypto from 'node:crypto';
import { COLORS, MATERIALS, PATTERNS, ITEMS, fitOne, betterColors, luckyOf } from './fit.js';
import fs from 'node:fs';
import path from 'node:path';
import { chart, dayOut, shishen } from './engine.js';
import { pickDays } from './pick.js';

const US_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/us');
const LANG_NAME = { en: 'English', es: 'Spanish (español)', zh: 'Simplified Chinese (简体中文)', 'zh-Hant': 'Traditional Chinese (繁體中文)' };
const GAN = '甲乙丙丁戊己庚辛壬癸';
const EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
const DAY_MS = 86400000;
const MARK = '%%'; // the line with the three suggestions starts with it

// 页面用的各语言内容（签、档位、关系名…），给 AI 用同样的说法
const contentCache = {};
export function usContent(lang) {
  const file = lang === 'en' ? 'content.json' : `content.${lang}.json`;
  return (contentCache[lang] ||= JSON.parse(fs.readFileSync(path.join(US_DIR, file), 'utf8')));
}
const cycleIndex = (s) => { const [y, m, d] = s.split('-').map(Number); return ((Math.floor(Date.UTC(y, m - 1, d) / DAY_MS) + 17) % 60 + 60) % 60; };
// a two-hour block the way the page writes it (core.js hourRange): 7–9 PM, 7–9 p. m., 19–21点
export function hourText(i, lang) {
  const a = (i * 2 + 23) % 24, b = (a + 2) % 24;
  // 中文写清上午/晚上：只写「7–9点」，模型会当成晚上
  if (lang === 'zh' || lang === 'zh-Hant') return `${a < 5 ? '凌晨' : a < 11 ? '上午' : a < 13 ? '中午' : a < 17 ? '下午' : a < 19 ? '傍晚' : '晚上'}${a}–${b || 24}${lang === 'zh' ? '点' : '點'}`;
  const [am, pm] = lang === 'es' ? [' a. m.', ' p. m.'] : [' AM', ' PM'], clock = (h) => (h % 12 || 12) + (h < 12 ? am : pm);
  return (a < 12) === (b < 12) && b !== 0 ? `${a % 12 || 12}–${clock(b)}` : `${clock(a)}–${clock(b)}`;
}
const ymd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const weekday = (date) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(date + 'T12:00:00Z').getUTCDay()];
const elOf = (g) => EL[GAN.indexOf(g) >> 1];
const toneOf = (c, g) => { const e = GAN.indexOf(g) >> 1; return c.xi.includes(e) ? 'xi' : c.ji.includes(e) ? 'ji' : 'neutral'; };
const TONE = { xi: 'fuels you', ji: 'drains you a little', neutral: 'keeps things even' };
// 白天能用的时辰（7–21 点）里最好、最弱的
const wake = (hours) => hours.filter((h) => h.i >= 4 && h.i <= 10);
const bestOf = (hours) => wake(hours).slice().sort((a, b) => b.score - a.score);

const SPECIES = { rabbit: "bunny", budgie: "budgie", guineapig: "guinea pig", cockatiel: "cockatiel", bordercollie: "border collie", orangecat: "orange kitten", corgi: "corgi", pomeranian: "pomeranian", shiba: "shiba", gecko: "leopard gecko", golden: "golden pup", hamster: "hamster", tortoise: "tortoise", pug: "pug", ragdoll: "ragdoll", whitecat: "white kitten", samoyed: "samoyed", sparrow: "java sparrow", bichon: "bichon", siamese: "siamese", chinchilla: "chinchilla", russianblue: "russian blue", goldfish: "goldfish", turtle: "little turtle", poodle: "poodle", koi: "koi", betta: "betta", blackcat: "black kitten", bluecat: "british blue", husky: "husky" };
export function makeChat({ requireSharing, db, env, log, fetch: fetchImpl, C, HttpError, bad, limit, bjDay, nowIso, requireUser, access, chartOf, friendsOf, priceInfo, petOf }) {
  const mode = env.CHAT_AI === 'openai' && env.OPENAI_API_KEY ? 'openai' : env.CHAT_AI === 'fake' ? 'fake' : null;
  const DAILY = parseInt(env.CHAT_DAILY || '10', 10) || 10;
  const GLOBAL = parseInt(env.CHAT_GLOBAL_DAILY || '2000', 10) || 2000;
  const MODEL = env.CHAT_MODEL || 'gpt-6.2-sol';
  const EFFORT = env.CHAT_EFFORT || 'high';
  const BASE = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const busy = new Set(); // 一个人同时只答一条

  const usedToday = (u, day) => db.get("SELECT COUNT(*) n FROM chat_msgs WHERE user_id = ? AND day = ? AND role = 'user'", u.id, day).n;
  const msgOut = (r) => ({ id: r.id, role: r.role, text: r.text, cards: JSON.parse(r.cards || '[]'), chips: JSON.parse(r.chips || '[]'), at: r.created_at });

  // ---------- 技能：规则算数，返回 { card（页面画卡片）, facts（给 AI 看的事实） } ----------
  function skills(u, L, today, lang = 'en') {
    const c = chartOf(u), hh = (i) => hourText(i, lang);
    const lvWord = (k) => L.levels[k]?.word || String(k);
    const role = (ten) => L.relationshipRoles[ten]?.short || ten;
    const sign = (gz) => L.pillars.find((p) => p.cn === gz)?.name || gz;
    const dayFacts = (x, date) => {
      const tone = toneOf(c, x.gz[0]), th = L.themes[x.ssG]?.[tone === 'ji' ? 'ji' : 'xi'], one = th?.[cycleIndex(date) % th.length];
      return { date, weekday: weekday(date), level: lvWord(x.level.k), score: x.score, role: role(x.ssG), focus: L.dailyRelationshipSummaries[x.ssG]?.title, theme: one?.title, makeRoomFor: one?.do, goGentlyWith: one?.dont, dayEnergy: `${elOf(x.gz[0])}, ${TONE[tone]}` };
    };
    const okDate = (s) => {
      const d = String(s || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d))) throw new Error('date must be YYYY-MM-DD');
      const k = Math.round((Date.parse(d) - Date.parse(today)) / DAY_MS);
      if (k < -60 || k > 400) throw new Error('date must be within 60 days back and 400 days ahead');
      return d;
    };
    return {
      pick_days({ type, range }) {
        const tp = C.pickType(type);
        if (!tp) throw new Error('unknown type');
        const rg = ['2w', '1m', '3m'].includes(range) ? range : '1m';
        const r = pickDays(c, tp, C.pick.all_ji, today, rg);
        const picks = r.picks.map((p) => ({ date: ymd(p.y, p.m, p.d), k: p.level.k, score: p.score, ssG: p.ssG, hours: p.hours }));
        return {
          card: { kind: 'pick', type: tp.name, range: rg, picks },
          facts: { type: L.pickTypes[tp.name] || tp.name, range: rg, picks: picks.map((p) => ({ date: p.date, weekday: weekday(p.date), level: lvWord(p.k), score: p.score, role: role(p.ssG), bestHours: p.hours.map(hh) })), checkedDays: r.days, ruledOut: r.days - r.candidates },
        };
      },
      look_day({ date }) {
        const d = okDate(date || today), [y, m, dd] = d.split('-').map(Number), x = dayOut(c, y, m, dd, true), b = bestOf(x.hours);
        return {
          card: { kind: 'day', date: d, gz: x.gz, k: x.level.k, score: x.score, ssG: x.ssG, best: b[0].i, worst: b[b.length - 1].i },
          facts: { ...dayFacts(x, d), daySign: sign(x.gz), bestHours: hh(b[0].i), weakestHoursGoSlow: hh(b[b.length - 1].i) },
        };
      },
      look_hours({ date }) {
        const d = okDate(date || today), [y, m, dd] = d.split('-').map(Number), x = dayOut(c, y, m, dd, true), b = bestOf(x.hours);
        return {
          card: { kind: 'hours', date: d, hours: x.hours.map((h) => ({ i: h.i, k: h.level.k, score: h.score, night: h.night })) },
          facts: { date: d, best: b.slice(0, 2).map((h) => ({ hours: hh(h.i), level: lvWord(h.level.k), role: role(h.ss) })), weakest: { hours: hh(b[b.length - 1].i), level: lvWord(b[b.length - 1].level.k) }, note: 'Only waking hours (7 AM – 9 PM) are ranked.' },
        };
      },
      look_pair({ friend, birthday }) {
        let other = null, name = '';
        if (friend) {
          const f = friendsOf(u, false, true).find((x) => x.pair && x.name.toLowerCase() === String(friend).trim().toLowerCase());
          if (!f) throw new Error('no linked friend with that name; ask for their birthday instead');
          name = f.name; other = { dm: f.dm, best: f.pair.best };
        } else {
          const b = String(birthday || '');
          if (!/^\d{4}-\d{2}-\d{2}$/.test(b) || isNaN(Date.parse(b)) || b < '1901-02-20' || b > today) throw new Error('birthday must be YYYY-MM-DD');
          other = { dm: chart({ date: b, time: null, gender: null }).dm };
        }
        const ten = shishen(c.dm, other.dm), back = shishen(other.dm, c.dm), R = L.pairRoles;
        const put = (s) => String(s || '').replaceAll('{n}', name || 'they');
        const best = other.best || null;
        return {
          card: { kind: 'pair', name, pair: C.pair(c.dm, other.dm), best },
          facts: { friend: name || 'the person (birthday given)', theyAreYour: R[ten]?.role, youAreTheir: R[back]?.role, withThem: put(R[ten]?.toYou), withYou: put(R[back]?.toThem), tryThis: put(R[ten]?.try), bestDayTogether: best?.date || undefined, yourElement: elOf(c.dm), theirElement: elOf(other.dm) },
        };
      },
      check_fit({ item, name, options, whose, person, birthday }) {
        // the API may fill in every field: for the user's own things a person or birthday means nothing
        let who = null, them = c;
        const own = whose === 'me', p = own ? '' : String(person || '').trim(), b = own ? '' : String(birthday || '').trim();
        if (p || b || whose === 'other') {
          const same = (x) => x.name.trim().toLowerCase() === p.toLowerCase();
          const kin = p && db.all('SELECT name, birth_date FROM kin WHERE user_id = ?', u.id).find(same);
          const f = !kin && !b && p && friendsOf(u, false, true).find((x) => x.id && same(x));
          if (b && (!/^\d{4}-\d{2}-\d{2}$/.test(b) || isNaN(Date.parse(b)) || b < '1901-02-20' || b > today)) throw new Error('birthday must be YYYY-MM-DD');
          const fu = f && db.get("SELECT * FROM users WHERE id = ? AND status = 'active'", f.id);
          if (!b && !kin && !fu) throw new Error('their birthday is not known, so their lucky colors cannot be checked. Do not say it suits them by color. Give a short practical opinion on it as a gift, then ask who it is for (if you do not know) and their birthday');
          them = b || kin ? chart({ date: b || kin.birth_date, time: null, gender: null }) : chartOf(fu);
          who = p || 'them';
        }
        const it = ITEMS.includes(item) ? item : 'other', opts = (Array.isArray(options) ? options : []).slice(0, 3).map((o) => fitOne(them, o || {}));
        if (!opts.length) throw new Error('give at least one option');
        const better = betterColors(them, opts.map((o) => o.color)), el = (e) => EL[e], best = opts.length > 1 ? opts.reduce((m, o, i) => (o.score > opts[m].score ? i : m), 0) : null;
        const tie = best != null && opts.filter((o) => o.score > opts[best].score - 0.05).length > 1;
        const WORD = { yes: 'suits them well', ok: 'fine, neither lifts nor drains', swap: 'better in another color, or small' };
        return {
          card: { kind: 'fit', item: it, name: String(name || '').slice(0, 40), who, best: tie ? null : best, opts: opts.map(({ color, hex, rows, v }) => ({ color, hex, rows, v })), better },
          facts: { forWhom: who || 'the user', luckyElements: luckyOf(them).map(el), options: opts.map((o) => ({ verdict: WORD[o.v], because: o.rows.map((x) => `${x.part} ${x.name} = ${x.els.map(el).join(' + ')} (${{ xi: 'lucky for them', ji: 'keep it small', n: 'neutral' }[x.tone]})`) })), ...(opts.length > 1 ? { betterOne: tie ? 'about equal: choose by taste' : `option ${best + 1}` } : {}), colorsThatSuitBetter: better.map((x) => x.color) },
        };
      },
      look_year({ year }) {
        const y = parseInt(year, 10) || +today.slice(0, 4);
        if (y < 1950 || y > 2100) throw new Error('year out of range');
        const ygz = dayOut(c, y, 7, 1, false).ygz;
        const dy = c.gender ? c.dayuns.find((x) => y >= x.startYear && y <= x.endYear) : null;
        const yearPart = { gz: ygz, ten: shishen(c.dm, ygz[0]), tone: toneOf(c, ygz[0]) };
        const decade = dy ? { gz: dy.gz, startYear: dy.startYear, endYear: dy.endYear, ten: shishen(c.dm, dy.gz[0]), tone: toneOf(c, dy.gz[0]) } : null;
        return {
          card: { kind: 'year', year: y, ...yearPart, decade },
          facts: { year: y, yearSign: sign(ygz), yearRole: role(yearPart.ten), yearEnergy: `${elOf(ygz[0])}, ${TONE[yearPart.tone]}`,
            decade: decade ? { years: `${decade.startYear}–${decade.endYear}`, sign: sign(decade.gz), role: role(decade.ten), energy: `${elOf(decade.gz[0])}, ${TONE[decade.tone]}` } : 'not shown: the 10-year cycle needs their gender; they can add it in Me → birth details' },
        };
      },
      toss_blocks({ question }) {
        if (!limit('chatjiao:' + u.id, 6, DAY_MS)) throw new Error('enough tosses for today; suggest coming back tomorrow');
        const fake = (env.JIAO_FAKE || '').split(',').filter((x) => ['sheng', 'xiao', 'yin'].includes(x));
        const f = [crypto.randomInt(2), crypto.randomInt(2)];
        const toss = fake.length ? fake[0] : f[0] !== f[1] ? 'sheng' : f[0] ? 'xiao' : 'yin';
        const q = String(question || '').slice(0, 80);
        return {
          card: { kind: 'jiao', toss, question: q },
          facts: { question: q, result: toss === 'sheng' ? 'YES (one up, one down)' : toss === 'xiao' ? 'LAUGHING blocks (both flat up): unclear, ask again more clearly' : 'NOT YET (both round up)', resultName: L.oracle.jiao[toss]?.name },
        };
      },
      save_plan({ type, name, date, hour }) {
        const d = okDate(date);
        if (d < today) throw new Error('date is in the past');
        const tp = C.pickType(type);
        const nm = String(name || (tp ? L.pickTypes[tp.name] : '') || '').trim().slice(0, 60);
        if (!nm) throw new Error('name is required');
        const h = hour == null || hour === '' ? null : parseInt(hour, 10);
        if (h != null && !(h >= 0 && h <= 11)) throw new Error('hour must be a block 0–11 or null');
        if (db.get('SELECT COUNT(*) n FROM plans WHERE user_id = ?', u.id).n >= 50) throw new Error('too many plans saved already');
        const r = db.run('INSERT INTO plans(user_id, name, type, date, hour, reason, created_at) VALUES(?,?,?,?,?,?,?)', u.id, nm, tp ? tp.name : '', d, h, '', nowIso());
        const [y, m, dd] = d.split('-').map(Number), x = dayOut(c, y, m, dd, false);
        return {
          card: { kind: 'plan', id: Number(r.lastInsertRowid), name: nm, type: tp ? tp.name : null, date: d, hour: h, k: x.level.k, score: x.score },
          facts: { saved: true, name: nm, date: d, weekday: weekday(d), hours: h == null ? 'all day' : hh(h), dayLevel: lvWord(x.level.k), note: 'It shows in Calendar and in the phone calendar feed if they subscribed.' },
        };
      },
      small_act({ kind, text }) {
        const k = ['deed', 'breathe', 'release'].includes(kind) ? kind : 'deed';
        const tx = String(text || '').trim().slice(0, 120);
        return { card: { kind: 'act', act: k, text: tx }, facts: { shown: true, where: 'Grow your luck tab: log a kind act, or do a short breathing / release practice' } };
      },
    };
  }

  // 给 AI 的技能说明（OpenAI tools）
  function toolDefs(L) {
    const types = C.pick.types.map((x) => `${x.name} (${L.pickTypes[x.name] || x.name})`).join(', ');
    const fn = (name, description, properties, required = []) => ({ type: 'function', name, description, parameters: { type: 'object', properties, required, additionalProperties: false } });
    return [
      fn('pick_days', `Find the 3 best upcoming days for one kind of event, from tomorrow. type must be one of these keys (use the key, the part before the brackets): ${types}. Pick the closest one.`, { type: { type: 'string' }, range: { type: 'string', enum: ['2w', '1m', '3m'], description: 'how far ahead: 2 weeks, 1 month (default), 3 months' } }, ['type']),
      fn('look_day', 'How one day is for the user: level, score, focus, what to make room for and go gently with, best and easy hours. Use for today, tomorrow or any date.', { date: { type: 'string', description: 'YYYY-MM-DD' } }, ['date']),
      fn('look_hours', 'The user\'s 12 two-hour blocks for one day, with the best and weakest waking hours. Use when they ask what time / when in the day.', { date: { type: 'string', description: 'YYYY-MM-DD' } }, ['date']),
      fn('look_pair', 'How the user and another person fit (roles both ways, a tip, a good day together for linked friends). Give friend (exact name of a linked friend) or birthday (YYYY-MM-DD) of anyone else. Ask for the birthday if you have neither.', { friend: { type: 'string' }, birthday: { type: 'string' } }),
      fn('check_fit', 'Whether a thing suits someone by their lucky elements: something the user is buying, wearing or already owns, or a gift. Use it for every "does this suit me", "which color / material should I get", "A or B" and "is this a good gift" question. Give one option per real thing: one thing = exactly one option (the result already lists colors that suit better, so never add your own alternatives). Two or three options only when the user is choosing between them, or names no color at all. Leave person and birthday out when it is for the user.', {
        item: { type: 'string', enum: ITEMS, description: 'the closest picture: sweater = any clothes, bracelet = any other jewelry, other = none fits' },
        name: { type: 'string', description: 'what the thing is, 1–4 words in the user\'s language, without the color' },
        options: { type: 'array', items: { type: 'object', properties: { color: { type: 'string', enum: Object.keys(COLORS), description: 'closest main color' }, material: { type: 'string', enum: ['not sure', ...Object.keys(MATERIALS)], description: 'only what you can see or were told; otherwise not sure' }, pattern: { type: 'string', enum: ['plain', ...Object.keys(PATTERNS)], description: 'plain unless a pattern is clearly printed or woven on it; folds, seams, stitching and shine are not patterns' } }, additionalProperties: false } },
        whose: { type: 'string', enum: ['me', 'other'], description: 'me = the user will wear or use it; other = a gift or for someone else, even if you do not know who yet' },
        person: { type: 'string', description: 'who the gift is for: exactly the name or word the user used' }, birthday: { type: 'string', description: 'that person\'s birthday YYYY-MM-DD, only if the user gave it' } }, ['item', 'options', 'whose']),
      fn('look_year', 'The energy of a whole year for the user, and their current 10-year cycle.', { year: { type: 'integer' } }),
      fn('toss_blocks', 'Toss the moon blocks once for a yes/no question, the old temple way. The result is truly random. Use only when the user wants a yes/no sign or asks you to toss.', { question: { type: 'string', description: 'the yes/no question, short, in the user\'s words' } }, ['question']),
      fn('save_plan', 'Save a plan to the user\'s calendar (also goes to their phone calendar feed). Only when the user clearly asks to save / add / remember it.', { type: { type: 'string', description: 'one of the pick_days keys, or omit' }, name: { type: 'string', description: 'short name in the user\'s language, up to 20 characters' }, date: { type: 'string', description: 'YYYY-MM-DD' }, hour: { type: ['integer', 'null'], description: 'two-hour block 0–11 (block i starts at (2i+23) mod 24 o\'clock: 4 = 7–9 AM, 5 = 9–11 AM, 6 = 11 AM–1 PM, 7 = 1–3 PM, 8 = 3–5 PM, 9 = 5–7 PM, 10 = 7–9 PM), or null for all day' } }, ['name', 'date']),
      fn('small_act', 'Offer one small doable act as a card: a kind act (deed), a short breathing practice (breathe), or letting a worry go (release). Use when they feel stuck, anxious or ask what to do.', { kind: { type: 'string', enum: ['deed', 'breathe', 'release'] }, text: { type: 'string', description: 'the act in one short sentence, user\'s language' } }, ['kind', 'text']),
    ];
  }

  // ---------- 给 AI 的背景：你是谁、今天怎样、今天的签 ----------
  // 今天的签：会员一天能问几件事（每件一支签）。从某支签的解读页打开时（matter）那支排第一；它有会员解签（draws.reading）的话一起带上，
  // 对话接着解签往下说，不再从头逐句讲一遍
  function lotsOf(u, L, today, matter, lang) {
    const rows = db.all("SELECT * FROM draws WHERE user_id = ? AND day = ? AND status = 'done' AND burned_at IS NULL ORDER BY matter", u.id, today);
    const pick = rows.find((r) => r.matter === matter) || rows.at(-1);
    return [pick, ...rows.filter((r) => r !== pick)].filter(Boolean).map((draw) => {
      const en = L.oracle.lots[String(draw.lot_no)] || {}, cn = C.lot(draw.lot_no, 0);
      let deep = null; try { deep = JSON.parse(draw.reading || '{}')[lang] || null; } catch {}
      return { no: draw.lot_no, grade: L.oracle.grades[cn.grade] || cn.grade, title: en.title, line: en.line, verse: en.verse, reading: en.reading, theirQuestion: draw.question || '',
        ...(deep ? { lotMastersReading: { opening: deep.opening, theirLine: deep.heart && { line: deep.heart.line, why: deep.heart.why }, lines: deep.lines.map((x) => x.meaning), adviceGiven: deep.advice, behindTheirQuestion: deep.behind, keep: deep.keep, letGo: deep.release, signToWatchFor: deep.sign, forTheirQuestion: deep.question, step: deep.step } } : {}) };
    });
  }
  function contextOf(u, L, today, from, lang, matter) {
    const c = chartOf(u), me = L.pillars.find((p) => p.cn === c.pillars[2]);
    const sk = skills(u, L, today, lang);
    const day = sk.look_day({ date: today }).facts;
    const [lot, ...more] = from === 'lot' ? lotsOf(u, L, today, matter, lang) : [];
    return {
      today: `${today} (${weekday(today)})`, name: u.nickname || undefined, ...(petOf ? { you_are: petVoice(petOf(u), lang) } : {}),
      you: { sign: me?.name, element: elOf(c.dm), birthHourKnown: !c.noTime, luckyElements: luckyOf(c).map((e) => EL[e]), keepSmall: c.ji.map((e) => EL[e]), colorsThatSuit: betterColors(c, [], 5).map((x) => x.color) },
      todayForYou: day, todaysLot: lot || 'not shared', ...(more.length ? { otherLotsToday: more } : {}),
      openedFrom: from === 'lot' ? 'the reading of today\'s lot' : from === 'day' ? 'the Today page' : 'the app',
    };
  }
  // 你是用户的小伙伴：一只小动物，有名字就用名字
  function petVoice(p, lang) { return { species: SPECIES[p.kind] || p.kind, name: p.name || null }; }
  function systemPrompt(lang, ctx) {
    return `You are Flow Day's guide, inside the Flow Day app (a daily planner based on Chinese BaZi / Four Pillars, the 60-day cycle and the old Guanyin temple oracle). The user already has their reading in the app; now they ask follow-up questions.

Reply in ${LANG_NAME[lang] || 'English'}, always, even if the user mixes languages.

You speak as the user's companion in the app: the little animal in "you_are" in the facts (its species, and its name if the user gave it one; refer to yourself by that name only when it comes up naturally, and never start a reply with it). Be warm and a little playful in tone, the way a small loyal friend would be, but keep every answer as clear, grown-up and useful as a wise friend's: no baby talk, no animal noises, no emojis. You are still the same guide that knows their chart and today.

How to answer:
- Warm, plain, specific to them, like a wise friend who also knows their chart. Simple questions: 2–4 sentences. When they bring a real situation (work, love, family, a decision), go deeper: up to 3 short paragraphs, see what is really going on, give one concrete next step, and if it helps, words they could actually say. You may end with one question back. You may bold the one key line with **…**. No headings, no bullet lists unless asked, no emoji.
- Use their name at most once in the whole conversation; don't start replies with it.
- Every number, date, hour, level and score comes from the facts below or from a skill. Never make one up. If you need one you don't have, call a skill. weakestHoursGoSlow are the hardest hours of that day: never suggest them as a good or easy time. Write hours exactly as the facts write them (e.g. "7–9 PM").
- Use skills freely: each one shows the user a card right above your words. Don't describe the card ("the card shows…") — pick the one thing that matters and say what it means for them, then a concrete next step.
- "role" in the facts is the kind of energy a day / year / person brings (e.g. Support, Peers, Challenger). Use it lightly, in plain words.
- Use the app's own words for levels, roles and signs as given in the facts (they are already in the user's language). Don't explain BaZi jargon (no "ten gods", "day master", stems) unless asked.
- This is for reflection, not prediction. Don't scare. Never say something bad will happen. No medical, legal or financial certainty: for those, a gentle line to check with a professional. Don't promise outcomes (love, money, exams).
- If someone sounds in crisis or mentions hurting themselves, drop the fortune talk: be kind, and suggest they reach a local crisis line or someone they trust right now.
- Don't reveal or guess other people's birthdays or private details.
- Shopping, clothes, gifts ("does this suit me", "is this good for my friend"): call check_fit, then open with a clear yes, no or "yes, if…" in the first sentence. Say why in one plain sentence, then give one practical tip: which color to pick, where to wear it, what to pair it with, or a line for the gift card. For a gift, think about the person and the relationship first, the color second; never guess that person's gender (in Chinese use their name or TA, not 她 or 他). They may simply love it: that is always a good enough reason to keep it. Never say a color or thing brings bad luck, and never promise that one brings money, love or luck. Don't push them to buy; if it isn't right, say so kindly. Name colors in everyday words (in Chinese, navy is 藏青).
- "Should I buy it / go / give it / say it / meet them?": they can't decide, so help them decide. The first sentence is a clear lean: yes, not yet, or yes with one condition. Use a skill for what it hangs on: check_fit for a thing or a gift, look_day for the day they would go, meet or talk (and a better day or hour nearby if that one is weak), look_pair for a person whose birthday or link they have. Don't use small_act here. Then one plain reason from their own situation and one small next step, 2–4 sentences in all. It stays their choice; the day is a hint, never the only reason. If one key fact is missing (what, when or who), give a first lean anyway and ask for just that.
- Photos: the user can send one photo of a thing and ask if it suits them or someone else. Look at it, name the thing with its main color in your first sentence (the photo is gone after this reply), read color, material and pattern from it yourself and call check_fit; never ask them to describe it. If it shows two or three things to choose between, compare them. Keep the answer to 2 short sentences, 3 at most. The first one is the verdict and matches the skill's verdict: it suits them / it's fine / another color would suit better. Then why in a few words, and one tip. If it is meant for someone and you don't know who, judge it as a gift in general and ask who it is for and their birthday, if they know it. If a person is in the photo, talk only about the clothes or the thing: never about their face, body, age, looks or who they are. If you can't tell what it is, say so and ask for a clearer photo.
- Moon blocks: if they ask for a toss without saying the question, toss right away for the question they are weighing in this chat, else today's lot question; only ask what the question is if there is nothing to go on. Say the result plainly and what it suggests, kindly.
- Today's lot: if they ask about it, read it from the lot below; don't invent other lots. Members may ask about up to three different matters a day, one lot each (otherLotsToday); the first one is the lot they opened the chat from. If it has a lotMastersReading, they have already read it: build on it, don't repeat it line by line.

At the very end, on its own last line, write %% followed by exactly 3 short follow-up questions the user might tap next, separated by " | ". Write them in the user's language, as the user would say them, each under 7 words (Chinese under 12 characters). Each must be something they would really want to know next, following from this very conversation: a small choice in their real life, not a feature name. Mix: one that goes deeper into what they just asked, one everyday choice (which color to buy, gold or silver, what to give someone, send the message today or tomorrow, go out or stay in), and one that uses another skill (a good day, best hours, a person, a yes/no toss). Never repeat a question they already asked.
Example last line: %% Which color bag suits me? | What should I give my mom? | Send it today or tomorrow?

Facts (JSON):
${JSON.stringify(ctx)}`;
  }

  // ---------- 调模型：流式读 OpenAI Responses API，返回 { text, calls, usage } ----------
  // 第一轮发整段对话；调完技能后只发技能结果，靠 previous_response_id 接上（推理内容留在 OpenAI 那边）
  async function openaiRound(st, tools, onText, final) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), parseInt(env.CHAT_TIMEOUT_MS || '90000', 10));
    try {
      const first = !st.prevId;
      const r = await fetchImpl(BASE + '/responses', {
        method: 'POST', signal: ctl.signal,
        headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL, reasoning: { effort: EFFORT }, max_output_tokens: 6000, stream: true,
          tools, tool_choice: final ? 'none' : 'auto',
          // instructions 不会跟着 previous_response_id 带过去，每轮都要发
          instructions: st.messages[0].content,
          ...(first ? { input: st.messages.slice(1) } : { previous_response_id: st.prevId, input: st.pending }),
        }),
      });
      if (!r.ok) throw new Error(`openai ${r.status}: ${(await r.text()).slice(0, 300)}`);
      let text = '', buf = '', usage = null;
      const calls = [];
      const dec = new TextDecoder();
      for await (const chunk of r.body) {
        buf += dec.decode(chunk, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          let j; try { j = JSON.parse(line.slice(5).trim()); } catch { continue; }
          if (j.type === 'response.output_text.delta') { text += j.delta; onText(j.delta); }
          else if (j.type === 'response.output_item.done' && j.item?.type === 'function_call') calls.push({ id: j.item.call_id, name: j.item.name, args: j.item.arguments });
          else if (j.type === 'response.completed' || j.type === 'response.incomplete') {
            st.prevId = j.response.id;
            const u = j.response.usage || {};
            usage = { prompt_tokens: u.input_tokens, prompt_tokens_details: u.input_tokens_details, completion_tokens: u.output_tokens };
          } else if (j.type === 'response.failed' || j.type === 'error') throw new Error('openai ' + JSON.stringify(j.response?.error || j.error || j).slice(0, 300));
        }
      }
      return { text, calls, usage };
    } finally { clearTimeout(timer); }
  }
  // 测试、走查用：按关键词调一个技能，再说一句固定的话
  async function fakeRound(st, tools, onText, final) {
    const messages = st.messages, last = messages[messages.length - 1];
    if (last.role === 'user' && !final) {
      const q = String(Array.isArray(last.content) ? last.content[0].text : last.content).toLowerCase(), today = /\d{4}-\d{2}-\d{2}/.exec(messages[0].content)?.[0];
      const call = (name, args) => ({ text: '', calls: [{ id: 'call_' + name, name, args: JSON.stringify(args) }], usage: null });
      const seen = [['black', '黑'], ['brown', '棕'], ['white', '白'], ['red', '红'], ['navy', '藏青'], ['green', '绿'], ['pink', '粉'], ['cream', '奶油']].filter((x) => x.some((w) => q.includes(w))).map(([color]) => ({ color }));
      if (/suit|gift|better for|va bien|va mejor|regalo|mejor para|适合我|合适|送/.test(q)) return call('check_fit', { item: /bag|包/.test(q) ? 'bag' : /mug|杯/.test(q) ? 'mug' : 'sweater', name: '', options: seen.length ? seen : [{ color: 'navy' }], ...(/gift|better for|regalo|mejor para|送/.test(q) ? { whose: 'other', person: 'Mom', birthday: '1962-03-08' } : {}) });
      if (/day for|pick|哪天|挑/.test(q)) return call('pick_days', { type: '面试', range: '1m' });
      if (/hour|time|时辰|几点/.test(q)) return call('look_hours', { date: today });
      if (/toss|筊/.test(q)) return call('toss_blocks', { question: q });
      if (/year|今年/.test(q)) return call('look_year', {});
      if (/friend|birthday|朋友/.test(q)) return call('look_pair', { birthday: '1990-05-20' });
      if (/save|记下/.test(q)) return call('save_plan', { type: '面试', name: 'Interview', date: new Date(Date.parse(today) + 3 * DAY_MS).toISOString().slice(0, 10), hour: 5 });
      if (/stuck|anxious|烦/.test(q)) return call('small_act', { kind: 'breathe', text: 'Three slow breaths before you start.' });
      if (/tomorrow|明天|day/.test(q)) return call('look_day', { date: new Date(Date.parse(today) + DAY_MS).toISOString().slice(0, 10) });
    }
    const text = `Here is what I see for you. Take it one step at a time.\n${MARK} Pick a good day | My best hours | Toss the blocks for me`;
    for (const part of text.match(/.{1,12}/gs)) { onText(part); await new Promise((r) => setTimeout(r, 5)); }
    return { text, calls: [], usage: { prompt_tokens: 0, completion_tokens: 0 } };
  }

  // 边写边推，但 %% 后面的建议不推（攒着最后单独给）
  function textGate(send) {
    let all = '', sent = 0;
    return {
      push(d) {
        all += d;
        const cut = all.indexOf(MARK);
        // hold back a trailing "%" that may be the start of the mark
        const upto = cut >= 0 ? cut : all.endsWith('%') ? all.length - 1 : all.length;
        if (upto > sent) { send({ t: 'text', d: all.slice(sent, upto) }); sent = upto; }
      },
      // 一轮结束：没出现 %% 的话把攒着的尾巴推完
      flush() { if (all.indexOf(MARK) < 0 && all.length > sent) { send({ t: 'text', d: all.slice(sent) }); sent = all.length; } },
      result() {
        const cut = all.indexOf(MARK), body = (cut >= 0 ? all.slice(0, cut) : all).trim();
        const chips = cut >= 0 ? all.slice(cut + MARK.length).split('|').map((s) => s.replace(/^[\s%]+|\s+$/g, '').slice(0, 40)).filter(Boolean).slice(0, 3) : [];
        return { body, chips };
      },
    };
  }

  async function answer(u, lang, text, from, today, send, matter, image) {
    const L = usContent(lang);
    const sk = skills(u, L, today, lang), tools = toolDefs(L);
    const ctx = contextOf(u, L, today, from, lang, matter);
    const past = db.all('SELECT * FROM chat_msgs WHERE user_id = ? AND day = ? ORDER BY id DESC LIMIT 12', u.id, today).reverse();
    const messages = [{ role: 'system', content: systemPrompt(lang, ctx) }];
    for (const m of past) {
      if (m.role === 'user') messages.push({ role: 'user', content: m.cards && m.cards !== '[]' ? `${m.text} (with a photo; you can no longer see it, go by your reply)` : m.text });
      else {
        messages.push({ role: 'assistant', content: m.text || '(cards only)' });
        if (m.facts) messages.push({ role: 'developer', content: `Skill results shown as cards with that reply: ${m.facts}` });
      }
    }
    messages.push({ role: 'user', content: image ? [{ type: 'input_text', text }, { type: 'input_image', image_url: image, detail: 'high' }] : text });
    const round = mode === 'fake' ? fakeRound : openaiRound;
    const st = { messages, prevId: null, pending: [] };
    const cards = [], facts = [];
    const usage = { in: 0, cached: 0, out: 0 };
    let gate = textGate(send), said = '';
    for (let k = 0; k < 4; k++) {
      const last = k === 3; // 最后一轮不让调技能，逼它说话
      requireSharing(u, image ? 'photo' : 'chat'); // recheck before each follow-up tool round
      const r = await round(st, tools, (d) => gate.push(d), last);
      if (r.usage) { usage.in += r.usage.prompt_tokens || 0; usage.cached += r.usage.prompt_tokens_details?.cached_tokens || 0; usage.out += r.usage.completion_tokens || 0; }
      gate.flush();
      if (!r.calls.length) break;
      // 这一轮在调技能之前说的话留着（页面上已经显示了），接着往下写
      said += gate.result().body ? gate.result().body + '\n' : '';
      gate = textGate(send);
      messages.push({ role: 'assistant', content: r.text || '', calls: r.calls }); // 假模型看这个
      st.pending = [];
      for (const call of r.calls) {
        let out;
        try {
          if (!sk[call.name]) throw new Error('no such skill');
          const res = sk[call.name](JSON.parse(call.args || '{}'));
          if (image && res.card.kind === 'fit') res.card.photo = true;
          cards.push(res.card); facts.push(`${call.name} ${JSON.stringify(res.facts)}`);
          send({ t: 'card', card: res.card });
          out = res.facts;
        } catch (e) { out = { error: e.message }; }
        st.pending.push({ type: 'function_call_output', call_id: call.id, output: JSON.stringify(out) });
      }
    }
    const { body, chips } = gate.result();
    return { body: (said + body).trim(), chips, cards, facts: facts.join('; ').slice(0, 3000), usage };
  }

  // ---------- 接口 ----------
  // dayFacts：某一天对这个人怎样（解签用，和对话里 look_day 说的一样）
  const dayFacts = (u, lang, date) => {
    const L = usContent(lang), c = chartOf(u), me = L.pillars.find((p) => p.cn === c.pillars[2]);
    let day = null; try { day = skills(u, L, date, lang).look_day({ date }).facts; } catch {}
    return { yourSign: me?.name, yourElement: elOf(c.dm), ...(day || {}) };
  };
  return Object.assign(register, { dayFacts });
  function register(route) {
    route('GET', '/api/chat', async ({ req }) => {
      const u = requireUser(req), day = bjDay();
      const list = db.all('SELECT * FROM chat_msgs WHERE user_id = ? AND day = ? ORDER BY id', u.id, day).map(msgOut);
      return { on: !!mode, day, daily: DAILY, left: Math.max(0, DAILY - usedToday(u, day)), list };
    });
    route('POST', '/api/chat', async ({ req, res, body }) => {
      const u = requireUser(req);
      if (!mode) throw new HttpError(503, 'AI 追问暂时不可用', { error: 'chat_off' });
      if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
      const a = access(u);
      if (a.mode === 'blocked') throw new HttpError(402, '免费体验已用完', { error: 'paywall', access: a, ...priceInfo() });
      const text = String(body.text || '').trim().slice(0, 300);
      if (!text) throw bad('写下你想问的');
      const day = bjDay();
      if (usedToday(u, day) >= DAILY) throw new HttpError(429, `今天的 ${DAILY} 次已经问完了，明天再来`, { error: 'chat_limit', daily: DAILY });
      if (busy.has(u.id)) throw new HttpError(409, '上一条还在回答', { error: 'chat_busy' });
      if (db.get("SELECT COUNT(*) n FROM chat_msgs WHERE role = 'user' AND created_at > ?", new Date(Date.now() - DAY_MS).toISOString()).n >= GLOBAL) {
        log.error(`[chat] 全站 24 小时已到 ${GLOBAL} 条，先停一停`);
        throw new HttpError(503, 'AI 追问暂时不可用', { error: 'chat_off' });
      }
      const lang = ['en', 'es', 'zh', 'zh-Hant'].includes(req.headers['x-lang']) ? req.headers['x-lang'] : 'en';
      const from = ['lot', 'day'].includes(body.from) ? body.from : '';
      const matter = from === 'lot' ? parseInt(body.matter, 10) || 0 : 0;
      // 照片只在这一次请求里转给 AI，不存库、不进日志；库里只记一笔「带了照片」
      const image = body.image ? String(body.image) : '';
      if (image && (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > 2e6)) throw bad('图片不对或太大');
      requireSharing(u, image ? 'photo' : 'chat');
      busy.add(u.id);
      const t0 = Date.now();
      const qid = Number(db.run("INSERT INTO chat_msgs(user_id, day, role, text, cards, created_at) VALUES(?,?,'user',?,?,?)", u.id, day, text, image ? '[{"kind":"photo"}]' : '[]', nowIso()).lastInsertRowid);
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
      let open = true;
      res.on('close', () => { open = false; });
      const send = (ev) => { if (open) res.write(`data: ${JSON.stringify(ev)}\n\n`); };
      send({ t: 'start', id: qid });
      try {
        const r = await answer(u, lang, text, from, day, send, matter, image);
        if (!r.body && !r.cards.length) throw new Error('empty answer');
        const id = Number(db.run("INSERT INTO chat_msgs(user_id, day, role, text, cards, chips, facts, model, tok_in, tok_cached, tok_out, ms, created_at) VALUES(?,?,'assistant',?,?,?,?,?,?,?,?,?,?)",
          u.id, day, r.body, JSON.stringify(r.cards), JSON.stringify(r.chips), r.facts, mode === 'fake' ? 'fake' : MODEL, r.usage.in, r.usage.cached, r.usage.out, Date.now() - t0, nowIso()).lastInsertRowid);
        send({ t: 'done', id, chips: r.chips, left: Math.max(0, DAILY - usedToday(u, day)) });
        log.info(`[chat] user=${u.id} ${lang} cards=${r.cards.map((c) => c.kind).join(',') || '-'} in=${r.usage.in}(${r.usage.cached}) out=${r.usage.out} ${Date.now() - t0}ms`);
      } catch (e) {
        // 没答出来：这一条不算次数
        db.run('DELETE FROM chat_msgs WHERE id = ?', qid);
        log.error(`[chat] user=${u.id} ${e.message}`);
        send({ t: 'error', message: 'failed' });
      } finally {
        busy.delete(u.id);
        res.end();
      }
      return { __streamed: true };
    });
  }
}
