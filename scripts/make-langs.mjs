// 生成繁体中文：public/us/i18n/zh-Hant.json 和 public/us/content.zh-Hant.json，都从简体（zh）用 OpenCC 转（台湾用字用词）。
// 简体改了以后跑一次：node scripts/make-langs.mjs
// zh-Hant.json 里另带 "_s2t"：代码和服务端里直接写的中文（一段段原文 → 繁体，外加逐字表），给前端 hz() 和服务端用。
import fs from 'node:fs';
import path from 'node:path';
import * as OpenCC from 'opencc-js';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const US = path.join(ROOT, 'public/us');
const conv = OpenCC.Converter({ from: 'cn', to: 'twp' });
const deep = (x) => (typeof x === 'string' ? conv(x) : Array.isArray(x) ? x.map(deep) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, deep(v)])) : x);
const read = (f) => JSON.parse(fs.readFileSync(path.join(US, f), 'utf8'));
const write = (f, o) => fs.writeFileSync(path.join(US, f), JSON.stringify(o, null, 1) + '\n');

// 内容：值全部转，键不动（键是程序用的标识）
write('content.zh-Hant.json', deep(read('content.zh.json')));

// 界面：英文键 → 繁体
const zh = read('i18n/zh.json'), out = {};
for (const [k, v] of Object.entries(zh)) if (k !== '_s2t') out[k] = conv(v);

// 写死在代码里的中文：前端 js、服务端发给前端的提示
const files = [...fs.readdirSync(path.join(US, 'js')).map((f) => path.join(US, 'js', f)), path.join(US, 'us.js'), ...['app.js', 'us-site.js', 'google-auth.js'].map((f) => path.join(ROOT, 'server', f))];
const runs = new Set();
for (const f of files) for (const m of fs.readFileSync(f, 'utf8').matchAll(/[㐀-鿿]+/g)) runs.add(m[0]);
// 逐字表：拼出来的句子（中间夹着变量）整段对不上时用；干、后这类一对多的字不放，保持原样
const KEEP = new Set(['干', '后', '只', '台', '里', '系', '面', '发', '历', '钟', '复', '范', '谷', '松', '冲', '云', '志', '征', '余', '制', '准', '尽', '划', '汇', '获', '纤', '致', '凶']);
const s2t = {};
for (const r of [...runs].sort()) { const c = conv(r); if (c !== r && !(r.length === 1 && KEEP.has(r))) s2t[r] = c; }
for (const r of runs) for (const ch of r) { const c = conv(ch); if (c !== ch && !KEEP.has(ch)) s2t[ch] = c; }
out._s2t = s2t;
write('i18n/zh-Hant.json', out);
console.log(`zh-Hant: ${Object.keys(zh).length} UI lines, ${Object.keys(s2t).length} code conversions`);
