// 中文名（美国版，英文和西语界面）：外国人输入自己的名字和想要的感觉，按出生盘的喜用五行起一个真正的中文名。
// 先告诉他名字为什么这样起（五行里缺什么、名字要带什么），再由他自己选：三个按读音推荐的姓（也可以从姓氏库里自己挑，或者不要姓，
// 只取两个字当笔名），三个名字里挑一个，每个字的寓意都写给他看。选定以后 30 天不变，过了 30 天可以再选一次。
// 服务端一次生成完整结果（三个姓、三个名字），没解锁前只给姓和名字会带的五行，名字本身不出服务器。
// 硬边界只有：姓和名的每个字都必须在 content/names.json 的字库里（不在就带着原因重试），以及输出的结构和长度；
// 音、义、谐音、搭配、性别感都交给提示词（content/name-prompt.md）里的模型判断。
// 模型和问问今天共用 CHAT_AI / OPENAI_API_KEY（NAME_MODEL、NAME_EFFORT 可单独设）；CHAT_AI=fake 时按字库确定性地拼一个（测试和本地）。
// 解锁：真付费会员（users.member_until 在未来，不看公测期的 MEMBER_FOR_ALL）含一个名字；其他人单买一次（Gumroad 或支付宝，见 app.js 的 unlocks）。
// 读音：OpenAI TTS（NAME_TTS_MODEL，默认 gpt-4o-mini-tts），每个名字只生成一次、存成文件；没有就由浏览器的 speechSynthesis 读。
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { strokesOf, strokeFile, sealSvg } from './seal.js';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
const WX = '木火土金水';
const GAN = '甲乙丙丁戊己庚辛壬癸';
export const VIBES = ['steady', 'gentle', 'poetic'];
const VIBE_TEXT = {
  steady: 'steady — grounded, dependable, quietly strong',
  gentle: 'gentle — warm, soft, kind',
  poetic: 'poetic — evocative, literary, like a line from an old poem',
};
const PY_RE = /^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+$/;

// ---------- 字库 ----------
export function loadNameLibrary(dir = path.join(HERE, '../content')) {
  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'names.json'), 'utf8'));
  const fail = (m) => { throw new Error(`content/names.json：${m}`); };
  const surnames = new Map(), chars = new Map();
  for (const row of raw.surnames || []) {
    const [c, py] = row;
    if ([...String(c)].length !== 1 || !PY_RE.test(py || '')) fail(`姓 ${JSON.stringify(row)} 格式不对`);
    if (surnames.has(c)) fail(`姓「${c}」重复`);
    if (!strokesOf(c)) fail(`姓「${c}」没有笔画数据`);
    surnames.set(c, { c, py });
  }
  for (const row of raw.chars || []) {
    const [c, py, wx, g, en, es] = row;
    if ([...String(c)].length !== 1 || !PY_RE.test(py || '') || !WX.includes(wx) || wx.length !== 1 || !['m', 'f', 'n'].includes(g) || !en || !es) fail(`字 ${JSON.stringify(row)} 格式不对`);
    if (chars.has(c)) fail(`字「${c}」重复`);
    if (!strokesOf(c)) fail(`字「${c}」没有笔画数据`);
    chars.set(c, { c, py, el: WX.indexOf(wx), g, en, es });
  }
  if (surnames.size < 50 || chars.size < 200) fail('字库太小');
  // plain：一眼看得出属于这一行的字（三点水、木字旁、金字旁……），给人挑字时排在前面
  const plain = new Map();
  for (const [wx, list] of Object.entries(raw.plain || {})) [...list].forEach((c, i) => { if (chars.get(c)?.el !== WX.indexOf(wx)) fail(`plain 里的「${c}」不是${wx}行的字`); plain.set(c, i); });
  return { surnames, chars, plain };
}

// 带声调的拼音：姓大写开头，名连写，第二个音节以 a/o/e 开头时加隔音符（Xī'ān）
const cap = (s) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
export function namePinyin(surPy, givenPys) {
  const given = givenPys.map((p, i) => (i && /^[aoeāáǎàōóǒòēéěè]/.test(p) ? "'" + p : p)).join('');
  return `${cap(surPy)} ${cap(given)}`;
}

const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');
const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const toneless = (py) => fold(py);

// 检查模型给的结果：姓和每个字都在字库里，三个名字各不相同，文字不空、不过长。返回整理好的结果，不合格抛出原因（重试时告诉模型）
export function checkName(out, lib, picks) {
  if (!out || typeof out !== 'object' || !Array.isArray(out.surnames) || !Array.isArray(out.names)) throw new Error('the answer is not in the required shape');
  const text = (v, what) => { const s = String(v ?? '').trim(); if (!s) throw new Error(`${what} is empty`); if (s.length > 320) throw new Error(`${what} is too long`); return s; };
  if (out.surnames.length !== 3) throw new Error('give exactly three surnames');
  const surs = new Set();
  const surnames = out.surnames.map((x, i) => {
    const c = String(x?.char || '').trim();
    if (!lib.surnames.has(c)) throw new Error(`the surname "${c}" is not in the surname list`);
    if (surs.has(c)) throw new Error(`surname ${i + 1} repeats another surname`);
    surs.add(c);
    return { c, sound: text(x.sound, `sound of surname ${i + 1}`) };
  });
  if (out.names.length !== 3) throw new Error('give exactly three names');
  const seen = new Set();
  const candidates = out.names.map((n, i) => {
    const given = String(n.given || '').trim(), cs = [...given];
    if (cs.length < 1 || cs.length > 2) throw new Error(`name ${i + 1} "${given}" must have one or two given-name characters`);
    const bad = cs.filter((c) => !lib.chars.has(c));
    if (bad.length) throw new Error(`name ${i + 1} uses ${bad.map((c) => `"${c}"`).join(', ')}, which ${bad.length > 1 ? 'are' : 'is'} not in the given-name list`);
    const other = picks?.length ? cs.filter((c) => !picks.includes(c)) : [];
    if (other.length) throw new Error(`name ${i + 1} uses ${other.map((c) => `"${c}"`).join(', ')}, which the person did not choose; use only ${picks.join(', ')}`);
    if (seen.has(given)) throw new Error(`name ${i + 1} repeats another name`);
    seen.add(given);
    if (!Array.isArray(n.characters) || n.characters.length !== cs.length) throw new Error(`name ${i + 1} needs one entry in "characters" for each of its ${cs.length} character(s), in order`);
    return { given, meaning: text(n.meaning, `meaning of name ${i + 1}`), sound: text(n.sound, `sound of name ${i + 1}`), chart: text(n.chart, `chart of name ${i + 1}`), tattoo: text(n.tattoo, `tattoo of name ${i + 1}`),
      notes: n.characters.map((x, k) => text(x, `character ${k + 1} of name ${i + 1}`)) };
  });
  return { surnames, elementNote: text(out.element_note, 'element_note'), candidates };
}

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['surnames', 'element_note', 'names'],
  properties: {
    surnames: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'object', additionalProperties: false, required: ['char', 'sound'], properties: { char: { type: 'string', description: 'one character from the surname list' }, sound: { type: 'string' } } } },
    element_note: { type: 'string' },
    names: {
      type: 'array', minItems: 3, maxItems: 3,
      items: { type: 'object', additionalProperties: false, required: ['given', 'characters', 'meaning', 'sound', 'chart', 'tattoo'],
        properties: { given: { type: 'string', description: 'the given name only: one or two characters from the given-name list' }, characters: { type: 'array', items: { type: 'string' }, description: 'one sentence per character of the given name, in order' },
          meaning: { type: 'string' }, sound: { type: 'string' }, chart: { type: 'string' }, tattoo: { type: 'string' } } },
    },
  },
};

// ---------- 起名的模型：openai / fake ----------
export function makeNamer(env, lib, fetchImpl = globalThis.fetch, log = console) {
  const PROMPT = fs.readFileSync(path.join(HERE, '../content/name-prompt.md'), 'utf8');
  const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const mode = env.CHAT_AI === 'openai' && env.OPENAI_API_KEY ? 'openai' : env.CHAT_AI === 'fake' ? 'fake' : null;
  const model = env.NAME_MODEL || env.CHAT_MODEL || 'gpt-6.2-sol';
  const effort = env.NAME_EFFORT || env.CHAT_EFFORT || 'high';
  const surnameList = [...lib.surnames.values()].map((s) => `${s.c} ${s.py}`).join('\n');
  const libraryList = [0, 1, 2, 3, 4].map((e) => `### ${EL[e]}\n` + [...lib.chars.values()].filter((x) => x.el === e).map((x) => `${x.c} ${x.py} ${EL[e]} ${x.en}${x.g !== 'n' ? ` (${x.g === 'm' ? 'masculine' : 'feminine'} feel)` : ''}`).join('\n')).join('\n\n');

  function prompt(p) {
    const chosen = (p.picks || []).map((c) => lib.chars.get(c));
    const vars = { given: p.given || '(not given)', family: p.family || '(not given)', vibe: chosen.length ? 'shown by the characters they chose themselves (below)' : VIBE_TEXT[p.vibe],
      picks: chosen.length ? `The person has already chosen the characters for their name themselves, from the families their chart needs: ${chosen.map((x) => `${x.c} (${x.py}, ${EL[x.el]}, ${x.en})`).join('; ')}. Build every given name ONLY from these characters: try each pairing in both orders, say it aloud, and keep the three a native speaker finds most natural and beautiful (one of them may be a single character when it stands well alone). Never add a character they did not choose. When a pairing is only passable, still give it and say so honestly in its \`sound\`.${p.given ? '' : ' They did not give their own name and want no surname: for \`surnames\` give any three common surnames that sit well with the names, and in each \`sound\` say how the name sounds when spoken (its rhythm and tones) instead of an echo.'}` : 'They have not chosen characters; choose freely from the given-name list.', use: p.pen ? 'without a surname, as a pen name, nickname or handle; the given name on its own matters most' : 'as a full name with a surname; they may also use the given name on its own', gender: p.gender, dayEl: EL[p.dayEl], strength: p.strong ? 'strong' : 'a little weak',
      xi: p.xi.map((e) => EL[e]).join(', '), main: (p.mains || [p.xi[0]]).map((e) => EL[e]).join(' and '), mainRule: (p.mains || [p.xi[0]]).length > 1 ? `every given name must carry both: a two-character name has one ${EL[p.mains[0]]} character and one ${EL[p.mains[1]]} character, and a one-character name has either` : `every given name must have at least one ${EL[(p.mains || [p.xi[0]])[0]]} character`, ji: p.ji.map((e) => EL[e]).join(', ') || 'none', lang: p.lang === 'es' ? 'Latin American Spanish (use tú)' : 'English', surnames: surnameList, library: libraryList };
    return PROMPT.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
  }
  async function openaiOnce(input) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), parseInt(env.NAME_TIMEOUT_MS || '150000', 10));
    try {
      const r = await fetchImpl(base + '/responses', {
        method: 'POST', signal: ctl.signal, headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, reasoning: { effort }, max_output_tokens: 12000, input, text: { format: { type: 'json_schema', name: 'chinese_name', strict: true, schema: SCHEMA } } }),
      });
      if (!r.ok) throw Object.assign(new Error(`openai ${r.status}: ${(await r.text()).slice(0, 300)}`), { fatal: true });
      const j = await r.json();
      const text = (j.output || []).flatMap((o) => o.content || []).filter((c) => c.type === 'output_text').map((c) => c.text).join('');
      return JSON.parse(text);
    } finally { clearTimeout(timer); }
  }
  // 假的：按名字的首音挑姓，按喜用五行和性别从字库里挑字，同样的输入同样的结果
  function fakeOnce(p) {
    const f = fold(p.family), h = hash(`${p.given}|${p.family}|${p.vibe}`);
    const start = f.startsWith('sm') || f.startsWith('sch') ? 'sh' + f.slice(f.startsWith('sch') ? 3 : 2) : f;
    // 三个姓：按拼音和姓氏开头相同的字母数排
    const surs = [...lib.surnames.values()].map((s, i) => { const py = toneless(s.py); let k = 0; while (k < py.length && py[k] === start[k]) k++; return { s, k, i }; }).sort((a, b) => b.k - a.k || a.i - b.i).slice(0, 3).map((x) => x.s);
    const want = p.gender === 'male' ? 'f' : p.gender === 'female' ? 'm' : '';
    const pool = [...lib.chars.values()].filter((x) => p.xi.includes(x.el) && x.g !== want);
    // 名字用他要补的那一行或两行的字
    const need = p.mains || [p.xi[0]], of = (e) => pool.filter((x) => x.el === e), from = (list, i) => list[parseInt(h.slice(i * 6, i * 6 + 6), 16) % list.length].c;
    const pick = (i, k) => { const l = of(need[k % need.length]); return from(l.length ? l : pool, i); };
    const givens = []; let i = 0;
    if (p.picks?.length) {
      const a = p.picks.filter((c) => lib.chars.get(c).el === need[0]), b = need.length > 1 ? p.picks.filter((c) => lib.chars.get(c).el === need[1]) : a;
      const all = a.flatMap((x) => b.filter((y) => y !== x).flatMap((y) => (need.length > 1 ? [x + y, y + x] : [x + y])));
      for (let k = 0; givens.length < 3 && k < all.length; k++) { const g = all[(parseInt(h.slice(0, 6), 16) + k * 5) % all.length]; if (!givens.includes(g)) givens.push(g); }
      for (const g of all) if (givens.length < 3 && !givens.includes(g)) givens.push(g);
      i = 9;
    }
    while (givens.length < 3 && i < 9) { const g = givens.length === 2 ? pick(i, 0) : pick(i, 0) + pick(i + 1, need.length > 1 ? 1 : 0); i += givens.length === 2 ? 1 : 2; if (new Set(g).size === [...g].length && !givens.includes(g)) givens.push(g); }
    const es = p.lang === 'es', els = p.xi.map((e) => EL[e]).join(es ? ' y ' : ' and ');
    return {
      surnames: surs.map((sur) => ({ char: sur.c, sound: es ? `${cap(sur.py)} suena como el inicio de ${p.family}.` : `${cap(sur.py)} echoes the start of ${p.family}.` })),
      element_note: es ? `Tu elemento del día pide apoyo de ${els}.` : `Your day element is balanced by ${els}, so your name carries them.`,
      names: givens.map((g) => ({ given: g,
        characters: [...g].map((c) => { const x = lib.chars.get(c); return es ? `Significa «${x.es}» y trae ${EL[x.el]}.` : `It means “${x.en}” and brings ${EL[x.el]}.`; }),
        meaning: es ? `Un nombre sereno con ${[...g].map((c) => lib.chars.get(c).es).join(' y ')}.` : `A calm name of ${[...g].map((c) => lib.chars.get(c).en).join(' and ')}.`,
        sound: !p.given ? (es ? 'Dos sílabas claras, fáciles de decir.' : 'Two clear syllables, easy to say.') : es ? `Recuerda el sonido de ${p.given}.` : `It loosely echoes ${p.given}.`,
        chart: es ? `Lleva ${els}, tus elementos favorables.` : `It carries ${els}, your favorable elements.`,
        tattoo: es ? 'Seguro y elegante como tatuaje.' : 'Safe and dignified as a tattoo.' })),
    };
  }
  return {
    mode, model: mode === 'fake' ? 'fake' : model, prompt,
    // 最多试 3 次：结构或字库不对就把原因附在提示词后面重来
    async generate(p, check) {
      if (!mode) throw new Error('naming is off');
      const base = prompt(p);
      let input = base, last;
      for (let attempt = 1; attempt <= 3; attempt++) {
        if (attempt > 1) check?.();
        let raw;
        try { raw = mode === 'fake' ? fakeOnce(p) : await openaiOnce(input); } catch (e) { if (e.fatal || e.name === 'AbortError' || attempt === 3) throw e; last = e; log.error(`[name] 第 ${attempt} 次出错：${e.message}`); continue; }
        try { return checkName(raw, lib, p.picks); } catch (e) {
          last = e; log.info(`[name] 第 ${attempt} 次不合格：${e.message}`);
          input = `${base}\n\n## Your previous answer was rejected\n\n${e.message}. Answer again from scratch, using only characters from the two lists above.`;
        }
      }
      throw last;
    },
  };
}

// ---------- 接口 ----------
export function registerNames({ requireSharing, route, db, env, log, fetch: fetchImpl = globalThis.fetch, HttpError, bad, requireUser, chartOf, bjDay, nowIso, yearlyPlus, unlocked, grantUnlock, nameOffer, limit, namer: injected }) {
  const lib = loadNameLibrary();
  const namer = injected || makeNamer(env, lib, fetchImpl, log);
  const DAILY = parseInt(env.NAME_DAILY || '3', 10) || 3;
  const allowed = new Set([...lib.surnames.keys(), ...lib.chars.keys(), '之', '印', '名']); // 之印：名章补的字；名：页面上写的「名」
  const busy = new Set();
  const C = {}, readUs = (f) => JSON.parse(fs.readFileSync(path.join(HERE, '../public/us', f), 'utf8'));
  const content = (lang) => (C[lang] ||= readUs(lang === 'es' ? 'content.es.json' : 'content.json'));
  const ES = readUs('i18n/es.json');
  const elWord = (e, lang) => (lang === 'es' ? ES[EL[e]] || EL[e] : EL[e]);
  const textLang = (req) => (req.headers['x-lang'] === 'es' ? 'es' : 'en');

  const rowOf = (u) => db.get('SELECT * FROM names WHERE user_id = ?', u.id);
  // 今天起过几次名：每次都算，失败的也算（一次失败最多是 3 次模型调用），NAME_DAILY 管住调用次数。
  // 有名字的记在 names 行上；还没有名字的人失败了没有行可记，先记在内存里（按天）
  const firstFails = new Map();
  const gensToday = (row, u) => (row && row.gens_day === bjDay() ? row.gens_n : 0) + (!row && u && firstFails.get(u.id)?.day === bjDay() ? firstFails.get(u.id).n : 0);
  // 存下来的结果：现在是三个姓（surnames），早先只有一个（surname）
  const parse = (row) => { const r = JSON.parse(row.result); if (!r.surnames) r.surnames = [r.surname]; return r; };
  // 他选的姓：一个字，或者 ''（不要姓，只用两个字的名）。还没选过就是推荐里的第一个
  const surOf = (row, r) => (row.surname_pick == null ? r.surnames[0].c : row.surname_pick);
  const surInfo = (c) => (c ? lib.surnames.get(c) || { c, py: '' } : null);
  const fullOf = (row, r, cand) => surOf(row, r) + cand.given;
  const KEEP_MS = (parseInt(env.NAME_KEEP_DAYS || '30', 10) || 30) * 86400000;
  // 选定的名字留到哪一刻：选定以后 30 天内不能换名、换姓、重起；老记录没有 chosen_at，按最后一次改动算
  const keptUntil = (row) => { if (!row || row.chosen == null) return null; const t = Date.parse(row.chosen_at || row.updated_at) + KEEP_MS; return t > Date.now() ? new Date(t).toISOString() : null; };
  function candidateOut(row, r, cand, lang) {
    const cs = [...cand.given].map((c) => lib.chars.get(c) || { c, py: '', el: -1, en: '', es: '' }), sur = surInfo(surOf(row, r));
    return {
      given: cand.given, full: (sur ? sur.c : '') + cand.given, pinyin: sur ? namePinyin(sur.py, cs.map((x) => x.py)) : namePinyin('', cs.map((x) => x.py)).trim(),
      surname: sur ? { c: sur.c, py: cap(sur.py) } : null,
      chars: cs.map((x, k) => ({ c: x.c, py: x.py, el: EL[x.el] || null, meaning: lang === 'es' ? x.es : x.en, note: cand.notes?.[k] || null })),
      elements: [...new Set(cs.map((x) => x.el).filter((e) => e >= 0))].map((e) => EL[e]),
      meaning: cand.meaning, sound: cand.sound, chart: cand.chart, tattoo: cand.tattoo,
    };
  }
  // 给页面的状态。没解锁时 candidates 不出现，名字只在服务器里
  function stateOf(u, row, lang) {
    if (!row) return null;
    const r = parse(row), open = unlocked(u, 'name'), sur = surInfo(surOf(row, r));
    const used = new Set(r.candidates.flatMap((c) => [...c.given].map((x) => lib.chars.get(x)?.el)).filter((e) => r.xi.includes(e)));
    const elements = (used.size ? r.xi.filter((e) => used.has(e)) : r.xi).map((e) => EL[e]);
    return {
      input: { given: row.given, family: row.family, vibe: row.vibe }, lang: row.lang,
      // 推荐的三个姓，和他现在用的那个（null：不要姓）；own：他自己从姓氏库里挑的，不在推荐里
      surnames: r.surnames.map((x) => ({ c: x.c, py: cap(surInfo(x.c).py), sound: x.sound })),
      surname: sur ? { c: sur.c, py: cap(sur.py), sound: r.surnames.find((x) => x.c === sur.c)?.sound || null, own: !r.surnames.some((x) => x.c === sur.c) } : null,
      elements, elementNote: r.elementNote,
      picks: (r.picks || []).map((c) => lib.chars.get(c)).filter(Boolean).map((x) => ({ c: x.c, py: x.py, el: EL[x.el], meaning: lang === 'es' ? x.es : x.en })),
      unlocked: open, chosen: open ? row.chosen : null, keptUntil: open ? keptUntil(row) : null,
      ...(open ? { candidates: r.candidates.map((c) => candidateOut(row, r, c, lang)) } : { count: r.candidates.length }),
    };
  }
  // 名字需要什么（不用模型）：五行各占多少，喜用里最弱的那一行就是名字要补的；再从字库里拿几个这一行的字当例子。
  // 例子不从他那三个还没解锁的名字里拿，免得被看出来
  // 名字要带哪几行：喜用里最弱的两行；最弱的那一行如果缺了一半以上（五行平分各 20%，它不到 10%），就只补这一行
  const mainsOf = (c) => { const total = c.force.reduce((a, b) => a + b, 0) || 1, by = c.xi.slice().sort((a, b) => c.force[a] - c.force[b]); return (c.force[by[0]] / total) * 100 < 10 || by.length < 2 ? [by[0]] : by.slice(0, 2); };
  // 每一行给他挑的字：按字库的顺序（常用的在前），去掉和他性别感相反的；两行各挑 2 到 3 个，只有一行就挑 3 到 4 个
  const PAGE = 48, pickRule = (mains) => (mains.length > 1 ? { min: 2, max: 3 } : { min: 3, max: 4 });
  const familyOf = (u, el) => { const not = u.gender === '男' ? 'f' : u.gender === '女' ? 'm' : ''; const rank = (x) => lib.plain.get(x.c) ?? 1e6; return [...lib.chars.values()].filter((x) => x.el === el && x.g !== not).sort((a, b) => rank(a) - rank(b)).slice(0, PAGE); };
  function needsOf(u, row, lang) {
    if (!u.birth_date) return null;
    const c = chartOf(u), total = c.force.reduce((a, b) => a + b, 0) || 1, share = c.force.map((x) => Math.round((x / total) * 100));
    const mains = mainsOf(c), main = mains[0];
    const hidden = new Set(row ? parse(row).candidates.flatMap((x) => [...x.given]) : []);
    const h = hash(`needs|${u.id}`), samples = [];
    mains.forEach((el, k) => { const pool = [...lib.chars.values()].filter((x) => x.el === el && !hidden.has(x.c)), want = samples.length + 6 / mains.length; for (let i = 0; samples.length < want && i < 12 && pool.length; i++) { const x = pool[parseInt(h.slice((k * 12 + i) * 2, (k * 12 + i) * 2 + 4), 16) % pool.length]; if (!samples.includes(x)) samples.push(x); } });
    return { families: mains.map((e) => ({ el: EL[e], ...pickRule(mains), chars: familyOf(u, e).map((x) => ({ c: x.c, py: x.py, meaning: lang === 'es' ? x.es : x.en })) })),
      share: share.map((n, e) => ({ el: EL[e], n })), main: EL[main], mains: mains.map((e) => EL[e]), scarce: share[main] <= 3, want: c.xi.map((e) => EL[e]),
      samples: samples.map((x) => ({ c: x.c, py: x.py, el: EL[x.el], meaning: lang === 'es' ? x.es : x.en })) };
  }
  const surnameList = [...lib.surnames.values()].map((x) => [x.c, cap(x.py)]);
  const out = (u, req) => { const row = rowOf(u), lang = textLang(req); return { name: stateOf(u, row, lang), needs: needsOf(u, row, lang), surnameList, keepDays: Math.round(KEEP_MS / 86400000), offer: nameOffer(u), gensLeft: Math.max(0, DAILY - gensToday(row, u)), on: !!namer.mode, tts: ttsOn }; };
  const kept = (row) => { const until = keptUntil(row); if (until) throw new HttpError(409, 'Your name is kept for 30 days. You can choose again after that.', { error: 'name_kept', until }); };

  route('GET', '/api/name', async ({ req }) => out(requireUser(req), req));

  route('POST', '/api/name', async ({ req, body }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    if (!namer.mode) throw new HttpError(503, 'Naming is not available right now.');
    const word = (v, what) => {
      const s = String(v ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
      if (!s || s.length > 40 || !/^[\p{L}\p{M}][\p{L}\p{M}' .\-’]*$/u.test(s)) throw bad(`Please write your ${what} name in letters.`);
      return s;
    };
    // 自己挑字的不用姓，也就不用报自己的名字
    const own = Array.isArray(body.picks) && !String(body.given ?? '').trim() && !String(body.family ?? '').trim();
    const given = own ? '' : word(body.given, 'given'), family = own ? '' : word(body.family, 'family');
    const vibe = VIBES.includes(body.vibe) ? body.vibe : 'gentle';
    // 要不要姓：full（默认，带姓）还是 pen（只要两个字的名）
    const pick = body.use === 'pen' || own ? '' : null;
    const row = rowOf(u), today = bjDay();
    kept(row);
    if (gensToday(row, u) >= DAILY) throw new HttpError(429, 'You can make a new name a few times a day. Please try again tomorrow.', { error: 'name_limit' });
    if (busy.has(u.id)) throw new HttpError(409, 'Your name is already being made.', { error: 'name_busy' });
    const check = () => requireSharing(u, 'name');
    check();
    busy.add(u.id);
    try {
      const c = chartOf(u), lang = textLang(req);
      const gender = u.gender === '男' ? 'male' : u.gender === '女' ? 'female' : 'not given';
      const mains = mainsOf(c), rule = pickRule(mains);
      // 他自己挑的字（可以不给，老页面）：都在要补的那几行给他看的字里，每一行挑够数
      const picks = Array.isArray(body.picks) ? [...new Set(body.picks.map((x) => String(x)))] : null;
      if (picks) {
        const by = mains.map((e) => { const ok = new Set(familyOf(u, e).map((x) => x.c)); return picks.filter((x) => ok.has(x)); });
        if (by.flat().length !== picks.length || by.some((l) => l.length < rule.min || l.length > rule.max)) throw bad('Choose your characters first.');
      }
      const p = { given, family, vibe, lang, gender, picks, pen: pick === '', mains, dayEl: GAN.indexOf(c.dm) >> 1, strong: !!c.strong, xi: c.xi.slice(), ji: c.ji.slice() };
      const n = gensToday(row, u) + 1; // 这一次先记上，成不成都算
      if (row) db.run('UPDATE names SET gens_day = ?, gens_n = ? WHERE user_id = ?', today, n, u.id);
      else firstFails.set(u.id, { day: today, n });
      let r;
      try { r = await namer.generate(p, check); } catch (e) { log.error(`[name] 起名失败 user=${u.id}: ${e.message}`); throw new HttpError(502, 'We could not make your name just now. Please try again.', { error: 'name_failed' }); }
      const result = JSON.stringify({ ...r, xi: p.xi, ...(picks ? { picks } : {}) }), t = nowIso();
      if (row) db.run('UPDATE names SET given = ?, family = ?, vibe = ?, lang = ?, result = ?, chosen = NULL, chosen_at = NULL, surname_pick = ?, model = ?, gens_day = ?, gens_n = ?, updated_at = ? WHERE user_id = ?', given, family, vibe, lang, result, pick, namer.model, today, n, t, u.id);
      else db.run('INSERT INTO names(user_id, given, family, vibe, lang, result, surname_pick, model, gens_day, gens_n, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', u.id, given, family, vibe, lang, result, pick, namer.model, today, n, t, t);
      firstFails.delete(u.id);
      log.info(`[name] 已生成 user=${u.id} ${r.surnames.map((x) => x.c).join('')} ${r.candidates.map((x) => x.given).join('/')}`);
    } finally { busy.delete(u.id); }
    return out(u, req);
  });

  // 解锁：已解锁直接返回；年付会员用会员含的那一个；否则要付款
  route('POST', '/api/name/unlock', async ({ req }) => {
    const u = requireUser(req);
    if (!rowOf(u)) throw bad('Make your name first.');
    if (!unlocked(u, 'name')) {
      if (!yearlyPlus(u)) throw new HttpError(402, 'Unlock your name to see it.', { error: 'need_pay', offer: nameOffer(u) });
      // TestFlight must not create a permanent unlock on the website.
      if (u.claimAppleName) { u.claimAppleName(); u.iap.name = true; }
      else grantUnlock(u.id, 'name', 'member', null);
    }
    db.run('UPDATE names SET unlocked_at = COALESCE(unlocked_at, ?) WHERE user_id = ?', nowIso(), u.id);
    return out(u, req);
  });

  route('POST', '/api/name/choose', async ({ req, body }) => {
    const u = requireUser(req), row = rowOf(u);
    if (!row || !unlocked(u, 'name')) throw new HttpError(402, 'Unlock your name to see it.', { error: 'need_pay' });
    const i = Number(body.i);
    if (!Number.isInteger(i) || i < 0 || i >= parse(row).candidates.length) throw bad('Pick one of your names.');
    if (row.chosen !== i) kept(row);
    // 选定：从这一刻起留 30 天。还在保留期里再点同一个，不重新计时
    if (row.chosen !== i || !keptUntil(row)) db.run('UPDATE names SET chosen = ?, chosen_at = ?, updated_at = ? WHERE user_id = ?', i, nowIso(), nowIso(), u.id);
    return out(u, req);
  });

  // 选姓：推荐的三个、姓氏库里的任何一个，或者 ''（不要姓）。不用解锁；名字选定以后跟着名字一起留 30 天
  route('POST', '/api/name/surname', async ({ req, body }) => {
    const u = requireUser(req), row = rowOf(u);
    if (!row) throw bad('Make your name first.');
    const c = String(body.c ?? '').trim();
    if (c && !lib.surnames.has(c)) throw bad('Pick a surname from the list.');
    if (c !== surOf(row, parse(row))) { kept(row); db.run('UPDATE names SET surname_pick = ?, updated_at = ? WHERE user_id = ?', c, nowIso(), u.id); }
    return out(u, req);
  });

  // 笔画数据（hanzi-writer 的格式），只给字库里的字和名章补的「之」「印」
  route('GET', '/api/name/strokes/:c', async ({ params }) => {
    const c = params.c.replace(/\.json$/, '');
    if (!allowed.has(c)) throw new HttpError(404, 'Not found');
    return { __raw: fs.readFileSync(strokeFile(c)), __type: 'application/json', __headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } };
  });
  // 名章：/api/seal/史明远.svg（以后壁纸、朋友报告、签卡都盖这个章）
  route('GET', '/api/seal/:chars', async ({ params, q }) => {
    const chars = [...params.chars.replace(/\.svg$/, '')];
    if (chars.length < 1 || chars.length > 4 || chars.some((c) => !allowed.has(c))) throw new HttpError(404, 'Not found');
    const size = Math.min(1200, Math.max(40, parseInt(q.get('size'), 10) || 240));
    return { __raw: sealSvg(chars.join(''), { size }), __type: 'image/svg+xml', __headers: { 'Cache-Control': 'public, max-age=86400' } };
  });

  const pickOf = (u, row, q) => {
    if (!row || !unlocked(u, 'name')) throw new HttpError(402, 'Unlock your name to see it.', { error: 'need_pay' });
    const r = parse(row), i = q.has('i') ? Number(q.get('i')) : row.chosen ?? 0;
    const cand = r.candidates[i];
    if (!cand) throw new HttpError(404, 'Not found');
    return { r, cand, i };
  };

  // ----- 读音：OpenAI TTS，一个名字只生成一次，存成文件 -----
  const ttsOn = env.CHAT_AI === 'openai' && !!env.OPENAI_API_KEY && env.NAME_TTS !== '0';
  const TTS_MODEL = env.NAME_TTS_MODEL || 'gpt-4o-mini-tts', VOICE = env.NAME_TTS_VOICE || 'coral';
  const audioDir = env.NAME_AUDIO_DIR || (env.DB_PATH && env.DB_PATH !== ':memory:' ? path.join(path.dirname(env.DB_PATH), 'name-audio') : path.join(os.tmpdir(), 'flowday-name-audio'));
  const making = new Map();
  async function speak(full, py, u) {
    const file = path.join(audioDir, hash(`${full}|${TTS_MODEL}|${VOICE}`).slice(0, 20) + '.mp3');
    if (fs.existsSync(file)) return file;
    if (!ttsOn) return null;
    if (making.has(file)) return making.get(file);
    const job = (async () => {
      const call = (model) => fetchImpl((env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '') + '/audio/speech', {
        method: 'POST', signal: AbortSignal.timeout(60000), headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, voice: VOICE, input: full, response_format: 'mp3',
          ...(model.startsWith('gpt-') ? { instructions: `This is a Chinese personal name. Say it once in standard Mandarin, calmly and clearly, with careful tones: ${py}.` } : {}) }),
      });
      let r = await call(TTS_MODEL);
      if (!r.ok && TTS_MODEL !== 'tts-1') { log.error(`[name] TTS ${TTS_MODEL} ${r.status}: ${(await r.text()).slice(0, 200)}，改用 tts-1`); requireSharing(u, 'audio'); r = await call('tts-1'); }
      if (!r.ok) throw new Error(`TTS ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const buf = Buffer.from(await r.arrayBuffer());
      fs.mkdirSync(audioDir, { recursive: true });
      fs.writeFileSync(file + '.tmp', buf); fs.renameSync(file + '.tmp', file);
      return file;
    })().finally(() => making.delete(file));
    making.set(file, job);
    return job;
  }
  // 地址里带名字本身（n=全名）：名字换了地址就变，浏览器缓存一年也不会放出旧的读音；n 和现在的名字对不上（旧页面）就当没有录音
  route('GET', '/api/name/audio', async ({ req, q }) => {
    const u = requireUser(req), row = rowOf(u), { r, cand } = pickOf(u, row, q);
    const full = fullOf(row, r, cand);
    if (q.has('n') && q.get('n') !== full) throw new HttpError(404, 'No recording for this name yet.', { error: 'no_audio' });
    const py = namePinyin(surInfo(surOf(row, r))?.py || '', [...cand.given].map((c) => lib.chars.get(c)?.py || '')).trim();
    let file;
    if (ttsOn) requireSharing(u, 'audio');
    try { file = await speak(full, py, u); } catch (e) { log.error(`[name] 读音生成失败 ${full}: ${e.message}`); file = null; }
    if (!file) throw new HttpError(404, 'No recording for this name yet.', { error: 'no_audio' });
    const audio = JSON.parse(row.audio || '{}');
    if (audio[full] !== path.basename(file)) db.run('UPDATE names SET audio = ? WHERE user_id = ?', JSON.stringify({ ...audio, [full]: path.basename(file) }), u.id);
    return { __raw: fs.readFileSync(file), __type: 'audio/mpeg', __headers: { 'Cache-Control': 'private, max-age=31536000' } };
  });

  // ----- 名帖：和名字页一样的柔和样子——浅色底、一张名牌（色带、圆体大字、拼音）、吉祥物、逐字的小卡片；在服务端用 canvas 出图 -----
  let canvasMod = null, mascot = null, backdrop = null;
  const loadCanvas = async () => (canvasMod ||= await import('@napi-rs/canvas').then(async (m) => {
    for (const [f, n] of [['Inter-500.ttf', 'FD Sans'], ['Inter-600.ttf', 'FD Sans Bold'], ['Yozai-names.ttf', 'FD Hand']]) m.GlobalFonts.registerFromPath(path.join(HERE, 'fonts', f), n);
    m.GlobalFonts.registerFromPath(path.join(HERE, '../public/us/fonts/nunito.ttf'), 'FD Round');
    mascot = await m.loadImage(fs.readFileSync(path.join(HERE, '../public/us/art/luck/sig-name.webp'))).catch(() => null);
    backdrop = await Promise.resolve().then(() => m.loadImage(fs.readFileSync(path.join(HERE, '../public/us/art/luck/name-card.webp')))).catch(() => null);
    return m;
  }));
  const TEAL = '#74b9a6', SKY = '#7eaee0', AMBER = '#e9b55e', NAVY = '#25304a';
  const round = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  // 手写的字（悠哉字体，圆头的手写体）：描一圈圆角的边，像粗一点的彩笔写的
  const han = (ctx, c, cx, cy, size, color = NAVY) => { ctx.save(); ctx.font = `${size}px "FD Hand"`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineJoin = 'round'; ctx.lineWidth = size * 0.028; ctx.strokeText(c, cx, cy); ctx.fillText(c, cx, cy); ctx.restore(); };
  // 蜡笔的颗粒：在一张单独的画布上写好，再擦掉许多小点和几道细纹，贴回去
  function crayon(m, w, h, seed, draw) {
    const cv = m.createCanvas(Math.ceil(w), Math.ceil(h)), c = cv.getContext('2d'); draw(c);
    let x = parseInt(hash(seed).slice(0, 8), 16); const r = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; };
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < (w * h) / 190; i++) { c.globalAlpha = 0.2 + r() * 0.45; c.beginPath(); c.arc(r() * w, r() * h, 0.5 + r() * 1.3, 0, Math.PI * 2); c.fill(); }
    c.lineCap = 'round'; for (let i = 0; i < (w * h) / 5200; i++) { const px = r() * w, py = r() * h, l = 10 + r() * 34; c.globalAlpha = 0.18 + r() * 0.3; c.lineWidth = 0.8 + r() * 1.2; c.beginPath(); c.moveTo(px, py); c.lineTo(px + l, py - l * 0.55); c.stroke(); }
    return cv;
  }
  // 底：一张水彩画（和吉祥物、签筒同一套画风，四周是云、小旗和星星，中间留白）；画不在就铺一层淡淡的颜色
  function soft(ctx, W, H) {
    if (backdrop) { const k = Math.max(W / backdrop.width, H / backdrop.height), w = backdrop.width * k, h = backdrop.height * k; ctx.drawImage(backdrop, (W - w) / 2, (H - h) / 2, w, h); return; }
    ctx.fillStyle = '#FBF7EE'; ctx.fillRect(0, 0, W, H);
    for (const [x, y, rad, col] of [[120, 260, 760, TEAL], [1000, 760, 700, SKY], [160, 1560, 760, AMBER]]) { const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, col + '66'); g.addColorStop(1, col + '00'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  }
  function wrap(ctx, text, max) {
    const words = text.split(/\s+/), lines = []; let cur = '';
    for (const w of words) { const n = cur ? cur + ' ' + w : w; if (ctx.measureText(n).width > max && cur) { lines.push(cur); cur = w; } else cur = n; }
    if (cur) lines.push(cur);
    return lines;
  }
  async function card(u, row, r, cand, lang) {
    const m = await loadCanvas(), W = 1080, H = 1920, cv = m.createCanvas(W, H), ctx = cv.getContext('2d');
    const o = candidateOut(row, r, cand, lang), es = lang === 'es', CC = content(lang), tag = es ? 'MI NOMBRE CHINO' : 'MY CHINESE NAME';
    soft(ctx, W, H);
    ctx.textAlign = 'center';
    const INK = '#5a4632'; // 画里勾线的暖棕色
    // 一张便签纸：胶带贴着，歪一点点；名字是用蜡笔写上去的，下面画一道波浪线，再写拼音
    const chars = [...o.full], n = chars.length, cell = n <= 2 ? 310 : n === 3 ? 262 : 200, tw = Math.max(680, n * cell + 170), th = cell + 372, tx = (W - tw) / 2, ty = 320;
    ctx.save(); ctx.translate(W / 2, ty + th / 2); ctx.rotate(-0.03); ctx.translate(-W / 2, -(ty + th / 2));
    ctx.save(); ctx.shadowColor = 'rgba(90, 70, 50, .3)'; ctx.shadowBlur = 54; ctx.shadowOffsetY = 28; round(ctx, tx, ty, tw, th, 30); ctx.fillStyle = '#FFFCF3'; ctx.fill(); ctx.restore();
    ctx.save(); round(ctx, tx, ty, tw, th, 30); ctx.clip(); // 纸上淡淡的横线，右下角折起一点
    ctx.strokeStyle = 'rgba(126, 174, 224, .2)'; ctx.lineWidth = 3; for (let ly = ty + 150; ly < ty + th - 30; ly += 74) { ctx.beginPath(); ctx.moveTo(tx + 40, ly); ctx.lineTo(tx + tw - 40, ly); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(tx + tw - 96, ty + th); ctx.lineTo(tx + tw, ty + th - 96); ctx.lineTo(tx + tw, ty + th); ctx.closePath(); ctx.fillStyle = '#EFE6D2'; ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(W / 2, ty + 4); ctx.rotate(0.05); round(ctx, -150, -34, 300, 68, 6); ctx.fillStyle = TEAL; ctx.globalAlpha = 0.82; ctx.fill(); ctx.globalAlpha = 0.5; ctx.fillStyle = '#fff'; for (let k = -140; k < 150; k += 34) { ctx.beginPath(); ctx.moveTo(k, -34); ctx.lineTo(k + 14, -34); ctx.lineTo(k - 6, 34); ctx.lineTo(k - 20, 34); ctx.closePath(); ctx.fill(); } ctx.restore();
    ctx.fillStyle = '#3d8f7c'; ctx.font = '52px "FD Hand"'; ctx.textBaseline = 'alphabetic'; ctx.fillText(es ? 'Mi nombre chino' : 'My Chinese name', W / 2, ty + 112);
    const nameW = n * cell + 60, nameH = cell + 60, nx = W / 2 - nameW / 2, ny = ty + 128;
    ctx.drawImage(crayon(m, nameW, nameH, o.full, (c) => chars.forEach((ch, i) => han(c, ch, nameW / 2 + (i - (n - 1) / 2) * cell, nameH / 2 + 6, cell * 0.9))), nx, ny);
    const uy = ny + nameH + 10, uw = Math.min(tw - 150, n * cell * 0.92); // 波浪线
    ctx.drawImage(crayon(m, uw + 40, 60, o.full + '~', (c) => { c.strokeStyle = AMBER; c.lineWidth = 13; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); for (let px = 0; px <= uw; px += 6) { const py = 30 + Math.sin(px / 26) * 9; if (px) c.lineTo(20 + px, py); else c.moveTo(20, py); } c.stroke(); }), W / 2 - uw / 2 - 20, uy - 30);
    ctx.fillStyle = '#4b5a7a'; ctx.font = '500 70px "FD Sans"'; ctx.fillText(o.pinyin, W / 2, uy + 104, tw - 90); // 拼音不用手写体：它的 ī 像 T
    ctx.restore();
    // 吉祥物在纸的右下角，铅笔朝着刚画完的那道线
    if (mascot) { ctx.save(); ctx.translate(Math.min(tx + tw + 6, W - 150), ty + th - 96); ctx.rotate(0.1); ctx.scale(-1, 1); ctx.shadowColor = 'rgba(90, 70, 50, .3)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 14; ctx.drawImage(mascot, -150, -150, 300, 300); ctx.restore(); }
    // 意思
    let y = ty + th + 122;
    ctx.fillStyle = '#4a3d2e'; ctx.font = '700 46px "FD Round"';
    let lines = wrap(ctx, o.meaning, W - 240), lh = 62;
    if (lines.length > 3) { ctx.font = '700 40px "FD Round"'; lines = wrap(ctx, o.meaning, W - 220).slice(0, 4); lh = 54; }
    lines.forEach((l, i) => ctx.fillText(l, W / 2, y + i * lh));
    y += lines.length * lh + 30;
    // 逐字的小卡片：色块里的字、拼音、意思、它带来的那一行
    const cols = [...(o.surname ? [{ c: o.surname.c, py: o.surname.py.toLowerCase(), meaning: es ? 'apellido' : 'surname', el: null }] : []), ...o.chars], gap = 24, cw = Math.min(300, (W - 160 - gap * (cols.length - 1)) / cols.length), ch = 330, x0 = (W - cw * cols.length - gap * (cols.length - 1)) / 2;
    if (y + ch <= H - 270) {
      cols.forEach((col, k) => {
        const x = x0 + k * (cw + gap), cx = x + cw / 2, tint = col.el ? CC.elements[col.el].color : '#8690a6';
        ctx.save(); ctx.translate(cx, y + ch / 2); ctx.rotate((k % 2 ? 1 : -1) * 0.02); ctx.translate(-cx, -(y + ch / 2));
        ctx.save(); ctx.shadowColor = 'rgba(90, 70, 50, .2)'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 12; round(ctx, x, y, cw, ch, 44); ctx.fillStyle = '#FFFDF8'; ctx.fill(); ctx.restore();
        round(ctx, x, y, cw, ch, 44); ctx.strokeStyle = INK; ctx.globalAlpha = 0.55; ctx.lineWidth = 4; ctx.stroke(); ctx.globalAlpha = 1;
        round(ctx, cx - 64, y + 30, 128, 128, 40); ctx.fillStyle = tint; ctx.globalAlpha = 0.22; ctx.fill(); ctx.globalAlpha = 1;
        han(ctx, col.c, cx, y + 96, 92);
        ctx.fillStyle = NAVY; ctx.font = '600 38px "FD Sans Bold"'; ctx.fillText(col.py, cx, y + 208);
        ctx.fillStyle = '#6b6152'; ctx.font = '600 26px "FD Round"'; wrap(ctx, col.meaning, cw - 36).slice(0, 2).forEach((l, q) => ctx.fillText(l, cx, y + 246 + q * 30));
        if (col.el) { const word = elWord(EL.indexOf(col.el), lang).toUpperCase(); ctx.font = '800 21px "FD Round"'; ctx.letterSpacing = '2px'; const pw = ctx.measureText(word).width + 36; round(ctx, cx - pw / 2, y + ch - 50, pw, 36, 18); ctx.fillStyle = tint; ctx.fill(); ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(word, cx + 1, y + ch - 31); ctx.textBaseline = 'alphabetic'; ctx.letterSpacing = '0px'; }
        ctx.restore();
      });
      y += ch + 70;
    } else y += 30;
    // 日柱和五行：一粒小药丸；落款
    const c = chartOf(u), dayGz = c.pillars[2], p = CC.pillars.find((x) => x.cn === dayGz);
    const els = o.elements.map((e) => elWord(EL.indexOf(e), lang)).join(es ? ' y ' : ' & ');
    const line = es ? `Hecho para ${p ? p.name : dayGz}  ·  lleva ${els}` : `Made for ${p ? p.name : dayGz}  ·  carries ${els}`;
    ctx.font = '700 30px "FD Round"'; const lw = Math.min(W - 120, ctx.measureText(line).width + 72), ly = Math.min(y, H - 236);
    round(ctx, (W - lw) / 2, ly - 42, lw, 66, 33); ctx.fillStyle = 'rgba(255,253,248,.92)'; ctx.fill(); ctx.strokeStyle = INK; ctx.globalAlpha = 0.4; ctx.lineWidth = 3; ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#4a3d2e'; ctx.fillText(line, W / 2, ly + 2, lw - 40);
    ctx.fillStyle = '#4a3d2e'; ctx.font = '800 40px "FD Round"'; ctx.fillText('flow day', W / 2, H - 104);
    ctx.fillStyle = '#7d7262'; ctx.font = '600 24px "FD Round"'; ctx.fillText(publicHost(), W / 2, H - 64);
    return cv.encode('jpeg', 92);
  }
  const publicHost = () => String(env.PUBLIC_URL || 'flowday.mindflow.zone').replace(/^https?:\/\//, '').replace(/\/$/, '');
  route('GET', '/api/name/card.jpg', async ({ req, q }) => {
    const u = requireUser(req), row = rowOf(u), { r, cand } = pickOf(u, row, q);
    if (!limit('namecard:' + u.id, 30, 3600000)) throw new HttpError(429, 'Too many certificates in a short time. Please try again later.', { error: 'card_limit' });
    const lang = q.get('lang') === 'es' ? 'es' : 'en';
    return { __raw: await card(u, row, r, cand, lang), __type: 'image/jpeg', __headers: { 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline; filename="my-chinese-name.jpg"' } };
  });
  // 名章盖在别处（签卡）：选定了、解锁了的中文名全名，没有就是 null
  const sealName = (u) => {
    const row = rowOf(u);
    if (!row || row.chosen == null || !unlocked(u, 'name')) return null;
    const r = parse(row), cand = r.candidates[row.chosen];
    return cand ? fullOf(row, r, cand) : null;
  };
  return { lib, namer, sealName };
}
