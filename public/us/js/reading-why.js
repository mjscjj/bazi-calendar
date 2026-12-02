import { esc, EL, WX, elOf, S, stemOf } from './core.js';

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
const positions = [[160,38],[276,122],[232,258],[88,258],[44,122]];
function link(a,b,kind,active=false) {
  const [x,y]=positions[a],[u,v]=positions[b],length=Math.hypot(u-x,v-y),pad=33;
  return `<line x1="${x+(u-x)*pad/length}" y1="${y+(v-y)*pad/length}" x2="${u-(u-x)*pad/length}" y2="${v-(v-y)*pad/length}" class="${kind}${active?' selected':''}" marker-end="url(#five-${kind})"/>`;
}
export function readingWhy(d, chart, me, dp) {
  const a=EL.indexOf(elOf(me)), b=EL.indexOf(elOf(dp)), delta=(b-a+5)%5;
  let source=a, target=b, kind='nourish';
  if(delta===2)kind='shape';
  if(delta===3){source=b;target=a;kind='shape';}
  if(delta===4){source=b;target=a;}
  const relationship=delta===0 ? `${EL[a]} meets ${EL[b]} · the same element` : `${EL[source]} ${kind==='shape'?'shapes':'nourishes'} ${EL[target]}`;
  const role=S.C.relationshipRoles[d.ssG];
  const samePolarity=stemOf(me).polarity===stemOf(dp).polarity;
  const tradition=key=>`${S.C.tenGods[key][1]} · ${key}`;
  const roleCard=(key,same)=>{const item=S.C.relationshipRoles[key];return `<article class="role-option ${key===d.ssG?'is-current':''}" data-role-key="${esc(key)}"><p class="label">${same?'Same':'Opposite'} yin–yang${key===d.ssG?' · This day’s role':''}</p><h5>${esc(item.title)}</h5><p class="hint">${esc(tradition(key))}</p><p>${esc(item.meaning)}</p></article>`;};
  const names=list=>list.map(i=>EL[i]).join(', ') || 'None';
  const total=d.breakdown;
  const raw=total?.raw, clamp=total ? total.final-total.raw : 0;
  return `<section class="reading-explainer"><h3>1. The day meets your nature</h3>
    <p class="hint">You stay ${esc(EL[a])}. This day brings ${esc(EL[b])}.</p>
    <div class="five-map"><svg viewBox="0 0 320 306" role="img" aria-label="${esc(relationship)}. Solid arrows nourish; dashed arrows shape.">
      <defs>${['nourish','shape'].map(k=>`<marker id="five-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${k==='shape'?'#b08063':'#68855d'}"/></marker>`).join('')}</defs>
      <g class="all-cycles">${EL.map((_,i)=>link(i,(i+1)%5,'nourish')+link(i,(i+2)%5,'shape')).join('')}</g>
      ${delta ? link(source,target,kind,true):''}
      ${EL.map((el,i)=>`<g class="five-node ${i===a||i===b?'active':''}" transform="translate(${positions[i]})"><circle r="29"/>${icon(i)}<text y="17">${el}</text>${i===a||i===b?`<text class="five-owner" y="44">${i===a&&i===b?'You + day':i===a?'You':'Day'}</text>`:''}</g>`).join('')}
    </svg></div><p class="five-caption">${esc(relationship)}</p>
    <label class="cycle-toggle"><input type="checkbox" class="show-cycles"> Show all relationships</label>
    <p class="hint">Solid → nourishes · Dashed ⇢ shapes / regulates. Neither means “good” or “bad” by itself.</p>
    <section class="current-role" data-current-role="${esc(d.ssG)}">
      <p class="label">This day’s role for you</p><h4>${esc(role.title)}</h4>
      <p class="hint">${esc(tradition(d.ssG))}</p>
      <p>You are <b>${esc(stemOf(me).polarity)} ${esc(EL[a])}</b>; this day is <b>${esc(stemOf(dp).polarity)} ${esc(EL[b])}</b>.</p>
      <ol class="role-steps"><li>${esc(relationship)}.</li><li>Your yin–yang expressions are <b>${samePolarity?'the same':'opposite'}</b>.</li><li>In BaZi, this combination is called <b>${esc(tradition(d.ssG))}</b>.</li></ol>
      <p>${esc(role.meaning)}</p><p class="role-prompt">Try reflecting: ${esc(role.prompt)}</p>
    </section>
    <details class="role-atlas"><summary>Explore all 10 roles</summary>
      <p>Five element relationships, each with two yin–yang expressions. “Same” means both Yin or both Yang; “opposite” means one of each.</p>
      <p>These are roles relative to your Day Master, not fixed personality types. Your core nature stays the same as the calendar day changes. A role alone does not determine whether points are added or subtracted.</p>
      ${S.C.relationshipRoleGroups.map(group=>`<section class="role-group"><h4>${esc(group.title)}</h4><div class="role-options">${roleCard(group.same,true)}${roleCard(group.opposite,false)}</div></section>`).join('')}
    </details>
    <h3>2. Why it helps or asks more of you</h3>
    <p>${chart.xiCustom ? 'Your chart uses your saved custom element preferences.' : `The model estimates ${Math.round(chart.selfPct*100)}% of your birth-chart element strength in your own element and the one that nourishes it. ${chart.strong ? 'At 50% or more, it favors elements that channel or balance that strength.' : 'Below 50%, it favors your own element and the one that nourishes it.'}`}</p>
    <div class="element-lists"><p><b>Supportive · adds points</b>${esc(names(chart.xi))}</p><p><b>Demanding · subtracts points</b>${esc(names(chart.ji))}</p></div>
    <p class="hint">${chart.noTime?'Birth time is unknown; this uses three birth pillars. ':''}A theme such as resources or creativity does not guarantee a positive score. This is a traditional reflection model, not a probability or prediction.</p>
    <h3>3. Your score, step by step</h3>
    ${total ? `<div class="score-ledger"><div class="ledger-row"><span>Starting score</span><b>${total.base}</b></div>${d.why.map(w=>`<div class="ledger-row" data-adjustment="${w.v}"><span>${esc(scoreReason(w))}</span><b class="${w.v>0?'up':'down'}">${w.v>0?'+':'−'}${Math.abs(w.v)}</b></div>`).join('')}
    <div class="ledger-row subtotal"><span>Subtotal</span><b>${raw}</b></div>${clamp?`<div class="ledger-row"><span>Range limit (${total.min}–${total.max})</span><b>${clamp>0?'+':'−'}${Math.abs(clamp)}</b></div>`:''}<div class="ledger-row total"><span>Final score</span><b>${total.final} / 100</b></div></div><p class="hint">Scores are limited to ${total.min}–${total.max}. ${clamp?'The range adjustment is shown above.':'No range adjustment was needed.'}</p>`:'<p class="hint">Reload this page to load the full score breakdown.</p>'}
    <details class="reading-terms"><summary>Portrait names</summary><p>Your birth portrait: ${esc(me.name)}. Day portrait: ${esc(dp.name)}.</p></details>
    <a class="hint" href="#/how">How Flow Day works</a></section>`;
}
