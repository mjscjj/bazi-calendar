// Flow Day — entry and routing. Same backend and features as the Chinese edition (流日历), in English.
// Tabs: Today / Calendar / Oracle / Friends; You and Settings open from the avatar. Without an account the app still
// works on a birthday kept on this phone; saving things asks for a free account.
import { $, $$, S, api, track, closeSheet, pillarOf, byGz, art, store, you, esc, toast, hzWords } from './js/core.js';
import { pageLanding, pageReveal, pageSignin, pageInvite, pageReset, pageNeedBirth } from './js/onboard.js';
import { pageToday } from './js/today.js';
import { pageCalendar } from './js/calendar.js';
import { pageMe, pageCollection, pageSign, pageSixty, applyTheme, pageLegal, pageHow, pageRecap, pageLockscreen } from './js/me.js';
import { pageFriends, pagePair } from './js/friends.js';
import { pageSettings } from './js/settings.js';
import { pageOracle } from './js/oracle.js';
import { t, lang, chosen, loadLang, save as saveLang } from './js/i18n.js';
import { langSheet, langShort } from './js/langs.js';

applyTheme();
const view = $('#view');

// The account keeps the language: a saved account choice wins (and is remembered in this browser);
// an account without one takes the language chosen here. Returns true when the page must reload.
function syncLang(acct) {
  if (acct && acct !== lang) {
    saveLang(acct);
    let stuck = false; try { stuck = localStorage.getItem('fd.lang') === acct; } catch {}
    if (stuck) { location.reload(); return true; } // a browser that can't store it stays as it is instead of reloading forever
  }
  if (!acct && chosen()) api('PUT', 'me/settings', { lang }).catch(() => {});
  return false;
}
// who is looking. Called after content.json is loaded; clears the previous person's cached day.
async function loadMe() {
  S.today = null; S.noBirth = false; S.guest = null;
  try {
    const m = await api('GET', 'me');
    S.oauth = m.oauth || [];
    const date = m.user?.birth?.date;
    if (m.user && !date) { S.me = null; S.noBirth = true; return; }
    S.me = date ? { ...m, p: pillarOf(date) } : null;
    if (m.user && syncLang(m.user.lang)) return 'reload';
    // the real day pillar can differ from the date when birth time and place move it past midnight (true solar time)
    if (S.me && m.user.birth.time) { try { const { card } = await api('GET', 'me/card'); S.me.p = byGz(card.pillar.gz) || S.me.p; } catch {} }
  } catch { S.me = null; }
  if (!S.me) { const g = store.get('guest'); if (g?.gz && byGz(g.gz)) S.guest = { ...g, p: byGz(g.gz) }; }
}

const APP = ['today', 'calendar', 'pick', 'oracle', 'luck', 'friends', 'me', 'settings']; // a birthday is enough
const ACCOUNT = ['collection', 'recap', 'lockscreen']; // these keep things, so they need an account
const NO_TABS = ['home', 'reveal', 'signin', 'i', 'reset', 'needbirth'];
const WITH_FOOT = ['home', 'terms', 'privacy', 'sign', 'sixty', 'how'];
let lastPath = '', firstRender = false;
function render() {
  const h = location.hash.replace(/^#/, '') || '/', [path, qs] = h.split('?'), parts = path.split('/').filter(Boolean), q = new URLSearchParams(qs || '');
  closeSheet();
  document.querySelectorAll('.theater').forEach((x) => x.remove());
  const reveal = q.get('r') === '1' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let page = parts[0] || (you() ? 'today' : 'home');
  // a shared link into the app (e.g. #/calendar?t=…) opened by someone with no birthday yet: remember it, show the landing,
  // and go there once they have a birthday (they arrive on Today after the reveal)
  if (!firstRender && APP.includes(page) && !you() && parts[0] && page !== 'today' && /[?&](utm_source|src)=/.test(location.search)) store.set('after', { h, at: Date.now() });
  firstRender = true; // only the page a shared link opened with counts, not pages tapped later
  const after = you() && page === 'today' && store.get('after');
  if (after) { store.del('after'); if (Date.now() - after.at < 86400000) { location.hash = '#' + after.h; return; } }
  if (S.noBirth && !['terms', 'privacy'].includes(page)) page = 'needbirth';
  else if (APP.includes(page) && !you()) page = 'home';
  else if (ACCOUNT.includes(page) && !S.me) page = you() ? 'me' : 'home';
  let code = parts[1] || '';
  try { code = decodeURIComponent(code); } catch {}
  if (page === 'today') pageToday(q.get('d'));
  else if (page === 'calendar' || page === 'pick') { page = 'calendar'; pageCalendar(q.get('t')); }
  else if (page === 'friends') pageFriends();
  else if (page === 'oracle' || page === 'luck') { page = 'oracle'; pageOracle(q.get('tab')); }
  else if (page === 'recap') pageRecap(q.get('m'));
  else if (page === 'lockscreen') pageLockscreen();
  else if (page === 'me') pageMe();
  else if (page === 'settings') pageSettings();
  else if (page === 'collection') pageCollection();
  else if (page === 'reveal') pageReveal();
  else if (page === 'signin') pageSignin();
  else if (page === 'reset' && parts[1]) pageReset(parts[1]);
  else if (page === 'terms' || page === 'privacy') pageLegal(page);
  else if (page === 'how') pageHow();
  else if (page === 'i' && parts[1]) pageInvite(parts[1]);
  else if (page === 'pair' && parts[1]) pagePair(code, reveal);
  else if (page === 'needbirth') pageNeedBirth();
  else if (page === 'sign' && parts[1]) pageSign(parts[1], reveal);
  else if (page === 'sixty') pageSixty();
  else { page = 'home'; pageLanding(); }
  delete view.dataset.ssr; // from here on the view is ours, not the server's first paint
  document.body.classList.toggle('has-tabs', !!you() && !NO_TABS.includes(page));
  document.body.classList.toggle('with-foot', WITH_FOOT.includes(page));
  topRight(page);
  const tab = page === 'pair' ? 'friends' : page;
  $$('.tabs a').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (path !== lastPath) { scrollTo(0, 0); lastPath = path; track('us_visit', { page, guest: !S.me && !!S.guest }); }
  if (q.get('r') === '1') { q.delete('r'); const rest = q.toString(); history.replaceState(null, '', `#${path}${rest ? '?' + rest : ''}`); }
}
// top right: your avatar (opens You); "Sign in" for anyone without an account
function topRight(page) {
  const p = you(), mine = ['me', 'settings', 'collection', 'recap', 'lockscreen'].includes(page);
  $('#topRight').innerHTML = `<button class="toplang" id="langBtn" aria-label="${esc(t('Language'))}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/></svg><span>${langShort()}</span></button>${!S.me && !['signin', 'reveal'].includes(page) ? `<a class="toplink" href="#/signin">${t('Sign in')}</a>` : ''}
    ${p && !['reveal', 'signin'].includes(page) ? `<a class="avatar me-chip" href="#/me" aria-label="${esc(t('You · {name} — your energy card', { name: p.name }))}"${mine ? ' aria-current="page"' : ''}><img src="${art(p)}" alt=""><span><small>${t('You')}</small>${esc(p.name)}</span></a>` : ''}`;
}
$('#topRight').addEventListener('click', (e) => { if (e.target.closest('#langBtn')) langSheet(); });
addEventListener('hashchange', render);
// tapping the tab you're already on refreshes it (back to today on Today)
$$('.tabs a').forEach((a) => a.addEventListener('click', () => { if (location.hash === a.getAttribute('href')) render(); }));
// coming back to an app left open overnight: move to the new day
let openedOn = new Date().toDateString();
addEventListener('visibilitychange', () => { if (document.hidden || new Date().toDateString() === openedOn) return; openedOn = new Date().toDateString(); if (you()) { S.today = null; render(); } });
// signing in or out, or changing birth details: reload who is looking, then redraw
addEventListener('sixty:auth', async () => { if (await loadMe() !== 'reload') render(); });

// back from Google, Apple or Facebook (see onboard.js): /?auth=ok|new|noaccount|young|disabled|fail|cancel|exists|noemail
function googleReturn() {
  const sp = new URLSearchParams(location.search), a = sp.get('auth'), via = sp.get('via') || '';
  if (!a) return;
  sp.delete('auth'); sp.delete('via'); const rest = sp.toString();
  try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch {}
  if (a === 'ok' || a === 'new') { store.del('guest'); store.del('reveal'); S.guest = null; track(a === 'new' ? 'us_signup' : 'us_signin', { via }); setTimeout(() => toast(a === 'new' ? t('Welcome to Flow Day') : t('Signed in')), 300); return; }
  const by = (m) => t(m[via] || m.google);
  const on = (S.oauth || []).filter((k) => k === 'google' || k === 'apple');
  const ways = on.length === 2 ? t('Google or Apple') : on.length ? { google: 'Google', apple: 'Apple' }[on[0]] : '';
  const say = { noaccount: by({ google: 'No Flow Day account with that Google account yet. Find your sign first, then save it with Google.', apple: 'No Flow Day account with that Apple ID yet. Find your sign first, then save it with Apple.', facebook: 'No Flow Day account with that Facebook account yet. Find your sign first, then save it with Facebook.' }),
    young: t('Flow Day accounts are for ages 13 and up.'), disabled: t('This account has been turned off. Contact us if this is a mistake.'),
    fail: by({ google: "Google sign-in didn't go through. Please try again.", apple: "Apple sign-in didn't go through. Please try again.", facebook: "Facebook sign-in didn't go through. Please try again." }),
    // name only the sign-in buttons this site actually shows (Facebook can't vouch for an email, so it isn't one of them)
    exists: ways ? t("This email already has a Flow Day account. Sign in with {ways}, or with your email and password (tap “Forgot your password?” if you don't have one).", { ways })
      : t("This email already has a Flow Day account. Sign in with your email and password (tap “Forgot your password?” if you don't have one)."),
    noemail: t("Facebook didn't share an email address, so we can't make an account with it. Please sign up another way.") }[a];
  track('us_oauth_back', { result: a, via });
  if (say) setTimeout(() => toast(say), 300);
}

Promise.all([fetch(lang === 'en' ? 'content.json' : `content.${lang}.json`).then((r) => r.json()), loadLang()])
  .then(async ([c]) => { S.C = c; hzWords(); if (await loadMe() !== 'reload') { googleReturn(); render(); } })
  .catch((e) => { console.error(e); delete view.dataset.ssr; view.innerHTML = `<div class="page"><p class="intro">${t('Flow Day could not load. Please refresh.')}</p></div>`; });
