// AI 追问：技能卡片、每天的次数、流式回答里的建议、OpenAI 的流式技能调用
import { fitOne, betterColors } from '../server/fit.js';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { openDb } from '../server/db.js';
import { createServer } from '../server/app.js';

const env = { BASE_PATH: '/', US_EDITION: '1', PUBLIC_URL: 'https://flowday.mindflow.zone', COOKIE_SECURE: '0', GENDER_OPTIONAL: '1', MEMBER_FOR_ALL: '1' };
// 假的 OpenAI（Responses API）：第一轮调 look_day，第二轮边写边说，最后一行是建议
const calls = [];
const sse = (objs) => new Response(new ReadableStream({ start(c) { for (const o of objs) c.enqueue(new TextEncoder().encode(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`)); c.close(); } }), { status: 200 });
const fakeOpenAi = async (url, init) => {
  if (!String(url).endsWith('/responses')) return globalThis.fetch(url, init);
  const body = JSON.parse(init.body); calls.push(body);
  if (!body.previous_response_id) {
    const date = body.instructions.match(/\d{4}-\d{2}-\d{2}/)[0];
    return sse([{ type: 'response.output_item.added', item: { type: 'function_call', call_id: 'c1', name: 'look_day', arguments: '' } },
      { type: 'response.function_call_arguments.delta', delta: '{"date":"' },
      { type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c1', name: 'look_day', arguments: `{"date":"${date}"}` } },
      { type: 'response.completed', response: { id: 'resp_1', usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 800 }, output_tokens: 20 } } }]);
  }
  // the suggestions mark split across two chunks, on the same line as the text
  return sse([{ type: 'response.output_text.delta', delta: 'Today is gentle. ' }, { type: 'response.output_text.delta', delta: 'Start small. %' }, { type: 'response.output_text.delta', delta: '% Pick a day | My hours | Toss the blocks' },
    { type: 'response.completed', response: { id: 'resp_2', usage: { input_tokens: 1200, output_tokens: 30 } } }]);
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
// the in-memory databases stay open: work a request started may still finish after its server closes
after(async () => { for (const [s] of servers) await new Promise((r) => s.close(r)); });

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

test('OpenAI Responses: streamed skill call, then streamed text; the suggestions line is held back', async () => {
  const { c, db } = await boot({ CHAT_AI: 'openai', OPENAI_API_KEY: 'sk-test' }, fakeOpenAi);
  await c('PUT', '/api/me/ai', { feature: 'chat', allow: true, userId: (await c('GET', '/api/me')).data.user.id });
  const r = await c('POST', '/api/chat', { text: '今天怎么样', from: 'day' }, 'zh');
  assert.equal(r.status, 200);
  assert.equal(r.events.find((e) => e.t === 'card').card.kind, 'day');
  assert.equal(r.events.filter((e) => e.t === 'text').map((e) => e.d).join('').trim(), 'Today is gentle. Start small.');
  assert.deepEqual(r.events.find((e) => e.t === 'done').chips, ['Pick a day', 'My hours', 'Toss the blocks']);
  assert.doesNotMatch(calls[0].instructions, /linkedFriends/);
  assert.equal(calls[0].model, 'gpt-6.2-sol');
  assert.equal(calls[0].reasoning.effort, 'high');
  assert.match(calls[0].instructions, /Simplified Chinese/);
  assert.equal(calls[0].input.at(-1).content, '今天怎么样');
  assert.equal(calls[0].tools.length, 9);
  assert.match(calls[0].instructions, /"luckyElements":\["/, 'it knows their lucky elements');
  // the second round goes on from the first and only sends the skill's result
  assert.equal(calls[1].previous_response_id, 'resp_1');
  assert.equal(calls[1].input[0].call_id, 'c1');
  assert.match(calls[1].instructions, /Simplified Chinese/, 'the rules go with every round');
  // the model got the day's facts back in Chinese words from the app
  const tool = calls[1].input[0];
  assert.match(tool.output, /"level":"[极顺稳平低留慎小]/u);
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
  await c('PUT', '/api/me/ai', { feature: 'chat', allow: true, userId: (await c('GET', '/api/me')).data.user.id });
  const r = await c('POST', '/api/chat', { text: 'hi' });
  assert.equal(r.events.at(-1).t, 'error');
  assert.equal((await c('GET', '/api/chat')).data.left, 10);
});

test('AI sharing starts off per account, checks the account, and falls back without leaking monthly entries', async () => {
  const sent = [];
  const { c, db } = await boot({ CHAT_AI: 'openai', OPENAI_API_KEY: 'sk-test' }, async (url, init) => {
    sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ output: [{ content: [{ type: 'output_text', text: JSON.stringify({ lines: ['First.', 'Second.', 'Third.'] }) }] }] }));
  });
  const { id: userId, aiPermissions } = (await c('GET', '/api/me')).data.user;
  assert.deepEqual(aiPermissions, { chat: false, lot: false, recap: false, name: false, home: false, photo: false, story: false, report: false, audio: false });
  for (const feature of ['all', 'unknown']) assert.equal((await c('PUT', '/api/me/ai', { userId, feature, allow: true })).status, 400);
  assert.equal((await c('PUT', '/api/me/ai', { userId, feature: 'chat', allow: 'false' })).status, 400);
  assert.equal((await c('PUT', '/api/me/ai', { userId: userId + 1, feature: 'chat', allow: true })).status, 409);
  const set = (feature, allow) => c('PUT', '/api/me/ai', { userId, feature, allow });
  assert.equal((await c('POST', '/api/chat', { text: 'private' })).status, 403);
  assert.equal((await c('GET', '/api/chat')).data.list.length, 0);
  assert.equal((await c('POST', '/api/name', { given: 'Test', family: 'Name' })).status, 403);
  await set('chat', true);
  const day = (await c('GET', '/api/today')).data.date;
  for (let i = 0; i < 3; i++) db.run('INSERT INTO deeds(user_id,day,text,created_at) VALUES(?,?,?,?)', userId, day, 'private note', new Date().toISOString());
  const recap = () => c('GET', '/api/recap/lines?month=' + day.slice(0,7));
  const fallback = (await recap()).data;
  assert.equal(fallback.status, 'fallback');
  assert.equal(fallback.facts.deeds, 3);
  assert.equal(fallback.canOptIn, true);
  assert.equal(sent.length, 0);
  await set('recap', true);
  await recap();
  assert.equal(sent.length, 1);
  assert.match(sent[0].input, /private note/);
  await set('recap', false);
  await set('chat', false);
  db.run('DELETE FROM recap_lines WHERE user_id = ?', userId);
  assert.equal((await recap()).data.status, 'fallback');
  assert.equal((await c('POST', '/api/chat', { text: 'private' })).status, 403);
  assert.equal(sent.length, 1);
});

test('a revoked chat grant stops further tool rounds', async () => {
  let count = 0;
  const { c, db } = await boot({ CHAT_AI: 'openai', OPENAI_API_KEY: 'sk-test' }, async () => {
    count++;
    db.run("DELETE FROM ai_permissions WHERE feature = 'chat'");
    return sse([{ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c1', name: 'look_day', arguments: '{}' } },
      { type: 'response.completed', response: { id: 'resp_1', usage: {} } }]);
  });
  await c('PUT', '/api/me/ai', { userId: (await c('GET', '/api/me')).data.user.id, feature: 'chat', allow: true });
  const r = await c('POST', '/api/chat', { text: 'my day' });
  assert.equal(r.events.at(-1).t, 'error');
  assert.equal(count, 1);
});

test('does it suit me, and is it a good gift: judged by the lucky elements of the one who gets it', async () => {
  const { c, db } = await boot({ CHAT_AI: 'fake' });
  const ask = async (text) => { const r = await c('POST', '/api/chat', { text }); return r.events.find((e) => e.t === 'card')?.card; };
  const one = await ask('does this brown bag suit me?');
  assert.deepEqual([one.kind, one.item, one.who, one.opts.length, one.best], ['fit', 'bag', null, 1, null]);
  assert.ok(one.better.length && one.better.every((x) => x.hex && x.color !== 'brown'));
  assert.equal((await ask('black or white bag, which suits me?')).opts.length, 2);
  const gift = await ask('is this red mug a good gift for my mom?');
  assert.equal(gift.who, 'Mom');
  assert.doesNotMatch(JSON.stringify(gift), /1962/, 'no birthday in the card');
  assert.ok(db);
});

test('the suitability rules', () => {
  const c = { xi: [4, 0], ji: [2, 3], dm: '乙' }; // lucky in water and wood
  assert.equal(fitOne(c, { color: 'navy' }).v, 'yes');
  assert.equal(fitOne(c, { color: 'teal' }).v, 'yes');
  assert.equal(fitOne(c, { color: 'brown', material: 'leather' }).v, 'swap');
  assert.equal(fitOne(c, { color: 'red' }).v, 'ok');
  assert.equal(fitOne(c, { color: 'gold', material: 'gold metal' }).rows.length, 1);
  assert.equal(fitOne(c, { color: 'caramel', material: 'leather', pattern: 'plain' }).v, 'swap', 'a plain thing has no pattern to weigh');
  assert.equal(fitOne(c, { color: 'navy', material: 'not sure', pattern: 'plain' }).rows.length, 1);
  assert.throws(() => fitOne(c, {}), /color/);
  assert.throws(() => fitOne(c, { color: 'constructor' }), /color/);
  // whatever the lucky elements, every color offered as better does suit
  for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) if (a !== b) {
    const x = { xi: [a, b], ji: [0, 1, 2, 3, 4].filter((e) => e !== a && e !== b), dm: '甲' }, list = betterColors(x);
    assert.equal(list.length, 3); for (const k of list) assert.equal(fitOne(x, { color: k.color }).v, 'yes');
  }
  assert.ok(betterColors({ xi: [], ji: [], dm: '甲' }).length);
});

test('a photo question: its own permission, the photo goes to the model once and is not stored', async () => {
  const seen = [], image = 'data:image/jpeg;base64,/9j/4AAQ';
  const { c, db } = await boot({ CHAT_AI: 'openai', OPENAI_API_KEY: 'sk-test' }, async (url, init) => { seen.push(JSON.parse(init.body)); return fakeOpenAi(url, init); });
  const userId = (await c('GET', '/api/me')).data.user.id, allow = (feature) => c('PUT', '/api/me/ai', { feature, allow: true, userId });
  await allow('chat');
  assert.equal((await c('POST', '/api/chat', { text: 'Does this suit me?', image })).status, 403, 'the chat permission does not cover photos');
  await allow('photo');
  assert.equal((await c('POST', '/api/chat', { text: 'x', image: 'https://example.com/a.jpg' })).status, 400);
  const r = await c('POST', '/api/chat', { text: 'Does this suit me?', image });
  assert.equal(r.events.at(-1).t, 'done');
  assert.deepEqual(seen[0].input.at(-1).content.map((x) => x.type), ['input_text', 'input_image']);
  assert.ok(!JSON.stringify(db.all('SELECT * FROM chat_msgs')).includes('base64'));
  assert.deepEqual((await c('GET', '/api/chat')).data.list[0].cards, [{ kind: 'photo' }]);
  seen.length = 0; await c('POST', '/api/chat', { text: 'and in blue?' });
  assert.ok(!JSON.stringify(seen).includes('input_image')); assert.match(JSON.stringify(seen[0].input), /with a photo/);
});
