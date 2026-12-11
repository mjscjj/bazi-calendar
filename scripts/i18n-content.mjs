// Content translation helper for public/us/content.json → content.<lang>.json (zh, es; 繁體 is generated from zh by make-langs.mjs).
//   node scripts/i18n-content.mjs extract <dir>        writes <dir>/chunk-NN.json: { "<path>": "English text" }
//   node scripts/i18n-content.mjs build <dir> [lang]   reads <dir>/<lang>-NN.json (same keys, translated values; lang defaults to zh)
//                                                      and writes content.<lang>.json
// Only display text is translated; identifiers the code looks things up by stay English (see SKIP).
import fs from 'node:fs';
const SRC = 'public/us/content.json';
const SKIP = new Set(['_about', 'cn', 'py', 'slug', 'natureArt', 'art', 'element', 'polarity', 'animal', 'stem', 'color', 'tint', 'same', 'opposite']);
const C = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const leaves = [];
(function walk(o, path) {
  if (Array.isArray(o)) o.forEach((x, i) => walk(x, [...path, i]));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (!SKIP.has(k)) walk(v, [...path, k]); }
  // lower-case single words (happy, tired…) are keys the code looks up, not text
  else if (typeof o === 'string' && /[A-Za-z]/.test(o) && !/^[a-z][a-z0-9_-]*$/.test(o) && !/\.(webp|png|jpg)$|deg\)|^#[0-9a-f]{6}$/i.test(o)) leaves.push([JSON.stringify(path), o]);
})(C, []);
const [cmd, dir, lang = 'zh'] = process.argv.slice(2), OUT = `public/us/content.${lang}.json`;
if (cmd === 'extract') {
  const size = 9000; let cur = {}, n = 0, len = 0;
  const flush = () => { if (Object.keys(cur).length) fs.writeFileSync(`${dir}/chunk-${String(n++).padStart(2, '0')}.json`, JSON.stringify(cur, null, 1)); cur = {}; len = 0; };
  for (const [p, s] of leaves) { cur[p] = s; len += s.length; if (len > size) flush(); }
  flush();
  console.log(`${leaves.length} strings, ${n} chunks, ${leaves.reduce((a, [, s]) => a + s.length, 0)} chars`);
} else if (cmd === 'build') {
  const zh = {};
  for (const f of fs.readdirSync(dir).filter((f) => new RegExp(`^${lang}-\\d+\\.json$`).test(f))) Object.assign(zh, JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8')));
  const out = structuredClone(C); let missing = 0, bad = 0;
  for (const [p, en] of leaves) {
    const v = zh[p];
    if (typeof v !== 'string' || !v.trim()) { missing++; console.log('missing', p, en.slice(0, 60)); continue; }
    const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
    if (ph(v) !== ph(en)) { bad++; console.log('placeholders differ', p); }
    let o = out; const path = JSON.parse(p); for (const k of path.slice(0, -1)) o = o[k]; o[path.at(-1)] = v;
  }
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
  console.log(`built ${OUT}: ${leaves.length - missing} translated, ${missing} missing, ${bad} placeholder mismatches`);
  if (missing || bad) process.exit(1);
}
