// 年运报告（My 2027 的完整报告）：开头免费看一点（总览第一段、每天的好坏、你是谁的第一条、过去的第一条），其余单买或年付会员才写、才给。
// 底稿在 report-facts.js，写法在 report-prompts.js，分步写作在 report-write.js；这里管接口、存取和后台写稿。
import { factsOf } from './report-facts.js';
import { makeReportWriter } from './report-write.js';

export const YEAR = 2027, KIND = 'report' + YEAR; // 解锁按年份算，明年是另一份
const LANGS = ['en', 'es', 'zh', 'zh-Hant'];

// CHAT_AI=openai 调 OpenAI Responses API，用最好的模型；=fake 给占位文字（本地和测试用）
export function makeReportAI(env, fetchImpl = globalThis.fetch) {
  if (env.CHAT_AI === 'fake') return { model: 'fake', write: fake };
  if (env.CHAT_AI !== 'openai' || !env.OPENAI_API_KEY || env.REPORT_OFF === '1') return null;
  const model = env.REPORT_MODEL || 'gpt-6.3-astra', effort = env.REPORT_EFFORT || 'high', base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const usage = { input: 0, output: 0 };
  return {
    model, usage,
    async write(prompt, schema) {
      const r = await fetchImpl(base + '/responses', {
        method: 'POST', signal: AbortSignal.timeout(parseInt(env.REPORT_TIMEOUT_MS || '290000', 10)), headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, store: false, reasoning: { effort }, max_output_tokens: 40000, input: prompt, ...(schema ? { text: { format: { type: 'json_schema', name: 'report', strict: true, schema } } } : {}) }),
      });
      if (!r.ok) { const e = new Error(`openai ${r.status}: ${(await r.text()).slice(0, 300)}`); e.fatal = [400, 401, 403, 404].includes(r.status); throw e; }
      const d = await r.json(); usage.input += d.usage?.input_tokens || 0; usage.output += d.usage?.output_tokens || 0;
      if (d.status && d.status !== 'completed') throw new Error(`没写完：${d.incomplete_details?.reason || d.status}`);
      const s = (d.output || []).flatMap((o) => o.content || []).filter((c) => c.type === 'output_text').map((c) => c.text).join('');
      if (!s.trim()) throw new Error('空回答');
      return schema ? JSON.parse(s) : s;
    },
  };
}
// 占位：按结构填字；月份和日子从提示词里的底稿取，能过日子核对
async function fake(prompt, schema) {
  const zh = /年运报告/.test(prompt), line = zh ? '这里是一段占位的文字。' : 'This is a placeholder sentence.';
  await new Promise((r) => setTimeout(r, 20));
  if (!schema) return line;
  if (schema.properties.fixes) return { fixes: [] };
  const sheet = JSON.parse(prompt.match(/# (?:Fact sheet|底稿)\n(\{.*\})/)[1]), months = sheet.months || sheet.十二个月;
  const fill = (s, k) => {
    if (k === 'months') return months.map((m) => ({ n: m.n, level: ['great', 'good', 'hard'][m.n % 3], note: '', title: line, body: line, do: line, hold: line,
      days: (m.candidate_days || m.候选好日子).slice(0, 2).map((d) => ({ date: d.slice(0, 10), uses: [d.match(/\[(\w+)=/)[1]], text: zh ? '见见人' : 'meet someone' })) }));
    if (k === 'topics') return s.items.properties.name.enum.map((name) => ({ ...fill(s.items), name }));
    if (s.type === 'object') return Object.fromEntries(Object.entries(s.properties).map(([p, v]) => [p, fill(v, p)]));
    if (s.type === 'array') return Array.from({ length: Math.max(s.minItems, Math.min(3, s.maxItems)) }, () => fill(s.items));
    return s.type === 'integer' ? YEAR - 3 : s.enum ? s.enum[0] : line;
  };
  return fill(schema);
}

export function registerReport({ route, db, env, log, fetch: fetchImpl, HttpError, requireUser, requireSharing, canShare, birthOf, nowIso, yearlyPlus, unlocked, grantUnlock, offer, limit, ai = makeReportAI(env, fetchImpl) }) {
  const writer = ai && makeReportWriter({ write: ai.write, log });
  const rowOf = (uid) => db.get('SELECT * FROM reports WHERE user_id = ? AND year = ?', uid, YEAR);
  const set = (id, f) => { const k = Object.keys(f); db.run(`UPDATE reports SET ${k.map((x) => x + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`, ...k.map((x) => f[x]), nowIso(), id); };
  const birthKey = (b) => JSON.stringify([b.date, b.time || null, b.zhi || null, b.gender || null, b.lng ?? null, b.tz || null]);
  const GENS = parseInt(env.REPORT_GENS || '3', 10); // 每人最多写几次（改了出生信息要重写）
  const DAILY = parseInt(env.REPORT_DAILY || '50', 10); // 没付钱的人，整站一天最多写几份开头，管住花费
  const LIMIT = Math.max(1, parseInt(env.REPORT_CONCURRENCY || '3', 10));
  // 能看全文：单买、年付会员。Apple 年订阅生效时也能看（正式环境的会记成永久解锁；测试环境买的不记）
  function open(u) {
    if (unlocked(u, KIND)) return true;
    if (!yearlyPlus(u)) return false;
    if (!(u.iap?.active && u.iap.test)) grantUnlock(u.id, KIND, 'member', null);
    return true;
  }

  // ----- 后台写稿：排队，一份一份写；status：start（在写开头）→ ready（开头好了，没付钱停在这里）→ full（付过钱，在写其余）→ done；出错记 failed，步骤都留着，再点一次接着写 -----
  const running = new Map(), queue = [];
  const pump = () => { while (running.size < LIMIT && queue.length) { const id = queue.shift(); running.set(id, work(id).finally(() => { running.delete(id); pump(); })); } };
  const enqueue = (id) => { if (!running.has(id) && !queue.includes(id)) { queue.push(id); pump(); } };
  async function work(id) {
    const row = db.get('SELECT * FROM reports WHERE id = ?', id); if (!row || !['start', 'full'].includes(row.status)) return;
    const gen = row.gen, steps = JSON.parse(row.steps), t0 = Date.now();
    const alive = () => { const r = db.get('SELECT gen FROM reports WHERE id = ?', id); if (!r || r.gen !== gen) throw Object.assign(new Error('这一份已经换了'), { fatal: true, gone: true }); };
    try {
      const sheet = factsOf(JSON.parse(row.birth), YEAR, row.lang);
      const s = writer.session(sheet, row.lang, steps, async () => { alive(); if (!canShare({ id: row.user_id }, 'report')) throw Object.assign(new Error('收回了 AI 授权'), { fatal: true }); set(id, { steps: JSON.stringify(steps) }); });
      let o = row.open && JSON.parse(row.open);
      if (!o) { o = await s.open(); alive(); set(id, { open: JSON.stringify(o), status: 'ready', error: null }); log.info(`[report] 开头写好 user=${row.user_id} ${Math.round((Date.now() - t0) / 1000)}s`); }
      if (row.status === 'start' && !open(db.get('SELECT * FROM users WHERE id = ?', row.user_id))) return;
      set(id, { status: 'full' });
      const r = await s.rest(o); alive();
      set(id, { result: JSON.stringify(r), status: 'done', error: null, steps: '{}' });
      log.info(`[report] 全文写好 user=${row.user_id} ${Math.round((Date.now() - t0) / 1000)}s 累计用量 ${JSON.stringify(ai.usage || {})}`);
    } catch (e) { if (e.gone) return; log.error(`[report] 写稿失败 user=${row.user_id}: ${e.message}`); set(id, { error: String(e.message).slice(0, 300), status: db.get('SELECT open FROM reports WHERE id = ?', id)?.open ? 'failed_full' : 'failed_start' }); }
  }
  const langOf = (x) => (LANGS.includes(x) ? x : 'en');
  // 开一份新的，或换掉旧的重写
  function begin(u, b, lang) {
    const row = rowOf(u.id), t = nowIso(), { page } = factsOf(b, YEAR, lang), fields = [JSON.stringify(b), lang, JSON.stringify(page), ai.model, t, t];
    if (row) db.run("UPDATE reports SET birth = ?, lang = ?, page = ?, model = ?, started_at = ?, updated_at = ?, status = 'start', steps = '{}', open = NULL, result = NULL, error = NULL, gen = gen + 1 WHERE id = ?", ...fields, row.id);
    else db.run("INSERT INTO reports(user_id, year, birth, lang, page, model, started_at, updated_at, created_at, status, steps, gen) VALUES(?,?,?,?,?,?,?,?,?,'start','{}',1)", u.id, YEAR, ...fields, t);
    enqueue(rowOf(u.id).id);
  }
  const resume = (row) => { if (['ready', 'failed_full'].includes(row.status)) { set(row.id, { status: 'full', error: null }); enqueue(row.id); } }; // 付过钱：接着写其余
  function retry(row) { if (row.status.startsWith('failed')) { set(row.id, { status: row.open ? 'full' : 'start', error: null }); enqueue(row.id); } }
  // 付了款就开写，不用等人回到页面（付款前页面已经问过 AI 授权；没授权的，等人回来点）
  function paid(uid) {
    const u = db.get('SELECT * FROM users WHERE id = ?', uid), b = u && birthOf(u), row = rowOf(uid);
    if (!writer || !b?.date || !canShare(u, 'report')) return;
    if (!row || (row.status === 'ready' && birthKey(b) !== birthKey(JSON.parse(row.birth)))) begin(u, b, langOf(u.lang)); // 看完开头又改了生日才付款的，按新的写
    else { resume(row); if (row.status === 'failed_start') retry(row); } // 开头正在写的，写完自己会接上
  }
  if (writer) for (const r of db.all("SELECT id FROM reports WHERE status IN ('start', 'full')")) setTimeout(() => enqueue(r.id), 1500).unref?.(); // 服务重启时没写完的接着写

  // 没付钱能看到的：总览第一段（后面几段把每月怎么过都说了）、你是谁的开头和第一条、过去的第一条；more 是还有几条
  const teaser = (o) => ({ title: o.title, overview: o.overview.slice(0, 1), past: o.past.slice(0, 1), who: { title: o.who.title, lead: o.who.lead, points: o.who.points.slice(0, 1) }, elements_note: o.elements_note, more: { past: o.past.length - 1, points: o.who.points.length - 1 } });
  function out(u) {
    const full = open(u), row = rowOf(u.id), b = birthOf(u), has = row && { lang: row.lang, status: row.status, since: row.updated_at, gensLeft: Math.max(0, GENS - row.gen), stale: !!b?.date && birthKey(b) !== birthKey(JSON.parse(row.birth)), birth: (({ date, time, zhi, gender, city }) => ({ date, time: time || null, zhi: zhi || null, gender: gender || null, city: city || null }))(JSON.parse(row.birth)) };
    const steps = row ? JSON.parse(row.steps) : {};
    if (row) Object.assign(has, { page: JSON.parse(row.page), step: Object.keys(steps).length, open: row.open ? (full ? JSON.parse(row.open) : teaser(JSON.parse(row.open))) : null, ...(full && row.result ? { full: JSON.parse(row.result) } : {}) });
    const hint = !row && b?.date && !b.time && !b.zhi ? factsOf(b, YEAR, 'en').page.hours : null; // 没填时辰：十二个时辰里有几个结论相同
    return { year: YEAR, on: !!writer, report: has || null, unlocked: full, offer: offer(u), hours: hint };
  }
  route('GET', '/api/report', async ({ req }) => { const u = requireUser(req), row = rowOf(u.id); if (writer && row?.status === 'ready' && open(u)) resume(row); return out(u); });
  // 开写；again：改了出生信息或换了语言，重写一份；失败的接着写
  route('POST', '/api/report', async ({ req, body }) => {
    const u = requireUser(req), b = birthOf(u);
    if (!b?.date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    if (!writer) throw new HttpError(503, 'Reports are not available right now.');
    requireSharing(u, 'report');
    if (!limit('report:' + u.id, 12, 3600000)) throw new HttpError(429, '操作太频繁，请稍后再试');
    const row = rowOf(u.id);
    if (row && !body.again) { retry(row); return out(u); }
    if (row && ['start', 'full'].includes(row.status)) return out(u);
    if (row && row.gen >= GENS) throw new HttpError(429, 'This report can’t be written again.', { error: 'report_limit' });
    if (!open(u) && db.get('SELECT COUNT(*) n FROM reports WHERE started_at > ?', nowIso().slice(0, 10)).n >= DAILY) { log.error('[report] 今天的免费开头写满了'); throw new HttpError(429, 'We’ve written all the free first pages we can today. Please try again tomorrow.', { error: 'report_busy' }); }
    begin(u, b, langOf(req.headers['x-lang']));
    return out(u);
  });
  return { paid, has: (uid) => !!db.get('SELECT 1 x FROM reports WHERE user_id = ? AND year = ?', uid, YEAR), idle: () => Promise.all(running.values()) };
}
