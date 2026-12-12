// AI 追问：技能卡片、每天的次数、流式回答里的建议、OpenAI 的流式技能调用
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const env = { BASE_PATH: '/', US_EDITION: '1', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', MEMBER_FOR_ALL: '1' };
// 假的 OpenAI：第一轮调 look_day，第二轮边写边说，最后一行是建议
const calls = [];
const sse = (objs) => new Response(new ReadableStream({ start(c) { for (const o of objs) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(o)}\n\n`)); c.enqueue(new TextEncoder().encode('data: [DONE]\n\n')); c.close(); } }), { status: 200 });
const fakeOpenAi = async (url, init) => {
  if (!String(url).endsWith('/chat/completions')) return globalThis.fetch(url, init);
  const body = JSON.parse(init.body); calls.push(body);
  if (!body.messages.some((m) => m.role === 'tool')) {
    return sse([{ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'look_day', arguments: '{"da' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'te":"' + body.messages[0].content.match(/\d{4}-\d{2}-\d{2}/)[0] + '"}' } }] } }] },
      { choices: [], usage: { prompt_tokens: 1000, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 800 } } }]);
  }
  // the suggestions mark split across two chunks, on the same line as the text
  return sse([{ choices: [{ delta: { content: 'Today is gentle. ' } }] }, { choices: [{ delta: { content: 'Start small. %' } }] }, { choices: [{ delta: { content: '% Pick a day | My hours | Toss the blocks' } }] },
    { choices: [], usage: { prompt_tokens: 1200, completion_tokens: 30 } }]);
};

const servers = [];
async function boot(extra, fetchImpl) {
  const db = openDb(':memory:');
  const server = createServer({ db, alipay: null, env: { ...env, ...extra }, fetch: fetchImpl, log: { info() {}, error() {} } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  servers.push([server, db]);
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const c = async (method, path, body, lang = 'en') => {
    const r = await fetch(base + path, { method, headers: { cookie, 'X-Lang': lang, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    if ((r.headers.get('content-type') || '').startsWith('text/event-stream')) {
      const events = (await r.text()).split('\n\n').filter(Boolean).map((x) => JSON.parse(x.replace(/^data: /, '')));
      return { status: r.status, events };
    }
    return { status: r.status, data: await r.json().catch(() => null) };
  };
  assert.equal((await c('POST', '/api/auth/register', { username: `chat${servers.length}@example.com`, password: 'password123', agree: true, birth: { date: '1992-03-14', time: '08:30', gender: '女', cal: 'solar' } })).status, 200);
  return { c, db };
}
after(async () => { for (const [s, db] of servers) { await new Promise((r) => s.close(r)); db.close(); } });

test('chat is off without CHAT_AI', async () => {
  const { c } = await boot({});
  assert.equal((await c('GET', '/api/chat')).data.on, false);
  assert.equal((await c('POST', '/api/chat', { text: 'hi' })).status, 503);
});

test('each skill answers with its card; suggestions come at the end; 10 a day', async () => {
  const { c, db } = await boot({ CHAT_AI: 'fake', CHAT_DAILY: '10', JIAO_FAKE: 'sheng' });
  const kinds = {};
  for (const [q, kind] of [['pick a day for my interview', 'pick'], ['my best hours?', 'hours'], ['toss the blocks: should I go?', 'jiao'], ['how is this year', 'year'],
    ['me and my friend, birthday 1990-05-20', 'pair'], ['save it', 'plan'], ['I feel stuck', 'act'], ['and tomorrow?', 'day']]) {
    const r = await c('POST', '/api/chat', { text: q, from: 'lot' });
    assert.equal(r.status, 200, q);
    const card = r.events.find((e) => e.t === 'card')?.card;
    assert.equal(card?.kind, kind, q);
    kinds[kind] = card;
    const done = r.events.find((e) => e.t === 'done');
    assert.deepEqual(done.chips, ['Pick a good day', 'My best hours', 'Toss the blocks for me']);
    assert.ok(!r.events.filter((e) => e.t === 'text').map((e) => e.d).join('').includes('%%'), 'the suggestions line is not shown as text');
  }
  assert.equal(kinds.pick.picks.length, 3);
  assert.equal(kinds.hours.hours.length, 12);
  assert.equal(kinds.jiao.toss, 'sheng');
  assert.ok(kinds.year.gz && kinds.year.decade, 'year and decade');
  assert.ok(kinds.pair.pair.art);
  // the saved plan is a real plan: it shows in the calendar feed and can be removed
  const plan = db.get('SELECT * FROM plans WHERE id = ?', kinds.plan.id);
  assert.equal(plan.hour, 5);
  assert.equal((await c('DELETE', `/api/plans/${kinds.plan.id}`, {})).status, 200);

  const h = await c('GET', '/api/chat');
  assert.equal(h.data.on, true);
  assert.equal(h.data.list.length, 16);
  assert.equal(h.data.left, 2);
  assert.equal(h.data.list[1].cards[0].kind, 'pick');
  await c('POST', '/api/chat', { text: 'hello' });
  await c('POST', '/api/chat', { text: 'hello again' });
  const r = await c('POST', '/api/chat', { text: 'one more' });
  assert.equal(r.status, 429);
  assert.equal(r.data.error, 'chat_limit');
});

test('OpenAI: streamed skill call, then streamed text; the suggestions line is held back', async () => {
  const { c, db } = await boot({ CHAT_AI: 'openai', OPENAI_API_KEY: 'sk-test' }, fakeOpenAi);
  const r = await c('POST', '/api/chat', { text: '今天怎么样', from: 'day' }, 'zh');
  assert.equal(r.status, 200);
  assert.equal(r.events.find((e) => e.t === 'card').card.kind, 'day');
  assert.equal(r.events.filter((e) => e.t === 'text').map((e) => e.d).join('').trim(), 'Today is gentle. Start small.');
  assert.deepEqual(r.events.find((e) => e.t === 'done').chips, ['Pick a day', 'My hours', 'Toss the blocks']);
  assert.equal(calls[0].model, 'gpt-6.1-terra');
  assert.equal(calls[0].reasoning_effort, 'none');
  assert.match(calls[0].messages[0].content, /Simplified Chinese/);
  assert.equal(calls[0].tools.length, 8);
  // the model got the day's facts back in Chinese words from the app
  const tool = calls[1].messages.find((m) => m.role === 'tool');
  assert.match(tool.content, /"level":"[顺稳平低留慎小]/u);
  const row = db.get("SELECT * FROM chat_msgs WHERE role = 'assistant'");
  assert.equal(row.tok_in, 2200);
  assert.equal(row.tok_cached, 800);
  assert.equal(row.text, 'Today is gentle. Start small.');
});

test('the whole site stops at CHAT_GLOBAL_DAILY', async () => {
  const { c } = await boot({ CHAT_AI: 'fake', CHAT_GLOBAL_DAILY: '1' });
  assert.equal((await c('POST', '/api/chat', { text: 'hi' })).status, 200);
  const r = await c('POST', '/api/chat', { text: 'hi again' });
  assert.equal(r.status, 503);
  assert.equal(r.data.error, 'chat_off');
});

test('a failed answer does not count', async () => {
  const { c } = await boot({ CHAT_AI: 'openai', OPENAI_API_KEY: 'sk-test' }, async () => new Response('nope', { status: 500 }));
  const r = await c('POST', '/api/chat', { text: 'hi' });
  assert.equal(r.events.at(-1).t, 'error');
  assert.equal((await c('GET', '/api/chat')).data.left, 10);
});
