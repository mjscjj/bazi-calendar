// 解签里「给你的建议」背后的问卦：用点开解签那一刻（这个人当地的钟点），按梅花易数、六爻、小六壬、奇门遁甲各起一次，再看和他八字合不合，
// 合成几条给模型看的事实（顺不顺、快慢、姿态、找谁、往哪、留神什么）。全部按规则算，模型不参与计算，也不许把卦名和术语写给人看。
// 梅花易数在 meihua.js；这里是小六壬、奇门遁甲（时家转盘、拆补法定局）、六爻（纳甲、用神旺衰）和四者的合成。
import lunar from 'lunar-javascript';

const { Solar } = lunar;
const GAN = '甲乙丙丁戊己庚辛壬癸', ZHI = '子丑寅卯辰巳午未申酉戌亥';
const WX = ['木', '火', '土', '金', '水'];
const lunarOf = (w) => Solar.fromYmdHms(w.y, w.m, w.d, w.h, w.min || 0, 0).getLunar();

// ---------- 小六壬：月上起日，日上起时 ----------
const SIX = ['大安', '留连', '速喜', '赤口', '小吉', '空亡'];
export function xiaoLiuRen(w) {
  const l = lunarOf(w), m = Math.abs(l.getMonth()), d = l.getDay(), h = ZHI.indexOf(l.getTimeZhi()) + 1;
  return SIX[(m + d + h - 3) % 6];
}

// ---------- 奇门遁甲：时家转盘，拆补法 ----------
// 每个节气上、中、下三元的局数；冬至到芒种阳遁，夏至到大雪阴遁
const JU = {
  冬至: [1, 7, 4], 小寒: [2, 8, 5], 大寒: [3, 9, 6], 立春: [8, 5, 2], 雨水: [9, 6, 3], 惊蛰: [1, 7, 4], 春分: [3, 9, 6], 清明: [4, 1, 7], 谷雨: [5, 2, 8], 立夏: [4, 1, 7], 小满: [5, 2, 8], 芒种: [6, 3, 9],
  夏至: [9, 3, 6], 小暑: [8, 2, 5], 大暑: [7, 1, 4], 立秋: [2, 5, 8], 处暑: [1, 4, 7], 白露: [9, 3, 6], 秋分: [7, 1, 4], 寒露: [6, 9, 3], 霜降: [5, 8, 2], 立冬: [6, 9, 3], 小雪: [5, 8, 2], 大雪: [4, 7, 1],
};
const YANG = new Set(Object.keys(JU).slice(0, 12));
const RING = [1, 8, 3, 4, 9, 2, 7, 6]; // 八个外宫，顺时针：坎 艮 震 巽 离 坤 兑 乾
const STAR = { 1: '蓬', 8: '任', 3: '冲', 4: '辅', 9: '英', 2: '芮', 7: '柱', 6: '心' }; // 天禽在中五，寄坤二，跟着天芮走
const DOOR = { 1: '休', 8: '生', 3: '伤', 4: '杜', 9: '景', 2: '死', 7: '惊', 6: '开' };
const GODS = ['值符', '螣蛇', '太阴', '六合', '白虎', '玄武', '九地', '九天'];
const YI = '戊己庚辛壬癸丁丙乙'; // 三奇六仪布地盘的次序
export const PALACE_DIR = { 1: 'N', 8: 'NE', 3: 'E', 4: 'SE', 9: 'S', 2: 'SW', 7: 'W', 6: 'NW' };
const idx60 = (gz) => { const g = GAN.indexOf(gz[0]), z = ZHI.indexOf(gz[1]); for (let k = 0; k < 60; k++) if (k % 10 === g && k % 12 === z) return k; return -1; };
const wrap9 = (n) => (((n - 1) % 9) + 9) % 9 + 1;
const out2 = (p) => (p === 5 ? 2 : p); // 中五寄坤二

export function qimen(w) {
  const l = lunarOf(w), term = l.getPrevJieQi(false).getName(), yang = YANG.has(term);
  const dayGz = l.getDayInGanZhiExact(), hourGz = l.getTimeInGanZhi();
  // 拆补法：日干支往前找到最近的甲或己日（符头），符头地支是子午卯酉为上元、寅申巳亥为中元、辰戌丑未为下元
  const di = idx60(dayGz), head = di - (di % 5), yuan = [0, 2, 1][(head % 12) % 3];
  const ju = JU[term][yuan];
  // 地盘
  const earth = {}; [...YI].forEach((s, i) => { earth[wrap9(yang ? ju + i : ju - i)] = s; });
  const palaceOf = (stem) => +Object.keys(earth).find((p) => earth[p] === stem);
  // 时辰的旬首遁在哪个仪下：值符（星）和值使（门）就是那个仪所在宫的星和门
  const hi = idx60(hourGz), xun = Math.floor(hi / 10), lead = '戊己庚辛壬癸'[xun];
  const leadAt = palaceOf(lead), fuHome = out2(leadAt);
  const hourStem = hourGz[0] === '甲' ? lead : hourGz[0];
  // 天盘：值符星飞到时干所在的宫，其余的星按原来的次序跟着转；星带着它原宫的地盘干一起走
  const fuTo = out2(palaceOf(hourStem)), turn = (RING.indexOf(fuTo) - RING.indexOf(fuHome) + 8) % 8;
  const star = {}, sky = {};
  RING.forEach((p, j) => { const to = RING[(j + turn) % 8]; star[to] = STAR[p]; sky[to] = p === 2 ? [earth[2], earth[5]] : [earth[p]]; });
  // 门：值使门从旬首所在的宫起，按时辰一宫一宫数（阳顺阴逆，数的时候过中五），落到哪宫，其余的门跟着转
  const steps = hi % 10, shiTo = out2(wrap9(yang ? leadAt + steps : leadAt - steps)), dturn = (RING.indexOf(shiTo) - RING.indexOf(fuHome) + 8) % 8;
  const door = {}; RING.forEach((p, j) => { door[RING[(j + dturn) % 8]] = DOOR[p]; });
  // 神：值符跟着值符星，阳遁顺排、阴遁逆排
  const god = {}; GODS.forEach((g, i) => { god[RING[(RING.indexOf(fuTo) + (yang ? i : -i) + 8) % 8]] = g; });
  // 问事的人看日干落在天盘哪一宫（日干是甲就看日的旬首遁的那个仪）
  const dayStem = dayGz[0] === '甲' ? '戊己庚辛壬癸'[Math.floor(di / 10)] : dayGz[0];
  const self = RING.find((p) => sky[p].includes(dayStem)) || fuTo;
  const at = (name) => RING.find((p) => door[p] === name);
  return { term, yang, ju, dayGz, hourGz, zhiFu: STAR[fuHome], zhiShi: DOOR[fuHome], earth, sky, star, door, god, self, selfDoor: door[self], selfGod: god[self], selfStar: star[self], doorAt: { 开: at('开'), 休: at('休'), 生: at('生') } };
}

// ---------- 六爻：用梅花起出的那一卦纳甲装卦，按所问的事取用神，看月建、日辰和动爻 ----------
const NAJIA = { 乾: ['子寅辰', '午申戌'], 坤: ['未巳卯', '丑亥酉'], 震: ['子寅辰', '午申戌'], 巽: ['丑亥酉', '未巳卯'], 坎: ['寅辰午', '申戌子'], 离: ['卯丑亥', '酉未巳'], 艮: ['辰午申', '戌子寅'], 兑: ['巳卯丑', '亥酉未'] };
const TRI = { 乾: '111', 兑: '110', 离: '101', 震: '100', 巽: '011', 坎: '010', 艮: '001', 坤: '000' }, TRI_WX = { 乾: '金', 兑: '金', 离: '火', 震: '木', 巽: '木', 坎: '水', 艮: '土', 坤: '土' };
const TRI_OF = Object.fromEntries(Object.entries(TRI).map(([k, v]) => [v, k]));
const ZHI_EL = { 子: '水', 丑: '土', 寅: '木', 卯: '木', 辰: '土', 巳: '火', 午: '火', 未: '土', 申: '金', 酉: '金', 戌: '土', 亥: '水' };
const gen = (a, b) => (WX.indexOf(a) + 1) % 5 === WX.indexOf(b), ke = (a, b) => (WX.indexOf(a) + 2) % 5 === WX.indexOf(b);
// 八宫：本宫卦世在六爻；自下而上逐爻变得一世到五世；五世卦变回第四爻是游魂（世四）；游魂的下卦还原是归魂（世三）
const PALACE = (() => {
  const m = {};
  for (const [name, bits] of Object.entries(TRI)) {
    const cur = (bits + bits).split('');
    m[cur.join('')] = [name, 6];
    for (let i = 0; i < 5; i++) { cur[i] = cur[i] === '1' ? '0' : '1'; m[cur.join('')] = [name, i + 1]; }
    cur[3] = cur[3] === '1' ? '0' : '1'; m[cur.join('')] = [name, 4];
    cur.splice(0, 3, ...bits); m[cur.join('')] = [name, 3];
  }
  return m;
})();
const kinOf = (me, x) => (me === x ? '兄弟' : gen(x, me) ? '父母' : gen(me, x) ? '子孙' : ke(x, me) ? '官鬼' : '妻财');
const branches = (bits) => [...NAJIA[TRI_OF[bits.slice(0, 3)]][0], ...NAJIA[TRI_OF[bits.slice(3)]][1]];
// 所问的事看哪一爻：事业看官鬼，钱财和失物看妻财，住处看父母，感情和争执看应爻（对方），其余看世爻（自己）
const USE = { work: '官鬼', money: '妻财', find: '妻财', home: '父母', love: '应', dispute: '应' };
export function liuYao(w, lines, moving, topic = '') {
  const l = lunarOf(w), monthZhi = l.getMonthZhiExact(), dayGz = l.getDayInGanZhiExact(), dayZhi = dayGz[1];
  const di = idx60(dayGz), x0 = (di - (di % 10)) % 12, kong = [ZHI[(x0 + 10) % 12], ZHI[(x0 + 11) % 12]];
  const bits = lines.join(''), [palace, shi] = PALACE[bits], ying = shi > 3 ? shi - 3 : shi + 3, pe = TRI_WX[palace];
  const zs = branches(bits), flipped = lines.map((v, i) => (i === moving - 1 ? 1 - v : v)).join(''), zs2 = branches(flipped);
  const yao = zs.map((z, i) => ({ no: i + 1, zhi: z, el: ZHI_EL[z], kin: kinOf(pe, ZHI_EL[z]) }));
  const mv = yao[moving - 1], mvTo = ZHI_EL[zs2[moving - 1]];
  // 旺衰：月建、日辰各看生扶还是克，月冲为破；动爻来生来克；自己发动看变出来的爻回头生还是回头克
  const strength = (y) => {
    let n = 0;
    const mEl = ZHI_EL[monthZhi], dEl = ZHI_EL[dayZhi];
    if (Math.abs(ZHI.indexOf(monthZhi) - ZHI.indexOf(y.zhi)) === 6 || ke(mEl, y.el)) n -= 1; else if (mEl === y.el || gen(mEl, y.el)) n += 1;
    if (dEl === y.el || gen(dEl, y.el)) n += 1; else if (ke(dEl, y.el)) n -= 1;
    if (y.no === moving) n += gen(mvTo, y.el) ? 1 : ke(mvTo, y.el) ? -1 : 0; else n += gen(mv.el, y.el) ? 1 : ke(mv.el, y.el) ? -1 : 0;
    return n;
  };
  const state = (y) => { const n = strength(y); return kong.includes(y.zhi) && n <= 0 ? 'empty' : n >= 1 ? 'strong' : n === 0 ? 'middling' : 'weak'; };
  const self = yao[shi - 1], other = yao[ying - 1], role = USE[topic] || '世';
  const selfState = state(self);
  let use = null, useState = null, toSelf = null;
  if (role === '应') { use = other; toSelf = gen(other.el, self.el) ? 'gives' : ke(other.el, self.el) ? 'presses' : ke(self.el, other.el) ? 'yields' : gen(self.el, other.el) ? 'takes' : 'level'; useState = state(other); }
  else if (role !== '世') { const c = yao.filter((y) => y.kin === role); use = c.find((y) => y.no === moving) || c.find((y) => y.no === shi) || c[0] || null; useState = use ? state(use) : 'absent'; }
  const pts = { strong: 2, middling: 0, weak: -1, empty: -2, absent: -1 }, own = { strong: 1, middling: 0, weak: -1, empty: -1 }[selfState];
  const score = role === '世' ? pts[selfState] : role === '应' ? Math.max(-2, Math.min(2, { gives: 1, level: 1, yields: 0, takes: -1, presses: -1 }[toSelf] + own)) : Math.max(-2, Math.min(2, pts[useState] + (useState === 'strong' && own < 0 ? -1 : 0)));
  return { palace, shi, ying, monthZhi, dayGz, kong, yao, role, use: use && use.no, useState, useMoving: !!use && use.no === moving, toSelf, selfState, score };
}
const YAO_USE = {
  strong: 'What they are asking for is real and has backing behind it: it is there to be had.',
  middling: 'What they are asking for is there, but without much force behind it yet: it becomes real only with their own steady effort.',
  weak: 'What they are asking for is weak at this point: the conditions that would carry it are not in place yet.',
  empty: 'What they are asking for looks present but is hollow for now: offers and assurances about it are not yet backed by anything.',
  absent: 'What they are asking for has not shown itself yet: it is not on the table, and has to be found or brought in through someone else.',
};
const YAO_SELF = { strong: 'They stand on firm ground in this; their own position is the strong part.', middling: 'Their own position is fair: neither weak nor commanding.', weak: 'They are stretched thin here: they should shore up their own position before asking more of it.', empty: 'Their own heart is not fully in it yet: they should settle whether they truly want this before acting.' };
const YAO_OTHER = { gives: 'The other side is inclined towards them and willing to give.', level: 'The other side is of like mind; the two are evenly matched.', yields: 'They hold the stronger hand over the other side; no need to press hard.', takes: 'They are giving more to the other side than is coming back.', presses: 'The other side has the upper hand and is pressing on them: do not meet it head-on.' };

// ---------- 四者合成，再看这个人的八字 ----------
// 写给模型的话是英文的（提示词是英文），它再用这个人的语言写出来
const MEI = {
  顺: [2, 'The matter itself is favourable: it has help behind it now and it stays favourable later.'],
  宜缓: [1, 'It is favourable right now, but the support thins out later: do the part that can be done now and do not stretch it out or add to it.'],
  先阻后顺: [0, 'It meets resistance at first and opens up afterwards: what is hard now gets easier with patience.'],
  有阻: [-2, 'It is blocked now and stays hard later in this form: pushing as it stands costs more than it gives.'],
};
const REL = { 用生体: 'others and circumstances are giving to them', 比和: 'people around them are of the same mind', 体克用: 'they can take it, with effort', 体生用: 'they are giving more than they get back', 用克体: 'something outside is pressing against them' };
const LIU = {
  大安: [1, 'slow and steady', 'Stillness serves: nothing needs to be forced, and staying put is safe.'],
  留连: [-1, 'slow, with delays', 'Things drag and tangle: answers come late, and loose ends hold it back.'],
  速喜: [2, 'quick', 'Good news travels fast: a prompt move gets a prompt answer.'],
  赤口: [-1, 'tense', 'Words cut: arguments, misunderstandings and gossip are near. Say less, put things in writing.'],
  小吉: [1, 'moderate', 'A modest good: help comes through people, in a small and friendly way.'],
  空亡: [-2, 'empty for now', 'Nothing lands yet: promises and plans made now tend to come to nothing. Do not stake anything on them.'],
};
const DOORS = {
  开: [2, 'open the door: start, apply, speak to whoever decides, make it official'],
  休: [1, 'rest and gather: mend relationships, recover, let people come to them'],
  生: [2, 'grow it: put in work where it compounds, build, invest effort or resources'],
  伤: [-1, 'push through, at a cost: expect friction and some bruises; compete only where it matters'],
  杜: [-1, 'keep it closed: stay private, prepare quietly, do not announce'],
  景: [0, 'show it: present, publish, be seen; but check that there is substance under the shine'],
  死: [-2, 'close it out: end, tidy and bury what is finished; do not begin anything new'],
  惊: [-1, 'doubt and alarm: there is unease and talk; verify before believing, and do not act while startled'],
};
const GODMAN = {
  值符: 'someone senior or with authority: a boss, mentor, elder, or the person who has the final say',
  螣蛇: 'nobody yet: appearances are misleading around this, so check what they are told before leaning on anyone',
  太阴: 'a quiet ally behind the scenes, often a woman or someone discreet who helps without being seen',
  六合: 'a go-between or partner: someone who can introduce them, negotiate, or do it together with them',
  白虎: 'someone blunt and strong: a hard talk or a firm stand is needed, and they should not go into it alone',
  玄武: 'someone who knows the inside story: get the facts and the fine print before trusting what is on the surface',
  九地: 'someone steady and patient: the long-standing friend, family, the one who has been there all along',
  九天: 'someone far away or higher up: look beyond the usual circle, aim higher than feels comfortable',
};
// xi、ji：这个人的幸运元素和会消耗他的元素（0 木 … 4 水）。topic：问的是哪类事（career / money / 其他），决定看哪扇门的方位
export function castAdvice(M, w, { xi = [], ji = [], topic = '' } = {}) {
  // meihua.js 的时间起卦按北京时间读一个时刻：把当地钟点当成北京时间的那一刻传进去
  const mei = M.byTime(Date.UTC(w.y, w.m - 1, w.d, w.h, w.min || 0) - 8 * 3600000), liu = xiaoLiuRen(w), qm = qimen(w);
  const yao = liuYao(w, mei.ben.lines, mei.moving, topic);
  const tiEl = WX.indexOf(mei.ti.wx), fit = xi.includes(tiEl) ? 1 : ji.includes(tiEl) && !xi.includes(tiEl) ? -1 : 0;
  const score = MEI[mei.tendency][0] + LIU[liu][0] + DOORS[qm.selfDoor][0] + yao.score + fit;
  const verdict = score >= 3 ? 'go: act now, plainly' : score >= 1 ? 'go gently: a small, reversible step now' : score >= -1 ? 'wait and prepare: not yet, get ready instead' : 'hold: do not push this as it stands; change the approach or let this round pass';
  const want = /career|work|job|事业|工作/i.test(topic) ? '开' : /money|wealth|财/i.test(topic) ? '生' : /love|relationship|family|感情|家/i.test(topic) ? '休' : ['开', '生', '休'].find((k) => DOORS[qm.door[qm.self]] && qm.doorAt[k]) || '开';
  // 页面上画的两样：势头落在四档里的哪一档（守、等、小步、放手做），和顺的方向
  const lean = score >= 3 ? 3 : score >= 1 ? 2 : score >= -1 ? 1 : 0, dir = PALACE_DIR[qm.doorAt[want]];
  const facts = {
    verdict,
    theMatterItself: MEI[mei.tendency][1],
    rightNow: REL[mei.now.rel], later: REL[mei.later.rel],
    ...(yao.role === '世' ? {} : { whatTheyAskedAbout: yao.role === '应' ? YAO_OTHER[yao.toSelf] + (yao.useState === 'empty' ? ' But the other side is not really present in it for now.' : '') : YAO_USE[yao.useState] + (yao.useMoving ? ' It is already in motion and changing.' : '') }),
    theirOwnFooting: YAO_SELF[yao.selfState],
    pace: LIU[liu][1], theHour: LIU[liu][2],
    stanceThatFits: DOORS[qm.selfDoor][1],
    whoToTurnTo: GODMAN[qm.selfGod],
    forThisPerson: fit > 0 ? 'this kind of matter suits their nature; they can trust their own read of it' : fit < 0 ? 'this kind of matter drains them more than most; they should pace themselves and not carry it alone' : 'neither especially easy nor especially hard for their nature',
  };
  // 存底用（不给页面）：三种起法各得了什么
  const cast = { at: w, meihua: { ben: mei.ben.name, hu: mei.hu.name, bian: mei.bian.name, moving: mei.moving, ti: mei.ti, tendency: mei.tendency }, liuren: liu, liuyao: { palace: yao.palace, shi: yao.shi, ying: yao.ying, kong: yao.kong.join(''), role: yao.role, use: yao.use, state: yao.useState || yao.selfState, self: yao.selfState, score: yao.score }, qimen: { term: qm.term, ju: (qm.yang ? '阳' : '阴') + qm.ju, zhiFu: qm.zhiFu, zhiShi: qm.zhiShi, self: qm.self, door: qm.selfDoor, god: qm.selfGod, star: qm.selfStar }, fit, score, lean, dir };
  return { facts, cast };
}
