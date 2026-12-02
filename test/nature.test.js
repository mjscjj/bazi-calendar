import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadImage } from '@napi-rs/canvas';
const root = new URL('../public/us/', import.meta.url);
const c = JSON.parse(fs.readFileSync(new URL('content.json', root), 'utf8'));
test('60 nature portraits retain the sexagenary order, ten families and unique complete assets', async () => {
 const gan = '甲乙丙丁戊己庚辛壬癸', zhi = '子丑寅卯辰巳午未申酉戌亥';
 assert.equal(c.pillars.length, 60);
 assert.equal(new Set(c.pillars.map(p => p.natureArt)).size, 60);
 assert.equal(new Set(c.pillars.map(p => p.name)).size, 60);
 for (const [i, p] of c.pillars.entries()) {
  assert.equal(p.cn, gan[i % 10] + zhi[i % 12]);
  assert.equal(c.stems[p.stem].cn, p.cn[0]);
  assert(p.name && p.intro && p.focus);
  assert.match(p.natureArt, /^art\/nature\/[a-z]+-v1\.webp$/);
  const image = await loadImage(new URL(p.natureArt, root).pathname);
  assert(image.width >= 1536 && image.height >= 1024, p.slug);
 }
 for (const [key, stem] of Object.entries(c.stems)) {
  assert.equal(c.pillars.filter(p => p.stem === key).length, 6);
  assert(stem.image && stem.familyPlural && stem.familyIntro);
 }
});

test('every engine relationship has plain-English daily copy', () => {
 assert.deepEqual(Object.keys(c.dailyRelationships).sort(), Object.keys(c.tenGods).sort());
 for (const text of Object.values(c.dailyRelationships)) {
  assert(text.includes('{dayElement}'));
  assert(text.includes('In BaZi'));
 }
});

test('English role atlas matches all 100 engine stem relationships', async () => {
 const {shishen}=await import('../server/engine.js');
 const stems='甲乙丙丁戊己庚辛壬癸';
 assert.equal(c.relationshipRoleGroups.length,5);
 assert.deepEqual(Object.keys(c.relationshipRoles).sort(),Object.keys(c.tenGods).sort());
 for(let a=0;a<10;a++)for(let b=0;b<10;b++){
  const group=c.relationshipRoleGroups[((b>>1)-(a>>1)+5)%5];
  const key=group[a%2===b%2?'same':'opposite'];
  assert.equal(key,shishen(stems[a],stems[b]));
  for(const field of ['title','meaning','prompt'])assert(c.relationshipRoles[key][field]);
 }
});
