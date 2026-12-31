// Career Compass: #/career, a member feature. From your birthday's five elements: the kind of talent you are (your day
// element and its yin or yang), the fields that suit you (the elements that fuel you, best first, and the one to go easy
// on), how you like to work (which roles fill your other pillars), and what the next three years ask of your career.
// Everything is worked out here from the chart Today already has; someone who isn't a member sees their talent type, and
// four questions the membership answers (where nothing may be sold, in the iPhone app, the first field instead).
import { $, $$, esc, S, api, buzz, MONTHS, LOCALE, hourRange, t, zh, track, store, you, art, signName, loading, failed, localDay, data, shishen, toneOf, isMember, sigEyebrow, plusHidden, GAN, ZHI, WX } from './core.js';
import { leads } from './dayplan.js';

const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
const here = () => location.hash.startsWith('#/career');
const EL5 = ['Wood', 'Fire', 'Earth', 'Metal', 'Water'];
const mascot = (e) => `art/luck/el-${e.toLowerCase()}.webp`;
// the ten talent types, one per day stem: a name, a line, three strengths and one thing to watch
export const TYPE = {
  甲: ['The Builder', 'You start things and grow them tall.', ['Vision', 'Leadership', 'Persistence'], 'Bending when plans change'],
  乙: ['The Connector', 'You grow by linking people and ideas.', ['Adaptability', 'Diplomacy', 'Good taste'], 'Saying no'],
  丙: ['The Spark', 'You light up a room, and a project.', ['Energy', 'Presence', 'Optimism'], 'Finishing what you start'],
  丁: ['The Guide', 'You see clearly and help others see.', ['Insight', 'Warmth', 'Focus'], 'Overthinking'],
  戊: ['The Anchor', 'People lean on you when things shake.', ['Reliability', 'Composure', 'Responsibility'], 'Moving fast when it counts'],
  己: ['The Nurturer', 'You help people and projects grow.', ['Care', 'Detail', 'Patience'], 'Taking on too much'],
  庚: ['The Decider', 'You cut through and get it done.', ['Decisiveness', 'Courage', 'Fairness'], 'Softening your edges'],
  辛: ['The Craftsman', 'You polish things until they shine.', ['Precision', 'Taste', 'High standards'], 'Perfectionism'],
  壬: ['The Explorer', 'You think big and move freely.', ['Big-picture thinking', 'Curiosity', 'Range'], 'Staying the course'],
  癸: ['The Strategist', 'You read people and plan quietly.', ['Intuition', 'Research', 'Empathy'], 'Speaking up'],
};
// the fields each element runs through, and a few jobs in them
const FIELD = {
  Wood: [['Education', 'Publishing', 'Design', 'Health & wellness', 'Nature & green'], 'Teacher, editor, product designer, coach'],
  Fire: [['Media & content', 'Tech & internet', 'Marketing', 'Food & hospitality', 'Performing arts'], 'Creator, product manager, marketer, chef'],
  Earth: [['Real estate', 'Management', 'Consulting & HR', 'Food supply', 'Public service'], 'Project manager, operations lead, HR partner, consultant'],
  Metal: [['Finance', 'Law', 'Engineering', 'Manufacturing', 'Jewelry & luxury'], 'Analyst, lawyer, engineer, auditor'],
  Water: [['Trade & logistics', 'Travel', 'Research & data', 'Sales', 'Counseling'], 'Data scientist, researcher, sales lead, counselor'],
};
// why these fields belong to the element
const FIELD_WHY = {
  Wood: 'Wood is growth: work that helps people, ideas and living things grow.',
  Fire: 'Fire is light and spreading: screens, electricity, ads, stages and stoves make things shine and travel. That is why tech and media count as Fire.',
  Earth: 'Earth is holding and steadying: land, buildings, organizations and the food we grow.',
  Metal: 'Metal is cutting and judging: money, rules, machines and precious things.',
  Water: 'Water is flow and wisdom: moving goods, people, information and feelings.',
};
// why you lean the way you do: the element behind each kind of role, seen from yours
const STYLE_WHY = {
  self: 'Your birthday holds a lot of {el}, your own element. It is like being surrounded by peers, so you trust yourself and people like you.',
  learn: 'Your birthday holds a lot of {el}, the element that feeds yours. Support and knowledge keep flowing to you, so depth is your edge.',
  make: 'Your birthday holds a lot of {el}, the element yours flows into. You naturally put out ideas and work.',
  deal: 'Your birthday holds a lot of {el}, the element yours manages. There is always something around you to run and turn into income.',
  lead: 'Your birthday holds a lot of {el}, the element that shapes yours. Rules, structure and people above give you a frame to rise in.',
};
const STYLE_EL = { self: 0, make: 1, deal: 2, lead: 3, learn: 4 }; // steps round the cycle from your own element
// this month at work (server/month.js): what the month is about, by the role its stem plays for you
const MONTH = {
  lead: 'A month to step up: take on the visible task and let people see you carry it.',
  learn: 'A month to prepare: read, ask, and get the plan right before you push it.',
  make: 'A month to put things out: show drafts, pitch ideas, publish.',
  deal: 'A month for results you can count: numbers, clients, pay.',
  self: 'A month to work side by side: split the load, and keep an eye on who gets the credit.',
};
// the days worth keeping free: what for, and why (first when your chart backs the day for it, second when it is simply one of your stronger days)
const DAY = {
  report: ['Present or report', 'Your points land well with the people above you.'], report2: ['Second-best day to present', 'Your points land well with the people above you.'],
  money: ['Talk money', 'A raise, a quote or a deal is easier to bring up.'], show: ['Show your work', 'Ideas come easily, and people are curious.'],
};
export const WEEK = {
  lead: ['Meet the people above you', 'Book the review, ask for the decision.'], learn: ['Get the plan right', 'Read, ask, write it down.'],
  make: ['Put ideas forward', 'Send the draft, call the brainstorm.'], deal: ['Talk numbers', 'Clients, quotes, budgets.'], self: ['Work with your peers', 'Split tasks, clear what is stuck.'],
};
// how you like to work, from the roles in your other pillars (Ten Gods, grouped in five)
const STYLE = {
  lead: ['Leader', 'You do your best inside a structure and rise in it: managing, leading teams, public roles.'],
  learn: ['Expert', 'Your edge is depth: research, teaching, advising, anything where knowing more wins.'],
  make: ['Creator', 'You shine when you make and show: design, content, product, performance.'],
  deal: ['Dealmaker', 'You see value and make it grow: business, sales, investing, running things.'],
  self: ['Independent', 'You work best on your own terms: your own business, freelancing, a team of equals.'],
};
const GROUP = { 正官: 'lead', 七杀: 'lead', 正印: 'learn', 偏印: 'learn', 食神: 'make', 伤官: 'make', 正财: 'deal', 偏财: 'deal', 比肩: 'self', 劫财: 'self' };
// what a year asks of your career, by the role that year's stem plays for you
const YEAR = {
  lead: 'A year to step up: take on responsibility, go for the promotion.',
  learn: 'A year to learn: a course, a certificate, a mentor.',
  make: 'A year to show your work: launch, publish, pitch. Go easy with the boss.',
  deal: 'A year for money moves: ask for the raise, start the side project.',
  self: 'A year to team up, and watch your spending. A job change may tempt you.',
};
// what moves under the year (its branch), so two years with the same stem still read differently
const UNDER = {
  lead: 'Underneath, rules and bosses weigh more than usual.',
  learn: 'Underneath, someone senior or a course has your back.',
  make: 'Underneath, ideas keep coming: write them down.',
  deal: 'Underneath, money and offers keep turning up.',
  self: 'Underneath, peers and rivals are all around you.',
};
const DECADE = {
  lead: 'Ten years of climbing: titles, teams and responsibility come to you.',
  learn: 'Ten years of building depth: skills, credentials and mentors.',
  make: 'Ten years of making your name with what you create.',
  deal: 'Ten years of earning: business, deals and your own income.',
  self: 'Ten years of going your own way: partners, your own thing.',
};
const MAIN = '癸己甲乙戊丙丁己庚辛戊壬'; // each branch's main stem, 子 to 亥
const HIDDEN = { 子: '癸', 丑: '己癸辛', 寅: '甲丙戊', 卯: '乙', 辰: '戊乙癸', 巳: '丙庚戊', 午: '丁己', 未: '己丁乙', 申: '庚壬戊', 酉: '辛', 戌: '戊辛丁', 亥: '壬甲' }; // main stem first
const gzOfYear = (y) => GAN[((y - 4) % 10 + 10) % 10] + ZHI[((y - 4) % 12 + 12) % 12];

export function career(ch, card) {
  const dm = ch.dm, el = EL5[GAN.indexOf(dm) >> 1];
  const xi = (ch.xi || []).map((i) => EL5[i]), ji = (ch.ji || []).map((i) => EL5[i]);
  const fields = xi.map((e, i) => ({ el: e, fit: [92, 84, 77][i] || 72 }));
  const pct0 = (e) => card?.force?.find((f) => WX[f.el] === e)?.pct ?? 0;
  const avoid = ji.filter((e) => !xi.includes(e)).sort((a, b) => pct0(b) - pct0(a))[0]; // the strongest of the ones that drain you
  // How you like to work: every stem in the chart but your own, the ones hidden in the branches too, each weighed.
  // A branch's stems share it 60/30/10 (70/30 for two); the month branch counts 1.5× (it sets the season, the strongest
  // place), a stem that shows on top and also hides below counts 1.3× (it is out in the open), and each one is scaled
  // by how much of its element you have (a role carried by a thin element is weak)
  const share = (g) => (card?.force?.find((f) => WX[f.el] === EL5[GAN.indexOf(g) >> 1])?.pct ?? 20) / 100;
  const tops = ch.pillars.map((gz) => gz?.[0]).filter(Boolean);
  const n = { lead: 0, learn: 0, make: 0, deal: 0, self: 0 };
  const add = (g, w) => { n[GROUP[shishen(dm, g)]] += w * (tops.includes(g) ? 1.3 : 1) * (0.5 + share(g) * 2.5); };
  ch.pillars.forEach((gz, i) => {
    if (!gz) return;
    if (i !== 2) add(gz[0], i === 1 ? 1.2 : 1);
    const hid = HIDDEN[gz[1]], part = [[1], [0.7, 0.3], [0.6, 0.3, 0.1]][hid.length - 1];
    [...hid].forEach((g, j) => add(g, part[j] * (i === 1 ? 1.5 : 1)));
  });
  const total = Object.values(n).reduce((a, b) => a + b, 0) || 1;
  // strong or gentle: a strong you wants roles that spend energy (leading, making, dealing); a gentle you wants ones that back you up
  const strong = !!card?.strong, helps = strong ? ['lead', 'make', 'deal'] : ['learn', 'self'];
  const styles = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 2).filter(([, v]) => v > 0).map(([k, v]) => ({ k, pct: Math.round((v / total) * 100), fits: helps.includes(k) }));
  // if neither of your two leanings is the kind that suits your strength, add the one of those you have most of
  if (!styles.some((x) => x.fits)) { const [k, v] = Object.entries(n).filter(([k]) => helps.includes(k)).sort((a, b) => b[1] - a[1])[0]; if (v > 0) styles.push({ k, pct: Math.round((v / total) * 100), fits: true, extra: true }); }
  // The years: the ten-year cycle you are in, then each year's stem (what comes to you) and branch (what moves under it).
  // A year is a tailwind or one to pace yourself from the three together; a year whose branch clashes your month branch
  // (your work base) or is your travelling horse is a year of change, a good one to switch jobs when the year is kind
  const val = (g) => ({ xi: 1, ji: -1 }[toneOf(ch, g)] || 0);
  const decadeOf = (y) => (ch.gender && ch.dayuns || []).find((d) => y >= d.startYear && y <= d.endYear);
  const mz = ch.pillars[1][1], HORSE = { 申: '寅', 子: '寅', 辰: '寅', 寅: '申', 午: '申', 戌: '申', 巳: '亥', 酉: '亥', 丑: '亥', 亥: '巳', 卯: '巳', 未: '巳' };
  const horse = new Set([HORSE[ch.pillars[0][1]], HORSE[ch.pillars[2][1]]]);
  const clash = (a, b) => Math.abs(ZHI.indexOf(a) - ZHI.indexOf(b)) === 6;
  const yearOf = (y) => {
    const gz = gzOfYear(y), dy = decadeOf(y), bm = MAIN[ZHI.indexOf(gz[1])];
    const score = val(gz[0]) + val(bm) * 0.7 + (dy ? val(dy.gz[0]) * 0.5 : 0);
    const move = clash(gz[1], mz) || horse.has(gz[1]);
    return { y, gz, k: GROUP[shishen(dm, gz[0])], kb: GROUP[shishen(dm, bm)], tone: score >= 0.7 ? 'xi' : score <= -0.7 ? 'ji' : 'neutral', score, move, dy };
  };
  const y0 = new Date().getFullYear();
  const years = [y0, y0 + 1, y0 + 2].map(yearOf);
  // the best year to change jobs in the next ten: a year of change, the kindest of them
  const ahead = Array.from({ length: 10 }, (_, i) => yearOf(y0 + i)).filter((x) => x.move);
  const jump = ahead.filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.y - b.y)[0] || null;
  const dy = decadeOf(y0);
  const decade = dy ? { from: dy.startYear, to: dy.endYear, k: GROUP[shishen(dm, dy.gz[0])], tone: toneOf(ch, dy.gz[0]) } : null;
  const pctOf = (e) => card?.force?.find((f) => WX[f.el] === e)?.pct ?? 0;
  fields.forEach((f) => { f.pct = pctOf(f.el); });
  styles.forEach((x) => { x.el = EL5[(EL5.indexOf(el) + STYLE_EL[x.k]) % 5]; });
  return { dm, el, type: TYPE[dm], fields, avoid, avoidPct: avoid ? pctOf(avoid) : 0, styles, strong, years, jump, decade, noGender: !ch.gender };
}

export async function pageCareer() {
  const v = $('#view');
  v.innerHTML = `<div class="page career"><div class="phead">${sigEyebrow()}<h1 class="h1">${t('Career Compass')}</h1></div><div id="crBody">${loading(380)}</div></div>`;
  let td; try { td = S.today && S.today.date === localDay() ? S.today : await data.today(localDay()); } catch (e) { if (here()) $('#crBody').innerHTML = failed(e.message); return; }
  if (!here()) return;
  S.today = td;
  const member = isMember();
  track('us_career_open', { member });
  if (S.me) store.set('sigSeen', { ...(store.get('sigSeen') || {}), career: `m${localDay().slice(0, 7)}` }); // the member card stops pointing here once you've been
  draw(career(td.chart, td.card), member);
  if (member) monthBox();
}
// this month at work, and the next one
let M = null;
async function monthBox() {
  const el = $('#crMon'); if (!el) return;
  try { M = await api('GET', 'month'); } catch (e) { if ($('#crMon')) $('#crMon').innerHTML = failed(e.message); return; }
  if (!$('#crMon')) return; if (!M.months) { $('#crMon').remove(); return; } drawMonth(Object.keys(M.months)[0]);
}
function drawMonth(ym) {
  const w = M.months[ym].work, today = localDay(), at = (d) => new Date(d + 'T12:00:00'), wd = (d, s = 'long') => at(d).toLocaleDateString(LOCALE, { weekday: s }), md = (d) => at(d).toLocaleDateString(LOCALE, zh ? { month: 'long', day: 'numeric' } : { month: 'short', day: 'numeric' });
  const span = new Intl.DateTimeFormat(LOCALE, { month: 'short', day: 'numeric' });
  const row = (x) => `<li class="${x.date < today ? 'past' : x.date === today ? 'now' : ''} k-${x.k}"><span class="cr-date"><b>${+x.date.slice(8)}</b><small>${wd(x.date, 'short')}</small></span><div><b>${t(DAY[x.k][0])}</b><p>${x.fit ? t(DAY[x.k][1]) : t('One of your stronger days this month.')}</p></div><em>${hourRange(x.hour)}</em></li>`;
  const slow = (x) => `<li class="slow${x.date < today ? ' past' : x.date === today ? ' now' : ''}"><span class="cr-date"><b>${+x.date.slice(8)}</b><small>${wd(x.date, 'short')}</small></span><div><b>${t('Go slow')}</b><p>${t('Leave the big talks and decisions for another day.')}</p></div></li>`;
  // what is still to come first, what is over last
  const days = [...w.days, ...(w.slow ? [{ k: 'slow', date: w.slow }] : [])].sort((a, b) => (a.date < today) - (b.date < today) || (a.date < b.date ? -1 : 1)).map((x) => (x.k === 'slow' ? slow(x) : row(x))).join('');
  $('#crMon').innerHTML = `<div class="cr-mh"><h2 class="h3">${t('Your month at work')}</h2><div class="cr-mt">${Object.keys(M.months).map((m) => `<button type="button" data-m="${m}" aria-pressed="${m === ym}">${MONTHS[+m.slice(5) - 1]}</button>`).join('')}</div></div>
    <p class="cr-mline tone-${w.tone}"><span class="cr-tone">${w.tone === 'xi' ? t('Tailwind') : w.tone === 'ji' ? t('Pace yourself') : t('Even month')}</span>${t(MONTH[w.k])}</p>
    <ul class="cr-days">${days}</ul>
    <h3 class="cr-wh">${t('Week by week')}</h3><ol class="cr-weeks">${[...w.weeks].sort((a, b) => (a.to < today) - (b.to < today)).map((x) => `<li class="${x.to < today ? 'past' : x.from <= today ? 'now' : ''}"><small>${x.to === x.from ? md(x.from) : zh ? `${md(x.from)}–${+x.to.slice(8)}日` : span.formatRange(at(x.from), at(x.to))}${x.from <= today && today <= x.to ? ` · ${t('this week')}` : ''}</small><div><b>${t(WEEK[x.k][0])}</b><p>${t(WEEK[x.k][1])}${x.from === x.to ? '' : ` <span>${t('Best on {day}', { day: wd(x.best) })}</span>`}</p></div></li>`).join('')}</ol>`;
  $$('#crMon [data-m]').forEach((b) => b.addEventListener('click', () => { buzz(4); track('us_career_month', { next: b.dataset.m !== Object.keys(M.months)[0] }); drawMonth(b.dataset.m); }));
}

function draw(c, member) {
  const box = $('#crBody'); if (!box) return;
  const [name, line, strengths, watch] = c.type, col = (e) => S.C.elements[e].color;
  // a leaning in words, not a number: your top one is your main leaning, then clear (a fifth or more of the weight) or potential
  const lvl = (x, i) => { const n = i === 0 ? 3 : x.pct >= 20 ? 2 : 1;
    return `<span class="cr-lvl l${n}"><i>${'●'.repeat(n)}${'○'.repeat(3 - n)}</i>${t(['Potential', 'Clear leaning', 'Main leaning'][n - 1])}</span>`; };
  const RANK = ['Fuels you most', 'Fuels you next', 'Also fuels you'];
  const field = (f, i) => `<div class="cr-field" style="--c:${col(f.el)}"><img src="${mascot(f.el)}" alt="" width="64" height="64">
      <div><p class="cr-fh"><span class="cr-rank">${i + 1}</span><b>${t(f.el)}</b><span class="cr-rk">${t(RANK[i] || RANK[2])}</span></p>
      <p class="cr-fwhy">${t(FIELD_WHY[f.el])}</p>
      <p class="cr-lab">${t('Fields')}</p><div class="cr-chips">${FIELD[f.el][0].map((x) => `<span>${t(x)}</span>`).join('')}</div>
      <p class="cr-lab">${t('Jobs')}</p><p class="cr-roles">${t(FIELD[f.el][1])}</p></div></div>`;
  const lede = `<p class="small cr-lede">${t('{list} are the elements that fuel you. Work in their fields keeps you in balance; the higher, the more it helps.', { list: c.fields.map((f) => t(f.el)).join(zh ? '、' : ', ') })}</p>`;
  const mon = `<section class="cr-sec cr-mon" id="crMon">${loading(260)}</section>`, first = member && leads('career'); // today is about work: this month comes before who you are
  const rest = `
    ${first ? '' : mon}
    <section class="cr-sec"><h2 class="h3">${t('Fields that suit you')}</h2>${lede}
      ${c.fields.map(field).join('')}
      ${c.avoid ? `<div class="cr-field cr-avoid" style="--c:${col(c.avoid)}"><img src="${mascot(c.avoid)}" alt="" width="64" height="64"><div><p class="cr-fh"><b>${t('Less suited')}</b><em class="cr-tag">${t(c.avoid)}</em></p>
        <p class="cr-fwhy">${c.avoidPct >= 25 ? t('Your {el} is already strong ({pct}% of your five). Working in its fields tips you further off balance: fine as a hobby or a side role.', { el: t(c.avoid), pct: c.avoidPct }) : t('{el} drains you: it uses up the energy you are short of. Its fields are fine as a hobby or a side role.', { el: t(c.avoid) })}</p><div class="cr-chips">${FIELD[c.avoid][0].slice(0, 3).map((x) => `<span>${t(x)}</span>`).join('')}</div></div></div>` : ''}
    </section>
    <section class="cr-sec"><h2 class="h3">${t('How you like to work')}</h2>
      <p class="small cr-lede">${c.strong ? t('Your natural leanings. You run strong, so the roles that put your energy to work bring out your best.') : t('Your natural leanings. You run gentle, so the roles that back you up bring out your best.')}</p>
      ${c.styles.map((s, i) => `<div class="cr-style${i ? '' : ' cr-first'}"><div class="cr-sh"><b>${t(STYLE[s.k][0])}</b>${s.fits ? `<span class="cr-fits">${s.extra ? t('Brings out your best') : t('Suits you')}</span>` : ''}${lvl(s, i)}</div><p>${t(STYLE[s.k][1])}</p>${i ? '' : `<p class="cr-swhy">${t('Why: {why}', { why: t(STYLE_WHY[s.k], { el: t(s.el) }) })}</p>`}</div>`).join('')}
    </section>
    <section class="cr-sec"><h2 class="h3">${t('The years ahead')}</h2>
      ${c.decade ? `<div class="cr-decade tone-${c.decade.tone}"><small>${t('Your ten years · {from}–{to}', { from: c.decade.from, to: c.decade.to })}</small><p>${t(DECADE[c.decade.k])}</p></div>`
        : c.noGender ? `<p class="small cr-lede">${t('Add your sex at birth in Settings to bring your ten-year cycle in.')}</p>` : ''}
      ${c.jump ? `<div class="cr-jump"><span class="cr-jump-y"><small>↗</small>${c.jump.y}</span><div><b>${t('Your best year to change jobs')}</b><p>${t('In your next ten years, {y} is the kindest year of change. That year shakes your work base, so new jobs, teams and offers turn up; and the year fuels you, so a move tends to go well.', { y: c.jump.y })}</p></div></div>` : ''}
      <div class="cr-years">${c.years.map((y, i) => `<div class="cr-year tone-${y.tone}${i ? '' : ' now'}${c.jump?.y === y.y ? ' jump' : ''}"><small>${y.y}${i ? '' : ` · ${t('this year')}`}</small><span class="cr-tone">${y.tone === 'xi' ? t('Tailwind') : y.tone === 'ji' ? t('Pace yourself') : t('Even year')}</span>${c.jump?.y === y.y ? `<span class="cr-move">${t('Best year to change jobs')}</span>` : y.move ? `<span class="cr-move">${t('Change year')}</span>` : ''}
        <p>${t(YEAR[y.k])}</p><p class="cr-under">${t(UNDER[y.kb])}${y.move && c.jump?.y !== y.y ? (zh ? '' : ' ') + (y.score > 0 ? t('Your work base shifts: a good year to move.') : t('Your work base shifts: if you move, plan it well.')) : ''}</p></div>`).join('')}</div>
    </section>`;
  const p = you();
  box.innerHTML = `${first ? mon : ''}<div class="cr-hero" style="--c:${col(c.el)}">${p ? `<img class="cr-pic" src="${art(p)}" alt="" width="1536" height="1024">` : ''}
      <div class="cr-hx"><p class="cr-eye">${p ? `${esc(signName(p))} · ` : ''}${t('Your talent type')}</p><h2>${t(name)}</h2><p class="cr-line">${t(line)}</p>
      <div class="cr-str">${strengths.map((s) => `<span>✦ ${t(s)}</span>`).join('')}</div><p class="cr-watch">${t('Watch out for: {x}', { x: t(watch) })}</p></div></div>
    ${member ? rest : plusHidden() ? `<section class="cr-sec"><h2 class="h3">${t('The field that suits you best')}</h2>${field(c.fields[0], 0)}</section>` : `<section class="cr-tease"><p class="cr-t-h">${t('Five more answers are waiting')}</p>
      <div class="cr-t-row"><span class="cr-t-y">${+localDay().slice(5, 7)}/?</span><div><b>${t('Which day this month should you present?')}</b><small>${t('Your days to present, to talk money, and to slow down')}</small></div><i class="cr-t-lock">${LOCK}</i></div>
      <div class="cr-t-row"><span class="cr-t-pics">${['Wood', 'Fire', 'Water'].map((e) => `<img src="${mascot(e)}" alt="" width="40" height="40">`).join('')}</span><div><b>${t('Which fields suit you best?')}</b><small>${t('Three fields, ranked, with jobs in each')}</small></div><i class="cr-t-lock">${LOCK}</i></div>
      <div class="cr-t-row"><span class="cr-t-q">?</span><div><b>${t('What kind of worker are you?')}</b><small>${t('Leader, expert, creator, dealmaker or independent')}</small></div><i class="cr-t-lock">${LOCK}</i></div>
      <div class="cr-t-row"><span class="cr-t-y">20??</span><div><b>${t('Which year should you change jobs?')}</b><small>${t('Your best year in the next ten')}</small></div><i class="cr-t-lock">${LOCK}</i></div>
      <div class="cr-t-row"><span class="cr-t-q">!</span><div><b>${t('Which fields drain you?')}</b><small>${t('The one to keep as a hobby')}</small></div><i class="cr-t-lock">${LOCK}</i></div>
      <a class="cr-t-go" href="#/plus" data-up="career">${t('Unlock with membership')}</a></section>`}
    <p class="hint">${t('For reflection and fun, based on traditional Chinese five-element ideas. Your choices are yours.')}</p>`;
}
