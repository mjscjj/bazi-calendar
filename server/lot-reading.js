// 解签（the lot master's reading，会员）：一支抽到的签，逐句讲签诗，再落到这个人问的事和他今天的命盘上，用他的语言。
// 一支签每种语言只生成一次，存在 draws.reading。和 Ask Flow Day（server/chat.js）分工：这里是一次写好的一张卡，
// 接着想问的交给对话（对话的背景里带着这份解签，不再从头讲一遍）。
// 模型和对话共用 CHAT_AI / OPENAI_API_KEY（LOT_MODEL、LOT_EFFORT 可单独设，默认跟 CHAT_MODEL、CHAT_EFFORT）；CHAT_AI=fake 时出固定文字（测试和走查）。
import fs from 'node:fs';
import path from 'node:path';
import { checkText } from './ai.js';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const LANG_NAME = { en: 'English', es: 'Latin American Spanish (use tú)', zh: 'Simplified Chinese (简体中文)', 'zh-Hant': 'Traditional Chinese (繁體中文)' };
const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['opening', 'lines', 'question', 'today', 'step'],
  properties: {
    opening: { type: 'string' },
    lines: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'string' }, description: 'one entry per verse line, same order' },
    question: { type: 'string' }, today: { type: 'string' }, step: { type: 'string' },
  },
};

// 结构、长度、不该出现的词
export function checkLotReading(r, banned, cjk) {
  if (!r || typeof r !== 'object' || !Array.isArray(r.lines) || r.lines.length !== 4) throw new Error('wrong structure: lines must have exactly four entries');
  const all = [r.opening, ...r.lines, r.question, r.today, r.step];
  checkText(all, banned);
  const k = cjk ? 0.4 : 1;
  if (r.opening.length > 400 * k || r.lines.some((s) => s.length > 600 * k) || r.question.length > 900 * k || r.today.length > 400 * k || r.step.length > 300 * k) throw new Error('too long');
  return { opening: r.opening.trim(), lines: r.lines.map((s) => s.trim()), question: r.question.trim(), today: r.today.trim(), step: r.step.trim() };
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
      lines: f.verse.map((l, i) => (zh ? `第 ${i + 1} 句「${l}」：说的是一步一步来，放在你的事上，就是别急着要结果。` : es ? `La línea ${i + 1}, «${l}», habla de ir paso a paso; en tu asunto, no apures el resultado.` : `Line ${i + 1}, “${l}”, pictures taking it one step at a time; in your matter, don't rush the outcome.`)),
      question: zh ? '四句合起来：方向是对的，时机还在路上。守住你已经做好的部分，把还拿不准的放一放。' : es ? 'Juntas, las cuatro líneas dicen: vas bien, el momento aún llega. Cuida lo que ya hiciste y suelta lo que no controlas.' : 'Together the four lines say: you are on the right road, and the timing is still on its way. Keep what you have built; set down what you can’t control.',
      today: zh ? `今天的能量是 ${f.today?.dayEnergy || '平稳'}，适合先整理，再开口。` : es ? 'La energía de hoy pide ordenar primero y hablar después.' : `Today's energy (${f.today?.dayEnergy || 'even'}) favours sorting things out before you speak up.`,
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
