// The casting behind the advice in the lot master's reading: three old ways of reading a moment, worked out by rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { qimen, xiaoLiuRen, liuYao, castAdvice } from '../server/casting.js';
import { makeMeihua } from '../server/meihua.js';
import { checkLotReading } from '../server/lot-reading.js';

const M = makeMeihua(JSON.parse(fs.readFileSync(new URL('../content/ask.json', import.meta.url))));

test('Qi Men: the chart for a moment matches charts worked by hand', () => {
  // 小雪中元（癸酉日，符头己巳）阴遁八局，庚申时：旬首甲寅遁癸，癸在震三，值符天冲、值使伤门；时干庚在乾六，天冲飞乾六；伤门逆数六宫（过中五）也到乾六
  const a = qimen({ y: 2020, m: 11, d: 26, h: 15, min: 30 });
  assert.deepEqual([a.term, a.yang, a.ju, a.dayGz, a.hourGz, a.zhiFu, a.zhiShi], ['小雪', false, 8, '癸酉', '庚申', '冲', '伤']);
  assert.deepEqual(a.earth, { 8: '戊', 7: '己', 6: '庚', 5: '辛', 4: '壬', 3: '癸', 2: '丁', 1: '丙', 9: '乙' });
  assert.deepEqual([a.star[6], a.door[6], a.god[6]], ['冲', '伤', '值符']);
  assert.deepEqual([a.god[7], a.god[2], a.god[9], a.god[4], a.god[3], a.god[8], a.god[1]], ['螣蛇', '太阴', '六合', '白虎', '玄武', '九地', '九天'], '阴遁八神逆排');
  // 一张公开发表的盘：小暑上元阴遁八局，甲午旬的日子、庚辰时。值符天柱落乾六临死门，值使惊门和时干庚同在坎一，天冲和生门同在巽四
  const b = qimen({ y: 2026, m: 7, d: 20, h: 8, min: 0 });
  assert.deepEqual([b.term, b.ju, b.dayGz, b.hourGz, b.zhiFu, b.zhiShi], ['小暑', 8, '乙未', '庚辰', '柱', '惊']);
  assert.deepEqual([b.star[6], b.door[6], b.god[6]], ['柱', '死', '值符']);
  assert.equal(b.door[1], '惊'); assert.ok(b.sky[1].includes('庚'));
  assert.deepEqual([b.star[4], b.door[4]], ['冲', '生']);
  // 阳遁：立春下元阳遁二局，甲辰日己巳时。旬首甲子遁戊在坤二，值符天芮、值使死门；时干己在震三，天芮（带着天禽）飞震三
  const c = qimen({ y: 2024, m: 2, d: 10, h: 10, min: 0 });
  assert.deepEqual([c.term, c.yang, c.ju, c.zhiFu, c.zhiShi, c.star[3], c.god[3]], ['立春', true, 2, '芮', '死', '芮', '值符']);
  assert.equal(c.sky[3].length, 2, '天芮带着中五宫的干');
  assert.equal(c.door[7], '死', '死门从坤二顺数五宫到兑七');
  assert.equal(c.god[4], '螣蛇', '阳遁八神顺排');
  // every chart has each star, door and god exactly once
  for (const q of [a, b, c]) for (const k of ['star', 'door', 'god']) assert.equal(new Set(Object.values(q[k])).size, 8);
});

test('the small six: month, day and hour count round the six', () => {
  // 农历十一月十一未时：(11 + 11 + 8 - 3) % 6 = 3 → 赤口
  assert.equal(xiaoLiuRen({ y: 2026, m: 12, d: 19, h: 14, min: 32 }), '赤口');
  // 正月初一子时从大安起
  assert.equal(xiaoLiuRen({ y: 2026, m: 2, d: 17, h: 0, min: 30 }), '大安');
});

test('six lines: the palace, the branches and the six kin are set out as the books have them', () => {
  const w = { y: 2026, m: 12, d: 19, h: 14, min: 32 }, at = (bits, mv = 1, topic = '') => liuYao(w, bits.split('').map(Number), mv, topic);
  // 天风姤：乾宫一世。自下而上 丑父母 亥子孙 酉兄弟 午官鬼 申兄弟 戌父母
  const gou = at('011111');
  assert.deepEqual([gou.palace, gou.shi, gou.ying], ['乾', 1, 4]);
  assert.deepEqual(gou.yao.map((y) => y.zhi + y.kin), ['丑父母', '亥子孙', '酉兄弟', '午官鬼', '申兄弟', '戌父母']);
  // 游魂、归魂和几个常见的卦
  assert.deepEqual(['000101', '111101', '111000', '101010', '110100', '010010', '000000'].map((b) => PAL(at(b))), ['乾4', '乾3', '坤3', '坎3', '兑3', '坎6', '坤6'], '晋 大有 泰 既济 归妹 坎 坤');
  // 水火既济：坎宫。卯子孙 丑官鬼 亥兄弟 申父母 戌官鬼 子兄弟；没有妻财，问钱财时用神不上卦
  const ji = at('101010', 1, 'money');
  assert.deepEqual(ji.yao.map((y) => y.zhi + y.kin), ['卯子孙', '丑官鬼', '亥兄弟', '申父母', '戌官鬼', '子兄弟']);
  assert.deepEqual([ji.role, ji.use, ji.useState, ji.score], ['妻财', null, 'absent', -1]);
  // 壬辰日在甲申旬，午未空
  assert.equal(liuYao({ y: 2026, m: 12, d: 19, h: 14, min: 32 }, [1, 1, 1, 1, 1, 1], 1).dayGz.length, 2);
  const k = liuYao({ y: 2024, m: 2, d: 10, h: 10, min: 0 }, [1, 1, 1, 1, 1, 1], 1); // 甲辰日，甲辰旬，寅卯空
  assert.deepEqual([k.dayGz, k.kong.join('')], ['甲辰', '寅卯']);
  // 问的事不同，看的爻不同
  assert.equal(at('011111', 2, 'work').role, '官鬼'); assert.equal(at('011111', 2, 'love').role, '应'); assert.equal(at('011111', 2, 'health').role, '世');
  for (const b of Object.keys(ALL64())) assert.ok(Math.abs(at(b, 3, 'work').score) <= 2);
});
const PAL = (x) => x.palace + x.shi;
const ALL64 = () => Object.fromEntries(Array.from({ length: 64 }, (_, i) => [i.toString(2).padStart(6, '0'), 1]));

test('the three readings of a moment become plain findings, the same for the same moment, weighed against the person', () => {
  const w = { y: 2026, m: 12, d: 19, h: 14, min: 32 };
  const one = castAdvice(M, w, { xi: [2, 3], ji: [0], topic: 'career' }), two = castAdvice(M, w, { xi: [2, 3], ji: [0], topic: 'career' });
  assert.deepEqual(one, two);
  for (const k of ['verdict', 'theMatterItself', 'rightNow', 'later', 'pace', 'theHour', 'stanceThatFits', 'whoToTurnTo', 'theirOwnFooting', 'forThisPerson']) assert.ok(one.facts[k], k);
  assert.ok(castAdvice(M, w, { topic: 'work' }).facts.whatTheyAskedAbout && castAdvice(M, w, { topic: 'love' }).facts.whatTheyAskedAbout && !castAdvice(M, w, { topic: 'health' }).facts.whatTheyAskedAbout);
  assert.doesNotMatch(JSON.stringify(one.facts), /[一-鿿]/, 'the findings go to the model in plain English, no terms of the art');
  assert.ok([0, 1, 2, 3].includes(one.cast.lean) && /^[NSEW]{1,2}$/.test(one.cast.dir));
  assert.ok(one.cast.meihua.ben && one.cast.liuren && one.cast.liuyao.palace && one.cast.qimen.door);
  // someone the matter suits and someone it drains get a different score for the same moment
  const el = ['木', '火', '土', '金', '水'].indexOf(one.cast.meihua.ti.wx);
  assert.equal(castAdvice(M, w, { xi: [el] }).cast.score - castAdvice(M, w, { ji: [el] }).cast.score, 2);
});

test('advice that names a month, a weekday or a count of days is sent back', () => {
  const ok = { opening: 'a', heart: { line: 1, why: 'b' }, lines: ['1', '2', '3', '4'], advice: { headline: 'Steady first.', now: 'Finish what you hold.', timing: 'Not yet; move once you have heard back.', who: 'Someone older.', avoid: 'Hurry.' } };
  assert.equal(checkLotReading(ok, [], false).advice.timing, ok.advice.timing);
  for (const timing of ['Wait until March.', 'Move in 3 weeks.', 'Try again on Monday.']) assert.throws(() => checkLotReading({ ...ok, advice: { ...ok.advice, timing } }, [], false), /must not name/);
  for (const timing of ['过了二月再动。', '等三个月。', '开春再说。', '下周一去谈。']) assert.throws(() => checkLotReading({ ...ok, advice: { ...ok.advice, timing } }, [], true), /must not name/);
  assert.equal(checkLotReading({ ...ok, advice: { ...ok.advice, timing: '眼下不急，等对方回话以后再动。' } }, [], true).advice.timing, '眼下不急，等对方回话以后再动。');
  assert.throws(() => checkLotReading({ ...ok, advice: { ...ok.advice, who: '' } }, [], false), /every part/);
});
