// 家居风水（Home Harmony）的评分引擎：纯函数，不碰数据库和模型。
// 户型是一张 100×100 的平面图：房间是矩形，家具是矩形带朝向，门窗是墙上的点。north 是「图的正上方顺时针转多少度是北」。
// 四部分分数：
//   flow  形势（峦头）：床对门、镜对床、床头无靠、穿堂风、灶对门、卫居中……一条一条扣分
//   dirs  八宅：按大门朝向定宅卦，八个方位四吉四凶；床、书桌、沙发宜吉方，灶、卫宜凶方
//   year  当年飞星：床、书桌、大门落在哪颗星上
//   you   个人喜用：床、书桌所在方位的五行是不是这个人需要的
// 优化：床、镜子、书桌、沙发在各自房间里沿四面墙试位置，挑总分最高的；挪不了的给化解办法（只算回一部分分）。
// 输出只有 key 和数字，文案在页面上（i18n）。

export const ROOMS = ['living', 'bedroom', 'kitchen', 'bath', 'dining', 'study', 'hall', 'balcony'];
export const ITEMS = ['bed', 'mirror', 'sofa', 'desk', 'stove', 'sink', 'toilet', 'wardrobe', 'table', 'tv'];
export const SIZE = { bed: [20, 24], mirror: [10, 2], sofa: [22, 9], desk: [16, 8], stove: [9, 6], sink: [9, 6], toilet: [6, 8], wardrobe: [18, 6], table: [14, 10], tv: [14, 3] };
const DIR8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const SECTOR_EL = { N: 'Water', S: 'Fire', E: 'Wood', W: 'Metal', NE: 'Earth', NW: 'Metal', SE: 'Wood', SW: 'Earth', C: 'Earth' };
// 后天八卦，三爻自下而上
const GUA = { N: [0, 1, 0], NE: [0, 0, 1], E: [1, 0, 0], SE: [0, 1, 1], S: [1, 0, 1], SW: [0, 0, 0], W: [1, 1, 0], NW: [1, 1, 1] };
// 大游年：变哪几爻得哪颗星（下、中、上）
const YOU = [['fu', [0, 0, 0]], ['sheng', [0, 0, 1]], ['wu', [0, 1, 1]], ['yan', [1, 1, 1]], ['liu', [1, 0, 1]], ['huo', [1, 0, 0]], ['tian', [1, 1, 0]], ['jue', [0, 1, 0]]];
export const STAR8 = { sheng: 4, tian: 3, yan: 3, fu: 2, huo: -1, liu: -2, wu: -3, jue: -4 };
const YEAR_GOOD = { 1: 2, 4: 2, 6: 2, 8: 3, 9: 3, 3: -1, 7: -1, 2: -3, 5: -4 };
const PATH = ['C', 'NW', 'W', 'NE', 'S', 'N', 'SW', 'E', 'SE'];
const HUB = new Set(['living', 'dining', 'hall']);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mid = (r) => [r.x + r.w / 2, r.y + r.h / 2];
const inside = (r, x, y, pad = 0) => x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
const overlap = (a, b, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const VEC = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // dir 0 上 1 右 2 下 3 左

// ---------- 收拾一下外面来的户型：只留认识的东西，数字夹在图内，家具归到所在房间 ----------
export function normalize(raw) {
  const num = (v, a, b, d) => (Number.isFinite(+v) ? clamp(+v, a, b) : d);
  const rooms = (Array.isArray(raw?.rooms) ? raw.rooms : []).slice(0, 14).map((r, i) => {
    const w = num(r.w, 6, 100, 20), h = num(r.h, 6, 100, 20);
    return { id: `r${i}`, type: ROOMS.includes(r.type) ? r.type : 'living', x: num(r.x, 0, 100 - w, 0), y: num(r.y, 0, 100 - h, 0), w, h };
  });
  if (!rooms.length) throw new Error('no rooms');
  const roomAt = (x, y) => rooms.find((r) => inside(r, x, y)) || rooms.map((r) => [Math.hypot(mid(r)[0] - x, mid(r)[1] - y), r]).sort((a, b) => a[0] - b[0])[0][1];
  const items = (Array.isArray(raw?.items) ? raw.items : []).filter((it) => ITEMS.includes(it.type)).slice(0, 30).map((it, i) => {
    const dir = [0, 1, 2, 3].includes(+it.dir) ? +it.dir : 0, [sw, sh] = SIZE[it.type], side = dir % 2 === 1;
    const w = num(it.w, 2, 40, side ? sh : sw), h = num(it.h, 2, 40, side ? sw : sh);
    const x = num(it.x, 0, 100 - w, 0), y = num(it.y, 0, 100 - h, 0);
    return { id: `i${i}`, type: it.type, dir, x, y, w, h, room: roomAt(x + w / 2, y + h / 2).id };
  });
  const pt = (d) => ({ x: num(d.x, 0, 100, 50), y: num(d.y, 0, 100, 50) });
  let doors = (Array.isArray(raw?.doors) ? raw.doors : []).slice(0, 20).map((d) => ({ ...pt(d), main: !!d.main }));
  if (!doors.some((d) => d.main)) { // 没标大门：放在最下面那间厅的下墙中间
    const hub = rooms.filter((r) => HUB.has(r.type)).sort((a, b) => (b.y + b.h) - (a.y + a.h))[0] || rooms[0];
    doors.unshift({ x: hub.x + hub.w / 2, y: hub.y + hub.h, main: true });
  }
  doors = [doors.find((d) => d.main), ...doors.filter((d) => !d.main)].map((d, i) => ({ ...d, main: i === 0 }));
  const windows = (Array.isArray(raw?.windows) ? raw.windows : []).slice(0, 20).map(pt);
  const plan = { north: ((num(raw?.north, -720, 720, 0) % 360) + 360) % 360, rooms, items, doors, windows };
  autoDoors(plan);
  return plan;
}
// 两间房共用的墙段
function shared(a, b) {
  const eps = 1.5;
  if (Math.abs(a.x + a.w - b.x) < eps || Math.abs(b.x + b.w - a.x) < eps) { const y0 = Math.max(a.y, b.y), y1 = Math.min(a.y + a.h, b.y + b.h), x = Math.abs(a.x + a.w - b.x) < eps ? a.x + a.w : a.x; if (y1 - y0 >= 5) return { x0: x, y0, x1: x, y1 }; }
  if (Math.abs(a.y + a.h - b.y) < eps || Math.abs(b.y + b.h - a.y) < eps) { const x0 = Math.max(a.x, b.x), x1 = Math.min(a.x + a.w, b.x + b.w), y = Math.abs(a.y + a.h - b.y) < eps ? a.y + a.h : a.y; if (x1 - x0 >= 5) return { x0, y0: y, x1, y1: y }; }
  return null;
}
const onSeg = (s, d, pad = 2.5) => d.x >= Math.min(s.x0, s.x1) - pad && d.x <= Math.max(s.x0, s.x1) + pad && d.y >= Math.min(s.y0, s.y1) - pad && d.y <= Math.max(s.y0, s.y1) + pad;
// 没画房门的房间，给它在通往厅（没有就通往相邻房间）的墙上开一扇
function autoDoors(plan) {
  for (const r of plan.rooms) {
    if (HUB.has(r.type)) continue;
    const walls = plan.rooms.filter((o) => o !== r).map((o) => ({ o, s: shared(r, o) })).filter((x) => x.s);
    if (walls.some((x) => plan.doors.some((d) => !d.main && onSeg(x.s, d)))) continue;
    if (plan.doors.some((d) => d.main && inside(r, d.x, d.y, 1.5)) && !walls.length) continue;
    const pick = walls.sort((a, b) => (HUB.has(b.o.type) ? 1 : 0) - (HUB.has(a.o.type) ? 1 : 0))[0];
    if (pick) plan.doors.push({ x: (pick.s.x0 + pick.s.x1) / 2, y: (pick.s.y0 + pick.s.y1) / 2, main: false, auto: true });
  }
}

// ---------- 方位 ----------
export function centre(plan) { let a = 0, x = 0, y = 0; for (const r of plan.rooms) { const s = r.w * r.h; a += s; x += (r.x + r.w / 2) * s; y += (r.y + r.h / 2) * s; } return [x / a, y / a]; }
const bearing = (plan, dx, dy) => (((Math.atan2(dx, -dy) * 180 / Math.PI - plan.north) % 360) + 360) % 360;
export function sectorOf(plan, x, y, c = centre(plan)) {
  const dx = x - c[0], dy = y - c[1], span = Math.max(...plan.rooms.map((r) => r.x + r.w)) - Math.min(...plan.rooms.map((r) => r.x));
  if (Math.hypot(dx, dy) < span * 0.1) return 'C';
  return DIR8[Math.round(bearing(plan, dx, dy) / 45) % 8];
}
// 大门朝哪：门在外墙上，朝外的那个方向
export function doorFacing(plan) {
  const d = plan.doors[0], c = centre(plan), r = plan.rooms.find((q) => inside(q, d.x, d.y, 1.5)) || plan.rooms[0];
  const gaps = [[Math.abs(d.y - r.y), 0], [Math.abs(d.x - (r.x + r.w)), 1], [Math.abs(d.y - (r.y + r.h)), 2], [Math.abs(d.x - r.x), 3]].sort((a, b) => a[0] - b[0]);
  const out = gaps[0][0] < 3 ? gaps[0][1] : (Math.abs(d.x - c[0]) > Math.abs(d.y - c[1]) ? (d.x > c[0] ? 1 : 3) : (d.y > c[1] ? 2 : 0));
  return { out, facing: DIR8[Math.round(bearing(plan, VEC[out][0], VEC[out][1]) / 45) % 8], room: r.id };
}
// 八宅：坐（大门朝向的对面）定宅卦，变爻得八方
export function eight(facing) {
  const sit = DIR8[(DIR8.indexOf(facing) + 4) % 8], g = GUA[sit], out = {};
  for (const [star, flip] of YOU) { const t = g.map((b, i) => b ^ flip[i]); out[DIR8.find((d) => GUA[d].every((b, i) => b === t[i]))] = star; }
  return { sit, map: out };
}
// 当年飞星：立春换年
export function yearStars(date = new Date()) {
  const y = date.getMonth() === 0 || (date.getMonth() === 1 && date.getDate() < 4) ? date.getFullYear() - 1 : date.getFullYear();
  const c = ((1 - (y - 2026)) % 9 + 9) % 9 || 9;
  return { year: y, map: Object.fromEntries(PATH.map((d, i) => [d, ((c - 1 + i) % 9) + 1])) };
}

// ---------- 形势 ----------
const wallGap = (room, it, side) => [it.y - room.y, room.x + room.w - (it.x + it.w), room.y + room.h - (it.y + it.h), it.x - room.x][side];
const roomDoors = (plan, room) => plan.doors.filter((d) => inside(room, d.x, d.y, 2));
// 门在房间哪面墙上
const doorSide = (room, d) => [[Math.abs(d.y - room.y), 0], [Math.abs(d.x - (room.x + room.w)), 1], [Math.abs(d.y - (room.y + room.h)), 2], [Math.abs(d.x - room.x), 3]].sort((a, b) => a[0] - b[0])[0][1];
// 从门往屋里直着走，会不会撞上这个矩形
const inLine = (room, d, rect, pad = 1) => { const s = doorSide(room, d); return s % 2 === 0 ? d.x >= rect.x - pad && d.x <= rect.x + rect.w + pad : d.y >= rect.y - pad && d.y <= rect.y + rect.h + pad; };
// 从 it 朝 dir 看出去，rect 在不在正前方
const faces = (it, dir, rect) => { const [cx, cy] = mid(it), [vx, vy] = VEC[dir]; const [rx, ry] = mid(rect); if ((rx - cx) * vx + (ry - cy) * vy <= 0) return false; return vx ? cy >= rect.y - 1 && cy <= rect.y + rect.h + 1 : cx >= rect.x - 1 && cx <= rect.x + rect.w + 1; };

export function findings(plan) {
  const out = [], room = (id) => plan.rooms.find((r) => r.id === id), of = (type) => plan.items.filter((i) => i.type === type);
  const add = (key, sev, item, more = {}) => out.push({ key, sev, item: item?.id || null, room: item?.room || more.room || null, ...more });
  const c = centre(plan), main = plan.doors[0], df = doorFacing(plan), mainRoom = room(df.room);
  for (const bed of of('bed')) {
    const r = room(bed.room), doors = roomDoors(plan, r);
    if (doors.some((d) => inLine(r, d, bed))) add('bed_door', 8, bed);
    if (wallGap(r, bed, bed.dir) > 3) add('bed_float', 6, bed);
    if (plan.items.some((m) => m.type === 'mirror' && m.room === bed.room && faces(m, m.dir, bed))) add('bed_mirror', 7, bed, { other: plan.items.find((m) => m.type === 'mirror' && m.room === bed.room && faces(m, m.dir, bed)).id });
    const head = { x: bed.x + (bed.dir === 3 ? -3 : bed.dir === 1 ? bed.w : 0), y: bed.y + (bed.dir === 0 ? -3 : bed.dir === 2 ? bed.h : 0), w: bed.dir % 2 ? 3 : bed.w, h: bed.dir % 2 ? bed.h : 3 };
    if (plan.windows.some((w) => inside(head, w.x, w.y, 1.5))) add('bed_window', 5, bed);
    const back = { x: head.x - (bed.dir === 3 ? 12 : 0), y: head.y - (bed.dir === 0 ? 12 : 0), w: head.w + (bed.dir % 2 ? 12 : 0), h: head.h + (bed.dir % 2 ? 0 : 12) };
    if (plan.items.some((t) => (t.type === 'toilet' || t.type === 'stove') && t.room !== bed.room && overlap(t, back))) add('bed_back', 4, bed);
  }
  for (const m of of('mirror')) if (m.room === df.room && faces(m, m.dir, { x: main.x - 3, y: main.y - 3, w: 6, h: 6 })) add('door_mirror', 5, m);
  // 穿堂：大门正对着同一间（或敞开相连的厅）对面墙上的窗
  { const [vx, vy] = VEC[(df.out + 2) % 4], hubs = plan.rooms.filter((r) => HUB.has(r.type) || r.id === df.room);
    const hit = plan.windows.find((w) => { const dx = w.x - main.x, dy = w.y - main.y, along = dx * vx + dy * vy, off = Math.abs(dx * vy - dy * vx); return along > 25 && off < 5 && hubs.some((r) => inside(r, w.x, w.y, 2)); });
    const block = hit && plan.items.some((i) => ['wardrobe', 'sofa', 'table', 'tv'].includes(i.type) && (() => { const [ix, iy] = mid(i), dx = ix - main.x, dy = iy - main.y, along = dx * vx + dy * vy, off = Math.abs(dx * vy - dy * vx); return along > 6 && along < Math.hypot(hit.x - main.x, hit.y - main.y) - 4 && off < Math.max(i.w, i.h) / 2; })());
    if (hit && !block) add('door_rush', 8, null, { room: df.room }); }
  for (const s of of('stove')) if (s.room === df.room || HUB.has(room(s.room).type)) { if (inLine(mainRoom, main, s, 2)) add('door_stove', 5, s); }
  for (const s of of('stove')) if (of('sink').some((k) => k.room === s.room && overlap(s, k, 1.5))) add('stove_sink', 3, s);
  for (const s of of('sofa')) { const r = room(s.room); if (wallGap(r, s, (s.dir + 2) % 4) > 4) add('sofa_float', 4, s); }
  for (const d of of('desk')) { const r = room(d.room), doors = roomDoors(plan, r), backSide = (d.dir + 2) % 4;
    if (doors.some((x) => doorSide(r, x) === backSide)) add('desk_back', 5, d); else if (wallGap(r, d, backSide) > 14) add('desk_float', 2, d); }
  for (const r of plan.rooms) if (r.type === 'bath' && inside(r, c[0], c[1])) add('bath_centre', 8, null, { room: r.id });
  for (const i of plan.items) if ((i.type === 'stove' || i.type === 'wardrobe') && sectorOf(plan, ...mid(i), c) === 'C') add('centre_heavy', 3, i);
  return out;
}

// ---------- 打分 ----------
const W8 = { bed: 3, desk: 2, sofa: 1.5 }, REMEDY = { door_rush: 0.7, bath_centre: 0.4, bed_window: 0.6, bed_back: 0.5, stove_sink: 0.6, door_stove: 0.6, centre_heavy: 0.5, year_bad: 0.5, door_mirror: 1, bed_mirror: 1, bed_float: 0.6, bed_door: 0.5, sofa_float: 0.5, desk_back: 0.5, desk_float: 0.5 };
export function score(plan, person, opts = {}) {
  const c = centre(plan), df = doorFacing(plan), e8 = eight(df.facing), ys = yearStars(opts.date), fixed = opts.fixed || new Set();
  const f = findings(plan);
  const flow = clamp(100 - f.reduce((s, x) => s + x.sev * 2.2 * (fixed.has(x.key + (x.item || x.room || '')) ? 1 - (REMEDY[x.key] ?? 0.5) : 1), 0), 20, 100);
  let got = 0, max = 0, yGot = 0, yMax = 0, pGot = 0, pMax = 0; const places = [];
  const sec = (x, y) => sectorOf(plan, x, y, c), s8 = (s) => (s === 'C' ? 0 : STAR8[e8.map[s]]);
  for (const it of plan.items) {
    const s = sec(...mid(it)), w = W8[it.type];
    if (w) { got += w * (s8(s) + 4); max += w * 8; yGot += w * ((YEAR_GOOD[ys.map[s]] ?? 0) + 4); yMax += w * 7;
      if (it.type !== 'sofa') { const el = SECTOR_EL[s]; pGot += w * (person.xi.includes(el) ? 2 : person.ji.includes(el) ? 0 : 1); pMax += w * 2; } }
    if (it.type === 'stove' || it.type === 'toilet') { got += 1 * (4 - s8(s)); max += 8; }
    if (w || it.type === 'stove' || it.type === 'toilet') places.push({ item: it.id, type: it.type, sector: s, star: s === 'C' ? null : e8.map[s], year: ys.map[s], el: SECTOR_EL[s] });
  }
  { const s = sec(plan.doors[0].x, plan.doors[0].y); got += 2 * (s8(s) + 4); max += 16; yGot += 2 * ((YEAR_GOOD[ys.map[s]] ?? 0) + 4); yMax += 14; places.push({ item: 'door', type: 'door', sector: s, star: s === 'C' ? null : e8.map[s], year: ys.map[s], el: SECTOR_EL[s] }); }
  const yearFix = [...fixed].filter((k) => k.startsWith('year_bad')).length;
  const dirs = max ? Math.round(30 + 70 * got / max) : 60, year = clamp(Math.round((yMax ? 30 + 70 * yGot / yMax : 60) + yearFix * 6), 0, 100), you = pMax ? Math.round(40 + 60 * pGot / pMax) : 70;
  const total = Math.round(0.4 * flow + 0.3 * dirs + 0.15 * year + 0.15 * you);
  return { total, parts: { flow: Math.round(flow), dirs, year, you }, findings: f, places, facing: df.facing, sit: e8.sit, eight: e8.map, stars: ys.map, year: ys.year };
}

// ---------- 优化 ----------
const MOVABLE = ['bed', 'mirror', 'desk', 'sofa'];
function candidates(plan, it) {
  const r = plan.rooms.find((q) => q.id === it.room), [sw, sh] = SIZE[it.type] || [it.w, it.h], out = [], doors = roomDoors(plan, r);
  for (const side of [0, 1, 2, 3]) {
    // 床头、沙发背、书桌背靠这面墙；镜子挂在这面墙上朝屋里
    const dir = it.type === 'bed' ? side : (side + 2) % 4, flat = side % 2 === 0;
    const W = flat ? sw : sh, H = flat ? sh : sw, len = flat ? r.w : r.h, need = flat ? W : H;
    for (let o = 1; o + need <= len - 1; o += 3) {
      const x = flat ? r.x + o : side === 3 ? r.x + 0.5 : r.x + r.w - W - 0.5, y = flat ? (side === 0 ? r.y + 0.5 : r.y + r.h - H - 0.5) : r.y + o, cand = { ...it, x, y, w: W, h: H, dir };
      if (doors.some((d) => overlap(cand, { x: d.x - 5, y: d.y - 5, w: 10, h: 10 }))) continue;
      if (plan.items.some((q) => q.id !== it.id && q.room === it.room && q.type !== 'mirror' && it.type !== 'mirror' && overlap(cand, q, 1))) continue;
      out.push(cand);
    }
  }
  return out;
}
const TIPS = { door_rush: 'screen', bath_centre: 'bath', bed_window: 'curtain', bed_back: 'headboard', stove_sink: 'board', door_stove: 'kitchen_door', centre_heavy: 'clear', door_mirror: 'mirror_off', bed_mirror: 'mirror_cover', bed_float: 'headboard', bed_door: 'footboard', sofa_float: 'console', desk_back: 'desk_turn', desk_float: 'desk_turn' };
export function optimize(plan, person, opts = {}) {
  const before = score(plan, person, opts), steps = []; let cur = JSON.parse(JSON.stringify(plan)), now = before;
  const wall = (r, it) => { const side = it.type === 'bed' ? it.dir : (it.dir + 2) % 4; return DIR8[Math.round(bearing(cur, VEC[side][0], VEC[side][1]) / 45) % 8]; };
  for (const type of MOVABLE) for (const it of cur.items.filter((i) => i.type === type)) {
    let best = null;
    for (const cand of candidates(cur, it)) {
      const trial = { ...cur, items: cur.items.map((q) => (q.id === it.id ? cand : q)) }, s = score(trial, person, opts);
      // 同分时少挪一点
      const v = s.total * 100 + s.parts.flow - Math.hypot(cand.x - it.x, cand.y - it.y) * 0.05;
      if (!best || v > best.v) best = { v, cand, s, trial };
    }
    if (best && best.s.total - now.total >= 2) {
      const solved = now.findings.filter((f) => (f.item === it.id || f.other === it.id) && !best.s.findings.some((g) => g.key === f.key && g.item === f.item)).map((f) => f.key);
      const r = cur.rooms.find((q) => q.id === it.room);
      steps.push({ kind: 'move', item: it.id, type, room: r.type, from: { x: it.x, y: it.y, w: it.w, h: it.h, dir: it.dir }, to: { x: best.cand.x, y: best.cand.y, w: best.cand.w, h: best.cand.h, dir: best.cand.dir }, wall: wall(r, best.cand), sector: sectorOf(best.trial, ...mid(best.cand)), solved, gain: best.s.total - now.total });
      cur = best.trial; now = best.s;
    }
  }
  // 挪不走的：给化解办法
  const fixed = new Set();
  for (const f of now.findings) {
    const key = f.key + (f.item || f.room || ''), it = cur.items.find((i) => i.id === f.item), t0 = score(cur, person, { ...opts, fixed }).total; fixed.add(key);
    const gain = score(cur, person, { ...opts, fixed }).total - t0;
    steps.push({ kind: 'fix', key: f.key, tip: TIPS[f.key] || 'tidy', item: f.item, type: it?.type || null, room: cur.rooms.find((r) => r.id === (f.room || it?.room))?.type || null, at: it ? mid(it) : mid(cur.rooms.find((r) => r.id === f.room) || cur.rooms[0]), gain });
  }
  // 床或大门落在今年的 2、5 上：安静、少动、放金属的东西
  for (const p of now.places) if ((p.type === 'bed' || p.type === 'door') && (p.year === 5 || p.year === 2) && steps.length < 8) {
    const key = 'year_bad' + p.item, it = cur.items.find((i) => i.id === p.item), t0 = score(cur, person, { ...opts, fixed }).total; fixed.add(key);
    steps.push({ kind: 'fix', key: 'year_bad', tip: 'year_quiet', item: p.item === 'door' ? null : p.item, type: p.type, room: null, star: p.year, at: it ? mid(it) : [cur.doors[0].x, cur.doors[0].y], gain: score(cur, person, { ...opts, fixed }).total - t0 });
  }
  const after = score(cur, person, { ...opts, fixed });
  steps.forEach((s, i) => { s.n = i + 1; });
  return { before, after, steps, plan: cur, heat: { before: heat(plan), after: heat(cur) } };
}

// ---------- 气从大门进来怎么走：格子上的最短路，越远越弱；隔墙只能从门过 ----------
export function heat(plan, N = 40) {
  const cell = 100 / N, room = new Int16Array(N * N).fill(-1), dist = new Float32Array(N * N).fill(Infinity);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) * cell, y = (j + 0.5) * cell; const k = plan.rooms.findIndex((r) => inside(r, x, y)); room[j * N + i] = k; }
  const blocked = (i, j) => plan.items.some((it) => (it.type === 'wardrobe' || it.type === 'bed') && inside(it, (i + 0.5) * cell, (j + 0.5) * cell));
  const pass = (a, b, x, y) => a === b || (HUB.has(plan.rooms[a].type) && HUB.has(plan.rooms[b].type)) || plan.doors.some((d) => !d.main && Math.hypot(d.x - x, d.y - y) < 5);
  const d0 = plan.doors[0], start = []; let bestD = Infinity, bi = -1;
  for (let k = 0; k < N * N; k++) if (room[k] >= 0) { const x = ((k % N) + 0.5) * cell, y = (Math.floor(k / N) + 0.5) * cell, d = Math.hypot(x - d0.x, y - d0.y); if (d < bestD) { bestD = d; bi = k; } }
  if (bi < 0) return { n: N, v: [] };
  dist[bi] = 0; start.push(bi);
  for (let q = 0; q < start.length; q++) { // 距离差不多均匀，简单的队列松弛就够
    const k = start[q], i = k % N, j = Math.floor(k / N);
    for (const [di, dj, c] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [-1, 1, 1.42], [1, -1, 1.42], [-1, -1, 1.42]]) {
      const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
      const nk = nj * N + ni; if (room[nk] < 0) continue;
      if (!pass(room[k], room[nk], (ni + 0.5) * cell, (nj + 0.5) * cell)) continue;
      const nd = dist[k] + c * cell * (blocked(ni, nj) ? 3 : 1);
      if (nd < dist[nk] - 0.01) { dist[nk] = nd; start.push(nk); }
    }
  }
  return { n: N, v: Array.from(dist, (d, k) => (room[k] < 0 || !Number.isFinite(d) ? 0 : Math.round(100 * Math.exp(-d / 38)))) };
}

// ---------- 现成的户型：样板间（没付费的预览）、假模型的回答、测试 ----------
export const STARTERS = {
  studio: { north: 0, rooms: [{ type: 'living', x: 10, y: 20, w: 60, h: 60 }, { type: 'kitchen', x: 70, y: 20, w: 22, h: 30 }, { type: 'bath', x: 70, y: 50, w: 22, h: 30 }],
    items: [{ type: 'bed', x: 14, y: 22, dir: 0 }, { type: 'sofa', x: 40, y: 68, dir: 0 }, { type: 'desk', x: 50, y: 22, dir: 2 }, { type: 'stove', x: 80, y: 21, dir: 2 }, { type: 'sink', x: 71, y: 21, dir: 2 }, { type: 'toilet', x: 84, y: 70, dir: 3 }],
    doors: [{ x: 30, y: 80, main: true }], windows: [{ x: 30, y: 20 }, { x: 10, y: 50 }] },
  one: { north: 0, rooms: [{ type: 'living', x: 8, y: 44, w: 54, h: 44 }, { type: 'kitchen', x: 8, y: 12, w: 28, h: 32 }, { type: 'bath', x: 62, y: 12, w: 30, h: 26 }, { type: 'bedroom', x: 62, y: 38, w: 30, h: 50 }, { type: 'hall', x: 36, y: 12, w: 26, h: 32 }],
    items: [{ type: 'bed', x: 68, y: 50, dir: 3 }, { type: 'wardrobe', x: 70, y: 81, dir: 0 }, { type: 'mirror', x: 63, y: 56, dir: 1, w: 2, h: 10 }, { type: 'sofa', x: 10, y: 60, dir: 1 }, { type: 'tv', x: 57, y: 62, dir: 3 }, { type: 'table', x: 30, y: 50, dir: 0 }, { type: 'stove', x: 10, y: 14, dir: 2 }, { type: 'sink', x: 22, y: 14, dir: 2 }, { type: 'toilet', x: 84, y: 14, dir: 2 }, { type: 'desk', x: 40, y: 78, dir: 2 }],
    doors: [{ x: 49, y: 12, main: true }, { x: 62, y: 66, main: false }, { x: 62, y: 28, main: false }, { x: 36, y: 34, main: false }], windows: [{ x: 49, y: 88 }, { x: 8, y: 66 }, { x: 92, y: 62 }, { x: 8, y: 24 }] },
  two: { north: 0, rooms: [{ type: 'living', x: 6, y: 46, w: 50, h: 44 }, { type: 'dining', x: 6, y: 26, w: 30, h: 20 }, { type: 'kitchen', x: 6, y: 8, w: 30, h: 18 }, { type: 'hall', x: 36, y: 8, w: 20, h: 38 }, { type: 'bath', x: 56, y: 8, w: 18, h: 24 }, { type: 'bedroom', x: 74, y: 8, w: 20, h: 38 }, { type: 'bedroom', x: 56, y: 46, w: 38, h: 44 }, { type: 'study', x: 56, y: 32, w: 18, h: 14 }],
    items: [{ type: 'bed', x: 66, y: 52, dir: 3 }, { type: 'mirror', x: 57, y: 60, dir: 1, w: 2, h: 10 }, { type: 'wardrobe', x: 70, y: 83, dir: 0 }, { type: 'bed', x: 76, y: 14, dir: 1, w: 16, h: 20 }, { type: 'sofa', x: 8, y: 62, dir: 1 }, { type: 'tv', x: 51, y: 64, dir: 3 }, { type: 'table', x: 14, y: 30, dir: 0 }, { type: 'stove', x: 8, y: 9, dir: 2 }, { type: 'sink', x: 20, y: 9, dir: 2 }, { type: 'toilet', x: 66, y: 10, dir: 2 }, { type: 'desk', x: 57, y: 37, dir: 0 }],
    doors: [{ x: 46, y: 8, main: true }, { x: 56, y: 70, main: false }, { x: 56, y: 22, main: false }, { x: 74, y: 40, main: false }, { x: 56, y: 40, main: false }], windows: [{ x: 46, y: 90 }, { x: 6, y: 68 }, { x: 94, y: 66 }, { x: 94, y: 24 }, { x: 6, y: 16 }] },
};

// ---------- 读图：把上传的户型图（中介图、App 导出、手绘的照片）交给看图的模型，变成上面那种户型 ----------
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const rect = (types, extra = {}) => ({ type: 'object', additionalProperties: false, required: ['type', 'x', 'y', 'w', 'h', ...Object.keys(extra)], properties: { type: { type: 'string', enum: types }, x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' }, ...extra } });
const READ_SCHEMA = { type: 'object', additionalProperties: false, required: ['is_plan', 'rooms', 'items', 'doors', 'windows', 'north', 'north_known'],
  properties: { is_plan: { type: 'boolean' }, rooms: { type: 'array', items: rect(ROOMS) }, items: { type: 'array', items: rect(ITEMS, { dir: { type: 'integer', enum: [0, 1, 2, 3] } }) },
    doors: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['x', 'y', 'main'], properties: { x: { type: 'number' }, y: { type: 'number' }, main: { type: 'boolean' } } } },
    windows: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['x', 'y'], properties: { x: { type: 'number' }, y: { type: 'number' } } } },
    north: { type: 'number' }, north_known: { type: 'boolean' } } };
export function makeReader(env, fetchImpl = globalThis.fetch) {
  const PROMPT = fs.readFileSync(path.join(HERE, '../content/home-read-prompt.md'), 'utf8');
  const mode = env.CHAT_AI === 'openai' && env.OPENAI_API_KEY ? 'openai' : env.CHAT_AI === 'fake' ? 'fake' : null;
  const base = (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''), model = env.HOME_MODEL || env.CHAT_MODEL || 'gpt-6.2-sol';
  return { mode, async read(dataUrl) {
    if (mode === 'fake') return { ...STARTERS.one, north_known: false, is_plan: true };
    if (mode !== 'openai') throw new Error('no model');
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), parseInt(env.HOME_TIMEOUT_MS || '120000', 10));
    try {
      const r = await fetchImpl(base + '/responses', { method: 'POST', signal: ctl.signal, headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, reasoning: { effort: env.HOME_EFFORT || 'medium' }, max_output_tokens: 8000,
          input: [{ role: 'user', content: [{ type: 'input_text', text: PROMPT }, { type: 'input_image', image_url: dataUrl }] }],
          text: { format: { type: 'json_schema', name: 'floor_plan', strict: true, schema: READ_SCHEMA } } }) });
      if (!r.ok) throw new Error(`openai ${r.status}: ${(await r.text()).slice(0, 300)}`);
      const j = await r.json(), text = (j.output || []).flatMap((o) => o.content || []).find((c) => c.type === 'output_text')?.text;
      return JSON.parse(text);
    } finally { clearTimeout(timer); }
  } };
}

// ---------- 接口：会员功能（真付费） ----------
export function registerHome({ route, db, env, log, fetch: fetchImpl, HttpError, bad, requireUser, requireSharing, chartOf, nowIso, bjDay, paidPlus, limit }) {
  const reader = makeReader(env, fetchImpl), EL = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
  const person = (u) => { const c = chartOf(u); return { xi: c.xi.map((i) => EL[i]), ji: c.ji.map((i) => EL[i]) }; };
  const today = () => { const [y, m, d] = bjDay().split('-').map(Number); return new Date(y, m - 1, d); };
  const report = (u, plan) => { const r = optimize(plan, person(u), { date: today() }); return { plan, before: r.before, after: r.after, steps: r.steps, better: r.plan, heat: r.heat, you: person(u) }; };
  const member = (u) => { if (!paidPlus(u)) throw new HttpError(402, '家居风水是专属会员的功能', { error: 'need_plus' }); };
  const saved = (u) => { const row = db.get('SELECT plan, updated_at FROM home_plans WHERE user_id = ?', u.id); if (!row) return null; try { return { plan: normalize(JSON.parse(row.plan)), at: row.updated_at }; } catch { return null; } };
  route('GET', '/api/home', async ({ req }) => {
    const u = requireUser(req);
    if (!u.birth_date) throw new HttpError(409, '请先填写出生信息', { error: 'need_birth' });
    const plus = paidPlus(u), s = plus ? saved(u) : null;
    // 没付费的：拿一套样板间按他自己的喜用算一遍，当预览
    if (!plus) return { member: false, sample: report(u, normalize(STARTERS.one)) };
    return { member: plus, canRead: !!reader.mode, saved: s?.at || null, report: s ? report(u, s.plan) : null };
  });
  // 试算：改一下就看分，不存
  route('POST', '/api/home/score', async ({ req, body }) => {
    const u = requireUser(req); member(u);
    let plan; try { plan = normalize(body.plan); } catch { throw bad('户型不对'); }
    return { report: report(u, plan) };
  });
  route('POST', '/api/home/plan', async ({ req, body }) => {
    const u = requireUser(req); member(u);
    let plan; try { plan = normalize(body.plan); } catch { throw bad('户型不对'); }
    db.run('INSERT INTO home_plans(user_id, plan, updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET plan = excluded.plan, updated_at = excluded.updated_at', u.id, JSON.stringify({ ...plan, doors: plan.doors.filter((d) => !d.auto) }), nowIso());
    return { saved: true, report: report(u, plan) };
  });
  route('DELETE', '/api/home/plan', async ({ req }) => { const u = requireUser(req); db.run('DELETE FROM home_plans WHERE user_id = ?', u.id); return { ok: true }; });
  route('POST', '/api/home/read', async ({ req, body }) => {
    const u = requireUser(req); member(u);
    if (!reader.mode) throw new HttpError(503, '暂时读不了图，先自己画一个吧', { error: 'no_reader' });
    requireSharing(u, 'home');
    const img = String(body.image || '');
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img) || img.length > 3.5e6) throw bad('图片不对或太大');
    if (!limit(`home-read:${u.id}`, 12, 24 * 3600e3)) throw new HttpError(429, '今天读图的次数用完了，明天再来，或者自己画', { error: 'read_limit' });
    let out; try { out = await reader.read(img); } catch (e) { log.error?.(`home read: ${e.message}`); throw new HttpError(502, '没读出来，再试一次或者自己画', { error: 'read_failed' }); }
    if (!out?.is_plan || !out.rooms?.length) throw new HttpError(422, '这张图看起来不是户型图', { error: 'not_plan' });
    return { plan: normalize(out), northKnown: !!out.north_known };
  });
}
