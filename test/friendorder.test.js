// The order of Friends, and the one to reach today (public/us/js/friendorder.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byToday, reachOne } from '../public/us/js/friendorder.js';
const f = (name, s, more = {}) => ({ name, pair: {}, ...(s == null ? {} : { today: { them: { s, k: s >= 82 ? 5 : s >= 69 ? 4 : s >= 52 ? 3 : s >= 41 ? 2 : 1 }, me: { k: 3, s: 60 } } }), ...more });
const bday = (n) => ({ gift: { bday: { in: n } } }), names = (l) => l.map((x) => x.name).join(' ');
test('a near birthday first, then the best day today, then those without a daily score as they came', () => {
  assert.equal(names(byToday([f('kin1'), f('kin2', null, bday(9)), f('kin3', null, bday(40)), f('low', 45), f('top', 88), f('mid', 71), f('soon', 50, bday(0))])), 'soon kin2 top mid low kin1 kin3');
  assert.deepEqual(byToday([]), []);
});
test('reach out to the one whose day goes best; the same score takes turns; nobody on a day when nobody is doing well', () => {
  const l = [f('a', 76), f('b', 88), f('c', 45), f('kin')];
  for (let d = 0; d < 4; d++) assert.equal(reachOne(l, d).name, 'b');
  const tie = [f('a', 88), f('b', 88), f('c', 71)]; assert.deepEqual([0, 1, 2, 3].map((d) => reachOne(tie, d).name), ['a', 'b', 'a', 'b']);
  assert.equal(reachOne([f('c', 60), f('kin')], 1), null); assert.equal(reachOne([], 3), null);
});
test('someone with a name goes before someone without one, who is still shown when there is nobody else', () => {
  const named = (x) => !/\*/.test(x.name);
  assert.equal(reachOne([f('c**', 90), f('Ann', 72)], 0, named).name, 'Ann'); assert.equal(reachOne([f('c**', 90), f('Ann', 50)], 0, named).name, 'c**');
});
