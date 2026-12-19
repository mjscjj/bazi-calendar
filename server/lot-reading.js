// 解签（the lot master's reading，会员）：一支抽到的签，讲出签面上没有的东西，用他的语言：四句里哪一句是说给他的（签眼）、
// 他真正在问的是什么、该守住什么放下什么、看到什么迹象就是转机。签面已经有的白话解释不再重复，也不写「今天的能量」（那和签、和问的事都不相干）。
// 一支签每种语言只生成一次，存在 draws.reading。和 Ask Flow Day（server/chat.js）分工：这里是一次写好的一张卡，
// 接着想问的交给对话（对话的背景里带着这份解签，不再从头讲一遍）。早先写好的解签是旧样子（question、today），页面两种都认。
// 模型和对话共用 CHAT_AI / OPENAI_API_KEY（LOT_MODEL、LOT_EFFORT 可单独设，默认跟 CHAT_MODEL、CHAT_EFFORT）；CHAT_AI=fake 时出固定文字（测试和走查）。
import fs from 'node:fs';
import path from 'node:path';
import { checkText } from './ai.js';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const LANG_NAME = { en: 'English', es: 'Latin American Spanish (use tú)', zh: 'Simplified Chinese (简体中文)', 'zh-Hant': 'Traditional Chinese (繁體中文)' };
const STR = { type: 'string' };
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['opening', 'heart', 'lines', 'behind', 'keep', 'release', 'sign', 'step'],
  properties: {
    opening: STR,
    heart: { type: 'object', additionalProperties: false, required: ['line', 'why'], properties: { line: { type: 'integer', minimum: 1, maximum: 4, description: 'which of the four verse lines speaks to this person most' }, why: STR } },
    lines: { type: 'array', minItems: 4, maxItems: 4, items: STR, description: 'one entry per verse line, same order' },
    behind: STR, keep: STR, release: STR, sign: STR, step: STR,
  },
};

// 结构、长度、不该出现的词
export function checkLotReading(r, banned, cjk) {
  if (!r || typeof r !== 'object' || !Array.isArray(r.lines) || r.lines.length !== 4) throw new Error('wrong structure: lines must have exactly four entries');
  if (!r.heart || ![1, 2, 3, 4].includes(r.heart.line) || typeof r.heart.why !== 'string') throw new Error('wrong structure: heart.line must be 1, 2, 3 or 4, with a why');
  const short = [r.opening, r.heart.why, r.keep, r.release, r.sign, r.step], all = [...short, ...r.lines, r.behind];
  if (all.some((x) => typeof x !== 'string' || !x.trim())) throw new Error('wrong structure: every part must be written');
  checkText(all, banned);
  const k = cjk ? 0.4 : 1;
  if (short.some((x) => x.length > 400 * k) || r.lines.some((x) => x.length > 500 * k) || r.behind.length > 700 * k) throw new Error('too long');
  const c = (x) => x.trim();
  return { opening: c(r.opening), heart: { line: r.heart.line, why: c(r.heart.why) }, lines: r.lines.map(c), behind: c(r.behind), keep: c(r.keep), release: c(r.release), sign: c(r.sign), step: c(r.step) };
}

export function makeLotReader(env, fetchImpl = globalThis.fetch, log = console) {
  const PROMPT = fs.readFileSync(path.join(HERE, '../content/lot-reading-prompt.md'), 'utf8');
  const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const mode = env.CHAT_AI === 'openai' && env.OPENAI_API_KEY ? 'openai' : env.CHAT_AI === 'fake' ? 'fake' : null;
  const model = env.LOT_MODEL || env.CHAT_MODEL || 'gpt-6.2-sol';
  const effort = env.LOT_EFFORT || env.CHAT_EFFORT || 'high';

  // f = { lang, no, title, grade, keyword, verse[4], poem[4], jieqian[4], plain, reading, topic, question, day, today }
  function prompt(f) {
    const cjk = f.lang === 'zh' || f.lang === 'zh-Hant';
    const vars = {
      language: LANG_NAME[f.lang] || 'English', no: f.no, title: f.title, grade: f.grade, keyword: f.keyword || '-',
      verse: f.verse.map((l, i) => `  ${i + 1}. ${l}`).join('\n'), poem: f.poem.map((l, i) => `  ${i + 1}. ${l}`).join('\n'),
      jieqian: f.jieqian.join('，'), plain: f.plain, reading: f.reading, topic: f.topic || 'not clear from the question; read it for their life overall',
      question: f.question ? `"${f.question}"` : 'They did not write one down; read it for what is on their mind today.',
      day: f.day, today: JSON.stringify(f.today), cjk_limit: cjk ? 'about 600 Chinese characters' : 'short paragraphs',
    };
    return PROMPT.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
  }
  async function openaiOnce(input) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), parseInt(env.LOT_TIMEOUT_MS || '120000', 10));
    try {
      const r = await fetchImpl(base + '/responses', {
        method: 'POST', signal: ctl.signal, headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, reasoning: { effort }, max_output_tokens: 8000, input, text: { format: { type: 'json_schema', name: 'lot_reading', strict: true, schema: SCHEMA } } }),
      });
      if (!r.ok) throw Object.assign(new Error(`openai ${r.status}: ${(await r.text()).slice(0, 300)}`), { fatal: true });
      const j = await r.json();
      return JSON.parse((j.output || []).flatMap((o) => o.content || []).filter((c) => c.type === 'output_text').map((c) => c.text).join(''));
    } finally { clearTimeout(timer); }
  }
  // 假的：照着签的内容拼一份，同样的输入同样的结果
  function fakeOnce(f) {
    const zh = f.lang === 'zh' || f.lang === 'zh-Hant', es = f.lang === 'es';
    const q = f.question || (zh ? '今天心里的事' : es ? 'lo que tienes en mente hoy' : 'what is on your mind today');
    return {
      opening: zh ? `这支「${f.title}」回答的是「${q}」：先稳住，再动。` : es ? `«${f.title}» responde a «${q}»: primero calma, luego paso.` : `“${f.title}” answers “${q}”: steady first, then move.`,
      heart: { line: (f.no % 4) + 1, why: zh ? '四句里这一句最像你现在的处境：路没有错，只是还没走到。' : es ? 'De las cuatro, esta línea es la que más se parece a tu momento: el camino es bueno, solo falta andar.' : 'Of the four, this line is the one that looks most like where you stand: the road is right, you are just not there yet.' },
      lines: f.verse.map((l, i) => (zh ? `第 ${i + 1} 句「${l}」：说的是一步一步来，放在你的事上，就是别急着要结果。` : es ? `La línea ${i + 1}, «${l}», habla de ir paso a paso; en tu asunto, no apures el resultado.` : `Line ${i + 1}, “${l}”, pictures taking it one step at a time; in your matter, don't rush the outcome.`)),
      behind: zh ? '你问的是要不要动，心里其实在问：我现在这样，够不够好。这支签答的是后一个。' : es ? 'Preguntas si moverte; en el fondo preguntas si lo que eres hoy alcanza. La varita responde a eso.' : 'You ask whether to move; underneath you are asking whether you are enough as you are. The lot answers that one.',
      keep: zh ? '守住你已经做好的部分。' : es ? 'Cuida lo que ya hiciste bien.' : 'Keep what you have already built.',
      release: zh ? '放下非要现在就有答案的念头。' : es ? 'Suelta la idea de tener la respuesta ya.' : 'Let go of needing the answer right now.',
      sign: zh ? '当你不用说服自己也想去做的时候，就是时候了。' : es ? 'Cuando quieras hacerlo sin tener que convencerte, será el momento.' : 'When you want to do it without having to talk yourself into it, that is the moment.',
      step: zh ? '今天写下一件你能先做的小事，做完它。' : es ? 'Escribe hoy una cosa pequeña que puedas hacer primero, y hazla.' : 'Write down one small thing you can do first today, and do it.',
    };
  }
  return {
    mode, model: mode === 'fake' ? 'fake' : model, prompt,
    // 最多试 2 次：结构或长度不对就把原因附在后面重写
    async read(f, banned = [], check) {
      if (!mode) throw new Error('lot reading is off');
      const base = prompt(f), cjk = f.lang === 'zh' || f.lang === 'zh-Hant';
      let input = base, last;
      for (let attempt = 1; attempt <= 2; attempt++) {
        if (attempt > 1) check?.();
        let raw;
        try { raw = mode === 'fake' ? fakeOnce(f) : await openaiOnce(input); } catch (e) { if (e.fatal || e.name === 'AbortError' || attempt === 2) throw e; last = e; log.error(`[lot-reading] 第 ${attempt} 次出错：${e.message}`); continue; }
        try { return checkLotReading(raw, banned, cjk); } catch (e) {
          last = e; log.info(`[lot-reading] 第 ${attempt} 次不合格：${e.message}`);
          input = `${base}\n\n## Your previous answer was rejected\n\n${e.message}. Write it again from scratch: exactly four entries in lines, shorter if it was too long.`;
        }
      }
      throw last;
    },
  };
}
