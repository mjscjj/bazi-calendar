// 这个月的安排要用的真日子（专属页每天一件事、事业方向的「这个月」）：哪天适合汇报、谈钱、拿东西出来给人看，哪几天放慢，
// 每周适合做什么；哪天最适合出门；朋友哪天过生日。全部由规则算，不用 AI。日子只给会员，没开通的只知道有这些。
import { chart, dayOut, shishen } from './engine.js';
import { rankMonth, fitsDay } from './pick.js';

const GROUP = { 正官: 'lead', 七杀: 'lead', 正印: 'learn', 偏印: 'learn', 食神: 'make', 伤官: 'make', 正财: 'deal', 偏财: 'deal', 比肩: 'self', 劫财: 'self' };
const EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'], pad = (n) => String(n).padStart(2, '0'), GAN = '甲乙丙丁戊己庚辛壬癸';
const next = (ym) => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`; };
const seen = new Map(), OFF = ['01-01', '12-24', '12-25', '12-31']; // 大家都不上班的日子，不挑来汇报、谈钱

export function workMonth(c, C, ym) {
  const [y, m] = ym.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), taken = new Set(), day = (d) => `${ym}-${pad(d)}`;
  // 上班时间里（9–17 点）最顺的一段
  const hour = (d) => dayOut(c, y, m, d, true).hours.filter((h) => h.i >= 5 && h.i <= 8).sort((a, b) => b.score - a.score)[0].i;
  const one = (k, name, far = 0) => { const l = rankMonth(c, C.pickType(name), C.pick.all_ji, y, m, true).filter((v) => !taken.has(v.d) && !OFF.includes(`${pad(m)}-${pad(v.d)}`)), r = l.find((v) => Math.abs(v.d - far) > 5) || l[0]; if (!r) return null; taken.add(r.d); return { k, date: day(r.d), hour: hour(r.d), fit: r.fit }; };
  const first = one('report', '汇报', -9), days = [first, one('money', '谈判', -9), one('show', '发布', -9), one('report2', '汇报', first ? +first.date.slice(8) : -9)].filter(Boolean); // 备选的汇报日离第一个远一点
  const all = []; for (let d = 1; d <= n; d++) { const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); if (wd && wd < 6) all.push({ ...dayOut(c, y, m, d, false), d, wd }); }
  const slow = all.filter((x) => !taken.has(x.d) && !OFF.includes(`${pad(m)}-${pad(x.d)}`)).sort((a, b) => a.score - b.score)[0], avg = all.reduce((s, x) => s + x.score, 0) / all.length;
  // 一周一行：这周哪一类日子最有劲，哪天最顺，整周比这个月平均高还是低
  const weeks = []; for (const x of all) { const w = weeks.at(-1); if (!w || x.wd <= w.at(-1).wd || x.d - w.at(-1).d > 3) weeks.push([x]); else w.push(x); }
  const mid = dayOut(c, y, m, 15, false).mgz[0], e = GAN.indexOf(mid) >> 1;
  return { k: GROUP[shishen(c.dm, mid)], tone: c.xi.includes(e) ? 'xi' : c.ji.includes(e) ? 'ji' : 'neutral', days, slow: slow ? day(slow.d) : null,
    weeks: weeks.map((w) => { const sum = {}; for (const x of w) { const k = GROUP[x.ssG]; sum[k] = Math.max(sum[k] || 0, x.score); } const a = w.reduce((s, x) => s + x.score, 0) / w.length, top = w.reduce((p, q) => (q.score > p.score ? q : p));
      return { from: day(w[0].d), to: day(w.at(-1).d), k: Object.entries(sum).sort((p, q) => q[1] - p[1])[0][0], best: day(top.d), tone: a >= avg + 3 ? 'xi' : a <= avg - 3 ? 'ji' : 'neutral' }; }) };
}
const topDay = (c, ym) => { const [y, m] = ym.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(); let b = null; for (let d = 1; d <= n; d++) { const x = dayOut(c, y, m, d, false); if (!b || x.score > b.score) b = { d, score: x.score }; } return `${ym}-${pad(b.d)}`; }; // 和 2027 页说的是同一天
const tripBest = (c, C, ym) => { const [y, m] = ym.split('-').map(Number), r = rankMonth(c, C.pickType('出行'), C.pick.all_ji, y, m).find((v) => fitsDay(c, C.pickType('出行'), C.pick.all_ji, y, m, v.d)); return r ? `${ym}-${pad(r.d)}` : null; };

export function makeMonth({ db, C, bad, bjDay, requireUser, chartOf, paidPlus, kinCap }) {
  return { routes(route) {
    route('GET', '/api/month', async ({ req }) => {
      const u = requireUser(req); if (!u.birth_date) throw bad('需要先填生日');
      const c = chartOf(u), now = bjDay().slice(0, 7), yms = [now, next(now)], xi = c.xi.length ? c.xi : [GAN.indexOf(c.dm) >> 1]; if (!paidPlus(u)) return { full: false, xi };
      const key = JSON.stringify([c.pillars, c.xi, c.ji, c.engine]), months = {};
      for (const ym of yms) { const k = key + ym; if (!seen.has(k)) { if (seen.size > 2000) seen.clear(); seen.set(k, { work: workMonth(c, C, ym), trip: tripBest(c, C, ym), top: topDay(c, ym) }); } months[ym] = seen.get(k); }
      const at = (ym, birth) => { const [y] = ym.split('-').map(Number), [, bm, bd] = birth.split('-').map(Number); return new Date(Date.UTC(y, bm - 1, bd)).toISOString().slice(0, 10); };
      const bdays = db.all('SELECT id, name, birth_date FROM kin WHERE user_id = ? ORDER BY id DESC LIMIT ?', u.id, kinCap).flatMap((k) => yms.map((ym) => at(ym, k.birth_date)).filter((d, i) => d.startsWith(yms[i])).map((date) => ({ kin: k.id, name: k.name, date, want: EL[chart({ date: k.birth_date }, null, c.engine).xi[0]] })));
      return { full: true, xi, months, bdays };
    });
  } };
}
