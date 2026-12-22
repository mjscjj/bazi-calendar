// Flow Day — entry and routing. Same backend and features as the Chinese edition (流日历), in English.
// Tabs: Today / Calendar / Oracle / Friends; You and Settings open from the avatar. Without an account the app still
// works on a birthday kept on this phone; saving things asks for a free account.
import { $, $$, S, api, track, closeSheet, pillarOf, byGz, art, store, you, esc, toast, hzWords, plusHidden, PLUS_PAGES } from './js/core.js';
import { pageLanding, pageReveal, pageSignin, pageInvite, pageReset, pageNeedBirth, pageMail, authResult, resumeEmailCode, clearUnrelatedDraft } from './js/onboard.js';
import { pageToday } from './js/today.js';
import { pageCalendar } from './js/calendar.js';
import { pageMe, pageSign, pageSixty, applyTheme, pageLegal, pageHow, pageRecap, pageLockscreen } from './js/me.js';
import { pageFriends, pagePair } from './js/friends.js';
import { pageSettings } from './js/settings.js';
import { pageOracle } from './js/oracle.js';
import { hasStore, syncStore } from './js/storekit.js';
import { pagePlus } from './js/plus.js';
import { pageName } from './js/name.js';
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
    S.applePurchases = m.applePurchases; S.guestPay = m.pay; S.oauth = m.oauth || []; S.emailLink = !!m.emailLink; S.emailCode = !!m.emailCode; S.appleNative = !!m.appleNative; S.appStore = m.appStore || null;
    const date = m.user?.birth?.date;
    if (m.user && !date) { S.me = null; S.noBirth = true; return; }
    S.me = date ? { ...m, p: pillarOf(date) } : null;
    if (m.user && syncLang(m.user.lang)) return 'reload';
    // the real day pillar can differ from the date when birth time and place move it past midnight (true solar time)
    if (S.me && m.user.birth.time) { try { const { card } = await api('GET', 'me/card'); S.me.p = byGz(card.pillar.gz) || S.me.p; } catch {} }
  } catch { S.me = null; }
  if (S.me) void syncStore();
  if (!S.me) { const g = store.get('guest'); if (g?.gz && byGz(g.gz)) S.guest = { ...g, p: byGz(g.gz) }; }
}

const APP = ['today', 'calendar', 'pick', 'oracle', 'luck', 'friends', 'me', 'settings', 'music', 'map', 'career']; // a birthday is enough
const ACCOUNT = ['collection', 'recap', 'lockscreen']; // these keep things, so they need an account
const NO_TABS = ['home', 'reveal', 'signin', 'i', 'reset', 'mail', 'needbirth'];
const WITH_FOOT = ['home', 'terms', 'privacy', 'sign', 'sixty', 'how'];
let lastPath = '', firstRender = false, lastFd = 0, upFd = 0;
// where Back goes when there is no in-app page to go back to (the page was opened from a link or a reload)
const PARENT = { me: '#/today', settings: '#/me', recap: '#/me', lockscreen: '#/me', plus: '#/me', name: '#/me', house: '#/me', career: '#/me', music: '#/me', map: '#/me', pair: '#/friends', how: '#/', sixty: '#/', terms: '#/', privacy: '#/', sign: '#/' };
function backTo(page, q) {
  if (page === 'today' && q.get('d')) return '#/today';
  if (page === 'calendar' && q.get('t')) return '#/calendar';
  return PARENT[page] || '';
}
// a back arrow at the top left of every page below the four tabs; it steps back through the app, or up to the parent page
function topBack(page, q) {
  const to = backTo(page, q);
  let b = $('#topBack');
  if (!b && to) { b = document.createElement('button'); b.id = 'topBack'; b.type = 'button'; b.className = 'topback'; b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>'; $('.top').prepend(b);
    b.addEventListener('click', () => { if (history.state?.fd > 1) history.back(); else { upFd = history.state?.fd || 1; location.replace(b.dataset.to); } }); } // up to the parent in place, so Back never bounces between the two
  if (b) { b.hidden = !to; b.dataset.to = to; b.setAttribute('aria-label', t('Back')); }
  document.body.classList.toggle('has-back', !!to);
}
function render() {
  if (!S.C) return; // content still loading (a tap on the first paint): the boot renders the current hash once it arrives
  const h = location.hash.replace(/^#/, '') || '/', [path, qs] = h.split('?'), parts = path.split('/').filter(Boolean), q = new URLSearchParams(qs || '');
  closeSheet();
  // a full-screen moment left by navigating away (e.g. Back during the name reveal): remove it and let the page scroll again
  document.querySelectorAll('.theater').forEach((x) => { x.remove(); document.body.style.overflow = ''; });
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
  if (PLUS_PAGES.includes(page) && plusHidden()) { location.replace('#/me'); return; }
  clearUnrelatedDraft(page === 'pick' ? 'calendar' : page === 'luck' ? 'oracle' : page);
  let code = parts[1] || '';
  try { code = decodeURIComponent(code); } catch {}
  if (page === 'today') pageToday(q.get('d'));
  else if (page === 'calendar' || page === 'pick') { page = 'calendar'; pageCalendar(q.get('t')); }
  else if (page === 'friends') pageFriends();
  else if (page === 'oracle' || page === 'luck') { page = 'oracle'; pageOracle(q.get('tab'), q.get('do')); }
  else if (page === 'recap') pageRecap(q.get('m'));
  else if (page === 'lockscreen') pageLockscreen();
  else if (page === 'me') pageMe(q.get('tab'));
  else if (page === 'settings') pageSettings();
  else if (page === 'plus') pagePlus();
  else if (page === 'name') pageName();
  else if (page === 'house') import('./js/house.js').then((m) => m.pageHouse()); // Home Harmony: loaded on first visit
  else if (page === 'career') import('./js/career.js').then((m) => m.pageCareer()); // Career Compass: loaded on first visit
  else if (page === 'music') import('./js/music.js').then((m) => m.pageMusic(q.get('m'))); // loaded on first visit: it carries the song maker
  else if (page === 'map') import('./js/map.js').then((m) => m.pageMap()); // loaded on first visit, like the song
  else if (page === 'collection') { location.replace('#/recap'); return; } // the old collection of 60 is gone; the month recap took its place
  else if (page === 'reveal') pageReveal();
  else if (page === 'signin') pageSignin(q.get('next'));
  else if (page === 'reset' && parts[1]) pageReset(parts[1]);
  else if (page === 'mail' && parts[1]) pageMail(parts[1]);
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
  if (history.state?.fd) lastFd = history.state.fd; else { lastFd = upFd || lastFd + 1; upFd = 0; history.replaceState({ fd: lastFd }, ''); } // how deep into the app this entry is
  topBack(page, q);
  const tab = page === 'pair' ? 'friends' : page;
  $$('.tabs a').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (path !== lastPath) { scrollTo(0, 0); lastPath = path; track('us_visit', { page, guest: !S.me && !!S.guest }); }
  if (q.get('r') === '1') { q.delete('r'); const rest = q.toString(); history.replaceState(history.state, '', `#${path}${rest ? '?' + rest : ''}`); }
}
// top right: your avatar (opens You); "Sign in" for anyone without an account (not on needbirth: they're signed in, the birthday is missing)
function topRight(page) {
  const p = you(), mine = ['me', 'settings', 'collection', 'recap', 'lockscreen'].includes(page);
  const badge = hasStore() ? 'Plus' : t('Signature member');
  const paid = Date.parse(S.me?.access?.memberUntil) > Date.now(); // a real paid member (the beta's everyone-is-a-member doesn't count)
  $('#topRight').innerHTML = `<button class="toplang" id="langBtn" aria-label="${esc(t('Language'))}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/></svg><span>${langShort()}</span></button>${!S.me && !['signin', 'reveal', 'needbirth'].includes(page) ? `<a class="toplink" href="#/signin${['plus', 'name'].includes(page) ? '?next=' + page : ''}">${t('Sign in')}</a>` : ''}
    ${p && !['reveal', 'signin'].includes(page) ? `<a class="avatar me-chip${paid ? ' paid' : ''}" href="#/me" aria-label="${esc(t('You · {name} — your energy card', { name: p.name }))}${paid ? ' · ' + esc(badge) : ''}"${mine ? ' aria-current="page"' : ''}><img src="${art(p)}" alt=""><span><small>${paid ? `<i aria-hidden="true">✦</i> ${badge}` : t('You')}</small>${esc(p.name)}</span></a>` : ''}`;
}
$('#topRight').addEventListener('click', (e) => { if (e.target.closest('#langBtn')) langSheet(); });
addEventListener('hashchange', render);
addEventListener('flowday:badge', () => topRight(location.hash.split('/')[1]));
addEventListener('flowday:membership', () => {
  if (S.me) topRight(location.hash.split('/')[1]);
  if ($('#sheet').hidden && /^#\/(plus|music|name|friends|oracle|me|settings)\b/.test(location.hash)) render();
});
// tapping the tab you're already on refreshes it (back to today on Today)
$$('.tabs a').forEach((a) => a.addEventListener('click', () => { if (location.hash === a.getAttribute('href')) render(); }));
// coming back to an app left open overnight: move to the new day
let openedOn = new Date().toDateString();
addEventListener('visibilitychange', () => { if (document.hidden || new Date().toDateString() === openedOn) return; openedOn = new Date().toDateString(); if (you()) { S.today = null; render(); } });
// signing in or out, or changing birth details: reload who is looking, then redraw
addEventListener('sixty:auth', async () => { if (await loadMe() !== 'reload') { render(); giftLanding(); } });

// a friend's lucky pouch by link (?gift=…), kept until someone signs in: luck.js takes it from there
function giftLanding() { if (new URLSearchParams(location.search).has('gift') || store.get('giftToken')) import('./js/luck.js').then((m) => m.giftLanding()).catch(() => {}); }
// back from Google, Apple or Facebook (see onboard.js): /?auth=ok|new|young|disabled|fail|cancel|exists|noemail
function googleReturn() {
  const sp = new URLSearchParams(location.search), a = sp.get('auth'), via = sp.get('via') || '';
  if (!a) return;
  sp.delete('auth'); sp.delete('via'); const rest = sp.toString();
  try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch {}
  authResult(a, via);
}

Promise.all([fetch(lang === 'en' ? 'content.json' : `content.${lang}.json`).then((r) => r.json()), loadLang()])
  .then(async ([c]) => { S.C = c; hzWords(); if (await loadMe() !== 'reload') { googleReturn(); render(); resumeEmailCode(); giftLanding(); } })
  .catch((e) => { console.error(e); delete view.dataset.ssr; view.innerHTML = `<div class="page"><p class="intro">${t('Flow Day could not load. Please refresh.')}</p></div>`; });
