// The landing page markup. Pure (no DOM), so the server can send the very same page as the first paint of "/"
// and the browser only wires it up instead of swapping in different content.
import { mid } from './artsize.js';
const FEATURES = [
  ['Your sign', 'One of 60, with its own painting and character.', '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="4" r="2" fill="currentColor"/>'],
  ['Your day, read', 'Your energy, best hours and why — every day.', '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>'],
  ['Your best days', 'Interview, first date, launch: see when.', '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 14l2 2 4-4"/>'],
  ['You & your people', 'Every pair of signs makes its own painting.', '<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>'],
];

// where a date (YYYY-MM-DD) falls in the 60-day cycle
export const cycleIndex = (s) => { const [y, m, d] = s.split('-').map(Number); return ((Math.floor(Date.UTC(y, m - 1, d) / 864e5) + 17) % 60 + 60) % 60; };

// C: content.json; today: today's sign; t: the translator (the server leaves it out and gets English).
// Kept as a parameter so this file stays pure: i18n.js reads window/localStorage.
// appStore: the iPhone app's App Store link on the copy of the site the app belongs to (not shown inside the app)
export function landingHtml(C, today, t = (s) => s, appStore = null) {
  return `
    <div class="page landing split">
      <div>
        <span class="chip kicker"><span class="dot" style="background:var(--fire)"></span>${t('60 signs · one for every day')}</span>
        <h1 class="display">${t('There are 60 kinds of days.')} <em>${t('And 60 kinds of people.')}</em></h1>
        <p class="lede">${t('Flow Day is a daily calendar and planner built on an ancient cycle of 60 signs: one for every day, one for everyone. Find yours, then plan your days around it.')}</p>
        <form class="card ask" id="birthForm"><label class="label" for="bday" style="display:block;margin-bottom:8px">${t('Your birthday')}</label>
          <div class="row"><button type="button" class="input pickfield empty" id="bday" data-v="">${t('Select your birthday')}</button><button class="btn" type="submit">${t('Find my portrait')}</button></div>
          <p class="err"></p><p class="hint">${t('Free · see your portrait without signing up')} · <a href="#/signin">${t('I have an account')}</a></p></form>
        ${appStore ? `<a class="ld-app" id="ldApp" href="${appStore}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9s-1.8-.8-3-.8c-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6s-2.5-1-2.5-3.8zM14.1 5.8c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.9 1 .1 2.1-.5 2.7-1.3z"/></svg>${t('Get the iPhone app')}</a>` : ''}
      </div>
      <div class="art hero"><img src="${mid(today.natureArt)}" alt="" width="720" height="720"><div class="tag"><span class="tagchip">${t('Today')} · ${today.name}</span></div></div>
      <div class="more">
        <div class="sec about"><h2 class="h3">${t('What is Flow Day?')}</h2><p>${t('Flow Day reads each day for you: its energy, your best hours and what it suits. Use it to choose dates, write plans, track your mood and see how you match with friends. See your portrait and today’s score without an account. A free account opens your full day, your month and your chart, and saves your plans.')}</p></div>
        <div class="sec features">${FEATURES.map(([h, p, ic]) => `<div class="feature"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">${ic}</svg></span><h3 class="h3">${t(h)}</h3><p>${t(p)}</p></div>`).join('')}</div>
        <div class="sec"><div class="sec-h"><h2 class="h3">${t('All 60 signs')}</h2><a href="#/sixty">${t('See all ›')}</a></div>
          <div class="strip"><div class="track">${[...C.pillars, ...C.pillars].map((x, i) => `<a href="#/sign/${x.slug}"${i >= 60 ? ' aria-hidden="true" tabindex="-1"' : ''}><img data-src="${mid(x.natureArt)}" alt="" loading="lazy" width="104" height="104"><span>${x.name}</span></a>`).join('')}</div></div></div>
      </div>
    </div>`;
}
