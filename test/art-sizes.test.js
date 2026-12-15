// Pages show 1024-wide copies of the paintings (public/us/js/artsize.js); every original needs its copy in m/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mid, full } from '../public/us/js/artsize.js';

test('every painting has its 1024-wide copy (run node scripts/art-sizes.mjs if this fails)', () => {
  assert.doesNotThrow(() => execFileSync(process.execPath, ['scripts/art-sizes.mjs', '--check'], { stdio: 'pipe' }));
});
test('mid() points paintings at the copy and full() back at the original; other art is left alone', () => {
  assert.equal(mid('art/nature/jiazi-v1.webp'), 'art/nature/m/jiazi-v1.webp');
  assert.equal(mid('/art/nature-pairs/a-b.webp'), '/art/nature-pairs/m/a-b.webp');
  assert.equal(mid(mid('art/nature/jiazi-v1.webp')), 'art/nature/m/jiazi-v1.webp');
  assert.equal(full('art/nature/m/jiazi-v1.webp'), 'art/nature/jiazi-v1.webp');
  assert.equal(mid('art/oracle/x.webp'), 'art/oracle/x.webp');
  assert.equal(mid('art/energy/cup-full.webp'), 'art/energy/cup-full.webp');
});
