// 每日备份：把 SQLite 一致地拷一份到备份目录，保留最近 14 份。
// 用法：node scripts/backup.mjs <dbPath> <backupDir> [--allow-missing]
// --allow-missing 只给发布脚本用：新装的服务器第一次发布时还没有库。每日备份不带它，库不见了会报错。
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), allowMissing = args.includes('--allow-missing');
const [dbPath, dir] = args.filter((a) => !a.startsWith('--'));
if (!dbPath || !dir) { console.error('用法：node scripts/backup.mjs <dbPath> <backupDir>'); process.exit(2); }
if (!fs.existsSync(dbPath)) {
  if (allowMissing) { console.log(`[backup] ${dbPath} 还没有，跳过`); process.exit(0); }
  console.error(`[backup] 找不到数据库 ${dbPath}`); process.exit(1);
}
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 16).replace(/\D/g, '');
const out = path.join(dir, `app-${stamp}.db`);
const db = new DatabaseSync(dbPath, { readOnly: true }); // 只读：用 root 跑也不会在库旁边生成 root 的 -wal、-shm
db.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
db.close();
const check = new DatabaseSync(out, { readOnly: true });
const n = check.prepare('SELECT COUNT(*) n FROM users').get().n;
check.close();
const old = fs.readdirSync(dir).filter((f) => /^app-\d+\.db$/.test(f)).sort().reverse().slice(14);
for (const f of old) fs.rmSync(path.join(dir, f));
console.log(`[backup] ${out} users=${n} removed=${old.length}`);
