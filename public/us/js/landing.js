// The landing page markup. Pure (no DOM), so the server can send the very same page as the first paint of "/"
// and the browser only wires it up instead of swapping in different content.
import { mid } from './artsize.js';
// what people come with, and what Flow Day has for it (only things everyone can open)
const MOMENTS = [
  ['luck/oracle-tube.webp', 'Can’t decide?', 'Draw a fortune stick.'],
  ['luck/clover-full.webp', 'Big day coming up?', 'Pick your lucky day.'],
  ['luck/el-fire.webp', 'Curious who you are?', 'Find your five elements.'],
  ['luck/sig-match.webp', 'Thinking of someone?', 'See how you two match.'],
  ['luck/sig-home.webp', 'Want a fresh start?', 'Feng shui your home.'],
  ['luck/sig-career.webp', 'What’s next year like?', 'See the year ahead for you.'],
];

// where a date (YYYY-MM-DD) falls in the 60-day cycle
export const cycleIndex = (s) => { const [y, m, d] = s.split('-').map(Number); return ((Math.floor(Date.UTC(y, m - 1, d) / 864e5) + 17) % 60 + 60) % 60; };

// C: content.json; today: today's sign; t: the translator (the server leaves it out and gets English).
// what you get, and an example of the calendar (the days are made up, and it says so)
const GETS = [['luck/clover-full.webp', 'Your lucky days'], ['energy/cup-full.webp', 'Best hours, daily'], ['luck/lucky-pouch.webp', 'Luck tips for you']];
const LUCKY = { 3: 'lucky', 5: 'easy', 8: 'lucky', 10: 'easy', 12: 'lucky' };
// The draw for the new year (year.js), for people who have never been here: the little sheep holds a card nobody has turned.
// Same year and same last day as Today's banner (yearcard.js, which can't be imported here: it needs a browser).
export const DRAW = { year: 2027, until: '2027-03-01' };
const draw = (t) => (Date.now() > Date.parse(DRAW.until) ? '' : `<div class="ld-draw"><a class="yr-in" id="ldDraw" href="#/year" aria-label="${t('Will {y} be good to you?', { y: DRAW.year })}">
          <span class="yi-x"><small>${t('Will {y} be', { y: DRAW.year })}</small><b>${t('good to you?')}</b><i>${t('Flip to find out')}</i></span><span></span></a>
          <span class="ld-deck" aria-hidden="true"><span class="yi-face s l"></span><span class="yi-face s r"></span><span class="yi-face"><b>?</b></span><img src="art/year/peek.webp" alt="" width="556" height="530"></span></div>`);
// Kept as a parameter so this file stays pure: i18n.js reads window/localStorage.
// appStore: the iPhone app's App Store link on the copy of the site the app belongs to (not shown inside the app)
export function landingHtml(C, today, t = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m) : s), appStore = null) {
  return `
    <div class="page landing split">
      <div>
        <span class="chip kicker"><span class="dot" style="background:var(--fire)"></span>${t('From your Chinese birth chart')}</span>
        <h1 class="display">${t('Your own guide')} <em>${t('to Chinese luck.')}</em></h1>
        <p class="lede">${t('Enter your birthday. Flow Day turns your Chinese birth chart into a daily calendar and planner: your lucky days, your best hours and what to do with them.')}</p>
        ${draw(t)}
        <form class="card ask" id="birthForm"><label class="label" for="bday" style="display:block;margin-bottom:8px">${t('Your birthday')}</label>
          <div class="row"><button type="button" class="input pickfield empty" id="bday" data-v="">${t('Select your birthday')}</button><button class="btn" type="submit">${t('Get my lucky calendar')}</button></div>
          <p class="err"></p><p class="hint">${t('Free · see today’s without signing up')} · <a href="#/signin">${t('I have an account')}</a></p></form>
        <ul class="ld-gets">${GETS.map(([img, k]) => `<li><img src="art/${img}" alt="" width="44" height="44"><span>${t(k)}</span></li>`).join('')}</ul>
        ${appStore ? `<a class="ld-app" id="ldApp" href="${appStore}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9s-1.8-.8-3-.8c-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.8zM14.1 5.8c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.9 1 .1 2.1-.5 2.7-1.3z"/></svg>${t('Get the iPhone app')}</a>` : ''}
      </div>
      <div class="art hero ld-cal">
        <div class="ldc-pic"><img src="${mid(today.natureArt)}" alt="" width="720" height="480"><div class="tag"><span class="tagchip">${t('Today')} · ${today.name}</span></div></div>
        <div class="ldc-h"><b>${t('Your lucky calendar')}</b><small>${t('Example')}</small></div>
        <div class="ldc-grid" aria-hidden="true">${Array.from({ length: 14 }, (_, n) => `<span${LUCKY[n + 1] ? ` class="${LUCKY[n + 1]}"` : ''}>${n + 1}</span>`).join('')}</div>
        <p class="ldc-tip lucky"><i></i><span><b>${t('Lucky day')}</b> ${t('Ask for the raise, sign, meet someone new.')}</span></p>
        <p class="ldc-tip easy"><i></i><span><b>${t('Easy day')}</b> ${t('Slow down, tidy up, sleep early.')}</span></p>
      </div>
      <div class="more">
        <div class="sec about"><h2 class="h3">${t('What is Flow Day?')}</h2><p>${t('Flow Day reads each day for you: its energy, your best hours and what it suits. Use it to choose dates, write plans, track your mood and see how you match with friends. See your portrait and today’s score without an account. A free account opens your full day, your month and your chart, and saves your plans.')}</p></div>
        <div class="sec"><h2 class="h3">${t('A little luck for every moment')}</h2><div class="ld-moments">${MOMENTS.map(([img, q, a]) => `<div><img src="art/${img}" alt="" width="52" height="52" loading="lazy"><p>${t(q)}</p><b>${t(a)}</b></div>`).join('')}</div></div>
        <div class="sec"><div class="sec-h"><h2 class="h3">${t('All 60 signs')}</h2><a href="#/sixty">${t('See all ›')}</a></div>
          <div class="strip"><div class="track">${[...C.pillars, ...C.pillars].map((x, i) => `<a href="#/sign/${x.slug}"${i >= 60 ? ' aria-hidden="true" tabindex="-1"' : ''}><img data-src="${mid(x.natureArt)}" alt="" loading="lazy" width="104" height="104"><span>${x.name}</span></a>`).join('')}</div></div></div>
      </div>
    </div>`;
}
