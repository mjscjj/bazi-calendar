import test from 'node:test';
import assert from 'node:assert/strict';
import { phaseOf, PHASES } from '../public/us/js/phases.js';

test('twelve life phases follow the day stem forward (yang) or backward (yin)', () => {
  // 丁 day stem on 午 戌 巳 巳: 临官 养 帝旺 帝旺
  assert.deepEqual(['午', '戌', '巳', '巳'].map((z) => PHASES[phaseOf('丁', z)]), ['临官', '养', '帝旺', '帝旺']);
  assert.equal(PHASES[phaseOf('甲', '亥')], '长生');
  assert.equal(PHASES[phaseOf('甲', '卯')], '帝旺');
  assert.equal(PHASES[phaseOf('癸', '亥')], '帝旺');
});
