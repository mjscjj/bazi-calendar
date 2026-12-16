// 问事的白话解读：调用 150 上的 Codex（可换成别的模型接口，只要实现 write(prompt, kind)：
// kind = 'reading' → { headline, body, advice }；kind = 'follow'（追问）→ { answer, advice }）。
// Codex 关掉所有工具（不能跑命令、不能读文件、不能联网），在空目录里只读运行，不继承服务的环境变量，
// 所以模型手里只有提示词本身。同时最多跑 ASK_CONCURRENCY 个，其余排队。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCHEMAS = {
  reading: {
    type: 'object', additionalProperties: false, required: ['headline', 'body', 'advice'],
    properties: { headline: { type: 'string' }, body: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2 }, advice: { type: 'string' } },
  },
  follow: {
    type: 'object', additionalProperties: false, required: ['answer', 'advice'],
    properties: { answer: { type: 'string' }, advice: { type: 'string' } },
  },
};
const DISABLE = ['shell_tool', 'unified_exec', 'shell_snapshot', 'apps', 'plugins', 'remote_plugin', 'browser_use', 'browser_use_external', 'computer_use',
  'in_app_browser', 'image_generation', 'view_image', 'sleep_tool', 'tool_suggest', 'skill_search', 'memories', 'goals', 'multi_agent', 'hooks'];

// 输出检查：结构、长度、不该出现的词（含疑似密钥）
export function checkText(all, banned) {
  if (all.some((s) => typeof s !== 'string' || !s.trim())) throw new Error('有空段落');
  const text = all.join('\n');
  const hit = banned.find((w) => text.toLowerCase().includes(w.toLowerCase()));
  if (hit) throw new Error('出现了不该出现的词：' + hit);
  if (/-----BEGIN|[A-Za-z0-9+/]{40,}|ALIPAY|PASSWORD/i.test(text)) throw new Error('疑似泄露');
}
export function checkReading(r, banned) {
  if (!r || typeof r.headline !== 'string' || !Array.isArray(r.body) || r.body.length !== 2 || typeof r.advice !== 'string') throw new Error('结构不对');
  checkText([r.headline, ...r.body, r.advice], banned);
  if (r.headline.length > 40 || r.body.some((s) => s.length > 160) || r.advice.length > 80) throw new Error('太长');
  return { headline: r.headline.trim(), body: r.body.map((s) => s.trim()), advice: r.advice.trim() };
}
export function checkFollow(r, banned) {
  if (!r || typeof r.answer !== 'string' || typeof r.advice !== 'string') throw new Error('结构不对');
  checkText([r.answer, r.advice], banned);
  if (r.answer.length > 200 || r.advice.length > 80) throw new Error('太长');
  return { answer: r.answer.trim(), advice: r.advice.trim() };
}

// ---------- 月度回顾的三句话：和「问问今天」用同一个模型接口（CHAT_AI），思考强度低一档 ----------
// CHAT_AI=openai 调 OpenAI Responses API（结构化输出，恰好三句）；=fake 给固定的三句（本地和测试用）；没开就是 null，页面用模板拼
const LINES_SCHEMA = { type: 'object', additionalProperties: false, required: ['lines'], properties: { lines: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3 } } };
const LOWER = { xhigh: 'high', high: 'medium', medium: 'low', low: 'low', minimal: 'minimal' };
export function makeLinesWriter(env, fetchImpl = globalThis.fetch) {
  if (env.CHAT_AI === 'fake') {
    return { model: 'fake', write: (prompt) => new Promise((r) => setTimeout(() => r(/用(简体|繁體)中文写/.test(prompt)
      ? ['你把「给妈妈打了个电话」写进了这个月，原来温柔是可以被记住的。', '你总在心里最乱的那几天去静心，你比自己以为的更会照顾自己。', '日子不必天天都好，认真过的每一天，都算数。']
      : ['You wrote down “called my mom” this month, and that is how kindness gets remembered.', 'On the days your mind was loudest, you went and sat quietly. You know how to look after yourself.', 'Not every day has to be a good one. Every day you showed up for still counts.']), 1500)) };
  }
  if (env.CHAT_AI !== 'openai' || !env.OPENAI_API_KEY) return null;
  const model = env.LINES_MODEL || env.CHAT_MODEL || 'gpt-6.2-sol';
  const effort = env.LINES_EFFORT || LOWER[env.CHAT_EFFORT || 'high'] || 'medium';
  const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  return {
    model,
    async write(prompt) {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), parseInt(env.LINES_TIMEOUT_MS || '120000', 10));
      try {
        const r = await fetchImpl(base + '/responses', {
          method: 'POST', signal: ctl.signal, headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, reasoning: { effort }, max_output_tokens: 4000, input: prompt, text: { format: { type: 'json_schema', name: 'lines', strict: true, schema: LINES_SCHEMA } } }),
        });
        if (!r.ok) throw new Error(`openai ${r.status}: ${(await r.text()).slice(0, 300)}`);
        const j = await r.json();
        const text = (j.output || []).flatMap((o) => o.content || []).filter((c) => c.type === 'output_text').map((c) => c.text).join('');
        return JSON.parse(text).lines;
      } finally { clearTimeout(timer); }
    },
  };
}
// 三句话：恰好三句，中文每句 60 字以内、其他语言 200 个字符以内（提示词里要求得更短，这里只防失控）
export function checkLines(lines, banned, cjk) {
  if (!Array.isArray(lines) || lines.length !== 3) throw new Error('结构不对');
  checkText(lines, banned);
  if (lines.some((s) => s.trim().length > (cjk ? 60 : 200))) throw new Error('太长');
  return lines.map((s) => s.trim());
}

function codexWriter(env) {
  const bin = env.CODEX_BIN || 'codex';
  const model = env.ASK_MODEL || 'gpt-6.2-sol';
  const effort = env.ASK_EFFORT || 'xhigh';
  const timeout = parseInt(env.ASK_TIMEOUT_MS || '120000', 10);
  const work = env.ASK_WORKDIR || path.join(os.tmpdir(), 'bazi-ask');
  const empty = path.join(work, 'empty');
  fs.mkdirSync(empty, { recursive: true });
  const schemaFiles = {};
  for (const [k, v] of Object.entries(SCHEMAS)) { schemaFiles[k] = path.join(work, `schema-${k}.json`); fs.writeFileSync(schemaFiles[k], JSON.stringify(v)); }
  return {
    model,
    write(prompt, kind = 'reading') {
      const schemaFile = schemaFiles[kind];
      if (!schemaFile) return Promise.reject(new Error('未知的输出格式：' + kind));
      const dir = fs.mkdtempSync(path.join(work, 'run-'));
      const out = path.join(dir, 'out.json');
      const args = ['exec', '--ignore-user-config', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-C', empty,
        '-m', model, '-c', `model_reasoning_effort=${effort}`, '-c', 'web_search=disabled', ...DISABLE.flatMap((f) => ['--disable', f]),
        '--output-schema', schemaFile, '-o', out, '-'];
      return new Promise((resolve, reject) => {
        const p = spawn(bin, args, { cwd: empty, env: { HOME: env.ASK_HOME || os.homedir(), PATH: '/usr/local/bin:/usr/bin:/bin' }, stdio: ['pipe', 'ignore', 'pipe'] });
        let err = '';
        p.stderr.on('data', (b) => { err = (err + b).slice(-2000); });
        const timer = setTimeout(() => { p.kill('SIGKILL'); }, timeout);
        p.on('error', (e) => { clearTimeout(timer); reject(e); });
        p.on('close', (code) => {
          clearTimeout(timer);
          try {
            if (code !== 0) throw new Error(`codex 退出码 ${code}：${err.split('\n').filter(Boolean).slice(-2).join(' ')}`);
            resolve(JSON.parse(fs.readFileSync(out, 'utf8')));
          } catch (e) { reject(e); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
        });
        p.stdin.end(prompt);
      });
    },
  };
}

// 本地开发和测试用：不调模型，按倾向给一段固定的话
function fakeWriter() {
  return {
    model: 'fake',
    write(prompt, kind = 'reading') {
      const tend = (/倾向：(\S+)/.exec(prompt) || [])[1] || '顺';
      if (kind === 'follow') {
        return new Promise((r) => setTimeout(() => r({
          answer: `还是${tend}。这一卦说的是同一件事，这个细节上，先把自己能控制的部分做好，再看对方的回应。`,
          advice: '把要说的话先写成三句，明天找个安静的时间再看一遍。',
        }), 300));
      }
      return new Promise((r) => setTimeout(() => r({
        headline: `${tend}，可以去做，先把准备做足`,
        body: ['卦象显示眼下的局面和你的想法大体对得上，关键在于时机和方式。', '先做小范围的试探，看清对方的反应，再决定要不要推进到下一步。'],
        advice: '今天先写下你最想达成的一个结果，和一个能接受的底线。',
      }), 300));
    },
  };
}

export function makeAi(env, log = console) {
  const mode = env.ASK_AI || 'off';
  const writer = mode === 'codex' ? codexWriter(env) : mode === 'fake' ? fakeWriter() : null;
  const limit = Math.max(1, parseInt(env.ASK_CONCURRENCY || '2', 10));
  let running = 0;
  const waiting = [];
  const next = () => {
    while (running < limit && waiting.length) {
      const { prompt, kind, resolve, reject } = waiting.shift();
      running++;
      const t0 = Date.now();
      writer.write(prompt, kind).then((r) => resolve({ reading: r, ms: Date.now() - t0 }), (e) => { log.error(`[ask] ${e.message}`); reject(e); })
        .finally(() => { running--; next(); });
    }
  };
  return {
    enabled: !!writer, model: writer ? writer.model : null,
    stats: () => ({ running, waiting: waiting.length }),
    write: (prompt, kind = 'reading') => (writer ? new Promise((resolve, reject) => { waiting.push({ prompt, kind, resolve, reject }); next(); }) : Promise.reject(new Error('解读服务未开启'))),
  };
}
