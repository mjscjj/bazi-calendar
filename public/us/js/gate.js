// What a guest sees before signing up: the portrait, today's score and focus. The rest of the day, the month and the
// chart is named, with its place kept, and opens with a free account. In the iPhone app all of today is open (dayShut):
// the App Store asks that an app is of use without an account. Its review notes say what is open; change them together.
import { $, $$, esc, S, t, you, art, signName, elOf, track, buzz, iosApp } from './core.js';
import { mid } from './artsize.js';
import { needAccount } from './onboard.js';

export const gated = () => !S.me && !!S.guest;
export const dayShut = () => gated() && !iosApp();
export const LOCK = '<svg class="lk-i" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9.5" rx="3"/><path d="M8.2 11V8a3.8 3.8 0 0 1 7.6 0v3"/></svg>';

// items: [picture, label, question]
export function joinCard({ at, title, items, cta }) {
  const p = you();
  return `<section class="join" data-join="${at}">
    <div class="jn-head"><span class="jn-face"><img src="${mid(art(p))}" alt=""><i>${LOCK}</i></span><div><p class="label">${esc(signName(p))}</p><h2>${title}</h2></div></div>
    <div class="jn-grid">${items.map(([src, label, q]) => `<button type="button" data-open><img src="${src}" alt="" width="46" height="46"><b>${label}</b><span>${q}</span><em>${LOCK}</em></button>`).join('')}</div>
    <button type="button" class="btn block jn-go" data-open>${cta || t('Open it all, free')}</button>
    <p class="jn-foot">${t('Free account, no card needed.')} <a href="#/signin">${t('I have an account')}</a></p></section>`;
}
export function wireJoin(box, why, next = 'today') {
  $$('[data-open]', box).forEach((b) => b.addEventListener('click', () => { buzz(6); openGate(b.closest('[data-join]')?.dataset.join || 'tap', why, next); }));
}
export function openGate(at, why, next = 'today') { track('us_gate', { at }); needAccount(why, next); }
