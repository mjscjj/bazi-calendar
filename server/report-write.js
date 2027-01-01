// 年运报告的写作流程。免费部分（免费看）：定调 → 你和过去、封面、一个月；付费部分：四件事、其余各月、助力 → 收尾 → 通读审稿 → 分头改 → 校对。
// 每一步的结果交给 save 存下来（steps），服务重启或某一步失败后接着写，不从头再来。
import { PROMPTS } from './report-prompts.js';
import { USES } from './report-facts.js';

const S = { type: 'string' };
const arr = (items, a, b) => ({ type: 'array', items, minItems: a, maxItems: b });
const obj = (p) => ({ type: 'object', properties: p, required: Object.keys(p), additionalProperties: false });
const PT = obj({ title: S, text: S, why: S });
const MONTH = obj({ n: { type: 'integer' }, level: { type: 'string', enum: ['great', 'good', 'hard'] }, note: S, title: S, body: S, do: S, hold: S, days: arr(obj({ date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }, uses: arr({ type: 'string', enum: Object.keys(USES) }, 1, 3), text: S }), 2, 3) });
const SCHEMA = {
  who: () => obj({ past: arr(obj({ year: { type: 'integer' }, text: S, why: S }), 2, 4), who: obj({ title: S, lead: S, points: arr(PT, 3, 7) }), elements_note: S, strength: S }),
  front: () => obj({ title: arr(S, 2, 3), overview: arr(S, 1, 3) }),
  taste: () => obj({ months: arr(MONTH, 1, 1) }),
  months: () => obj({ months: arr(MONTH, 11, 11) }),
  topics: () => obj({ topics: arr(obj({ name: { type: 'string', enum: ['work', 'money', 'love', 'wellbeing'] }, title: S, body: arr(S, 1, 5), timeline: arr(obj({ when: S, text: S }), 0, 5), say: S, why: S }), 4, 4) }),
  rest: (d) => obj({ helpers: arr(obj({ title: S, text: S }), 2, 4), colors: S, places: S, avoid: S, ...(d ? { decade: obj({ title: S, body: arr(S, 1, 3), why: S }) } : {}) }),
  close: () => obj({ words: arr(obj({ word: S, text: S }), 3, 3), do: arr(S, 2, 4), dont: arr(S, 2, 4), ask: arr(S, 2, 4), card_title: S, card: arr(S, 2, 4) }),
};
const FIXES = obj({ fixes: arr(obj({ old: S, new: S }), 0, 60) });
const MON = { en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'] };

// 先读到的那个月：全年最好的一个月
export const tasteMonth = (page) => page.months.reduce((b, m, i) => (m.level > page.months[b].level ? i : b), 0) + 1;

// 日子核对：日子在不在那个月、能不能做那件事、正文提到的日期是不是选中的
export function checkDays(r, { page, uses }, lang, B) {
  const e = [], picked = new Set(), edge = new Set(page.months.flatMap((m) => [m.from, m.to])), seen = (r.months || []).map((m) => m.n);
  for (const m of r.months || []) {
    const f = page.months[m.n - 1];
    if (!f || seen.filter((n) => n === m.n).length > 1) { e.push(B.miss(m.n)); continue; }
    for (const d of m.days) {
      picked.add(d.date);
      if (!uses[d.date] || d.date < f.from || d.date > f.to) { e.push(B.day(d.date, m.n)); continue; }
      for (const u of d.uses) if (!uses[d.date].includes(u)) e.push(B.use(d.date, u, uses[d.date].join(', ')));
    }
  }
  const text = JSON.stringify({ ...r, past: null }), hits = [];
  if (lang === 'es') for (const [s, d, m] of text.matchAll(new RegExp(`(\\d{1,2})(?:º|°)? de (${MON.es.join('|')})`, 'gi'))) hits.push([s, MON.es.indexOf(m.toLowerCase()) + 1, +d]);
  else if (lang === 'en') for (const [s, m, d] of text.matchAll(new RegExp(`(${MON.en.join('|')}) (\\d{1,2})(?!\\d)`, 'g'))) hits.push([s, MON.en.indexOf(m) + 1, +d]);
  else for (const [s, m, d] of text.matchAll(/(\d{1,2}) ?月 ?(\d{1,2}) ?日/g)) hits.push([s, +m, +d]);
  for (const [s, m, d] of hits) { const md = `-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; if (![page.year, page.year + 1].some((y) => picked.has(y + md) || edge.has(y + md))) e.push(B.date(s, [...picked].sort().join(', '))); }
  return [...new Set(e)];
}
const replace = (v, o, n) => (typeof v === 'string' ? v.split(o).join(n) : Array.isArray(v) ? v.map((x) => replace(x, o, n)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, replace(x, o, n)])) : v);
// 校对只换整句；凭空多出来的英文（中文稿里出过「HERE」）不收
const latin = (s) => new Set(s.match(/[A-Za-z]{2,}/g) || []);
const applyFixes = (part, fixes, cjk) => fixes.reduce((p, f) => (f.old.length > 3 && f.new.trim() && (!cjk || [...latin(f.new)].every((w) => latin(f.old).has(w))) ? replace(p, f.old, f.new) : p), part);

// write(prompt, schema|null) → 对象或文字。steps：已经写好的步骤；save(name, value) 存一步
export function makeReportWriter({ write, log = console }) {
  const session = (sheet, lang, steps, save) => {
    const P = PROMPTS[lang === 'zh' || lang === 'zh-Hant' ? 'zh' : 'en'], cjk = P === PROMPTS.zh, dec = !!sheet.page.decade, taste = tasteMonth(sheet.page);
    const base = `${P.base(lang)}\n\n${P.sheet}\n${JSON.stringify(sheet.facts)}`, j = JSON.stringify;
    const step = async (name, prompt, schema) => {
      if (steps[name] !== undefined) return steps[name];
      let last;
      for (let i = 1; i <= 3; i++) {
        try { const t = Date.now(), v = await write(typeof prompt === 'function' ? prompt() : prompt, schema); steps[name] = v; await save(name, v); log.info(`[report] ${name} ${Math.round((Date.now() - t) / 1000)}s`); return v; } catch (e) { last = e; log.error(`[report] ${name} 第 ${i} 次出错：${e.message}`); if (e.fatal) break; }
      }
      throw last;
    };
    const ask = (k) => (k === 'taste' ? P.parts.taste(taste) + '\n' + P.parts.month : k === 'months' ? P.parts.months(taste) + P.parts.month : k === 'rest' ? P.parts.rest + (dec ? P.parts.decade : '') : P.parts[k]);
    const proof = async (tag, part) => { const r = await step(tag, `${P.proof}\n\n${j(part)}`, FIXES); return applyFixes(part, r.fixes, cjk); };
    const revise = (tag, k, part, e) => step(tag, `${base}\n\n${P.body}\n${j(part)}\n\n${P.dates}\n${e.join('\n')}\n\n${P.revise(P.names[k])}${ask(k)}`, SCHEMA[k](dec));
    const fixDays = async (tag, k, part, all) => { // 日子不合规的那一部分再改一次
      const e = checkDays(all, sheet, lang, P.bad);
      return e.length ? revise(tag, k, part, e) : part;
    };
    // 改过还不合规的日子，直接去掉那一天，别让人照着错的做
    const dropBad = (months) => { for (const m of months) { const f = sheet.page.months[m.n - 1]; m.days = m.days.filter((d) => f && d.date >= f.from && d.date <= f.to && d.uses.every((u) => sheet.uses[d.date]?.includes(u))); } };
    const ctx = () => `${base}\n\n${P.dir}\n${steps.plan}`;
    return {
      // 免费部分
      async open() {
        await step('plan', `${base}\n\n${P.plan}`, null);
        const [who, front, tasted] = await Promise.all(['who', 'front', 'taste'].map((k) => step(k, `${ctx()}\n\n${P.step(P.names[k])}${ask(k)}`, SCHEMA[k](dec))));
        const t2 = await fixDays('taste2', 'taste', tasted, { ...who, ...front, ...tasted });
        t2.months[0].n = taste; dropBad(t2.months);
        return proof('proof', { ...who, ...front, ...t2 });
      },
      // 付费部分；open 是读者已经看过的免费部分
      async rest(open) {
        const c = `${ctx()}\n\n${P.fixed}\n${j(open)}`, keys = ['topics', 'months', 'rest'];
        const first = await Promise.all(keys.map((k) => step(k, `${c}\n\n${P.step(P.names[k])}${ask(k)}`, SCHEMA[k](dec))));
        const join = (parts) => { const [topics, months, rest, close] = parts; return { ...open, ...topics, ...rest, ...close, months: [...open.months, ...months.months].sort((a, b) => a.n - b.n) }; };
        const close = await step('close', () => `${ctx()}\n\n${P.body}\n${j(join(first))}\n\n${P.step(P.names.close)}${ask('close')}`, SCHEMA.close());
        const all = [...first, close], names = [...keys, 'close'], full = join(all), errs = checkDays(full, sheet, lang, P.bad);
        const notes = await step('review', `${P.review}\n(${names.map((k) => P.names[k]).join(' / ')})\n\n${P.sheet}\n${j(sheet.facts)}\n\n${P.body}\n${j(full)}`, null);
        const second = await Promise.all(names.map((k) => step(k + '2', `${base}\n\n${P.body}\n${j(full)}\n\n${P.notes}\n${notes}${errs.length ? `\n\n${P.dates}\n${errs.join('\n')}` : ''}\n\n${P.revise(P.names[k])}${ask(k)}`, SCHEMA[k](dec))));
        second[1] = await fixDays('months3', 'months', second[1], join(second));
        // 各部分是同时改的：月份换了日子，别处可能还提着旧日子，对着定下来的日子再改一次
        const days = [...open.months, ...second[1].months], base0 = new Set(checkDays({ months: days }, sheet, lang, P.bad));
        await Promise.all([0, 2, 3].map(async (i) => {
          const e = checkDays({ ...second[i], months: days }, sheet, lang, P.bad).filter((x) => !base0.has(x));
          if (e.length) second[i] = await revise(names[i] + '3', names[i], second[i], e);
        }));
        const done = await Promise.all(names.map((k, i) => proof('proof-' + k, second[i]))), out = join(done), left = checkDays(out, sheet, lang, P.bad);
        if (left.length) log.error(`[report] 剩余日子问题：${left.join('；')}`);
        dropBad(out.months);
        if (new Set(out.months.map((m) => m.n)).size !== 12) throw new Error('月份不全');
        return out;
      },
    };
  };
  return { session };
}
