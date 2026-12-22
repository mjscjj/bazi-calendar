// 首页一次列出启动时要用的全部脚本（<link rel="modulepreload">），浏览器一开始就并行去下，
// 不用等 us.js → core.js → … 一层层发现（9 层就是 9 个来回，挂代理时每个来回都很贵）。
// 列表按代码里的 import 关系算出来，写在 public/us/index.html 的 <!-- modulepreload --> 和 <!-- /modulepreload --> 之间。
//   node scripts/modulepreload.mjs          重新生成
//   node scripts/modulepreload.mjs --check  只检查，对不上就退出 1（测试里用）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const US = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/us');
const START = '<!-- modulepreload -->', END = '<!-- /modulepreload -->';

// us.js 静态 import 到的所有模块（相对 public/us），按发现顺序
export function startupModules(from = 'us.js') {
  const seen = [], stack = [from];
  while (stack.length) {
    const f = stack.shift();
    if (seen.includes(f)) continue;
    seen.push(f);
    const src = fs.readFileSync(path.join(US, f), 'utf8');
    for (const m of src.matchAll(/^import\s[^'"]*['"](\.{1,2}\/[^'"]+)['"]/gm)) stack.push(path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])));
  }
  return seen.filter((f) => f !== 'us.js');
}
// 已登录或本机存了生日的人直接进 Today：它的脚本（us.js 之外多出来的）由一小段脚本按需加进预加载，别人不下
export function todayModules() { const base = startupModules(); return startupModules('js/today.js').filter((f) => !base.includes(f)); }
export const preloadBlock = () => `${START}\n${startupModules().map((f) => `<link rel="modulepreload" href="${f}">`).join('\n')}
<script>if (fdBoot.today()) ${JSON.stringify(todayModules())}.forEach(function (f) { var l = document.createElement('link'); l.rel = 'modulepreload'; l.href = f; document.head.appendChild(l); });</script>\n${END}`;

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const file = path.join(US, 'index.html'), html = fs.readFileSync(file, 'utf8');
  const at = html.indexOf(START), end = html.indexOf(END);
  const next = at >= 0 && end > at
    ? html.slice(0, at) + preloadBlock() + html.slice(end + END.length)
    : html.replace('<script type="module" src="us.js"></script>', `${preloadBlock()}\n<script type="module" src="us.js"></script>`);
  if (process.argv.includes('--check')) {
    if (next !== html) { console.error('public/us/index.html 的 modulepreload 列表过期了：跑 node scripts/modulepreload.mjs'); process.exit(1); }
  } else { fs.writeFileSync(file, next); console.log(`${startupModules().length} modules listed, ${todayModules().length} more for Today`); }
}
