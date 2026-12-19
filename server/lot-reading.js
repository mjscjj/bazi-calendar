// 解签（the lot master's reading，会员）：一支抽到的签，用他的语言写两部分：
// 一是对签文的细读（这支签对他这件事怎么说、四句里哪一句是说给他的、逐句讲）；
// 二是「给你的建议」：按点开解签那一刻起卦（梅花易数、小六壬、奇门遁甲，再看他的八字，见 casting.js）得出的几条事实，
// 由模型写成人话：现在怎么做、时机、找谁、避开什么。起卦的过程和术语一个字都不写给人看，时机也不给具体的月份日子。
// 一支签每种语言只生成一次，存在 draws.reading。和 Ask Flow Day（server/chat.js）分工：这里是一次写好的一张卡，
// 接着想问的交给对话（对话的背景里带着这份解签，不再从头讲一遍）。早先写好的解签是旧样子，页面都认。
// 模型和对话共用 CHAT_AI / OPENAI_API_KEY（LOT_MODEL、LOT_EFFORT 可单独设，默认跟 CHAT_MODEL、CHAT_EFFORT）；CHAT_AI=fake 时出固定文字（测试和走查）。
import fs from 'node:fs';
import path from 'node:path';
import { checkText } from './ai.js';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const LANG_NAME = { en: 'English', es: 'Latin American Spanish (use tú)', zh: 'Simplified Chinese (简体中文)', 'zh-Hant': 'Traditional Chinese (繁體中文)' };
const STR = { type: 'string' };
const ADVICE = ['headline', 'now', 'timing', 'who', 'avoid'];
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['opening', 'heart', 'lines', 'advice'],
  properties: {
    opening: STR,
    heart: { type: 'object', additionalProperties: false, required: ['line', 'why'], properties: { line: { type: 'integer', minimum: 1, maximum: 4, description: 'which of the four verse lines speaks to this person most' }, why: STR } },
    lines: { type: 'array', minItems: 4, maxItems: 4, items: STR, description: 'one entry per verse line, same order' },
    advice: { type: 'object', additionalProperties: false, required: ADVICE, properties: Object.fromEntries(ADVICE.map((k) => [k, STR])) },
  },
};
// 时机不许写成具体的日子：月份、星期、几号、几天几周几个月后
const DATED = /\b(january|february|march|april|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|lunes|martes|miércoles|jueves|viernes|sábado|domingo)\b|\b\d+\s*(days?|weeks?|months?|días?|semanas?|meses|mes)\b|[一二三四五六七八九十\d]+\s*(个)?(月|日|号|天|周|星期|個月|週)|(星期|周|週|礼拜|禮拜)[一二三四五六日天]|立春|开春|開春|年后|年後|春节|春節/i;

// 结构、长度、不该出现的词
export function checkLotReading(r, banned, cjk) {
  if (!r || typeof r !== 'object' || !Array.isArray(r.lines) || r.lines.length !== 4) throw new Error('wrong structure: lines must have exactly four entries');
  if (!r.heart || ![1, 2, 3, 4].includes(r.heart.line) || typeof r.heart.why !== 'string') throw new Error('wrong structure: heart.line must be 1, 2, 3 or 4, with a why');
  if (!r.advice || typeof r.advice !== 'object') throw new Error('wrong structure: advice is missing');
  const adv = ADVICE.map((k) => r.advice[k]), short = [r.opening, r.heart.why, ...adv.slice(1)], all = [...short, adv[0], ...r.lines];
  if (all.some((x) => typeof x !== 'string' || !x.trim())) throw new Error('wrong structure: every part must be written');
  checkText(all, banned);
  const k = cjk ? 0.4 : 1;
  if (short.some((x) => x.length > 400 * k) || r.lines.some((x) => x.length > 500 * k) || adv[0].length > 110 * k) throw new Error('too long');
  if (adv.some((x) => DATED.test(x))) throw new Error('advice must not name a month, a date, a weekday, a season or a number of days, weeks or months: say "now", "soon", "later", or "once ... has happened"');
  const c = (x) => x.trim();
  return { opening: c(r.opening), heart: { line: r.heart.line, why: c(r.heart.why) }, lines: r.lines.map(c), advice: Object.fromEntries(ADVICE.map((key) => [key, c(r.advice[key])])) };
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
      day: f.day, today: JSON.stringify(f.today), casting: JSON.stringify(f.casting || {}, null, 1), cjk_limit: cjk ? 'about 600 Chinese characters' : 'short paragraphs',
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
      advice: {
        headline: zh ? '先稳住，再迈一小步。' : es ? 'Primero calma; luego un paso pequeño.' : 'Steady first, then one small step.',
        now: zh ? `现在适合的做法：${f.casting?.stanceThatFits ? '按眼下的势头来，不硬推。' : '先把手上的事做完整。'}` : es ? 'Por ahora, termina bien lo que ya tienes entre manos.' : 'For now, finish what is already in your hands and do it well.',
        timing: zh ? '眼下不必急，等事情自己松动一些再动。' : es ? 'No hay prisa: muévete cuando el asunto se afloje un poco.' : 'There is no hurry: move once things loosen a little.',
        who: zh ? '找一位比你年长、信得过的人聊一聊。' : es ? 'Habla con alguien mayor en quien confíes.' : 'Talk it over with someone older whom you trust.',
        avoid: zh ? '别在心急的时候做决定。' : es ? 'No decidas con prisa.' : 'Do not decide while you are in a hurry.',
      },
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
