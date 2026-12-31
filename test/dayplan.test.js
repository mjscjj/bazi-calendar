// 专属页每天一个来的理由：急的先排、新的先看，每周至少一天小伙伴；词三种语言都有，指到的页面和位置真的存在；日子由服务器算
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chart } from '../server/engine.js';
import { loadContent, makeContent } from '../server/content.js';
import { workMonth } from '../server/month.js';
import { PLAYS } from '../server/plays.js';
const f = (p) => fs.readFileSync(new URL('../public/us/' + p, import.meta.url), 'utf8'), src = f('js/dayplan.js');
// 排月份的那一段不碰页面，单独拿出来跑
const cutOut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b)), fn = new Function('zh', 'houseHidden', 'plusHidden', `${cutOut('export const DO', 'const NAME').replaceAll('export ', '')}${cutOut('const kind =', '// ---------- the month, laid out')}${cutOut('export function layout', 'function thing(').replace('export ', '')} return { layout, DO, PLAY };`);
const { layout, DO, PLAY } = fn(false, () => false, () => false), kind = (x) => x.id.split('.')[0], days = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5), 0)).getUTCDate();
const trip = '2027-01-16', cal = { full: true, months: { '2027-01': { trip, top: '2027-01-29', work: { slow: '2027-01-19', weeks: [{ from: '2027-01-04', k: 'lead', best: '2027-01-07' }], days: [{ k: 'report', date: '2027-01-12', hour: 5 }, { k: 'money', date: '2027-01-26', hour: 6 }] } }, '2027-02': { trip: '2027-02-06', top: '2027-02-01', work: { days: [], weeks: [] } } }, bdays: [{ kin: 1, name: 'Mia', date: '2027-01-21' }] };
const s = { member: true, shown: {}, seen: {}, news: { song: '2027-01' }, cal }, pals = [{ name: 'Mia', kin: 1 }, { name: 'Leo', kin: null }], ids = (l, d) => d.map((x) => l[x].id);
test('有日子的、新的先排，每周一说这周工作', () => {
  const l = layout('2027-01', s, pals, '2027-01-01');
  assert.deepEqual(ids(l, [17, 20, 21]), ['bday.soon', 'bday.eve', 'bday.day']); assert.deepEqual(ids(l, [15, 11, 12, 26, 19, 29]), ['map.eve', 'career.eve', 'career.day', 'career.money', 'career.slow', 'best.day']);
  assert.deepEqual(ids(l, [1, 2]), ['song.new', 'career.new']); assert.equal(l[25].id, 'map.soon'); assert.equal(l[25].date, '2027-02-06'); assert.ok(['career.week', 'map.soon'].includes(l[4].id));
  const mid = layout('2027-01', s, pals, '2027-01-09'); assert.deepEqual(ids(mid, [9, 10, 13]), ['map.soon', 'song.new', 'career.new'], '月中才来：急的先，再是新的，一天一件');
  const after = layout('2027-01', { ...s, shown: { 'trip:2027-01-16': '2027-01-09', 'song:2027-01': '2027-01-10' } }, pals, '2027-01-11'); assert.deepEqual(ids(after, [9, 10, 13]), ['map.soon', 'song.new', 'career.new']); assert.equal(Object.values(after).filter((x) => x.id === 'song.new').length, 1);
  assert.equal(layout('2027-01', { ...s, gLeft: 0 }, pals, '2027-01-10')[10].id, 'gift.last');
});
test('每天都有理由，每周至少一天小伙伴，开场不连着重复', () => {
  for (let i = 0; i < 24; i++) { const ym = `${2027 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
    for (const st of [{ ...s, cal: { full: false }, member: false }, { ...s, cal: { full: true, months: {}, bdays: [] } }]) { const l = layout(ym, st, pals, ym + '-01'), n = days(ym); assert.equal(Object.keys(l).length, n); assert.ok(Object.values(l).every((x) => DO[x.id] || PLAY[x.play]));
      for (let d = 1; d + 6 <= n; d++) if (new Date(`${ym}-${String(d).padStart(2, '0')}T12:00Z`).getUTCDay() === 1) assert.ok(Array.from({ length: 7 }, (_, k) => l[d + k]).some((x) => x.play), `${ym} ${d}`);
      const p = Object.values(l).filter((x) => x.play).map((x) => x.play); for (let k = 1; k < p.length; k++) assert.ok(!p.slice(Math.max(0, k - 10), k).includes(p[k]));
      assert.ok(Object.values(l).some((x) => x.id === 'home.buy')); assert.ok(Object.values(l).filter((x) => kind(x) === 'read').length >= 2); } }
});
test('同一天小伙伴说的是同一件事，逛过别的页面也不变', () => {
  const a = layout('2027-01', { ...s, cal: { full: false }, member: false }, pals, '2027-01-20'), b = layout('2027-01', { ...s, cal: { full: false }, member: false, seen: { career: 'm2027-01' }, news: {}, shown: { 'song:2027-01': '2027-01-20' } }, [], '2027-01-20'); let n = 0;
  for (let d = 1; d <= 31; d++) if (a[d].play && b[d].play) { n++; assert.equal(a[d].play, b[d].play); } assert.ok(n > 5);
});
test('词和位置', () => {
  assert.deepEqual(Object.keys(PLAY), Object.keys(PLAYS)); for (const l of ['zh', 'es', 'zh-Hant']) { const d = JSON.parse(f(`i18n/${l}.json`)); for (const k of [...Object.values(DO).flatMap((x) => x.slice(0, 2)).filter(Boolean), ...Object.values(PLAY).flat()]) assert.ok(d[k], `${l}: ${k}`); }
  for (const [id, x] of Object.entries(DO)) for (const sel of (x[3] || '').split(',').filter(Boolean)) assert.ok(f(`js/${sel === '#hsBuy' ? 'housebuy' : x[2]}.js`).includes(sel.slice(1)), `${id} ${sel}`);
});
test('这个月的工作日子：都在上班的日子，不重复，周次盖满', () => {
  const C = makeContent(loadContent()); for (const [birth, ym] of [[{ date: '1990-02-12', time: '08:00', gender: '女' }, '2027-01'], [{ date: '1984-11-03', time: '21:00', gender: '男' }, '2026-12']]) { const w = workMonth(chart(birth), C, ym), ds = w.days.map((x) => x.date);
    assert.equal(new Set([...ds, w.slow]).size, ds.length + 1); for (const d of [...ds, w.slow]) { const wd = new Date(d + 'T12:00Z').getUTCDay(); assert.ok(wd > 0 && wd < 6, d); assert.ok(!['2026-12-25', '2027-01-01'].includes(d)); } assert.ok(w.days.every((x) => x.hour >= 5 && x.hour <= 8)); assert.ok(w.weeks.length >= 4); }
});
