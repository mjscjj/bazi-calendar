import { esc, EL, WX, elOf, S, GAN, shishen } from './core.js';

// Translate every scored row; never filter or truncate the server's ledger.
export function scoreReason(w) {
  const t = w.t || '', m = t.match(/^日([干支]).（(.)）为/);
  if (m) return `${m[1] === '干' ? 'Day’s main element' : 'Day’s underlying element'} · ${WX[m[2]]}. ${w.v > 0 ? 'On your chart’s supportive list, so it adds points.' : 'On your chart’s demanding list, so it subtracts points.'}`;
  if (/合日主/.test(t)) return 'Day stem pairing · the day’s stem forms a traditional pairing with your Day Master.';
  const slot = { 年: 'birth year', 月: 'birth month', 日: 'birth day', 时: 'birth hour' }[t.match(/原局(.)支/)?.[1]];
  if (slot) {
    if (/冲/.test(t)) return `Clash with your ${slot} · ${w.v > 0 ? 'this rule disrupts an element on your demanding list, adding points.' : 'this rule adds pressure to your chart, subtracting points.'}`;
    if (/六合|半合/.test(t)) return `Harmony with your ${slot} · a traditional branch pairing adds points.`;
    return `Friction with your ${slot} · a traditional branch tension subtracts points.`;
  }
  if (/流年太岁/.test(t)) return 'Calendar-year clash · the day’s branch opposes the current year’s branch.';
  if (/贵人/.test(t)) return 'Support marker · a traditional helper-day rule adds points.';
  if (/文昌/.test(t)) return 'Learning marker · a traditional study-and-writing rule adds points.';
  if (/^流月/.test(t)) return 'Month background · the month’s two elements are each weighted by your supportive and demanding lists.';
  if (/^流年/.test(t)) return 'Year background · the year’s two elements are weighted by your supportive and demanding lists.';
  if (/^大运/.test(t)) return 'Long-term cycle · this chart cycle’s elements are weighted by your supportive and demanding lists.';
  return 'Additional chart adjustment · included in the full score.';
}
const elementIcons = [
  '<path d="M0 6V-9M0-2C-17-1-15-16-2-10M0 2C16 1 16-13 3-8" fill="#9ab47d" stroke="#68855d" stroke-width="2"/>',
  '<path d="M0-19C7-10 3-8 8-5L12-10C24 13-24 17-13-4L-6 1C-8-8 1-9 0-19" fill="#f2b56c" stroke="#ce8852" stroke-width="1.5"/>',
  '<path d="M-18 8L-9-13Q-5-18 0-9L5-14L19 8Z" fill="#d9b78f" stroke="#b08c63" stroke-width="1.5"/>',
  '<path d="M-16-5L-7-15H8L17-5L0 13Z" fill="#c8d2d3" stroke="#87999d" stroke-width="1.5"/><path d="M-16-5H17M-7-15L0 13L8-15" fill="none" stroke="#a1b1b4"/>',
  '<path d="M0-19C-5-10-15-3-13 5C-10 20 14 17 14 4C14-5 4-12 0-19Z" fill="#a6cfdc" stroke="#6d9fb4" stroke-width="1.5"/>'
];
const icon = i => `<g transform="translate(0,-7)">${elementIcons[i]}<circle cx="-4" cy="0" r="1.2" fill="#625245"/><circle cx="4" cy="0" r="1.2" fill="#625245"/><path d="M-2 4Q0 6 2 4" fill="none" stroke="#625245" stroke-width="1"/></g>`;
const positions = [[250,75],[390,240],[370,450],[130,450],[110,240]];
function link(a,b,kind,active=false) {
  const [x,y]=positions[a],[u,v]=positions[b],length=Math.hypot(u-x,v-y),pad=Math.min(110/(Math.abs(u-x)/length),82/(Math.abs(v-y)/length))+4;
  return `<line x1="${x+(u-x)*pad/length}" y1="${y+(v-y)*pad/length}" x2="${u-(u-x)*pad/length}" y2="${v-(v-y)*pad/length}" class="${kind}${active?' selected':''}" marker-end="url(#five-${kind})"/>`;
}
// Why: (1) how today's stem relates to your Day Master — the Ten God and whether it supports or draws on you —
// (plain English only: the US edition shows no traditional Ten God names or Chinese characters here)
// with your Day Master's ten relationships to every element; (2) how today's score is built, line by line.
const GROUP_FEEL=[
  ['Stands with you','peer support · same element'],
  ['Draws on you','you give your energy out'],
  ['Takes your effort','you work on it'],
  ['Puts pressure on you','structure and discipline'],
  ['Supports you','feeds your energy']
];
// one short line per scored rule for the build-up; scoreReason keeps the long wording
export function shortReason(w) {
  const t = w.t || '', m = t.match(/^日([干支]).（(.)）为/);
  if (m) return `Today’s ${m[1] === '干' ? 'main' : 'underlying'} energy is ${WX[m[2]]} · ${w.v > 0 ? 'one your chart favors' : 'one your chart finds demanding'}`;
  if (/合日主/.test(t)) return 'A classic match with your birth energy';
  const slot = { 年: 'birth year', 月: 'birth month', 日: 'birth day', 时: 'birth hour' }[t.match(/原局(.)支/)?.[1]];
  if (slot) return /冲/.test(t) ? `Clash with your ${slot}` : /六合|半合/.test(t) ? `Harmony with your ${slot}` : `Friction with your ${slot}`;
  if (/流年太岁/.test(t)) return 'Tension with this year’s energy';
  if (/贵人/.test(t)) return 'Helper-day marker';
  if (/文昌/.test(t)) return 'Learning-day marker';
  if (/^流月/.test(t)) return 'This month’s elements';
  if (/^流年/.test(t)) return 'This year’s elements';
  if (/^大运/.test(t)) return 'Your ten-year cycle';
  return 'Other chart adjustment';
}
// the score build-up in groups, largest influence first: today's elements, today × your birth chart, month, year,
// ten-year cycle, lucky markers. Every engine rule lands in exactly one group, so the subtotals add up to the score.
const sign=v=>v>0?`+${v}`:v<0?`−${Math.abs(v)}`:'0';
const GROUPS=[
  ['day','Today’s elements'],['chart','Today × your birth chart'],['month','This month’s elements'],
  ['year','This year'],['decade','Your 10-year cycle'],['marker','Lucky markers'],['other','Other']
];
function groupOf(t) {
  if (/合日主|原局/.test(t)) return 'chart';
  if (/太岁|^流年/.test(t)) return 'year';
  if (/^日[干支]/.test(t)) return 'day';
  if (/^流月/.test(t)) return 'month';
  if (/^大运/.test(t)) return 'decade';
  if (/贵人|文昌/.test(t)) return 'marker';
  return 'other';
}
function scoreGroups(why) {
  return GROUPS.map(([key,label])=>{
    const rows=why.filter(w=>groupOf(w.t||'')===key);
    if(!rows.length) return null;
    const v=rows.reduce((n,w)=>n+w.v,0);
    let sub='';
    if(key==='day') sub=rows.map(w=>WX[(w.t.match(/（(.)）/)||[])[1]]).filter(Boolean).join(', ');
    if(key==='chart'){const c=k=>rows.filter(w=>k.test(w.t)).length, n=[[c(/合/),'match','matches'],[c(/冲/),'clash','clashes'],[c(/刑|害/),'friction','frictions']].filter(x=>x[0]);sub=n.map(([k,o,m])=>`${k} ${k>1?m:o}`).join(', ');}
    if(key==='year') sub=[rows.some(w=>/^流年/.test(w.t))&&'elements',rows.some(w=>/太岁/.test(w.t))&&'tension'].filter(Boolean).join(' & ');
    return {key,label,sub,v,rows};
  }).filter(Boolean);
}
const POL={Yang:'bold (yang)',Yin:'gentle (yin)'};
const stemInfo=cn=>Object.values(S.C.stems).find(x=>x.cn===cn);
export function readingWhy(d, chart, me, dp, today = true) {
  const a=EL.indexOf(elOf(me)), b=EL.indexOf(elOf(dp)), g=(b-a+5)%5;
  const ds=stemInfo(d.gz[0]), ms=stemInfo(chart.dm);
  const role=S.C.relationshipRoles[d.ssG];
  const rel=[`${EL[a]} meets ${EL[a]}`,`${EL[a]} nourishes ${EL[b]}`,`${EL[a]} shapes ${EL[b]}`,`${EL[b]} shapes ${EL[a]}`,`${EL[b]} nourishes ${EL[a]}`][g];
  const same=GAN.indexOf(d.gz[0])%2===GAN.indexOf(chart.dm)%2;
  const names=list=>list.map(i=>EL[i]).join(', ') || 'none';
  const row=k=>{const i=(a+k)%5;return `<div class="tg-row${k===g?' is-day':''}"><div class="tg-el"><svg viewBox="-23 -30 46 48" aria-hidden="true">${icon(i)}</svg><span><b>${EL[i]}</b><small>${esc(GROUP_FEEL[k][0])}</small></span></div>${[0,1].map(p=>{const stem=GAN[i*2+p],key=shishen(chart.dm,stem);return `<button type="button" class="map-role${key===d.ssG?' is-current':''}" data-map-stem="${stem}" data-role-key="${key}" aria-pressed="${key===d.ssG}" aria-controls="selected-role"><span>${p?'Yin':'Yang'}${key===d.ssG?' · today':''}</span><b>${esc(S.C.relationshipRoles[key].short)}</b></button>`;}).join('')}</div>`;};
  const total=d.breakdown, raw=total?.raw, clamp=total ? total.final-total.raw : 0;
  return `<section class="reading-explainer">
    <h3>1. ${today?'Today’s':'This day’s'} ${EL[b]} brings ${esc(role.short)} to your ${EL[a]}</h3>
    <div class="tg-hero">
      <p>${today?'Today':'This day'} is <b>${esc(dp.name)}</b>, a ${EL[b]} day. You are <b>${esc(me.name)}</b>, a ${EL[a]} nature.</p>
      <ol class="role-steps"><li><b>${esc(rel)}</b>: it ${esc(GROUP_FEEL[g][0].toLowerCase())} (${esc(GROUP_FEEL[g][1])}).</li><li>${esc(dp.name)} is the ${POL[ds.polarity]} kind of ${EL[b]}; ${esc(me.name)} is the ${POL[ms.polarity]} kind of ${EL[a]}. ${same?'The same style makes it the stronger, more intense':'Opposite styles make it the gentler, steadier'} kind: <b>${esc(role.short)}</b>.</li></ol>
      <p class="tg-meaning">${esc(role.meaning)}</p>
    </div>
    <details class="tg-map"><summary>Your ${EL[a]}’s ten relationships</summary>
      <p class="hint">How every element relates to you. Tap a role to read it; today’s is marked.</p>
      <div class="tg-table">${[4,0,1,2,3].map(row).join('')}</div>
      <section class="current-role" id="selected-role" aria-live="polite" hidden></section>
    </details>
    <h3>2. Why ${total ? total.final : d.score} today</h3>
    <p>${chart.xiCustom ? 'Your chart uses your saved element preferences: ' : 'Your birth chart '}favors <b>${esc(names(chart.xi))}</b> (they add points) and finds <b>${esc(names(chart.ji))}</b> demanding (they subtract points). Today’s ${EL[b]} is ${chart.xi.includes(b)?'on your favored list':chart.ji.includes(b)?'on your demanding list':'neutral for you'}.</p>
    ${total ? `<div class="score-ledger"><div class="ledger-row"><span>Everyone starts at</span><b>${total.base}</b></div>
    ${scoreGroups(d.why).map(g=>`<details class="ledger-group"><summary><span><b>${esc(g.label)}</b>${g.sub?`<small>${esc(g.sub)}</small>`:''}</span><b class="${g.v>0?'up':g.v<0?'down':''}">${sign(g.v)}</b></summary>${g.rows.map(w=>`<div class="ledger-row" data-adjustment="${w.v}"><span>${esc(shortReason(w))}</span><b class="${w.v>0?'up':'down'}">${sign(w.v)}</b></div>`).join('')}</details>`).join('')}
    ${clamp?`<div class="ledger-row"><span>Range limit (${total.min}–${total.max})</span><b>${sign(clamp)}</b></div>`:''}<div class="ledger-row total"><span>Today’s score</span><b>${total.final}</b></div></div>`:'<p class="hint">Reload this page to load the full score breakdown.</p>'}
    <p class="hint">${chart.noTime?'Birth time unknown, so three birth pillars are used. ':''}A traditional reflection model, not a prediction. <a href="#/how">How Flow Day works</a></p></section>`;
}

function roleDetail(dm, stem, current) {
  const key=shishen(dm,stem), item=S.C.relationshipRoles[key], a=GAN.indexOf(dm), b=GAN.indexOf(stem), delta=((b>>1)-(a>>1)+5)%5;
  const me=`${a%2?'Yin':'Yang'} ${EL[a>>1]}`, other=`${b%2?'Yin':'Yang'} ${EL[b>>1]}`;
  const relations=[`${EL[a>>1]} and ${EL[b>>1]} are the same element`,`${EL[a>>1]} nourishes ${EL[b>>1]}`,`${EL[a>>1]} shapes ${EL[b>>1]}`,`${EL[b>>1]} shapes ${EL[a>>1]}`,`${EL[b>>1]} nourishes ${EL[a>>1]}`];
  return `<p class="label">${key===current?'This day’s role for you':'Exploring another role'}</p><h4>${esc(item.title)}</h4><p>Your <b>${me}</b> meets <b>${other}</b>.</p><ol class="role-steps"><li>${relations[delta]}.</li><li>The yin–yang expressions are <b>${a%2===b%2?'the same':'opposite'}</b>.</li><li>Together that makes <b>${esc(item.short)}</b>.</li></ol><p>${esc(item.meaning)}</p><p class="role-prompt">Try reflecting: ${esc(item.prompt)}</p>${key!==current?'<button type="button" class="why-btn return-day-role">Back to this day’s role</button>':''}`;
}
export function bindRoleMap(root, chart, d) {
  const panel=root.querySelector('#selected-role');
  function select(stem) {
    panel.hidden=false; panel.innerHTML=roleDetail(chart.dm,stem,d.ssG);
    panel.dataset.selectedRole=shishen(chart.dm,stem);
    root.querySelectorAll('[data-map-stem]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mapStem===stem)));
    panel.querySelector('.return-day-role')?.addEventListener('click',()=>select(d.gz[0]));
  }
  root.querySelectorAll('[data-map-stem]').forEach(btn=>btn.addEventListener('click',()=>{
    select(btn.dataset.mapStem);
    panel.scrollIntoView({behavior:'instant',block:'nearest'});
  }));
}
