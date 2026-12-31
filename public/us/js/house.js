// Home Harmony: #/house. A member gives us their floor plan (an agent's plan, a screenshot or a sketch on paper, read by
// the model), checks that the things that matter are where they really are (bed, mirror, sofa, desk, stove, toilet, the front
// door, which way is north), and gets a reading: a score in four parts, where the energy from the door runs, what each of
// the eight directions is good for, numbered changes drawn on the plan, and the score after them. The scoring is the
// server's (server/home.js); this page draws the plan, lets it be edited, and says the findings in words.
// Someone who isn't a member can have one floor plan read: the score, and the one change that helps most. The rest of the
// reading (every change, the four parts, this year's map, the home after) is for members.
import { $, $$, esc, S, api, t, zh, toast, track, buzz, loading, failed, elStyle, openSheet, closeSheet, sigEyebrow, upsell, canPickPicture, localDay } from './core.js';
import { buyHtml } from './housebuy.js';
import { leads } from './dayplan.js';
import { allowAI } from './ai-permissions.js';

const view = () => $('#view');
const here = () => location.hash.startsWith('#/house');
const ROOMS = { living: ['Living room', '#f6ecd9'], bedroom: ['Bedroom', '#e3e9f6'], kitchen: ['Kitchen', '#fbe6d4'], bath: ['Bathroom', '#dcefee'], dining: ['Dining', '#f3ead0'], study: ['Study', '#e6efdd'], hall: ['Hall', '#efebe4'], balcony: ['Balcony', '#e4f1e0'], store: ['Storage', '#ece6dc'] };
const ITEMS = { bed: 'Bed', mirror: 'Mirror', sofa: 'Sofa', desk: 'Desk', stove: 'Stove', sink: 'Sink', toilet: 'Toilet', wardrobe: 'Wardrobe', table: 'Table', tv: 'TV' };
const SIZE = { bed: [20, 24], mirror: [10, 2], sofa: [22, 9], desk: [16, 8], stove: [9, 6], sink: [9, 6], toilet: [6, 8], wardrobe: [18, 6], table: [14, 10], tv: [14, 3] };
const DIR8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const DIRNAME = { N: 'North', NE: 'Northeast', E: 'East', SE: 'Southeast', S: 'South', SW: 'Southwest', W: 'West', NW: 'Northwest', C: 'Center' };
// the eight directions of a home, by where its door faces: four that give, four that take
const STAR = { sheng: ['Vitality', 'Energy and growth. The best spot for a bed or a desk.', 1], tian: ['Health', 'Rest and recovery. Good for a bed.', 1], yan: ['Harmony', 'Relationships and patience. Good for a bed or the sofa.', 1], fu: ['Calm', 'Steady and quiet. Good for a desk or a reading chair.', 1],
  huo: ['Friction', 'Small arguments start here. Fine for storage.', 0], liu: ['Distraction', 'Hard to settle here. Fine for a bathroom or laundry.', 0], wu: ['Unrest', 'Restless energy. Better for the stove or a bathroom than a bed.', 0], jue: ['Drain', 'The most tiring spot. Keep it for the stove, a bathroom or storage.', 0] };
const PARTS = { flow: ['Layout', 'How the door, bed, mirrors and seats sit with each other'], dirs: ['Directions', 'Whether each thing sits in a direction that suits it'], year: ['This year', 'How this year’s map falls on your bed, desk and door'], you: ['Fit for you', 'Whether your bed and desk sit in the elements that fuel you'] };
const FIND = { bed_door: 'The bed is in line with the bedroom door', bed_float: 'The headboard has no wall behind it', bed_mirror: 'A mirror faces the bed', bed_window: 'The headboard is under a window', bed_back: 'A toilet or stove is right behind the headboard',
  door_mirror: 'A mirror faces the front door', door_rush: 'The front door looks straight at a window: energy rushes through', door_stove: 'The stove is in line with the front door', stove_sink: 'The stove and the sink sit side by side',
  sofa_float: 'The sofa has no wall behind it', desk_back: 'At the desk, your back is to the door', desk_float: 'The desk chair has nothing solid behind it', bath_centre: 'A bathroom sits at the center of the home', centre_heavy: 'Something heavy sits at the center of the home', year_bad: 'This year’s heavy star falls here' };
const WHY = { bed_door: 'out of line with the door', bed_float: 'a solid wall behind your head', bed_mirror: 'out of the mirror’s view', bed_window: 'no window above your head', bed_back: 'away from the pipes and the stove',
  door_mirror: 'so it stops bouncing energy back out the door', sofa_float: 'a wall at your back', desk_back: 'you can see the door from your chair', desk_float: 'a wall at your back' };
const TIP = { screen: 'Put a screen, a tall plant or a console table between the front door and the window, so energy slows down and stays.', bath: 'Keep the bathroom door closed and the lid down, and add a plant or something earthy inside.',
  curtain: 'Hang a thick curtain and keep it drawn at night, or add a tall solid headboard.', headboard: 'Add a tall, solid headboard so your head has something behind it.', board: 'Leave a gap between the stove and the sink, or stand a wooden board between them.',
  kitchen_door: 'Keep the kitchen door closed, or hang a half curtain so the stove is not seen from the entrance.', clear: 'Move heavy storage away from the middle of the home and keep the center open.', mirror_off: 'Take the mirror off this wall, or turn it so it does not face the door.',
  mirror_cover: 'Cover the mirror at night, or move it inside a wardrobe door.', footboard: 'Add a footboard or a bench at the end of the bed, and keep the door closed at night.', console: 'Stand a console table or a shelf behind the sofa.', desk_turn: 'Turn the desk so you face the door, with a wall behind your chair.',
  year_quiet: 'Keep this spot quiet this year: no drilling or renovation, and add something metal (a bell, a brass bowl).', tidy: 'Keep this spot tidy and uncluttered.' };
const name = (k) => t(ITEMS[k] || k).toLowerCase();
const STEP_ART = { move: '↗', fix: '✦' };

// ---------- the plan as SVG ----------
const mid = (r) => [r.x + r.w / 2, r.y + r.h / 2];
const box = (plan) => { const x0 = Math.min(...plan.rooms.map((r) => r.x)), y0 = Math.min(...plan.rooms.map((r) => r.y)), x1 = Math.max(...plan.rooms.map((r) => r.x + r.w)), y1 = Math.max(...plan.rooms.map((r) => r.y + r.h)); return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };
const centre = (plan) => { let a = 0, x = 0, y = 0; for (const r of plan.rooms) { const s = r.w * r.h; a += s; x += (r.x + r.w / 2) * s; y += (r.y + r.h / 2) * s; } return [x / a, y / a]; };
function glyph(it, cls = '') {
  const [cx, cy] = mid(it), w = it.dir % 2 ? it.h : it.w, h = it.dir % 2 ? it.w : it.h, x = -w / 2, y = -h / 2, r = Math.min(w, h) * 0.18;
  const base = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
  const inner = {
    bed: `${base}<rect class="g2" x="${x + 1.5}" y="${y + 1.5}" width="${w / 2 - 2.2}" height="${h * 0.2}" rx="1.4"/><rect class="g2" x="${0.7}" y="${y + 1.5}" width="${w / 2 - 2.2}" height="${h * 0.2}" rx="1.4"/><path class="g3" d="M${x} ${y + h * 0.36}H${x + w}"/>`,
    sofa: `${base}<rect class="g2" x="${x}" y="${y + h * 0.62}" width="${w}" height="${h * 0.38}" rx="${r}"/><path class="g3" d="M0 ${y + 1}V${y + h * 0.62}"/>`,
    desk: `${base}<circle class="g2" cx="0" cy="${y + h + 2.6}" r="2.6"/>`,
    mirror: `<rect class="gm" x="${x}" y="${y}" width="${w}" height="${Math.max(h, 1.6)}" rx=".8"/>`,
    stove: `${base}<circle class="g3" cx="${-w * 0.22}" cy="0" r="${h * 0.26}"/><circle class="g3" cx="${w * 0.22}" cy="0" r="${h * 0.26}"/>`,
    sink: `${base}<rect class="g2" x="${x + 1.4}" y="${y + 1.2}" width="${w - 2.8}" height="${h - 2.4}" rx="1.6"/>`,
    toilet: `<rect x="${x + w * 0.1}" y="${y + h * 0.7}" width="${w * 0.8}" height="${h * 0.3}" rx="1"/><ellipse cx="0" cy="${y + h * 0.38}" rx="${w * 0.42}" ry="${h * 0.38}"/>`,
    wardrobe: `${base}<path class="g3" d="M0 ${y}V${y + h}"/>`,
    table: `${base}<circle class="g2" cx="${x + w * 0.25}" cy="${y - 2}" r="1.8"/><circle class="g2" cx="${x + w * 0.75}" cy="${y - 2}" r="1.8"/><circle class="g2" cx="${x + w * 0.25}" cy="${y + h + 2}" r="1.8"/><circle class="g2" cx="${x + w * 0.75}" cy="${y + h + 2}" r="1.8"/>`,
    tv: `<rect class="gt" x="${x}" y="${y}" width="${w}" height="${Math.max(h, 1.6)}" rx=".8"/>`,
  }[it.type] || base;
  return `<g class="hi hi-${it.type} ${cls}" data-item="${it.id ?? ''}" transform="translate(${cx} ${cy}) rotate(${it.dir * 90})">${inner}</g>`;
}
// the wall a point sits on (nearest room edge): 0 top/bottom (horizontal), 1 left/right (vertical)
function wallOf(plan, p) {
  let best = null;
  for (const r of plan.rooms) for (const [d, hz, x, y] of [[Math.abs(p.y - r.y), 1, Math.max(r.x, Math.min(r.x + r.w, p.x)), r.y], [Math.abs(p.y - r.y - r.h), 1, Math.max(r.x, Math.min(r.x + r.w, p.x)), r.y + r.h], [Math.abs(p.x - r.x), 0, r.x, Math.max(r.y, Math.min(r.y + r.h, p.y))], [Math.abs(p.x - r.x - r.w), 0, r.x + r.w, Math.max(r.y, Math.min(r.y + r.h, p.y))]]) {
    const dd = d + (p.x < r.x - 1 || p.x > r.x + r.w + 1 || p.y < r.y - 1 || p.y > r.y + r.h + 1 ? 50 : 0);
    if (!best || dd < best.d) best = { d: dd, hz, x, y };
  }
  return best;
}
function heatImg(h) {
  if (!h?.v?.length) return '';
  const c = document.createElement('canvas'); c.width = c.height = h.n; const g = c.getContext('2d'), im = g.createImageData(h.n, h.n);
  h.v.forEach((v, k) => { if (!v) return; const a = v / 100, i = k * 4; // weak green → yellow → strong red
    im.data[i] = a < 0.5 ? 120 + 270 * a : 255; im.data[i + 1] = a < 0.5 ? 200 + 60 * a : 230 - 300 * (a - 0.5); im.data[i + 2] = a < 0.5 ? 120 - 160 * a : 40; im.data[i + 3] = 60 + 170 * a; });
  g.putImageData(im, 0, 0);
  return `<image href="${c.toDataURL()}" x="0" y="0" width="100" height="100" preserveAspectRatio="none" filter="url(#hBlur)" clip-path="url(#hClip)" class="hheat"/>`;
}
// the wall two touching rooms share, trimmed off the corners so the outline stays closed
function joinSeg(a, b) {
  const e = 1.5, in1 = 0.9;
  for (const [p, q] of [[a, b], [b, a]]) {
    if (Math.abs(p.x + p.w - q.x) < e) { const y0 = Math.max(p.y, q.y) + in1, y1 = Math.min(p.y + p.h, q.y + q.h) - in1; if (y1 > y0) return [q.x, y0, q.x, y1]; }
    if (Math.abs(p.y + p.h - q.y) < e) { const x0 = Math.max(p.x, q.x) + in1, x1 = Math.min(p.x + p.w, q.x + q.w) - in1; if (x1 > x0) return [x0, q.y, x1, q.y]; }
  }
  return null;
}
// opts: heat, sectors (the report's eight + stars), sel, step (a step to show: ghost of where it was, arrow to where it goes), edit
function planSvg(plan, o = {}) {
  const b = box(plan), pad = o.sectors ? 20 : 6, c = centre(plan), R = Math.max(b.w, b.h) / 2 + 8;
  const vb = `${b.x0 - pad} ${b.y0 - pad} ${b.w + pad * 2} ${b.h + pad * 2}`;
  const rooms = plan.rooms.map((r) => `<rect class="hr${o.sel === r.id ? ' on' : ''}" data-room="${r.id}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${ROOMS[r.type][1]}"/>`).join('');
  // a room read as several pieces (an L-shaped living room) shows as one: one label on its biggest piece, no wall between the pieces
  const big = (r) => !r.part || !plan.rooms.some((q) => q.part === r.part && q !== r && (q.w * q.h > r.w * r.h || (q.w * q.h === r.w * r.h && plan.rooms.indexOf(q) < plan.rooms.indexOf(r))));
  const joins = plan.rooms.flatMap((a, i) => plan.rooms.slice(i + 1).filter((b) => a.part && a.part === b.part).map((b) => joinSeg(a, b)).filter(Boolean).map((s) => `<path d="M${s[0]} ${s[1]}L${s[2]} ${s[3]}"/>`)).join('');
  const labels = plan.rooms.filter(big).map((r) => `<text class="hrl" x="${r.x + r.w / 2}" y="${r.y + r.h / 2 + (o.edit ? 0 : 0)}" style="font-size:${Math.min(4.2, r.w / 6)}px">${esc(t(ROOMS[r.type][0]))}</text>`).join('');
  const doors = plan.doors.map((d, i) => { const w = wallOf(plan, d), L = d.main ? 5 : 4; return `<g class="hd${d.main ? ' main' : ''}${o.sel === 'd' + i ? ' on' : ''}" data-door="${i}"><path d="${w.hz ? `M${d.x - L} ${w.y}H${d.x + L}` : `M${w.x} ${d.y - L}V${d.y + L}`}"/>${d.main ? `<circle cx="${d.x}" cy="${d.y}" r="3.4"/>` : ''}</g>`; }).join('');
  const wins = plan.windows.map((d, i) => { const w = wallOf(plan, d); return `<path class="hw${o.sel === 'w' + i ? ' on' : ''}" data-win="${i}" d="${w.hz ? `M${d.x - 5} ${w.y}H${d.x + 5}` : `M${w.x} ${d.y - 5}V${d.y + 5}`}"/>`; }).join('');
  const items = plan.items.map((it) => glyph(it, (o.sel === it.id ? 'on ' : '') + (o.step?.item === it.id ? 'hot' : ''))).join('');
  let extra = '';
  if (o.step?.kind === 'move' && o.ghost) { const f = o.step.from, [fx, fy] = mid(f), [tx, ty] = mid(o.step.to);
    extra += glyph({ ...f, type: o.step.type, id: '' }, 'ghost') + `<path class="harrow" d="M${fx} ${fy}L${tx} ${ty}" marker-end="url(#hArr)"/>`; }
  if (o.pins) extra += o.pins.map((p) => `<g class="hpin${o.step?.n === p.n ? ' on' : ''}" data-step="${p.n}" transform="translate(${p.x} ${p.y})"><circle r="4.2"/><text y="1.5">${p.n}</text></g>`).join('');
  let sect = '';
  if (o.sectors) {
    sect = `<g class="hlines">${DIR8.map((d, i) => { const a = (i * 45 + 22.5 + plan.north) * Math.PI / 180; return `<path d="M${c[0]} ${c[1]}L${c[0] + R * 1.2 * Math.sin(a)} ${c[1] - R * 1.2 * Math.cos(a)}"/>`; }).join('')}<circle cx="${c[0]}" cy="${c[1]}" r="1.6"/></g>` +
      DIR8.map((d, i) => { const a = (i * 45 + plan.north) * Math.PI / 180, s = o.sectors.eight[d], good = STAR[s][2];
        const x = Math.max(b.x0 - pad + 11, Math.min(b.x1 + pad - 11, c[0] + (b.w / 2 + 9) * Math.sin(a) * 1.25)), y = Math.max(b.y0 - pad + 6, Math.min(b.y1 + pad - 6, c[1] - (b.h / 2 + 8) * Math.cos(a) * 1.25));
        return `<g class="hs ${good ? 'good' : 'hard'}" data-sector="${d}" transform="translate(${x} ${y})"><rect x="-11" y="-5.6" width="22" height="11.2" rx="3.4"/><text class="hs1" y="-1">${esc(t(DIRNAME[d]))}</text><text class="hs2" y="3">${esc(t(STAR[s][0]))}</text></g>`; }).join('');
  }
  return `<svg class="hplan${o.edit ? ' edit' : ''}" viewBox="${vb}" xmlns="http://www.w3.org/2000/svg">
    <defs><filter id="hBlur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.6"/></filter><clipPath id="hClip">${plan.rooms.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`).join('')}</clipPath>
      ${joins ? `<mask id="hJoin" maskUnits="userSpaceOnUse" x="${b.x0 - pad}" y="${b.y0 - pad}" width="${b.w + pad * 2}" height="${b.h + pad * 2}"><rect x="${b.x0 - pad}" y="${b.y0 - pad}" width="${b.w + pad * 2}" height="${b.h + pad * 2}" fill="#fff"/><g class="hjoin">${joins}</g></mask>` : ''}
      <marker id="hArr" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#e2703a"/></marker></defs>
    <g class="hrooms">${rooms}</g>${o.heat ? heatImg(o.heat) : ''}${o.sectors ? sect.split('</g>')[0] + '</g>' : ''}<g class="hwalls"${joins ? ' mask="url(#hJoin)"' : ''}>${plan.rooms.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}"/>`).join('')}</g>
    ${wins}${doors}${labels}${items}${extra}${o.sectors ? sect.slice(sect.indexOf('</g>') + 4) : ''}
    ${o.edit && o.selRoom ? `<rect class="hgrip" data-grip="1" x="${o.selRoom.x + o.selRoom.w - 3}" y="${o.selRoom.y + o.selRoom.h - 3}" width="6" height="6" rx="1.5"/>` : ''}</svg>`;
}

// ---------- the page ----------
let st = null, plan = null, mode = 'start', rep = null, show = 'before', stepOn = 0, sel = null, photo = null;
export async function pageHouse() {
  view().innerHTML = `<div class="page house"><div class="phead">${sigEyebrow()}<h1 class="h1">${t('Home Harmony')}</h1></div><div id="hsBody">${loading(360)}</div><div id="hsNew1"></div></div>`;
  if (!S.me) { $('#hsBody').innerHTML = guest(); return; }
  api('GET', 'month').then((m) => { xi = m.xi; buy(); }, () => {});
  try { st = await api('GET', 'home'); } catch (e) { if (here()) $('#hsBody').innerHTML = failed(e.message); return; }
  if (!here()) return;
  track('us_house_open', { member: st.member, saved: !!st.report });
  rep = st.report; plan = rep ? JSON.parse(JSON.stringify(rep.plan)) : null;
  mode = rep ? 'report' : 'start'; show = 'before'; stepOn = 0;
  draw();
}
let xi = null; // your lucky elements, for this month's idea; above your home's score, below the start page (above it on the day it is the reason to come), gone while you edit the plan
function buy() { const e = $('#hsNew1'), b = $('#hsBody'); if (!e) return; mode === 'start' && !leads('home') ? b.after(e) : b.before(e); e.innerHTML = xi && st && mode !== 'edit' ? buyHtml(localDay().slice(0, 7), xi, st.member) : ''; }
const guest = () => `<div class="card hs-hero"><img src="art/luck/sig-home.webp" alt="" width="120" height="120"><h2 class="h2">${t('Live in a home that lifts you')}</h2><p class="muted">${t('A few changes to your layout, and life runs smoother. We read your floor plan, score it, and show you exactly what to move.')}</p><a class="btn block" href="#/signin?next=%23%2Fhouse">${t('Sign in to start')}</a></div>`;
function draw() {
  if (!here()) return;
  const el = $('#hsBody'); if (!el) return; buy();
  if (mode === 'start') return start(el);
  if (mode === 'edit') return editor(el);
  rep.after ? report(el) : freeReport(el); // the server sends the rest of the reading to members only
}

// ---------- start: upload or draw ----------
function start(el) {
  el.innerHTML = `<div class="hs-hero card"><img src="art/luck/sig-home.webp" alt="" width="120" height="120"><div><h2 class="h2">${t('Live in a home that lifts you')}</h2><p class="muted">${t('A few changes to your layout, and life runs smoother. We read your floor plan, score it, and show you exactly what to move.')}</p></div></div>
    <div class="hs-gains"><span><b>${t('Sleep deeper')}</b>${t('the bed in your best spot')}</span><span><b>${t('Focus longer')}</b>${t('a desk with your back covered')}</span><span><b>${t('Luck stays')}</b>${t('energy that stays, not rushes out')}</span></div>
    ${canPickPicture() ? `<div class="hs-ways">
      <button class="hs-way up" id="hsUp" ${st.canRead ? '' : 'disabled'}><b>${t('Upload your floor plan')}</b><span>${t('An agent’s plan, an app screenshot or a sketch on paper: any home, any size. We read the rooms and furniture for you.')}</span><span class="hs-upbtn">${t('Choose a picture')}</span></button>
      <input type="file" id="hsFile" accept="image/jpeg,image/png,image/webp" hidden>
      <div class="hs-way sketch"><b>${t('No floor plan? Sketch it')}</b><ol>
        <li>${t('Draw the outline and the rooms, and write what each one is.')}</li>
        <li>${t('Mark the front door and the windows.')}</li>
        <li>${t('Draw the bed, mirrors, sofa, desk and stove where they are.')}</li>
        <li>${t('Add an arrow for north if you know it, then take a photo.')}</li></ol></div>
    </div>` : `<div class="card"><p style="margin:0">${t('Add your floor plan on the Flow Day website, and it shows up here.')}</p></div>`}<p class="hint" style="text-align:center">${st.member ? '' : t('You can have one floor plan read, so choose a clear picture.') + (zh ? '' : ' ')}${t('Your plan stays in your account. Only you can see it.')}</p>`;
  $('#hsUp')?.addEventListener('click', () => $('#hsFile').click());
  $('#hsFile')?.addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) upload(f); }); // cleared, so the same picture can be chosen again
}
// shrink the picture in the browser (longest side 1400), then let the model read it
async function upload(file) {
  if (!(await allowAI('home'))) return;
  const el = $('#hsBody');
  let url;
  try { const bmp = await createImageBitmap(file), k = Math.min(1, 1400 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); url = c.toDataURL('image/jpeg', 0.85); }
  catch { toast(t('That file could not be opened as a picture.')); return; }
  el.innerHTML = `<div class="card hs-reading"><div class="hs-scan"><img src="${url}" alt=""><i></i></div><h2 class="h3">${t('Reading your floor plan…')}</h2><p class="muted">${t('Measuring the walls, finding each room, the door, the bed, mirrors and seats, then checking it all once more. Up to a minute.')}</p></div>`;
  track('us_house_upload');
  try { const r = await api('POST', 'home/read', { image: url }); if (!here()) return; plan = r.plan; photo = url; if (r.report) rep = r.report; mode = 'edit'; sel = null; draw(); scrollTo(0, 0); if (!r.northKnown) toast(t('Check which way is north: the plan did not say.')); }
  catch (x) { if (!here()) return; toast(x.message); mode = 'start'; draw(); }
}

// ---------- the editor ----------
const upDir = () => DIR8[Math.round(((360 - plan.north) % 360) / 45) % 8];
function editor(el) {
  const room = plan.rooms.find((r) => r.id === sel), item = plan.items.find((i) => i.id === sel), di = /^d\d+$/.test(sel || '') ? +sel.slice(1) : -1, wi = /^w\d+$/.test(sel || '') ? +sel.slice(1) : -1;
  el.innerHTML = `<div class="hs-ed">
    <div class="hs-edtop"><p class="label">${t('Step 2 of 2')}</p><h2 class="h3">${t('Make it match your home')}</h2><p class="small muted">${t('Drag rooms and furniture to where they really are. Tap one to turn, change or remove it.')}</p></div>
    <div class="hs-stage card">${photo ? `<details class="hs-photo"><summary>${t('Show my picture')}</summary><img src="${photo}" alt=""></details>` : ''}<div id="hsPlan">${planSvg(plan, { edit: true, sel, selRoom: room })}</div>
      <div class="hs-selbar">${room ? `<b>${esc(t(ROOMS[room.type][0]))}</b><select id="hsType">${Object.entries(ROOMS).map(([k, v]) => `<option value="${k}"${k === room.type ? ' selected' : ''}>${esc(t(v[0]))}</option>`).join('')}</select><button class="btn sm ghost" id="hsDel">${t('Remove')}</button>`
        : item ? `<b>${esc(t(ITEMS[item.type]))}</b><button class="btn sm ghost" id="hsRot">⟳ ${t('Turn')}</button><button class="btn sm ghost" id="hsDel">${t('Remove')}</button>`
        : di >= 0 ? `<b>${plan.doors[di].main ? t('Front door') : t('Door')}</b>${plan.doors[di].main ? '' : `<button class="btn sm ghost" id="hsDel">${t('Remove')}</button>`}`
        : wi >= 0 ? `<b>${t('Window')}</b><button class="btn sm ghost" id="hsDel">${t('Remove')}</button>` : `<span class="small muted">${t('Tap anything on the plan to select it')}</span>`}</div></div>
    <div class="card hs-tools">
      <p class="label">${t('Add furniture')}</p><div class="hs-chips">${Object.entries(ITEMS).map(([k, v]) => `<button data-add="${k}">+ ${esc(t(v))}</button>`).join('')}</div>
      <p class="label">${t('Add a room, door or window')}</p><div class="hs-chips">${Object.entries(ROOMS).map(([k, v]) => `<button data-room-add="${k}">+ ${esc(t(v[0]))}</button>`).join('')}<button data-add-door="1">+ ${t('Door')}</button><button data-add-win="1">+ ${t('Window')}</button></div>
      <p class="label">${t('Which way does the top of the plan point?')}</p><div class="hs-north">${DIR8.map((d) => `<button data-up="${d}" class="${upDir() === d ? 'on' : ''}">${esc(t(DIRNAME[d]))}</button>`).join('')}</div>
      <p class="hint">${t('Stand at your front door with a compass app to check. The orange dot is the front door: drag it to the right wall.')}</p>
    </div>
    <div class="hs-bar"><button class="btn ghost" id="hsBack">${t('Back')}</button><button class="btn" id="hsGo">${t('Score my home')}</button></div></div>`;
  wireEditor(el);
}
function wireEditor(el) {
  const svg = $('#hsPlan svg'), pt = (e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(svg.getScreenCTM().inverse()); return [q.x, q.y]; };
  const snap = (v) => Math.round(v / 2) * 2;
  let drag = null;
  svg.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('[data-grip],[data-item],[data-door],[data-win],[data-room]'); if (!g) { if (sel) { sel = null; editor(el); } return; }
    const [x, y] = pt(e);
    if (g.dataset.grip) drag = { k: 'grip', o: plan.rooms.find((r) => r.id === sel) };
    else if (g.dataset.item) drag = { k: 'item', o: plan.items.find((i) => i.id === g.dataset.item), id: g.dataset.item };
    else if (g.dataset.door) drag = { k: 'pt', o: plan.doors[+g.dataset.door], id: 'd' + g.dataset.door };
    else if (g.dataset.win) drag = { k: 'pt', o: plan.windows[+g.dataset.win], id: 'w' + g.dataset.win };
    else drag = { k: 'room', o: plan.rooms.find((r) => r.id === g.dataset.room), id: g.dataset.room };
    Object.assign(drag, { x, y, ox: drag.o.x, oy: drag.o.y, ow: drag.o.w, oh: drag.o.h, moved: false });
    if (drag.k === 'room') drag.kids = plan.items.filter((i) => i.room === drag.id).map((i) => ({ i, x: i.x, y: i.y })).concat(plan.doors.concat(plan.windows).filter((d) => d.x >= drag.o.x - 1 && d.x <= drag.o.x + drag.o.w + 1 && d.y >= drag.o.y - 1 && d.y <= drag.o.y + drag.o.h + 1).map((i) => ({ i, x: i.x, y: i.y })));
    svg.setPointerCapture(e.pointerId); e.preventDefault();
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return; const [x, y] = pt(e), dx = x - drag.x, dy = y - drag.y; if (Math.hypot(dx, dy) > 1.2) drag.moved = true; if (!drag.moved) return;
    const o = drag.o;
    if (drag.k === 'grip') { o.w = Math.max(8, snap(drag.ow + dx)); o.h = Math.max(8, snap(drag.oh + dy)); }
    else if (drag.k === 'pt') { const w = wallOf(plan, { x: drag.ox + dx, y: drag.oy + dy }); o.x = w.x; o.y = w.y; }
    else if (drag.k === 'room') { o.x = snap(drag.ox + dx); o.y = snap(drag.oy + dy); for (const k of drag.kids) { k.i.x = k.x + o.x - drag.ox; k.i.y = k.y + o.y - drag.oy; } }
    else { o.x = drag.ox + dx; o.y = drag.oy + dy; }
    const node = drag.k === 'item' ? svg.querySelector(`[data-item="${drag.id}"]`) : null;
    if (node) node.setAttribute('transform', `translate(${o.x + o.w / 2} ${o.y + o.h / 2}) rotate(${o.dir * 90})`);
    else { const s = planSvg(plan, { edit: true, sel, selRoom: plan.rooms.find((r) => r.id === sel) }); svg.innerHTML = s.slice(s.indexOf('>') + 1, s.lastIndexOf('</svg>')); } // same element, same viewBox: the drag keeps its footing
  });
  const up = () => {
    if (!drag) return; const d = drag; drag = null;
    if (d.k === 'item') { const [cx, cy] = mid(d.o), r = plan.rooms.find((q) => cx >= q.x && cx <= q.x + q.w && cy >= q.y && cy <= q.y + q.h); if (r) { d.o.room = r.id; d.o.x = Math.max(r.x + 0.5, Math.min(r.x + r.w - d.o.w - 0.5, d.o.x)); d.o.y = Math.max(r.y + 0.5, Math.min(r.y + r.h - d.o.h - 0.5, d.o.y)); } }
    if (d.k !== 'grip') sel = d.id || sel; buzz(4); editor(el);
  };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  $('#hsType')?.addEventListener('change', (e) => { const r = plan.rooms.find((q) => q.id === sel); for (const q of plan.rooms) if (q === r || (r.part && q.part === r.part)) q.type = e.target.value; editor(el); });
  $('#hsRot')?.addEventListener('click', () => { const i = plan.items.find((q) => q.id === sel), [cx, cy] = mid(i); i.dir = (i.dir + 1) % 4; [i.w, i.h] = [i.h, i.w]; i.x = cx - i.w / 2; i.y = cy - i.h / 2; editor(el); });
  $('#hsDel')?.addEventListener('click', () => { if (/^d\d+$/.test(sel)) plan.doors.splice(+sel.slice(1), 1); else if (/^w\d+$/.test(sel)) plan.windows.splice(+sel.slice(1), 1); else if (plan.rooms.some((r) => r.id === sel)) { if (plan.rooms.length < 2) return; plan.items = plan.items.filter((i) => i.room !== sel); plan.rooms = plan.rooms.filter((r) => r.id !== sel); } else plan.items = plan.items.filter((i) => i.id !== sel); sel = null; editor(el); });
  $$('[data-add]', el).forEach((b) => b.onclick = () => { const k = b.dataset.add, r = plan.rooms.find((q) => q.id === sel) || plan.rooms.find((q) => q.id === plan.items.find((i) => i.id === sel)?.room) || [...plan.rooms].sort((a, c) => c.w * c.h - a.w * a.h)[0], [w, h] = SIZE[k], id = 'n' + Date.now().toString(36);
    plan.items.push({ id, type: k, dir: 0, w, h, x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - h / 2, room: r.id }); sel = id; editor(el); });
  $$('[data-room-add]', el).forEach((b) => b.onclick = () => { const bb = box(plan), id = 'n' + Date.now().toString(36); plan.rooms.push({ id, type: b.dataset.roomAdd, x: Math.min(76, bb.x1 - 24), y: Math.min(76, bb.y1 - 24), w: 24, h: 24 }); sel = id; editor(el); });
  $('[data-add-door]', el).onclick = () => { const c = centre(plan); plan.doors.push({ ...wallOf(plan, { x: c[0], y: c[1] }), main: false }); sel = 'd' + (plan.doors.length - 1); editor(el); };
  $('[data-add-win]', el).onclick = () => { const bb = box(plan); plan.windows.push({ x: bb.x0 + bb.w / 2, y: bb.y0 }); sel = 'w' + (plan.windows.length - 1); editor(el); };
  $$('[data-up]', el).forEach((b) => b.onclick = () => { plan.north = (360 - DIR8.indexOf(b.dataset.up) * 45) % 360; editor(el); });
  $('#hsBack').onclick = () => { mode = rep ? 'report' : 'start'; if (mode === 'report') plan = JSON.parse(JSON.stringify(rep.plan)); draw(); };
  $('#hsGo').onclick = async (e) => { e.target.disabled = true; e.target.textContent = t('Scoring…');
    try { const r = await api('POST', 'home/plan', { plan: { ...plan, doors: plan.doors.filter((d) => !d.auto) } }); rep = r.report; plan = JSON.parse(JSON.stringify(rep.plan)); mode = 'report'; show = 'before'; stepOn = 0; track('us_house_score', { before: rep.before.total, after: rep.after?.total }); draw(); scrollTo(0, 0); }
    catch (x) { toast(x.message); e.target.disabled = false; e.target.textContent = t('Score my home'); } };
}

// ---------- the reading ----------
const ring = (n, cls = '') => `<span class="hs-ring ${cls}" style="--p:${n}"><b>${n}</b></span>`;
const grade = (n) => (n >= 85 ? t('In harmony') : n >= 70 ? t('Mostly settled') : n >= 55 ? t('Room to improve') : t('Needs attention'));
function stepText(s) {
  if (s.kind === 'move') return [t('Move the {item} to the {wall} wall', { item: name(s.type), wall: t(DIRNAME[s.wall]).toLowerCase() }),
    [s.solved.map((k) => WHY[k] && t(WHY[k])).filter(Boolean).join(zh ? '，' : ', '), STAR[rep.before.eight[s.sector]]?.[2] ? t('It lands in your {star} direction.', { star: t(STAR[rep.before.eight[s.sector]][0]) }) : ''].filter(Boolean).map((x) => x.charAt(0).toUpperCase() + x.slice(1)).join(zh ? '。' : '. ').replace(/\.\.$/, '.')];
  return [t(FIND[s.key]), t(TIP[s.tip])];
}
const stepRow = (s) => { const [a, b] = stepText(s); return `<button class="hs-step ${s.kind}${stepOn === s.n ? ' on' : ''}" data-n="${s.n}"><i>${s.n}</i><div><b>${esc(a)}</b><p>${esc(b)}</p></div><em>${s.gain > 0 ? '+' + s.gain : STEP_ART[s.kind]}</em></button>`; };
const NOTE = () => `<p class="hint" style="text-align:center">${t('A traditional reading of space, for reflection. Not building, safety or health advice.')}</p>`;
const wireSectors = (el, r) => $$('.hs', el).forEach((g) => g.addEventListener('click', () => { const d = g.dataset.sector, s = STAR[r.eight[d]]; $('#hsSector').innerHTML = `<b class="${s[2] ? 'good' : 'hard'}">${t(DIRNAME[d])} · ${t(s[0])}</b><span>${t(s[1])}</span>`; }));
// not a member: the score now, and the one change that helps most, drawn on the plan
function freeReport(el) {
  const r = rep.before, step = rep.steps[0], pins = step ? [step].map((s) => { const at = s.kind === 'move' ? mid(s.from) : s.at; return { n: 1, x: at[0], y: at[1] }; }) : [];
  el.innerHTML = `<div class="hs-rep">
    <div class="hs-score card">${ring(r.total, 'on')}<h2 class="h2">${grade(r.total)}</h2><p class="muted">${step ? t('Start with the one change below: it helps your home the most.') : t('Your home is already well set. Keep it tidy and enjoy it.')}</p></div>
    <div class="hs-stage card"><p class="hs-face"><i></i>${t('Front door faces {dir}', { dir: t(DIRNAME[r.facing]) })}</p>
      <div id="hsPlan">${planSvg(rep.plan, { heat: rep.heat.before, sectors: r, pins, step, ghost: true })}</div>
      <p class="hs-legend"><span>${t('Energy from the door')}</span><i></i><em>${t('weak')}</em><em>${t('strong')}</em></p>
      <div id="hsSector" class="hs-sector"></div></div>
    ${step ? `<div class="sec-h"><h2 class="h3">${t('The change that matters most')}</h2></div><div class="hs-steps">${stepRow(step)}</div>` : ''}
    ${upsell(rep.more > 1 ? t('{n} more changes, and what your home scores after them', { n: rep.more }) : t('The full reading: four scores, this year’s map, and your home after the changes'), 'house')}
    <div class="hs-acts"><button class="btn ghost block" id="hsEdit">${t('Edit my floor plan')}</button></div>
    ${NOTE()}</div>`;
  wireSectors(el, r);
  $('#hsEdit').addEventListener('click', () => { mode = 'edit'; sel = null; draw(); scrollTo(0, 0); });
}
function report(el) {
  const r = show === 'after' ? rep.after : rep.before, p = show === 'after' ? rep.better : rep.plan, steps = rep.steps, step = steps[stepOn - 1] || null;
  const pins = steps.map((s) => { const at = s.kind === 'move' ? mid(show === 'after' ? s.to : s.from) : s.at; return { n: s.n, x: at[0], y: at[1] }; });
  const gain = rep.after.total - rep.before.total, xi = rep.you.xi;
  el.innerHTML = `<div class="hs-rep">
    <div class="hs-score card"><div class="hs-two"><div><small>${t('Now')}</small>${ring(rep.before.total, show === 'before' ? 'on' : '')}</div><i class="hs-to">→</i><div><small>${t('After the changes')}</small>${ring(rep.after.total, 'good ' + (show === 'after' ? 'on' : ''))}</div></div>
      <h2 class="h2">${grade(r.total)}</h2><p class="muted">${gain > 0 ? t('{n} changes take your home from {a} to {b}.', { n: steps.length, a: rep.before.total, b: rep.after.total }) : t('Your home is already well set. Small touches below.')}</p>
      <div class="hs-toggle" role="tablist"><button class="${show === 'before' ? 'on' : ''}" data-show="before">${t('Now')}</button><button class="${show === 'after' ? 'on' : ''}" data-show="after">${t('After')}</button></div></div>
    <div class="hs-stage card"><p class="hs-face"><i></i>${t('Front door faces {dir}', { dir: t(DIRNAME[r.facing]) })}</p>
      <div id="hsPlan">${planSvg(p, { heat: rep.heat[show], sectors: r, pins, step, ghost: show === 'before' })}</div>
      <p class="hs-legend"><span>${t('Energy from the door')}</span><i></i><em>${t('weak')}</em><em>${t('strong')}</em></p>
      <div id="hsSector" class="hs-sector"></div></div>
    <div class="card hs-parts">${Object.entries(PARTS).map(([k, v]) => `<div class="hs-part"><div><b>${t(v[0])}</b><small>${t(v[1])}</small></div><span class="hs-bar2"><i style="width:${rep.before.parts[k]}%"></i><u style="width:${rep.after.parts[k]}%"></u></span><em>${rep.before.parts[k]}${rep.after.parts[k] !== rep.before.parts[k] ? ` → <strong>${rep.after.parts[k]}</strong>` : ''}</em></div>`).join('')}</div>
    <div class="sec-h"><h2 class="h3">${t('What to change')}</h2><span class="small muted">${steps.length ? t('{n} steps · +{g} points', { n: steps.length, g: gain }) : ''}</span></div>
    <div class="hs-steps">${steps.length ? steps.map(stepRow).join('') : `<p class="muted">${t('Nothing to move. Keep it tidy and enjoy it.')}</p>`}</div>
    <div class="card hs-year"><p class="label">${t('Home · {year}', { year: rep.before.year })}</p><h3 class="h3">${t('This year’s map on your home')}</h3>
      <div class="ninegrid">${['NW', 'N', 'NE', 'W', 'C', 'E', 'SW', 'S', 'SE'].map((d) => { const n = r.stars[d], good = [1, 4, 6, 8, 9].includes(n), mine = r.places.filter((q) => q.sector === d && q.type !== 'toilet' && q.type !== 'stove'); return `<button class="nine ${good ? 'good' : 'easy'}" data-d="${d}"><small>${t(DIRNAME[d])}</small>${mine.map((q) => `<b>${esc(q.type === 'door' ? t('Door') : t(ITEMS[q.type]))}</b>`).join('')}${good ? '' : `<em>${t('Take care')}</em>`}</button>`; }).join('')}</div>
      <p class="small" id="hsYearNote" style="margin:10px 0 0;color:var(--ink-2)">${t('Tap a direction to see what this year brings there.')}</p>
      <p class="small" style="margin:14px 0 6px"><b>${t('Your colors at home')}</b></p><div class="swcs">${xi.flatMap((e) => S.C.elements[e].lucky.slice(0, 2).map(([n, hex]) => `<span class="swc"><i style="background:${hex}"></i>${esc(n)}</span>`)).join('')}</div></div>
    <div class="hs-acts"><button class="btn ghost block" id="hsEdit">${t('Edit my floor plan')}</button><button class="linkbtn" id="hsNew">${t('Start over with a new plan')}</button></div>
    ${NOTE()}</div>`;
  $$('[data-show]', el).forEach((b) => b.onclick = () => { show = b.dataset.show; buzz(5); const y = scrollY; report(el); scrollTo(0, y); });
  const pick = (n) => { stepOn = stepOn === n ? 0 : n; if (stepOn) show = 'before'; const y = scrollY; report(el); scrollTo(0, y); if (stepOn && innerWidth < 960) $('#hsPlan').scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  $$('.hs-step', el).forEach((b) => b.onclick = () => pick(+b.dataset.n));
  $$('.hpin', el).forEach((g) => g.addEventListener('click', () => pick(+g.dataset.step)));
  wireSectors(el, r);
  $$('.nine', el).forEach((b) => b.onclick = () => { const d = b.dataset.d, n = r.stars[d], L = S.C.life; $$('.nine', el).forEach((x) => x.classList.toggle('on', x === b)); $('#hsYearNote').innerHTML = `<b>${t(DIRNAME[d])} · ${esc(L.stars[n][0])}</b> ${esc([1, 4, 6, 8, 9].includes(n) ? L.stars[n][1] || '' : (zh ? L.home.avoid[n] : L.home.short[n]) || '')}`; });
  $('#hsEdit')?.addEventListener('click', () => { mode = 'edit'; sel = null; draw(); scrollTo(0, 0); });
  $('#hsNew')?.addEventListener('click', async () => { if (!confirm(t('Remove this floor plan and start again?'))) return; try { await api('DELETE', 'home/plan'); } catch (x) { toast(x.message); return; } rep = null; plan = null; mode = 'start'; draw(); scrollTo(0, 0); });
  void elStyle; void openSheet; void closeSheet;
}
