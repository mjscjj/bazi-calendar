// The way to My 2027 on Today, between the week's tea cups and today's card; apart from the page itself (year.js), so
// Today stays light. A card turns over by itself, showing a glowing question mark, then lies face
// down and waits. Once yours has been turned, a slim line with your own card sits below today's card instead (yearAgain),
// so it can be opened again. Both are gone when the year is no longer new; For You keeps its way in all year.
import { store, t, zh, reduced, track } from './core.js';

export const YEAR = 2027;
const SHOW = ['#6b2fa0', '#c2412f', '#1f7f73', '#c0367a', '#2f6fc2']; // the colors behind the question marks as the card turns; never a card, that would spoil the draw
// ten god (what yearSeen keeps) -> your card's picture and name; the same as CARDS in year.js
const MINE = { 比肩: ['ride', 'The Ride-or-Die'], 劫财: ['contender', 'The Contender'], 食神: ['foodie', 'The Foodie'], 伤官: ['headliner', 'The Headliner'], 偏财: ['explorer', 'The Adventurer'],
  正财: ['gardener', 'The Gardener'], 七杀: ['climber', 'The Climber'], 正官: ['captain', 'The Captain'], 偏印: ['nightowl', 'The Night Owl'], 正印: ['nester', 'The Nester'] };
const over = () => Date.now() > Date.parse(`${YEAR}-03-01`);
const back = `<span class="yi-back"><img src="art/year/s-lamb.webp" alt=""><em>${YEAR}</em></span>`;
const face = (c) => `<span class="yi-face" style="--q:${c}"><b>?</b></span>`;
export const yearCard = () => (store.get('yearSeen') || over() ? '' : `<a class="yr-in" id="yearIn" href="#/year?go=1" aria-label="${t('Will {y} be good to you?', { y: YEAR })}">
    <span class="yi-x"><small>${t('Will {y} be', { y: YEAR })}</small><b class="${zh ? 'z' : ''}">${t('good to you?')}</b><i>${t('Flip to find out')}</i></span>
    <span class="yi-deck" aria-hidden="true"><span class="yi-b l">${back}</span><span class="yi-b r">${back}</span><span class="yi-card" id="yiCard"><span>${back}</span><span></span></span></span></a>`);
export const yearAgain = () => { const m = !over() && MINE[store.get('yearSeen')]; return m ? `<a class="yr-again" id="yearAgain" href="#/year"><img src="art/year/s-${m[0]}.webp" alt="" width="44" height="64"><span><small>${t('My {y}', { y: YEAR })}</small><b>${t(m[1])}</b></span><i>${t('See it again')} ›</i></a>` : ''; };
export function playYear() {
  document.getElementById('yearAgain')?.addEventListener('click', () => track('us_year', { step: 'again' }));
  const el = document.getElementById('yearIn'); if (!el) return;
  el.addEventListener('click', () => track('us_year', { step: 'entry' }));
  if (reduced()) return;
  const card = document.getElementById('yiCard'), sides = card.children;
  let n = 0, turn = 0;
  const step = () => {
    if (!el.isConnected) return;
    if (document.hidden) { setTimeout(step, 1500); return; }
    const s = SHOW[n]; turn++; // the side coming up gets its picture before the card turns
    sides[turn % 2].innerHTML = s ? face(s) : back;
    card.style.transform = `rotateY(${turn * 180}deg)`;
    if (s) { n++; setTimeout(step, 1700); } else el.classList.add('rest'); // once through, then it rests: today's card is there to be read
  };
  setTimeout(step, 1100);
}
