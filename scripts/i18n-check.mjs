// Checks the Chinese UI strings: every t('…') key used in public/us (js, us.js) has a line in i18n/zh/*.json,
// placeholders match, and lists English-looking text in templates that is not wrapped in t().
//   node scripts/i18n-check.mjs [--merge] [files…]   --merge also writes public/us/i18n/zh.json (all fragments merged)
import fs from 'node:fs';
const args = process.argv.slice(2), merge = args.includes('--merge');
const files = args.filter((a) => !a.startsWith('--'));
const list = files.length ? files : [...fs.readdirSync('public/us/js').filter((f) => f.endsWith('.js') && f !== 'i18n.js').map((f) => 'public/us/js/' + f), 'public/us/us.js'];
const dict = {};
for (const f of fs.readdirSync('public/us/i18n/zh')) Object.assign(dict, JSON.parse(fs.readFileSync('public/us/i18n/zh/' + f, 'utf8')));
const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
let missing = 0, mism = 0, loose = 0;
const unq = (q, s) => (q === '`' ? s : JSON.parse(q === "'" ? '"' + s.replace(/\\'/g, "'").replace(/"/g, '\\"') + '"' : '"' + s + '"'));
for (const f of list) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\bt\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
    let k; try { k = unq(m[1], m[2]); } catch { continue; }
    if (m[1] === '`' && k.includes('${')) { console.log(`${f}: t() with a template literal: ${k.slice(0, 60)}`); continue; }
    if (!(k in dict)) { missing++; console.log(`${f}: missing  ${k}`); }
    else if (ph(dict[k]) !== ph(k)) { mism++; console.log(`${f}: placeholders differ  ${k}`); }
  }
  // heuristic: >Some English words< in markup, not inside ${t(…)}
  for (const m of src.matchAll(/>([^<>${}]*[A-Za-z]{2,}[^<>${}]*\s[^<>${}]*)</g)) {
    const s = m[1].trim(); if (!s || /^[\s\W\d]*$/.test(s) || /^(&\w+;|\s)+$/.test(s)) continue;
    loose++; if (loose <= 400) console.log(`${f}: unwrapped? ${s.slice(0, 70)}`);
  }
}
if (merge) fs.writeFileSync('public/us/i18n/zh.json', JSON.stringify(dict, null, 1) + '\n');
console.log(`${Object.keys(dict).length} lines in the dictionary · ${missing} missing · ${mism} placeholder mismatches · ${loose} possibly unwrapped`);
if (missing || mism) process.exit(1);
