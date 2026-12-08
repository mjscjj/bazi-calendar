// The landing page markup. Pure (no DOM), so the server can send the very same page as the first paint of "/"
// and the browser only wires it up instead of swapping in different content.
const FEATURES = [
  ['Your sign', 'One of 60, with its own painting and character.', '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="4" r="2" fill="currentColor"/>'],
  ['Your day, read', 'Your energy, best hours and why — every day.', '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/>'],
  ['Your best days', 'Interview, first date, launch: see when.', '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 14l2 2 4-4"/>'],
  ['You & your people', 'Every pair of signs makes its own painting.', '<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>'],
];

// where a date (YYYY-MM-DD) falls in the 60-day cycle
export const cycleIndex = (s) => { const [y, m, d] = s.split('-').map(Number); return ((Math.floor(Date.UTC(y, m - 1, d) / 864e5) + 17) % 60 + 60) % 60; };

// C: content.json; t: today's sign
export function landingHtml(C, t) {
  return `
    <div class="page landing split">
      <div>
        <span class="chip kicker"><span class="dot" style="background:var(--fire)"></span>60 signs · one for every day</span>
        <h1 class="display">There are 60 kinds of days. <em>And 60 kinds of people.</em></h1>
        <p class="lede">An ancient calendar gives every day — and everyone — one of 60 signs. Find yours, then plan your days around it.</p>
        <form class="card ask" id="birthForm"><label class="label" for="bday" style="display:block;margin-bottom:8px">Your birthday</label>
          <div class="row"><button type="button" class="input pickfield empty" id="bday" data-v="">Select your birthday</button><button class="btn" type="submit">Find my portrait</button></div>
          <p class="err"></p><p class="hint">Free · no sign-up needed · <a href="#/signin">I have an account</a></p></form>
      </div>
      <div class="art hero"><img src="${t.natureArt}" alt="" width="720" height="720"><div class="tag"><span class="tagchip">Today · ${t.name}</span></div></div>
      <div class="more">
        <div class="sec features">${FEATURES.map(([h, p, ic]) => `<div class="feature"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">${ic}</svg></span><h3 class="h3">${h}</h3><p>${p}</p></div>`).join('')}</div>
        <div class="sec"><div class="sec-h"><h2 class="h3">All 60 signs</h2><a href="#/sixty">See all ›</a></div>
          <div class="strip"><div class="track">${[...C.pillars, ...C.pillars].map((x, i) => `<a href="#/sign/${x.slug}"${i >= 60 ? ' aria-hidden="true" tabindex="-1"' : ''}><img src="${x.natureArt}" alt="" loading="lazy" width="104" height="104"><span>${x.name}</span></a>`).join('')}</div></div></div>
      </div>
    </div>`;
}
